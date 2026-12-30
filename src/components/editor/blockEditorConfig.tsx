import React from 'react';
import {
  CheckSquare,
  ChevronRight,
  Code2,
  Columns2,
  Heading1,
  Heading2,
  Heading3,
  Info,
  List,
  ListOrdered,
  Minus,
  Paperclip,
  PenTool,
  Quote,
  Table2,
  Type,
} from 'lucide-react';
import type { BlockType, CardTint, NoteBlock, NotePriority, NoteStatus, ObjectType } from '../../types';

export interface SlashItem {
  type: BlockType;
  label: string;
  hint: string;
  icon: React.ReactNode;
}

export const SLASH_ITEMS: SlashItem[] = [
  { type: 'paragraph', label: 'Absatz', hint: 'Fließtext', icon: <Type className="h-4 w-4" /> },
  { type: 'h1', label: 'Überschrift 1', hint: '# Großer Titel', icon: <Heading1 className="h-4 w-4" /> },
  { type: 'h2', label: 'Überschrift 2', hint: '## Abschnitt', icon: <Heading2 className="h-4 w-4" /> },
  { type: 'h3', label: 'Überschrift 3', hint: '### Unterpunkt', icon: <Heading3 className="h-4 w-4" /> },
  { type: 'todo', label: 'Checkliste', hint: '[] Aufgabe', icon: <CheckSquare className="h-4 w-4" /> },
  { type: 'bullet', label: 'Aufzählung', hint: '- Listenpunkt', icon: <List className="h-4 w-4" /> },
  { type: 'numbered', label: 'Nummerierte Liste', hint: '1. Schritt', icon: <ListOrdered className="h-4 w-4" /> },
  { type: 'callout', label: 'Hinweis-Box (Callout)', hint: 'Info, Idee, Warnung', icon: <Info className="h-4 w-4" /> },
  { type: 'toggle', label: 'Toggle-Bereich', hint: 'Aufklappbarer Inhalt', icon: <ChevronRight className="h-4 w-4" /> },
  { type: 'columns', label: '2-Spalten-Layout', hint: 'Nebeneinander schreiben', icon: <Columns2 className="h-4 w-4" /> },
  { type: 'table', label: 'Mini-Tabelle', hint: 'Zeilen & Spalten inline', icon: <Table2 className="h-4 w-4" /> },
  { type: 'code', label: 'Code-Block', hint: '``` Quellcode', icon: <Code2 className="h-4 w-4" /> },
  { type: 'quote', label: 'Zitat', hint: '> Hervorhebung', icon: <Quote className="h-4 w-4" /> },
  { type: 'sketch', label: 'Skizzen-Block', hint: 'Freihand-Canvas', icon: <PenTool className="h-4 w-4" /> },
  { type: 'attachment', label: 'Bild / Anhang (verschlüsselt)', hint: 'PNG, JPG, PDF lokal im Tresor', icon: <Paperclip className="h-4 w-4" /> },
  { type: 'divider', label: 'Trennlinie', hint: '--- Horizontale Linie', icon: <Minus className="h-4 w-4" /> },
];

export const OBJECT_TYPES: ObjectType[] = ['Notiz', 'Projekt', 'Aufgabe', 'Wissen', 'Meeting', 'Buch'];
export const STATUS_LIST: NoteStatus[] = ['Entwurf', 'Aktiv', 'Wartend', 'Erledigt'];
export const PRIORITY_LIST: NotePriority[] = ['Niedrig', 'Mittel', 'Hoch'];

export const TINT_OPTIONS: { value: CardTint; label: string; dot: string }[] = [
  { value: 'neutral', label: 'Neutral', dot: 'bg-slate-400' },
  { value: 'sky', label: 'Himmel', dot: 'bg-sky-400' },
  { value: 'indigo', label: 'Indigo', dot: 'bg-indigo-400' },
  { value: 'emerald', label: 'Smaragd', dot: 'bg-emerald-400' },
  { value: 'amber', label: 'Bernstein', dot: 'bg-amber-400' },
  { value: 'rose', label: 'Rosé', dot: 'bg-rose-400' },
  { value: 'violet', label: 'Violett', dot: 'bg-violet-400' },
];

export const PAGE_ICON_PRESETS = [
  '📝', '💡', '🎯', '🚀', '📚', '🗓️', '🧠',
  '🛡️', '🌿', '⚡', '🎨', '🔑', '🌙', '📌',
];

export function createEmptyBlock(type: BlockType = 'paragraph'): NoteBlock {
  const id = `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  if (type === 'columns') {
    return { id, type, content: '', leftColumn: 'Linke Spalte…', rightColumn: 'Rechte Spalte…' };
  }
  if (type === 'table') {
    return {
      id,
      type,
      content: '',
      tableData: [
        ['Spalte A', 'Spalte B', 'Status'],
        ['Eintrag 1', 'Beschreibung', 'Aktiv'],
      ],
    };
  }
  if (type === 'callout') {
    return { id, type, content: '', calloutTone: 'info' };
  }
  if (type === 'toggle') {
    return { id, type, content: 'Aufklappbarer Abschnitt', toggleContent: '', toggleOpen: true };
  }
  if (type === 'code') {
    return { id, type, content: '', language: 'typescript' };
  }
  if (type === 'todo') {
    return { id, type, content: '', checked: false };
  }
  if (type === 'attachment') {
    return {
      id,
      type,
      content: '',
      attachmentId: `att_${Date.now().toString(36)}`,
    };
  }
  return { id, type, content: '' };
}
