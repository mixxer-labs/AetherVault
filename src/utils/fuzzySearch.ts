import type { VaultNote } from '../types';
import { extractPlainTextFromBlocks } from '../services/markdownCodec';

/**
 * Schneller, 100 % lokaler Volltext-Suchindex im RAM mit Tippfehlertoleranz:
 * - Normalisiert deutsche Umlaute (ä/ö/ü/ß) und Akzente
 * - Bewertet Treffer gewichtet (Titel > Tags > Inhalt)
 * - Toleriert Tippfehler per begrenzter Damerau-Levenshtein-Distanz
 *   (1 Fehler ab 4 Zeichen, 2 Fehler ab 7 Zeichen)
 * - Lebt ausschließlich im RAM und wird beim Sperren des Tresors geleert.
 */

export interface FuzzySearchHit {
  noteId: string;
  score: number;
  snippet: string;
  matchedFuzzy: boolean;
}

interface IndexedNoteDoc {
  noteId: string;
  titleRaw: string;
  titleNorm: string;
  titleTokens: string[];
  tagsNorm: string[];
  bodyRaw: string;
  bodyNorm: string;
  bodyTokens: string[];
  updatedAt: number;
}

const NON_ASCII_RE = /[^\x20-\x7E]/;

export function normalizeSearchText(text: string): string {
  if (!text) return '';
  let s = text.toLowerCase();
  if (NON_ASCII_RE.test(s)) {
    s = s
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }
  return s
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeNormalized(norm: string): string[] {
  if (!norm) return [];
  const raw = norm.split(' ');
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i].length >= 2) out.push(raw[i]);
  }
  return out;
}

// Reusable rolling rows for zero-allocation bounded Damerau-Levenshtein up to 63 chars
let dlPrevPrev = new Uint8Array(64);
let dlPrev = new Uint8Array(64);
let dlCurr = new Uint8Array(64);

/**
 * Begrenzte Damerau-Levenshtein-Distanz mit frühem Abbruch und minimaler Allokation
 * (ausgelegt für >= 5.000 Notizen im RAM).
 */
export function damerauLevenshteinBounded(a: string, b: string, maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const needed = lenB + 1;
  if (dlPrev.length < needed) {
    const cap = Math.max(needed, dlPrev.length * 2);
    dlPrevPrev = new Uint8Array(cap);
    dlPrev = new Uint8Array(cap);
    dlCurr = new Uint8Array(cap);
  }

  let rowPP = dlPrevPrev;
  let rowP = dlPrev;
  let rowC = dlCurr;

  for (let j = 0; j <= lenB; j++) rowP[j] = j;

  for (let i = 1; i <= lenA; i++) {
    rowC[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    const caPrev = i > 1 ? a.charCodeAt(i - 2) : 0;

    for (let j = 1; j <= lenB; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let val = rowP[j] + 1;
      const ins = rowC[j - 1] + 1;
      const sub = rowP[j - 1] + cost;
      if (ins < val) val = ins;
      if (sub < val) val = sub;
      if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && caPrev === cb) {
        const trans = rowPP[j - 2] + 1;
        if (trans < val) val = trans;
      }
      rowC[j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (rowMin > maxDist) return maxDist + 1;

    // Rotate rows without allocating
    const tmp = rowPP;
    rowPP = rowP;
    rowP = rowC;
    rowC = tmp;
  }

  return rowP[lenB];
}

function maxAllowedEdits(tokenLen: number): number {
  if (tokenLen >= 7) return 2;
  if (tokenLen >= 4) return 1;
  return 0;
}

function scoreTokenAgainstList(
  queryToken: string,
  candidates: string[],
  exactWeight: number,
  prefixWeight: number,
  fuzzyWeight: number
): { score: number; fuzzy: boolean } {
  let bestScore = 0;
  let bestFuzzy = false;
  const maxEdits = maxAllowedEdits(queryToken.length);

  for (const cand of candidates) {
    if (cand === queryToken) {
      return { score: exactWeight, fuzzy: false };
    }
    if (cand.startsWith(queryToken) && prefixWeight > bestScore) {
      bestScore = prefixWeight;
      bestFuzzy = false;
      continue;
    }
    if (queryToken.length >= 3 && cand.includes(queryToken) && prefixWeight * 0.85 > bestScore) {
      bestScore = prefixWeight * 0.85;
      bestFuzzy = false;
      continue;
    }
    if (maxEdits > 0) {
      const dist = damerauLevenshteinBounded(queryToken, cand, maxEdits);
      if (dist <= maxEdits) {
        const candidateScore = dist === 1 ? fuzzyWeight : fuzzyWeight * 0.65;
        if (candidateScore > bestScore) {
          bestScore = candidateScore;
          bestFuzzy = true;
        }
      } else if (cand.length > queryToken.length + 1) {
        // Fuzzy prefix check for typing typos (e.g. "verschlus" -> "verschluesselung")
        const prefixSlice = cand.slice(0, queryToken.length);
        const prefixDist = damerauLevenshteinBounded(queryToken, prefixSlice, 1);
        if (prefixDist === 1 && fuzzyWeight * 0.7 > bestScore) {
          bestScore = fuzzyWeight * 0.7;
          bestFuzzy = true;
        }
      }
    }
  }

  return { score: bestScore, fuzzy: bestFuzzy };
}

function buildSnippet(rawBody: string, queryTokens: string[]): string {
  const clean = rawBody.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  let bestIdx = -1;
  for (const t of queryTokens) {
    const idx = lower.indexOf(t.slice(0, Math.min(4, t.length)));
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
      bestIdx = idx;
    }
  }
  if (bestIdx === -1) return clean.slice(0, 120);
  const start = Math.max(0, bestIdx - 32);
  const end = Math.min(clean.length, start + 120);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

export class RamFuzzySearchIndex {
  private docs: IndexedNoteDoc[] = [];

  rebuild(notes: VaultNote[]): void {
    this.docs = notes
      .filter((n) => !n.deleted)
      .map((n) => {
        const bodyRaw = extractPlainTextFromBlocks(n.blocks);
        const titleNorm = normalizeSearchText(n.title);
        const bodyNorm = normalizeSearchText(bodyRaw);
        const tagsNorm = n.tags.map((t) => normalizeSearchText(t)).filter(Boolean);
        return {
          noteId: n.id,
          titleRaw: n.title,
          titleNorm,
          titleTokens: Array.from(new Set(tokenizeNormalized(titleNorm))),
          tagsNorm,
          bodyRaw,
          bodyNorm,
          bodyTokens: Array.from(new Set(tokenizeNormalized(bodyNorm))).slice(0, 400),
          updatedAt: n.updatedAt,
        };
      });
  }

  clear(): void {
    this.docs = [];
  }

  get size(): number {
    return this.docs.length;
  }

  search(rawQuery: string, limit = 50): FuzzySearchHit[] {
    const queryNorm = normalizeSearchText(rawQuery);
    if (!queryNorm) return [];
    const queryTokens = queryNorm.split(' ').filter(Boolean);
    if (queryTokens.length === 0) return [];

    const hits: FuzzySearchHit[] = [];

    for (const doc of this.docs) {
      let totalScore = 0;
      let matchedTerms = 0;
      let usedFuzzy = false;

      // Full-phrase bonus in title or body
      if (doc.titleNorm.includes(queryNorm)) {
        totalScore += 140;
      } else if (doc.bodyNorm.includes(queryNorm)) {
        totalScore += 45;
      }

      for (const qt of queryTokens) {
        const titleRes = scoreTokenAgainstList(qt, doc.titleTokens, 60, 42, 26);
        const tagRes = scoreTokenAgainstList(qt, doc.tagsNorm, 48, 32, 20);
        const bodyRes = scoreTokenAgainstList(qt, doc.bodyTokens, 24, 15, 10);

        const bestTermScore = Math.max(titleRes.score, tagRes.score, bodyRes.score);
        if (bestTermScore > 0) {
          matchedTerms += 1;
          totalScore += bestTermScore;
          const winnerIsFuzzy =
            (bestTermScore === titleRes.score && titleRes.fuzzy) ||
            (bestTermScore === tagRes.score && tagRes.fuzzy && titleRes.score === 0) ||
            (bestTermScore === bodyRes.score && bodyRes.fuzzy && titleRes.score === 0 && tagRes.score === 0);
          if (winnerIsFuzzy) usedFuzzy = true;
        }
      }

      // Require all terms to match for 1-2 word queries, or >= 65% of terms for longer queries
      const requiredTerms = queryTokens.length <= 2 ? queryTokens.length : Math.ceil(queryTokens.length * 0.65);
      if (matchedTerms >= requiredTerms && totalScore > 0) {
        hits.push({
          noteId: doc.noteId,
          score: totalScore,
          snippet: buildSnippet(doc.bodyRaw, queryTokens),
          matchedFuzzy: usedFuzzy,
        });
      }
    }

    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }
}

export function createFuzzySearchIndex(notes: VaultNote[]): RamFuzzySearchIndex {
  const index = new RamFuzzySearchIndex();
  index.rebuild(notes);
  return index;
}
