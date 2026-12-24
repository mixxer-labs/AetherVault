import type { CardTint, NoteBlock, ObjectType, VaultNote } from '../types';

export type NoteSortMode = 'updated' | 'created' | 'title';

export interface NoteMetrics {
  wordCount: number;
  charCount: number;
  readingMinutes: number;
  todoTotal: number;
  todoCompleted: number;
  todoPercent: number;
}

export interface NoteTemplate {
  id: string;
  name: string;
  icon: string;
  description: string;
  objectType: ObjectType;
  tint: CardTint;
  tags: string[];
  createBlocks: () => NoteBlock[];
}

function tplBlockId(prefix: string, idx: number): string {
  return `${prefix}_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`;
}

/**
 * Computes word count, reading time, and checklist progress across all structured blocks.
 */
export function computeNoteMetrics(blocks: NoteBlock[]): NoteMetrics {
  const parts: string[] = [];
  let todoTotal = 0;
  let todoCompleted = 0;

  for (const b of blocks) {
    if (b.content) parts.push(b.content);
    if (b.toggleContent) parts.push(b.toggleContent);
    if (b.leftColumn) parts.push(b.leftColumn);
    if (b.rightColumn) parts.push(b.rightColumn);
    if (b.tableData) {
      for (const row of b.tableData) {
        for (const cell of row) {
          if (cell) parts.push(cell);
        }
      }
    }
    if (b.type === 'todo') {
      todoTotal += 1;
      if (b.checked) todoCompleted += 1;
    }
  }

  const joined = parts.join(' ').trim();
  const wordCount = joined ? joined.split(/\s+/).filter(Boolean).length : 0;
  const charCount = joined.length;
  const readingMinutes = wordCount === 0 ? 0 : Math.max(1, Math.ceil(wordCount / 210));
  const todoPercent = todoTotal === 0 ? 0 : Math.round((todoCompleted / todoTotal) * 100);

  return {
    wordCount,
    charCount,
    readingMinutes,
    todoTotal,
    todoCompleted,
    todoPercent,
  };
}

/**
 * Sorts notes while keeping pinned notes cleanly anchored at the top.
 */
export function sortNotes(notes: VaultNote[], sortMode: NoteSortMode): VaultNote[] {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (sortMode === 'title') {
      return a.title.localeCompare(b.title, 'de', { sensitivity: 'base' });
    }
    if (sortMode === 'created') {
      return b.createdAt - a.createdAt;
    }
    return b.updatedAt - a.updatedAt;
  });
}

/**
 * Curated German everyday note templates (consumer-first, zero clutter).
 */
export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'tpl-meeting',
    name: 'Meeting-Notiz',
    icon: '🗓️',
    description: 'Teilnehmer, Entscheidungen & nächste Schritte',
    objectType: 'Meeting',
    tint: 'sky',
    tags: ['meeting'],
    createBlocks: () => [
      {
        id: tplBlockId('mt', 1),
        type: 'callout',
        calloutTone: 'info',
        content: 'Datum, Teilnehmer und Ziel des Gesprächs kurz festhalten.',
      },
      { id: tplBlockId('mt', 2), type: 'h2', content: 'Gesprächspunkte' },
      { id: tplBlockId('mt', 3), type: 'bullet', content: '' },
      { id: tplBlockId('mt', 4), type: 'h2', content: 'Entscheidungen & Nächste Schritte' },
      { id: tplBlockId('mt', 5), type: 'todo', checked: false, content: 'Verantwortliche & Termin festlegen' },
      { id: tplBlockId('mt', 6), type: 'todo', checked: false, content: 'Zusammenfassung teilen' },
    ],
  },
  {
    id: 'tpl-week',
    name: 'Wochenplan',
    icon: '🎯',
    description: 'Top-3 Prioritäten, Termine & Fokus-Checkliste',
    objectType: 'Aufgabe',
    tint: 'emerald',
    tags: ['woche', 'planung'],
    createBlocks: () => [
      { id: tplBlockId('wk', 1), type: 'h2', content: 'Top-3 Ziele diese Woche' },
      { id: tplBlockId('wk', 2), type: 'todo', checked: false, content: 'Wichtigstes Ergebnis #1' },
      { id: tplBlockId('wk', 3), type: 'todo', checked: false, content: 'Wichtigstes Ergebnis #2' },
      { id: tplBlockId('wk', 4), type: 'todo', checked: false, content: 'Wichtigstes Ergebnis #3' },
      { id: tplBlockId('wk', 5), type: 'h2', content: 'Fokus vs. Parkplatz' },
      {
        id: tplBlockId('wk', 6),
        type: 'columns',
        content: '',
        leftColumn: 'Muss diese Woche passieren:\n- ',
        rightColumn: 'Kann warten:\n- ',
      },
    ],
  },
  {
    id: 'tpl-project',
    name: 'Projekt-Brief',
    icon: '🚀',
    description: 'Ziel, Meilensteine und offene Risiken',
    objectType: 'Projekt',
    tint: 'indigo',
    tags: ['projekt'],
    createBlocks: () => [
      { id: tplBlockId('pr', 1), type: 'h2', content: 'Warum & Zielbild' },
      {
        id: tplBlockId('pr', 2),
        type: 'paragraph',
        content: 'Welches konkrete Problem löst dieses Projekt und woran erkennen wir Erfolg?',
      },
      { id: tplBlockId('pr', 3), type: 'h2', content: 'Meilensteine' },
      {
        id: tplBlockId('pr', 4),
        type: 'table',
        content: '',
        tableData: [
          ['Meilenstein', 'Zieltermin', 'Status'],
          ['Konzept & Scope', 'Diese Woche', 'Aktiv'],
          ['Erster Prototyp', 'Nächste Woche', 'Offen'],
        ],
      },
      { id: tplBlockId('pr', 5), type: 'h2', content: 'Nächste Aufgaben' },
      { id: tplBlockId('pr', 6), type: 'todo', checked: false, content: 'Kickoff-Checkliste abschließen' },
    ],
  },
  {
    id: 'tpl-book',
    name: 'Buchnotizen',
    icon: '📚',
    description: 'Kernaussagen, Zitate & persönliche Erkenntnisse',
    objectType: 'Buch',
    tint: 'amber',
    tags: ['lesen', 'wissen'],
    createBlocks: () => [
      { id: tplBlockId('bk', 1), type: 'h2', content: 'Kernaussage in 3 Sätzen' },
      { id: tplBlockId('bk', 2), type: 'paragraph', content: '' },
      { id: tplBlockId('bk', 3), type: 'h2', content: 'Lieblingszitat' },
      { id: tplBlockId('bk', 4), type: 'quote', content: '„Hier ein prägnantes Zitat festhalten…“' },
      { id: tplBlockId('bk', 5), type: 'h2', content: 'Was ich konkret umsetze' },
      { id: tplBlockId('bk', 6), type: 'todo', checked: false, content: 'Erste Idee im Alltag ausprobieren' },
    ],
  },
  {
    id: 'tpl-reflection',
    name: 'Abend-Reflexion',
    icon: '🌙',
    description: 'Ruhiger Tagesrückblick in 2 Minuten',
    objectType: 'Notiz',
    tint: 'violet',
    tags: ['journal', 'reflexion'],
    createBlocks: () => [
      { id: tplBlockId('rf', 1), type: 'h2', content: 'Was lief heute richtig gut?' },
      { id: tplBlockId('rf', 2), type: 'bullet', content: '' },
      { id: tplBlockId('rf', 3), type: 'h2', content: 'Wofür bin ich dankbar?' },
      { id: tplBlockId('rf', 4), type: 'paragraph', content: '' },
      { id: tplBlockId('rf', 5), type: 'h2', content: 'Ein klarer Fokus für morgen' },
      { id: tplBlockId('rf', 6), type: 'todo', checked: false, content: '' },
    ],
  },
];
