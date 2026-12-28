import type { NoteBlock, VaultNote } from '../types';
import { stripWikilinkBrackets } from './consumerFormat';

export type PlayStoreLaunchIntent =
  | { kind: 'none' }
  | { kind: 'new-note' }
  | { kind: 'voice' }
  | { kind: 'today' }
  | {
      kind: 'share';
      title: string;
      blocks: NoteBlock[];
      sourceUrl?: string;
    };

function cleanParam(value: string | null, maxLen = 4000): string {
  if (!value) return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Parses Android TWA / PWA App Shortcuts (`?action=new-note|voice|today`)
 * and Android Web Share Target payloads (`?share_title&share_text&share_url`).
 */
export function parsePlayStoreLaunchIntent(
  search: string,
  idPrefix = 'share'
): PlayStoreLaunchIntent {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);

  const shareTitle = cleanParam(params.get('share_title'), 160);
  const shareText = cleanParam(params.get('share_text'), 4000);
  const shareUrlRaw = cleanParam(params.get('share_url'), 1000);
  const safeUrl = shareUrlRaw && isSafeHttpUrl(shareUrlRaw) ? shareUrlRaw : '';

  if (shareTitle || shareText || safeUrl) {
    const blocks: NoteBlock[] = [];
    let idx = 0;

    if (shareText) {
      const lines = shareText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      for (const line of lines) {
        blocks.push({
          id: `${idPrefix}_p_${idx++}`,
          type: 'paragraph',
          content: line,
        });
      }
    }

    if (safeUrl) {
      blocks.push({
        id: `${idPrefix}_url_${idx++}`,
        type: 'callout',
        calloutTone: 'info',
        content: `Geteilter Link: ${safeUrl}`,
      });
    }

    if (blocks.length === 0) {
      blocks.push({
        id: `${idPrefix}_empty_0`,
        type: 'paragraph',
        content: '',
      });
    }

    const derivedTitle =
      shareTitle ||
      (shareText ? shareText.split('\n')[0].slice(0, 56).trim() : '') ||
      (safeUrl ? new URL(safeUrl).hostname.replace(/^www\./, '') : 'Geteilte Notiz');

    return {
      kind: 'share',
      title: derivedTitle,
      blocks,
      sourceUrl: safeUrl || undefined,
    };
  }

  const action = cleanParam(params.get('action'), 40).toLowerCase();
  if (action === 'new-note') return { kind: 'new-note' };
  if (action === 'voice') return { kind: 'voice' };
  if (action === 'today') return { kind: 'today' };

  return { kind: 'none' };
}

/**
 * Formats a VaultNote into clean, readable plain text for Android Web Share Sheet
 * (`navigator.share`) or clipboard sharing.
 */
export function formatNoteForShare(note: Pick<VaultNote, 'title' | 'blocks' | 'tags'>): {
  title: string;
  text: string;
} {
  const title = note.title.trim() || 'Notiz';
  const lines: string[] = [title, ''];

  for (const block of note.blocks) {
    if (block.type === 'divider') {
      lines.push('---');
      continue;
    }
    if (block.type === 'columns') {
      const left = stripWikilinkBrackets((block.leftColumn ?? '').trim());
      const right = stripWikilinkBrackets((block.rightColumn ?? '').trim());
      if (left) lines.push(left);
      if (right) lines.push(right);
      continue;
    }
    if (block.type === 'table' && block.tableData?.length) {
      for (const row of block.tableData) {
        lines.push(row.join(' | '));
      }
      continue;
    }
    const content = stripWikilinkBrackets((block.content ?? '').trim());
    if (!content) continue;

    if (block.type === 'todo') {
      lines.push(`${block.checked ? '✓' : '○'} ${content}`);
    } else if (block.type === 'bullet') {
      lines.push(`• ${content}`);
    } else if (block.type === 'quote') {
      lines.push(`„${content}“`);
    } else if (block.type === 'toggle') {
      lines.push(content);
      const extra = stripWikilinkBrackets((block.toggleContent ?? '').trim());
      if (extra) lines.push(extra);
    } else {
      lines.push(content);
    }
  }

  if (note.tags.length > 0) {
    lines.push('', note.tags.map((t) => `#${t}`).join(' '));
  }

  return {
    title,
    text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
  };
}
