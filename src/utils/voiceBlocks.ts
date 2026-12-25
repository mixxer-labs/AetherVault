import type { NoteBlock } from '../types';

export type VoiceStructureMode = 'auto' | 'note' | 'checklist';

const LIST_CUE_REGEX =
  /\b(erstens|zweitens|drittens|viertens|aufgabe|aufgaben|todo|to-do|einkaufen|checkliste|punkt)\b/i;

function capitalizeFirst(str: string): string {
  const s = str.trim();
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Splits spoken German dictation or quick brain-dumps into clean paragraphs or checklist todos.
 */
export function parseSpokenTextToBlocks(
  transcript: string,
  mode: VoiceStructureMode = 'auto',
  idPrefix: string = 'voice'
): { blocks: NoteBlock[]; resolvedMode: 'note' | 'checklist' } {
  const normalized = transcript.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return {
      blocks: [{ id: `${idPrefix}_0`, type: 'paragraph', content: '' }],
      resolvedMode: 'note',
    };
  }

  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const shouldUseChecklist =
    mode === 'checklist' ||
    (mode === 'auto' &&
      (LIST_CUE_REGEX.test(normalized) ||
        lines.some((l) => /^[-*•]\s+/.test(l)) ||
        (lines.length === 1 && normalized.split(/,|;|\bund dann\b/i).length >= 3)));

  if (shouldUseChecklist) {
    const rawItems =
      lines.length > 1
        ? lines
        : normalized.split(/\s*(?:,|;|\bund dann\b|\berstens\b|\bzweitens\b|\bdrittens\b|\bviertens\b)\s*/i);

    const items = rawItems
      .map((item) =>
        item
          .replace(/^[-*•\d.)]+\s*/, '')
          .replace(/^(aufgabe|todo|to-do|checkliste|punkt)\s*:?\s*/i, '')
          .trim()
      )
      .filter((item) => item.length > 0)
      .map(capitalizeFirst);

    const blocks: NoteBlock[] =
      items.length > 0
        ? items.map((content, idx) => ({
            id: `${idPrefix}_todo_${idx}`,
            type: 'todo',
            checked: false,
            content,
          }))
        : [{ id: `${idPrefix}_todo_0`, type: 'todo', checked: false, content: capitalizeFirst(normalized) }];

    return { blocks, resolvedMode: 'checklist' };
  }

  // Note mode: preserve natural paragraphs
  const paragraphs = lines.length > 0 ? lines : [normalized];
  return {
    blocks: paragraphs.map((p, idx) => ({
      id: `${idPrefix}_p_${idx}`,
      type: 'paragraph',
      content: capitalizeFirst(p),
    })),
    resolvedMode: 'note',
  };
}

/**
 * Generates a concise German title from a spoken transcript.
 */
export function deriveTitleFromTranscript(transcript: string, fallback = 'Sprachnotiz'): string {
  const clean = transcript
    .replace(/\r?\n/g, ' ')
    .replace(/^(aufgabe|todo|notiz|checkliste)\s*:?\s*/i, '')
    .trim();
  if (!clean) return fallback;
  const firstClause = clean.split(/[.!?;]/)[0]?.trim() || clean;
  if (firstClause.length <= 52) return capitalizeFirst(firstClause);
  return `${capitalizeFirst(firstClause.slice(0, 49).trim())}…`;
}
