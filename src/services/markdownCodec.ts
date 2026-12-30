import type {
  CalloutTone,
  CardTint,
  NoteBlock,
  NotePriority,
  NoteStatus,
  ObjectType,
  VaultNote,
} from '../types';
import {
  clampString,
  isSafeSketchDataUrl,
  isValidIsoDate,
  isValidIsoDateTime,
  MAX_SNAPSHOT_BYTES,
  MAX_TITLE_LENGTH,
  sanitizeEnum,
  sanitizeTagList,
  VALID_PRIORITIES,
  VALID_STATUSES,
  VALID_TINTS,
  VALID_OBJECT_TYPES,
} from './vaultValidator';

/**
 * Verlustfreier Codec zwischen strukturierten Aether-Blöcken und
 * Obsidian-kompatiblem Markdown inkl. YAML-Frontmatter & [[Wikilinks]].
 */

export function extractWikilinksFromBlocks(blocks: NoteBlock[]): string[] {
  const links = new Set<string>();
  const regex = /\[\[([^[\]|]+)(?:\|[^[\]]+)?\]\]/g;

  const scan = (text?: string) => {
    if (!text) return;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const target = match[1].trim();
      if (target) links.add(target);
    }
  };

  for (const block of blocks) {
    scan(block.content);
    scan(block.toggleContent);
    scan(block.leftColumn);
    scan(block.rightColumn);
    if (block.tableData) {
      for (const row of block.tableData) {
        for (const cell of row) scan(cell);
      }
    }
  }

  return Array.from(links);
}

export function extractPlainTextFromBlocks(blocks: NoteBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.content) parts.push(b.content);
    if (b.toggleContent) parts.push(b.toggleContent);
    if (b.leftColumn) parts.push(b.leftColumn);
    if (b.rightColumn) parts.push(b.rightColumn);
    if (b.tableData) {
      parts.push(b.tableData.map((r) => r.join(' ')).join(' '));
    }
    if (b.type === 'attachment' && b.attachmentName) {
      parts.push(b.attachmentName);
    }
  }
  return parts.join('\n');
}

export function blocksToMarkdown(blocks: NoteBlock[]): string {
  const lines: string[] = [];
  let numIndex = 1;

  for (const block of blocks) {
    if (block.type !== 'numbered') {
      numIndex = 1;
    }

    switch (block.type) {
      case 'h1':
        lines.push(`# ${block.content}`);
        break;
      case 'h2':
        lines.push(`## ${block.content}`);
        break;
      case 'h3':
        lines.push(`### ${block.content}`);
        break;
      case 'todo':
        lines.push(`- [${block.checked ? 'x' : ' '}] ${block.content}`);
        break;
      case 'bullet':
        lines.push(`- ${block.content}`);
        break;
      case 'numbered':
        lines.push(`${numIndex}. ${block.content}`);
        numIndex += 1;
        break;
      case 'quote':
        lines.push(`> ${block.content}`);
        break;
      case 'divider':
        lines.push('---');
        break;
      case 'callout': {
        const tone = block.calloutTone ?? 'info';
        lines.push(`> [!${tone}]`);
        for (const l of block.content.split('\n')) {
          lines.push(`> ${l}`);
        }
        break;
      }
      case 'toggle': {
        lines.push(`<details><summary>${block.content}</summary>`);
        lines.push(block.toggleContent ?? '');
        lines.push('</details>');
        break;
      }
      case 'code': {
        lines.push(`\`\`\`${block.language ?? 'text'}`);
        lines.push(block.content);
        lines.push('```');
        break;
      }
      case 'columns': {
        lines.push(':::columns');
        lines.push(':::left');
        lines.push(block.leftColumn ?? '');
        lines.push(':::right');
        lines.push(block.rightColumn ?? '');
        lines.push(':::end');
        break;
      }
      case 'table': {
        const rows = block.tableData ?? [
          ['Spalte 1', 'Spalte 2'],
          ['Wert A', 'Wert B'],
        ];
        if (rows.length > 0) {
          lines.push(`| ${rows[0].join(' | ')} |`);
          lines.push(`| ${rows[0].map(() => '---').join(' | ')} |`);
          for (let r = 1; r < rows.length; r++) {
            lines.push(`| ${rows[r].join(' | ')} |`);
          }
        }
        break;
      }
      case 'sketch': {
        lines.push(`![Skizze](${block.sketchDataUrl ?? ''})`);
        break;
      }
      case 'attachment': {
        const name = block.attachmentName ?? 'Anhang';
        const isImg = Boolean(block.attachmentMime?.startsWith('image/'));
        const target = block.attachmentDataUrl ?? '';
        lines.push(isImg ? `![${name}](${target})` : `[Anhang: ${name}](${target})`);
        break;
      }
      case 'paragraph':
      default:
        lines.push(block.content);
        break;
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

export function noteToMarkdown(note: VaultNote, folderName = 'Alltag'): string {
  const fm: string[] = [
    '---',
    `id: "${note.id}"`,
    `title: "${note.title.replace(/"/g, '\\"')}"`,
  ];
  if (note.icon) fm.push(`icon: "${note.icon.replace(/"/g, '\\"')}"`);
  fm.push(
    `folder: "${folderName.replace(/"/g, '\\"')}"`,
    `type: "${note.objectType}"`,
    `status: "${note.status}"`,
    `priority: "${note.priority}"`,
    `pinned: ${note.pinned}`,
    `tint: "${note.tint}"`,
    `aiBlinded: ${note.aiBlinded}`,
    `tags: [${note.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(', ')}]`
  );
  if (note.dueDate) fm.push(`dueDate: "${note.dueDate}"`);
  if (note.reminderAt) fm.push(`reminderAt: "${note.reminderAt}"`);
  if (note.dailyDate) fm.push(`dailyDate: "${note.dailyDate}"`);
  fm.push(`updatedAt: "${new Date(note.updatedAt).toISOString()}"`);
  fm.push('---');

  return `${fm.join('\n')}\n\n${blocksToMarkdown(note.blocks)}\n`;
}

let parsedIdSeq = 0;
function nextParsedId(): string {
  parsedIdSeq += 1;
  return `blk_md_${Date.now().toString(36)}_${parsedIdSeq}`;
}

export function markdownToBlocks(markdown: string): NoteBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: NoteBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Code block
    if (line.startsWith('```')) {
      const language = line.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push({
        id: nextParsedId(),
        type: 'code',
        language,
        content: codeLines.join('\n'),
      });
      continue;
    }

    // Columns block
    if (line.trim() === ':::columns') {
      const left: string[] = [];
      const right: string[] = [];
      let side: 'left' | 'right' = 'left';
      i += 1;
      while (i < lines.length && lines[i].trim() !== ':::end') {
        if (lines[i].trim() === ':::left') {
          side = 'left';
        } else if (lines[i].trim() === ':::right') {
          side = 'right';
        } else if (side === 'left') {
          left.push(lines[i]);
        } else {
          right.push(lines[i]);
        }
        i += 1;
      }
      i += 1;
      blocks.push({
        id: nextParsedId(),
        type: 'columns',
        content: '',
        leftColumn: left.join('\n').trim(),
        rightColumn: right.join('\n').trim(),
      });
      continue;
    }

    // Details toggle
    if (line.startsWith('<details><summary>')) {
      const summaryMatch = line.match(/^<details><summary>(.*)<\/summary>$/);
      const title = summaryMatch ? summaryMatch[1] : 'Details';
      const bodyLines: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== '</details>') {
        bodyLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push({
        id: nextParsedId(),
        type: 'toggle',
        content: title,
        toggleContent: bodyLines.join('\n').trim(),
        toggleOpen: false,
      });
      continue;
    }

    // Callout
    const calloutMatch = line.match(/^>\s*\[!(info|idea|warning|success)\]$/);
    if (calloutMatch) {
      const tone = calloutMatch[1] as CalloutTone;
      const body: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].startsWith('>')) {
        body.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({
        id: nextParsedId(),
        type: 'callout',
        calloutTone: tone,
        content: body.join('\n').trim(),
      });
      continue;
    }

    // Markdown table
    if (line.trim().startsWith('|') && i + 1 < lines.length && lines[i + 1].includes('---')) {
      const tableRows: string[][] = [];
      const parseRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim());
      tableRows.push(parseRow(line));
      i += 2; // Skip separator row
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableRows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push({
        id: nextParsedId(),
        type: 'table',
        content: '',
        tableData: tableRows,
      });
      continue;
    }

    // Sketch image (strictly validated raster data URLs — blocks SVG XSS)
    const sketchMatch = line.match(/^!\[Skizze\]\(([^)]*)\)$/);
    if (sketchMatch) {
      const candidateUrl = sketchMatch[1].trim();
      if (isSafeSketchDataUrl(candidateUrl)) {
        blocks.push({
          id: nextParsedId(),
          type: 'sketch',
          content: 'Skizze',
          sketchDataUrl: candidateUrl,
        });
      }
      i += 1;
      continue;
    }

    // Divider
    if (line.trim() === '---') {
      blocks.push({ id: nextParsedId(), type: 'divider', content: '' });
      i += 1;
      continue;
    }

    // Headings
    if (line.startsWith('### ')) {
      blocks.push({ id: nextParsedId(), type: 'h3', content: line.slice(4) });
      i += 1;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push({ id: nextParsedId(), type: 'h2', content: line.slice(3) });
      i += 1;
      continue;
    }
    if (line.startsWith('# ')) {
      blocks.push({ id: nextParsedId(), type: 'h1', content: line.slice(2) });
      i += 1;
      continue;
    }

    // Todo
    const todoMatch = line.match(/^- \[([ xX])\] (.*)$/);
    if (todoMatch) {
      blocks.push({
        id: nextParsedId(),
        type: 'todo',
        checked: todoMatch[1].toLowerCase() === 'x',
        content: todoMatch[2],
      });
      i += 1;
      continue;
    }

    // Bullet
    if (line.startsWith('- ')) {
      blocks.push({ id: nextParsedId(), type: 'bullet', content: line.slice(2) });
      i += 1;
      continue;
    }

    // Numbered
    const numMatch = line.match(/^\d+\.\s+(.*)$/);
    if (numMatch) {
      blocks.push({ id: nextParsedId(), type: 'numbered', content: numMatch[1] });
      i += 1;
      continue;
    }

    // Quote
    if (line.startsWith('> ')) {
      blocks.push({ id: nextParsedId(), type: 'quote', content: line.slice(2) });
      i += 1;
      continue;
    }

    blocks.push({ id: nextParsedId(), type: 'paragraph', content: line });
    i += 1;
  }

  return blocks.length > 0 ? blocks : [{ id: nextParsedId(), type: 'paragraph', content: '' }];
}

export function parseMarkdownNote(
  rawMarkdown: string,
  defaultFolderId = 'folder-alltag'
): Omit<VaultNote, 'versions'> {
  let body = rawMarkdown;
  const meta: Record<string, string> = {};

  if (rawMarkdown.startsWith('---')) {
    const endIdx = rawMarkdown.indexOf('\n---', 3);
    if (endIdx !== -1) {
      const fmBlock = rawMarkdown.slice(3, endIdx).trim();
      body = rawMarkdown.slice(endIdx + 4).trim();
      for (const row of fmBlock.split('\n')) {
        const colon = row.indexOf(':');
        if (colon !== -1) {
          const key = row.slice(0, colon).trim();
          const val = row.slice(colon + 1).trim();
          meta[key] = val;
        }
      }
    }
  }

  const unquote = (s?: string) => (s ? s.replace(/^"(.*)"$/, '$1').replace(/\\"/g, '"') : '');
  const tagsRaw = meta.tags ?? '[]';
  const tags = sanitizeTagList(
    tagsRaw
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map((t) => unquote(t.trim()))
      .filter(Boolean)
  );

  const dueDateRaw = unquote(meta.dueDate);
  const reminderAtRaw = unquote(meta.reminderAt);
  const dailyDateRaw = unquote(meta.dailyDate);
  const iconRaw = unquote(meta.icon).trim();

  const now = Date.now();
  return {
    id:
      clampString(unquote(meta.id), 100, '').trim() ||
      `note_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: clampString(unquote(meta.title), MAX_TITLE_LENGTH, '').trim() || 'Importierte Notiz',
    icon: iconRaw ? iconRaw.slice(0, 8) : undefined,
    folderId: defaultFolderId,
    objectType: sanitizeEnum<ObjectType>(unquote(meta.type), VALID_OBJECT_TYPES, 'Notiz'),
    status: sanitizeEnum<NoteStatus>(unquote(meta.status), VALID_STATUSES, 'Aktiv'),
    priority: sanitizeEnum<NotePriority>(unquote(meta.priority), VALID_PRIORITIES, 'Mittel'),
    pinned: meta.pinned === 'true',
    tint: sanitizeEnum<CardTint>(unquote(meta.tint), VALID_TINTS, 'neutral'),
    aiBlinded: meta.aiBlinded === 'true',
    tags,
    dueDate: isValidIsoDate(dueDateRaw) ? dueDateRaw : undefined,
    reminderAt: isValidIsoDateTime(reminderAtRaw) ? reminderAtRaw : undefined,
    dailyDate: isValidIsoDate(dailyDateRaw) ? dailyDateRaw : undefined,
    isDailyNote: isValidIsoDate(dailyDateRaw),
    blocks: markdownToBlocks(body),
    createdAt: now,
    updatedAt: meta.updatedAt ? Date.parse(unquote(meta.updatedAt)) || now : now,
    version: 1,
  };
}

export function exportVaultAsMarkdownBundle(
  notes: VaultNote[],
  folderLookup: Record<string, string>
): string {
  return notes
    .filter((n) => !n.deleted)
    .map((note) => {
      const folder = folderLookup[note.folderId] ?? 'Alltag';
      return `<!-- AETHER_FILE: ${note.title}.md -->\n${noteToMarkdown(note, folder)}`;
    })
    .join('\n\n============================================================\n\n');
}

export function importMarkdownBundle(
  bundleText: string,
  defaultFolderId = 'folder-alltag'
): VaultNote[] {
  if (typeof bundleText !== 'string' || bundleText.length === 0) return [];
  const boundedText =
    bundleText.length > MAX_SNAPSHOT_BYTES ? bundleText.slice(0, MAX_SNAPSHOT_BYTES) : bundleText;

  const parts = boundedText.includes('============================================================')
    ? boundedText.split('============================================================')
    : [boundedText];

  return parts
    .slice(0, 500)
    .map((part) => part.replace(/^<!-- AETHER_FILE:.*?-->\s*/m, '').trim())
    .filter(Boolean)
    .map((md) => {
      const parsed = parseMarkdownNote(md, defaultFolderId);
      return {
        ...parsed,
        versions: [],
      };
    });
}
