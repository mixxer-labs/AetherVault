import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { CardTint, Folder, NoteBlock, VaultNote } from '../types';
import {
  blocksToMarkdown,
  markdownToBlocks,
  noteToMarkdown,
  parseMarkdownNote,
} from './markdownCodec';
import { base64ToBytes } from './cryptoVault';
import { clampString, isSafeAttachmentDataUrl, sanitizeTagList } from './vaultValidator';

/**
 * Portabilitäts-Engine (100 % lokal, Zero Lock-in):
 * - Import aus Obsidian (.md & .zip), Notion (Markdown, CSV-Datenbanken & .zip), Google Keep (Takeout JSON, HTML & .zip)
 * - Verlustarmer Export als echtes Markdown-ZIP inkl. Ordnerstruktur, YAML-Frontmatter & entpackten Anhängen
 */

export type ImportSourceHint = 'auto' | 'obsidian' | 'notion' | 'google-keep';

export interface PortabilityImportResult {
  notes: VaultNote[];
  foldersCreated: string[];
  sourceDetected: string;
  warnings: string[];
}

function sanitizeZipSegment(name: string, fallback = 'Notiz'): string {
  const clean = name
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72);
  return clean || fallback;
}

/**
 * Entfernt Notion-typische 32-stellige Hex-Suffixe aus Dateinamen (z. B. "Projektplan a1b2c3...md").
 */
export function stripNotionHexSuffix(filenameOrTitle: string): string {
  return filenameOrTitle
    .replace(/\.[^.]+$/, '')
    .replace(/[\s_-]+[0-9a-f]{32}$/i, '')
    .trim();
}

/**
 * RFC-4180-konformer CSV-Parser (unterstützt Anführungszeichen, Kommas/Zeilenumbrüche in Feldern & UTF-8 BOM).
 */
export function parseCsvRecords(csvText: string): Record<string, string>[] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.trim().length > 0));
  if (nonEmptyRows.length < 2) return [];

  const headers = nonEmptyRows[0].map((h) => h.trim());
  const records: Record<string, string>[] = [];
  for (let r = 1; r < nonEmptyRows.length; r++) {
    const rec: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (key) {
        rec[key] = (nonEmptyRows[r][c] ?? '').trim();
      }
    }
    records.push(rec);
  }
  return records;
}

/**
 * Importiert eine Notion-CSV-Datenbank in strukturierte Vault-Notizen.
 */
export function parseNotionCsvToNotes(
  csvText: string,
  defaultFolderId = 'folder-alltag'
): VaultNote[] {
  const records = parseCsvRecords(csvText);
  if (records.length === 0) return [];
  const now = Date.now();

  return records.slice(0, 1000).map((rec, idx) => {
    const entries = Object.entries(rec);
    const findVal = (patterns: RegExp[]) => {
      for (const p of patterns) {
        const hit = entries.find(([k]) => p.test(k));
        if (hit && hit[1]) return hit[1];
      }
      return '';
    };

    const rawTitle =
      findVal([/^(name|title|titel|projekt|aufgabe|task)$/i]) ||
      entries[0]?.[1] ||
      `Notion-Eintrag ${idx + 1}`;
    const title = clampString(stripNotionHexSuffix(rawTitle) || rawTitle, 200, `Notion-Eintrag ${idx + 1}`);

    const rawTags = findVal([/^(tags?|labels?|kategorie|category|topics?)$/i]);
    const tags = sanitizeTagList([
      'notion',
      ...rawTags
        .split(/[,;]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ]);

    const rawStatus = findVal([/^(status|state|zustand)$/i]).toLowerCase();
    const status: VaultNote['status'] = /done|erledigt|complete|fertig/.test(rawStatus)
      ? 'Erledigt'
      : /wait|wart|blocked|pause/.test(rawStatus)
        ? 'Wartend'
        : /draft|entwurf|idea|idee/.test(rawStatus)
          ? 'Entwurf'
          : 'Aktiv';

    const rawDate = findVal([/^(due|date|datum|fällig|deadline|created)$/i]);
    const isoMatch = rawDate.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    const dueDate = isoMatch ? isoMatch[1] : undefined;

    const blocks: NoteBlock[] = [];
    const mainBody = findVal([/^(content|notes?|inhalt|beschreibung|description|summary)$/i]);
    if (mainBody) {
      blocks.push(...markdownToBlocks(mainBody));
    }

    const extraProps = entries.filter(
      ([k, v]) =>
        Boolean(v) &&
        !/^(name|title|titel|tags?|labels?|content|notes?|inhalt|beschreibung|description)$/i.test(k)
    );
    if (extraProps.length > 0) {
      blocks.push({
        id: `notion_tbl_${now.toString(36)}_${idx}`,
        type: 'table',
        content: '',
        tableData: [
          ['Eigenschaft', 'Wert'],
          ...extraProps.map(([k, v]) => [k, v]),
        ],
      });
    }

    if (blocks.length === 0) {
      blocks.push({ id: `notion_p_${now.toString(36)}_${idx}`, type: 'paragraph', content: '' });
    }

    return {
      id: `note_notion_${now.toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      title,
      folderId: defaultFolderId,
      objectType: status === 'Erledigt' || dueDate ? 'Aufgabe' : 'Notiz',
      status,
      priority: 'Mittel',
      tags,
      pinned: false,
      tint: 'neutral',
      aiBlinded: false,
      dueDate,
      blocks,
      versions: [],
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
  });
}

const KEEP_COLOR_MAP: Record<string, CardTint> = {
  BLUE: 'sky',
  CERULEAN: 'sky',
  DARKBLUE: 'indigo',
  PURPLE: 'violet',
  PINK: 'rose',
  RED: 'rose',
  ORANGE: 'amber',
  YELLOW: 'amber',
  GREEN: 'emerald',
  TEAL: 'emerald',
  DEFAULT: 'neutral',
};

interface GoogleKeepJsonShape {
  title?: string;
  textContent?: string;
  listContent?: { text?: string; isChecked?: boolean }[];
  labels?: { name?: string }[];
  isPinned?: boolean;
  isTrashed?: boolean;
  color?: string;
  userEditedTimestampUsec?: number;
  createdTimestampUsec?: number;
}

/**
 * Importiert Google-Keep-JSON (einzelne Takeout-JSON-Datei oder Array von Keep-Objekten).
 */
export function parseGoogleKeepJsonToNotes(
  rawJson: string,
  defaultFolderId = 'folder-alltag',
  fallbackTitle = 'Google Keep Notiz'
): VaultNote[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }

  const items: GoogleKeepJsonShape[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
      ? [parsed as GoogleKeepJsonShape]
      : [];

  const now = Date.now();
  const out: VaultNote[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== 'object') continue;
    if (
      item.title === undefined &&
      item.textContent === undefined &&
      !Array.isArray(item.listContent)
    ) {
      continue;
    }

    const blocks: NoteBlock[] = [];
    if (typeof item.textContent === 'string' && item.textContent.trim()) {
      for (const line of item.textContent.split(/\r?\n/)) {
        if (line.trim()) {
          blocks.push({
            id: `keep_p_${now.toString(36)}_${i}_${blocks.length}`,
            type: 'paragraph',
            content: line.trim(),
          });
        }
      }
    }
    if (Array.isArray(item.listContent)) {
      for (const li of item.listContent) {
        if (li && typeof li.text === 'string' && li.text.trim()) {
          blocks.push({
            id: `keep_t_${now.toString(36)}_${i}_${blocks.length}`,
            type: 'todo',
            checked: Boolean(li.isChecked),
            content: li.text.trim(),
          });
        }
      }
    }
    if (blocks.length === 0) {
      blocks.push({ id: `keep_e_${now.toString(36)}_${i}`, type: 'paragraph', content: '' });
    }

    const labels = Array.isArray(item.labels)
      ? item.labels.map((l) => (typeof l?.name === 'string' ? l.name : '')).filter(Boolean)
      : [];
    const tags = sanitizeTagList(['keep', ...labels]);

    const updatedAt =
      typeof item.userEditedTimestampUsec === 'number' && item.userEditedTimestampUsec > 0
        ? Math.floor(item.userEditedTimestampUsec / 1000)
        : now;
    const createdAt =
      typeof item.createdTimestampUsec === 'number' && item.createdTimestampUsec > 0
        ? Math.floor(item.createdTimestampUsec / 1000)
        : updatedAt;

    const firstText = blocks[0]?.content?.slice(0, 60) || fallbackTitle;
    const title = clampString(
      (typeof item.title === 'string' && item.title.trim()) || firstText,
      200,
      fallbackTitle
    );

    const colorKey = typeof item.color === 'string' ? item.color.toUpperCase() : 'DEFAULT';
    const hasTodos = blocks.some((b) => b.type === 'todo');

    out.push({
      id: `note_keep_${now.toString(36)}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      title,
      folderId: defaultFolderId,
      objectType: hasTodos ? 'Aufgabe' : 'Notiz',
      status: 'Aktiv',
      priority: 'Mittel',
      tags,
      pinned: Boolean(item.isPinned),
      tint: KEEP_COLOR_MAP[colorKey] ?? 'neutral',
      aiBlinded: false,
      blocks,
      versions: [],
      createdAt,
      updatedAt,
      version: 1,
      deleted: item.isTrashed ? true : undefined,
      deletedAt: item.isTrashed ? now : undefined,
    });
  }

  return out;
}

/**
 * Importiert eine einzelne Obsidian- oder Notion-Markdown-Datei inkl. Inline-#Tags & Dateinamen-Titel.
 */
export function parseExternalMarkdownNote(
  rawMarkdown: string,
  filename: string,
  defaultFolderId = 'folder-alltag',
  sourceHint: ImportSourceHint = 'auto'
): VaultNote {
  const parsed = parseMarkdownNote(rawMarkdown, defaultFolderId);
  const cleanFileTitle = stripNotionHexSuffix(filename.split('/').pop() ?? filename);

  // Extract inline Obsidian #tags from body
  const inlineTags: string[] = [];
  const tagRe = /(?:^|\s)#([a-zA-ZäöüÄÖÜß0-9_/-]{2,36})/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(rawMarkdown)) !== null) {
    if (!m[1].startsWith('#')) inlineTags.push(m[1].toLowerCase());
  }

  const h1Block = parsed.blocks.find((b) => b.type === 'h1' && b.content.trim());
  const title =
    parsed.title && parsed.title !== 'Importierte Notiz'
      ? parsed.title
      : cleanFileTitle || h1Block?.content.trim() || 'Importierte Notiz';

  const sourceTag =
    sourceHint === 'obsidian' ? 'obsidian' : sourceHint === 'notion' ? 'notion' : undefined;

  return {
    ...parsed,
    id: `note_imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: clampString(title, 200, 'Importierte Notiz'),
    tags: sanitizeTagList([...(sourceTag ? [sourceTag] : []), ...parsed.tags, ...inlineTags]),
    versions: [],
  };
}

/**
 * Entpackt ein ZIP-Archiv (Obsidian-Vault, Notion-Export oder Google-Keep-Takeout) rein lokal im Browser.
 */
export function importNotesFromZipArchive(
  zipBytes: Uint8Array,
  defaultFolderId = 'folder-alltag',
  sourceHint: ImportSourceHint = 'auto'
): PortabilityImportResult {
  const warnings: string[] = [];
  const notes: VaultNote[] = [];
  const foldersSet = new Set<string>();
  let detected = sourceHint === 'auto' ? 'ZIP-Archiv' : sourceHint;

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zipBytes);
  } catch {
    return {
      notes: [],
      foldersCreated: [],
      sourceDetected: 'Ungültiges ZIP',
      warnings: ['Das ZIP-Archiv konnte nicht entpackt werden (beschädigt oder kein gültiges ZIP).'],
    };
  }

  const fileNames = Object.keys(entries).filter(
    (name) => !name.endsWith('/') && !name.includes('__MACOSX') && !name.startsWith('.')
  );

  for (const path of fileNames.slice(0, 1500)) {
    const lower = path.toLowerCase();
    const bytes = entries[path];
    if (!bytes || bytes.byteLength === 0) continue;

    // Track top-level folder names for informational summary
    const parts = path.split('/');
    if (parts.length > 1 && parts[0] && parts[0] !== 'attachments') {
      foldersSet.add(parts[0]);
    }

    if (lower.endsWith('.json')) {
      const text = strFromU8(bytes);
      const keepNotes = parseGoogleKeepJsonToNotes(
        text,
        defaultFolderId,
        path.split('/').pop()?.replace(/\.json$/i, '') || 'Keep-Notiz'
      );
      if (keepNotes.length > 0) {
        detected = 'Google Keep (Takeout)';
        notes.push(...keepNotes);
      }
    } else if (lower.endsWith('.csv')) {
      const text = strFromU8(bytes);
      const csvNotes = parseNotionCsvToNotes(text, defaultFolderId);
      if (csvNotes.length > 0) {
        detected = 'Notion (CSV)';
        notes.push(...csvNotes);
      }
    } else if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
      const text = strFromU8(bytes);
      const isNotionFile = /[\s_-][0-9a-f]{32}\.md$/i.test(path);
      if (detected === 'ZIP-Archiv') {
        detected = isNotionFile ? 'Notion (Markdown)' : 'Obsidian / Markdown';
      }
      notes.push(
        parseExternalMarkdownNote(
          text,
          path,
          defaultFolderId,
          isNotionFile ? 'notion' : sourceHint === 'auto' ? 'obsidian' : sourceHint
        )
      );
    }
  }

  if (fileNames.length > 1500) {
    warnings.push(`Archiv enthält ${fileNames.length} Dateien – auf 1.500 begrenzt.`);
  }

  return {
    notes,
    foldersCreated: Array.from(foldersSet),
    sourceDetected: detected,
    warnings,
  };
}

/**
 * Verlustarmer Export des gesamten Tresors als echtes Markdown-ZIP:
 * - Ordnerstruktur (`<Ordnername>/<Titel>.md`)
 * - Vollständiges YAML-Frontmatter & [[Wikilinks]]
 * - Entpackte Anhänge & Skizzen unter `attachments/` (und relative Links im Markdown)
 */
export function exportVaultAsMarkdownZip(notes: VaultNote[], folders: Folder[]): Uint8Array {
  const folderLookup: Record<string, string> = {};
  for (const f of folders) {
    folderLookup[f.id] = sanitizeZipSegment(f.name, 'Alltag');
  }

  const zipFiles: Record<string, Uint8Array> = {};
  const usedPaths = new Set<string>();
  const activeNotes = notes.filter((n) => !n.deleted);

  for (const note of activeNotes) {
    const folderDir = folderLookup[note.folderId] ?? 'Alltag';
    const baseName = sanitizeZipSegment(note.title, 'Notiz');
    let relPath = `${folderDir}/${baseName}.md`;
    let suffix = 2;
    while (usedPaths.has(relPath.toLowerCase())) {
      relPath = `${folderDir}/${baseName} (${suffix}).md`;
      suffix += 1;
    }
    usedPaths.add(relPath.toLowerCase());

    // Extract embedded binary attachments & sketches into attachments/ for clean Obsidian portability
    const portableBlocks: NoteBlock[] = note.blocks.map((block, bIdx) => {
      if (block.type === 'attachment' && block.attachmentDataUrl && isSafeAttachmentDataUrl(block.attachmentDataUrl)) {
        const commaIdx = block.attachmentDataUrl.indexOf(',');
        if (commaIdx !== -1) {
          const b64 = block.attachmentDataUrl.slice(commaIdx + 1);
          const safeAttName = sanitizeZipSegment(
            block.attachmentName ?? `anhang-${bIdx + 1}`,
            `anhang-${bIdx + 1}`
          );
          const attPath = `attachments/${note.id.slice(-6)}_${safeAttName}`;
          try {
            zipFiles[attPath] = base64ToBytes(b64);
            return {
              ...block,
              attachmentDataUrl: `../${attPath}`,
            };
          } catch {
            // Keep inline fallback if base64 fails
          }
        }
      }
      if (block.type === 'sketch' && block.sketchDataUrl?.startsWith('data:image/')) {
        const commaIdx = block.sketchDataUrl.indexOf(',');
        if (commaIdx !== -1) {
          const b64 = block.sketchDataUrl.slice(commaIdx + 1);
          const attPath = `attachments/${note.id.slice(-6)}_sketch_${bIdx + 1}.png`;
          try {
            zipFiles[attPath] = base64ToBytes(b64);
            return {
              ...block,
              sketchDataUrl: `../${attPath}`,
            };
          } catch {
            // Keep inline fallback
          }
        }
      }
      return block;
    });

    const portableNote: VaultNote = { ...note, blocks: portableBlocks };
    const markdown = noteToMarkdown(portableNote, folderDir);
    // Ensure attachments inside blocksToMarkdown are preserved cleanly
    const finalMd = markdown.length > 0 ? markdown : blocksToMarkdown(portableBlocks);
    zipFiles[relPath] = strToU8(finalMd);
  }

  // Add a clean README inside the ZIP
  const summaryLines = [
    '# Aether Vault — Markdown-Export',
    '',
    `Exportiert am: ${new Date().toISOString()}`,
    `Aktive Notizen: ${activeNotes.length}`,
    '',
    'Alle Notizen liegen als offenes Markdown mit YAML-Frontmatter und [[Wikilinks]] vor.',
    'Anhänge und Skizzen befinden sich im Ordner `attachments/`.',
  ];
  zipFiles['README.md'] = strToU8(summaryLines.join('\n'));

  return zipSync(zipFiles, { level: 6 });
}
