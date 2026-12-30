import type { VaultNote } from '../types';
import { extractWikilinksFromBlocks } from '../services/markdownCodec';

const STOP_WORDS = new Set([
  'aber', 'alle', 'alles', 'als', 'also', 'am', 'an', 'auch', 'auf', 'aus', 'bei', 'beim', 'bin',
  'bis', 'bist', 'da', 'damit', 'dann', 'das', 'dass', 'dein', 'deine', 'deinem', 'deinen', 'dem',
  'den', 'der', 'des', 'dessen', 'dich', 'die', 'dies', 'diese', 'diesem', 'diesen', 'dieser',
  'dieses', 'dir', 'doch', 'dort', 'du', 'durch', 'ein', 'eine', 'einem', 'einen', 'einer',
  'eines', 'er', 'es', 'etwas', 'euch', 'euer', 'für', 'fuer', 'ganz', 'gibt', 'hab', 'habe',
  'haben', 'hat', 'hatte', 'hier', 'hin', 'hinter', 'ich', 'ihm', 'ihn', 'ihnen', 'ihr', 'ihre',
  'im', 'in', 'ins', 'ist', 'ja', 'jede', 'jeder', 'jedes', 'jetzt', 'kann', 'kein', 'keine',
  'keinen', 'können', 'man', 'mehr', 'mein', 'meine', 'mich', 'mir', 'mit', 'muss', 'nach',
  'nicht', 'noch', 'nun', 'nur', 'oder', 'ohne', 'sehr', 'sein', 'seine', 'sich', 'sie', 'sind',
  'so', 'soll', 'sondern', 'über', 'ueber', 'um', 'und', 'uns', 'unser', 'unter', 'vom', 'von',
  'vor', 'war', 'waren', 'was', 'weil', 'weiter', 'wenn', 'wer', 'werden', 'wie', 'wieder',
  'wir', 'wird', 'wirst', 'wo', 'zu', 'zum', 'zur', 'zwar', 'zwischen', 'the', 'and', 'for',
  'with', 'that', 'this', 'from', 'have', 'not', 'are', 'was', 'will', 'your', 'about',
]);

export interface RelatedNoteMatch {
  note: VaultNote;
  score: number;
  sharedTopics: string[];
  alreadyLinked: boolean;
}

export interface SerendipitySpotlight {
  note: VaultNote;
  reason: string;
  ageDays: number;
}

/**
 * Extracts normalized German/English keywords from arbitrary text, stripping markdown & stop-words.
 */
export function tokenizeGermanText(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, t: string, a?: string) => ` ${a ?? t} `)
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-zäöüß0-9]+/gi, ' ');

  const tokens: string[] = [];
  for (const raw of cleaned.split(/\s+/)) {
    const token = raw.trim();
    if (token.length < 3) continue;
    if (/^\d+$/.test(token)) continue;
    if (STOP_WORDS.has(token)) continue;
    tokens.push(token);
  }
  return tokens;
}

function getNoteTokens(note: VaultNote): string[] {
  const titleTokens = tokenizeGermanText(note.title);
  const tagTokens = note.tags.flatMap((t) => tokenizeGermanText(t));
  const bodyTokens = note.blocks
    .filter((b) => b.content && b.type !== 'divider')
    .flatMap((b) => tokenizeGermanText(b.content));
  // Weight title and tags higher for semantic relevance
  return [...titleTokens, ...titleTokens, ...tagTokens, ...tagTokens, ...bodyTokens];
}

function buildTermFrequency(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) {
    tf.set(t, (tf.get(t) ?? 0) + 1);
  }
  return tf;
}

/**
 * 100% local on-device TF-IDF + tag similarity engine to discover unlinked related notes.
 */
export function findRelatedNotes(
  targetNote: VaultNote,
  allNotes: VaultNote[],
  limit = 4
): RelatedNoteMatch[] {
  const activeNotes = allNotes.filter((n) => !n.deleted);
  if (activeNotes.length <= 1) return [];

  const docCount = activeNotes.length;
  const tokenMaps = new Map<string, Map<string, number>>();
  const docFreq = new Map<string, number>();

  for (const note of activeNotes) {
    const tf = buildTermFrequency(getNoteTokens(note));
    tokenMaps.set(note.id, tf);
    for (const term of tf.keys()) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    }
  }

  const targetTf = tokenMaps.get(targetNote.id);
  if (!targetTf || targetTf.size === 0) return [];

  const toVector = (tf: Map<string, number>): Map<string, number> => {
    const vec = new Map<string, number>();
    for (const [term, count] of tf.entries()) {
      const df = docFreq.get(term) ?? 1;
      const idf = Math.log(1 + docCount / df) + 0.5;
      vec.set(term, (1 + Math.log(count)) * idf);
    }
    return vec;
  };

  const targetVec = toVector(targetTf);
  const targetNorm = Math.sqrt(
    Array.from(targetVec.values()).reduce((sum, v) => sum + v * v, 0)
  );
  if (targetNorm === 0) return [];

  const existingLinks = new Set(
    extractWikilinksFromBlocks(targetNote.blocks).map((l) => l.toLowerCase())
  );
  const targetTags = new Set(targetNote.tags.map((t) => t.toLowerCase()));

  const matches: RelatedNoteMatch[] = [];

  for (const candidate of activeNotes) {
    if (candidate.id === targetNote.id) continue;
    const candTf = tokenMaps.get(candidate.id);
    if (!candTf || candTf.size === 0) continue;

    const candVec = toVector(candTf);
    let dot = 0;
    let candSq = 0;
    const termContributions: { term: string; weight: number }[] = [];

    for (const [term, val] of candVec.entries()) {
      candSq += val * val;
      const tVal = targetVec.get(term);
      if (tVal) {
        const contrib = tVal * val;
        dot += contrib;
        termContributions.push({ term, weight: contrib });
      }
    }

    const candNorm = Math.sqrt(candSq);
    if (candNorm === 0) continue;

    let score = dot / (targetNorm * candNorm);

    // Bonus for shared explicit tags
    const sharedTags = candidate.tags.filter((t) => targetTags.has(t.toLowerCase()));
    if (sharedTags.length > 0) {
      score += Math.min(0.25, sharedTags.length * 0.12);
    }

    if (score < 0.08) continue;

    const sharedTopics = Array.from(
      new Set([
        ...sharedTags.map((t) => `#${t}`),
        ...termContributions
          .sort((a, b) => b.weight - a.weight)
          .slice(0, 3)
          .map((c) => c.term),
      ])
    ).slice(0, 3);

    const alreadyLinked =
      existingLinks.has(candidate.title.toLowerCase()) ||
      extractWikilinksFromBlocks(candidate.blocks).some(
        (l) => l.toLowerCase() === targetNote.title.toLowerCase()
      );

    matches.push({
      note: candidate,
      score: Number(Math.min(1, score).toFixed(3)),
      sharedTopics,
      alreadyLinked,
    });
  }

  return matches
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(0, limit));
}

/**
 * Surfaces one meaningful older or unlinked note per day ("Aus deinem Archiv")
 * so valuable ideas never vanish in a digital graveyard.
 */
export function computeSerendipitySpotlight(
  allNotes: VaultNote[],
  now: number = Date.now()
): SerendipitySpotlight | null {
  const candidates = allNotes.filter((n) => !n.deleted && !n.dailyDate && n.blocks.length > 0);
  if (candidates.length === 0) return null;

  // Prefer notes that haven't been touched most recently, rotated deterministically by day-of-year
  const sortedByAge = [...candidates].sort((a, b) => a.updatedAt - b.updatedAt);
  const pool = sortedByAge.slice(0, Math.min(4, sortedByAge.length));
  const daySeed = Math.floor(now / 86_400_000);
  const chosen = pool[Math.abs(daySeed) % pool.length];

  const ageDays = Math.max(0, Math.floor((now - chosen.updatedAt) / 86_400_000));
  const hasOpenTodos = chosen.blocks.some((b) => b.type === 'todo' && !b.checked);

  let reason = 'Wissens-Impuls aus deinem Tresor';
  if (ageDays >= 7) {
    reason = `Seit ${ageDays} Tagen nicht angesehen`;
  } else if (hasOpenTodos) {
    reason = 'Enthält noch offene Ideen & Schritte';
  } else if (chosen.objectType === 'Buch' || chosen.objectType === 'Wissen') {
    reason = 'Wertvolles Wissen zum Auffrischen';
  }

  return {
    note: chosen,
    reason,
    ageDays,
  };
}

/**
 * Suggests relevant local tags for a note based on existing vault tags and frequent note keywords.
 */
export function suggestSmartTags(
  note: VaultNote,
  allNotes: VaultNote[],
  limit = 4
): string[] {
  const existingOnNote = new Set(note.tags.map((t) => t.toLowerCase()));
  const noteTokens = tokenizeGermanText(
    `${note.title} ${note.blocks.map((b) => b.content).join(' ')}`
  );
  if (noteTokens.length === 0) return [];

  const tokenCounts = buildTermFrequency(noteTokens);
  const vaultTags = new Set<string>();
  for (const n of allNotes) {
    if (n.deleted) continue;
    for (const tag of n.tags) {
      vaultTags.add(tag.toLowerCase());
    }
  }

  const suggestions: { tag: string; score: number }[] = [];

  // 1. Match existing vault tags that appear in the note text
  for (const vt of vaultTags) {
    if (existingOnNote.has(vt)) continue;
    const count = tokenCounts.get(vt) ?? 0;
    if (count > 0) {
      suggestions.push({ tag: vt, score: count * 3 + 5 });
    }
  }

  // 2. Top recurring meaningful keywords from the note itself (>= 2 occurrences and >= 4 chars)
  for (const [term, count] of tokenCounts.entries()) {
    if (term.length < 4 || count < 2) continue;
    if (existingOnNote.has(term) || vaultTags.has(term)) continue;
    suggestions.push({ tag: term, score: count });
  }

  return suggestions
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.tag);
}

export interface OneYearAgoMatch {
  note: VaultNote;
  yearsAgo: number;
  matchedDateIso: string;
}

/**
 * Findet Notizen von „vor einem Jahr“ (oder früheren Jahren am selben Kalendertag ±7 Tage)
 * für die „Heute“-Ansicht — rein lokal und deterministisch.
 */
export function findNotesFromOneYearAgo(
  allNotes: VaultNote[],
  referenceDate: Date = new Date()
): OneYearAgoMatch[] {
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth();
  const refDay = referenceDate.getDate();
  const matches: { match: OneYearAgoMatch; dayDelta: number }[] = [];

  for (const note of allNotes) {
    if (note.deleted) continue;
    const noteDate = note.dailyDate
      ? new Date(`${note.dailyDate}T12:00:00`)
      : new Date(note.createdAt);
    if (Number.isNaN(noteDate.getTime())) continue;

    const yearsAgo = refYear - noteDate.getFullYear();
    if (yearsAgo < 1) continue;

    const sameYearTarget = new Date(
      noteDate.getFullYear(),
      refMonth,
      refDay,
      12,
      0,
      0,
      0
    );
    const dayDelta = Math.abs(
      Math.round((noteDate.getTime() - sameYearTarget.getTime()) / 86_400_000)
    );
    if (dayDelta <= 7) {
      const y = noteDate.getFullYear();
      const m = String(noteDate.getMonth() + 1).padStart(2, '0');
      const d = String(noteDate.getDate()).padStart(2, '0');
      matches.push({
        dayDelta,
        match: {
          note,
          yearsAgo,
          matchedDateIso: `${y}-${m}-${d}`,
        },
      });
    }
  }

  return matches
    .sort((a, b) => a.dayDelta - b.dayDelta || a.match.yearsAgo - b.match.yearsAgo)
    .map((m) => m.match);
}

