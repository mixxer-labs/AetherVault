import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  Bold,
  BookOpen,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Code,
  Code2,
  Columns2,
  Copy,
  CopyPlus,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Info,
  Italic,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  ListTree,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  PenLine,
  PenTool,
  Pin,
  Plus,
  Printer,
  Quote,
  Redo2,
  ShieldAlert,
  SlidersHorizontal,
  SmilePlus,
  Strikethrough,
  Table2,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import type {
  BlockType,
  CalloutTone,
  CardTint,
  NoteBlock,
  NotePriority,
  NoteStatus,
  ObjectType,
  VaultNote,
} from '../types';
import { useVault } from '../context/VaultContext';
import {
  extractPlainTextFromBlocks,
  extractWikilinksFromBlocks,
  noteToMarkdown,
} from '../services/markdownCodec';
import { computeNoteMetrics } from '../utils/noteStats';
import { findRelatedNotes, suggestSmartTags } from '../utils/knowledgePulse';
import { SPRING_BOUNCY, SPRING_FLUID, SPRING_SNAPPY } from '../utils/motion';
import {
  canRedo,
  canUndo,
  createHistoryStack,
  pushHistory,
  redoHistory,
  toggleInlineDelimiter,
  undoHistory,
  type HistoryStack,
} from '../utils/undoStack';
import { isSafeSketchDataUrl } from '../services/vaultValidator';
import { renderFormattedInline } from '../utils/inlineFormat';
import { formatRelativeTimeDe, getTintVisualTokens } from '../utils/consumerFormat';
import { GlassSurface } from './GlassSurface';

interface SlashItem {
  type: BlockType;
  label: string;
  hint: string;
  icon: React.ReactNode;
}

const SLASH_ITEMS: SlashItem[] = [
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
  { type: 'divider', label: 'Trennlinie', hint: '--- Horizontale Linie', icon: <Minus className="h-4 w-4" /> },
];

const OBJECT_TYPES: ObjectType[] = ['Notiz', 'Projekt', 'Aufgabe', 'Wissen', 'Meeting', 'Buch'];
const STATUS_LIST: NoteStatus[] = ['Entwurf', 'Aktiv', 'Wartend', 'Erledigt'];
const PRIORITY_LIST: NotePriority[] = ['Niedrig', 'Mittel', 'Hoch'];
const TINT_OPTIONS: { value: CardTint; label: string; dot: string }[] = [
  { value: 'neutral', label: 'Neutral', dot: 'bg-slate-400' },
  { value: 'sky', label: 'Himmel', dot: 'bg-sky-400' },
  { value: 'indigo', label: 'Indigo', dot: 'bg-indigo-400' },
  { value: 'emerald', label: 'Smaragd', dot: 'bg-emerald-400' },
  { value: 'amber', label: 'Bernstein', dot: 'bg-amber-400' },
  { value: 'rose', label: 'Rosé', dot: 'bg-rose-400' },
  { value: 'violet', label: 'Violett', dot: 'bg-violet-400' },
];

const PAGE_ICON_PRESETS = [
  '📝', '💡', '🎯', '🚀', '📚', '🗓️', '🧠',
  '🛡️', '🌿', '⚡', '🎨', '🔑', '🌙', '📌',
];

function createEmptyBlock(type: BlockType = 'paragraph'): NoteBlock {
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
  return { id, type, content: '' };
}

/** Auto-sizing textarea that always fits wrapped lines cleanly on Desktop and Mobile */
function AutoTextarea({
  inputRef,
  className = '',
  value,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  inputRef?: (el: HTMLTextAreaElement | null) => void;
}) {
  const localRef = useRef<HTMLTextAreaElement | null>(null);

  const syncHeight = () => {
    const el = localRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  useLayoutEffect(() => {
    syncHeight();
  }, [value]);

  useEffect(() => {
    const handleResize = () => syncHeight();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <textarea
      {...props}
      rows={1}
      value={value}
      ref={(el) => {
        localRef.current = el;
        inputRef?.(el);
      }}
      className={`overflow-hidden resize-none ${className}`}
    />
  );
}

/** Eingebetteter HTML5-Skizzenblock */
function SketchCanvasBlock({
  dataUrl,
  onSave,
}: {
  dataUrl?: string;
  onSave: (url: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [color, setColor] = useState('#38BDF8');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [eraser, setEraser] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (dataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = dataUrl;
    }
  }, []);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (eraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = strokeWidth * 4;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = color;
      ctx.lineWidth = strokeWidth;
    }
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      onSave(canvas.toDataURL('image/png'));
    }
  };

  const clearSketch = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    onSave('');
  };

  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-slate-900/50 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          {['#38BDF8', '#A78BFA', '#34D399', '#FBBF24', '#FB7185', '#F8FAFC', '#0F172A'].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Stiftfarbe ${c}`}
              onClick={() => {
                setColor(c);
                setEraser(false);
              }}
              className={`h-5 w-5 rounded-full border transition-transform ${
                !eraser && color === c ? 'scale-115 ring-2 ring-sky-400 border-white' : 'border-slate-400/40'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          <span className="mx-1 text-slate-400">|</span>
          {[2, 4, 7].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setStrokeWidth(w)}
              className={`px-2 py-0.5 rounded-md ${
                strokeWidth === w
                  ? 'bg-sky-500/20 text-sky-600 dark:text-sky-300 font-medium'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {w}px
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEraser((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors ${
              eraser
                ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" />
            Radierer
          </button>
          <button
            type="button"
            onClick={clearSketch}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Leeren
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        width={760}
        height={240}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerLeave={handleUp}
        data-testid="sketch-canvas"
        className="w-full h-48 rounded-lg bg-white/80 dark:bg-slate-950/75 border border-slate-200/70 dark:border-white/10 cursor-crosshair touch-none"
      />
    </div>
  );
}

interface BlockEditorProps {
  note: VaultNote;
  compactHeader?: boolean;
  seamless?: boolean;
}

export function BlockEditor({
  note,
  compactHeader = false,
  seamless = false,
}: BlockEditorProps) {
  const {
    folders,
    notes,
    updateNote,
    deleteNote,
    duplicateNote,
    createManualSnapshot,
    setVersionDrawerNoteId,
    openNoteInEditor,
    findOrCreateNoteByTitle,
    focusMode,
    setFocusMode,
    preferences,
    pushToast,
  } = useVault();

  const [readMode, setReadMode] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [backlinksOpen, setBacklinksOpen] = useState(false);
  const [insertMenuOpen, setInsertMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [selectionFmt, setSelectionFmt] = useState<{
    blockId: string;
    start: number;
    end: number;
  } | null>(null);
  const [newTagInput, setNewTagInput] = useState('');
  const [blockHistory, setBlockHistory] = useState<HistoryStack<NoteBlock[]>>(() =>
    createHistoryStack(note.blocks)
  );
  const lastHistoryPushRef = useRef<number>(0);

  const metrics = useMemo(() => computeNoteMetrics(note.blocks), [note.blocks]);
  const folderName = folders.find((f) => f.id === note.folderId)?.name ?? 'Alltag';

  const handleTextSelect = (
    blockId: string,
    e: React.SyntheticEvent<HTMLTextAreaElement>
  ) => {
    const target = e.currentTarget;
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? 0;
    if (end > start) {
      setSelectionFmt({ blockId, start, end });
    } else {
      setSelectionFmt((prev) => (prev?.blockId === blockId ? null : prev));
    }
  };

  const applyInlineFormat = (
    prefix: string,
    suffix: string,
    explicitRange?: { blockId: string; start: number; end: number }
  ) => {
    const targetRange = explicitRange ?? selectionFmt;
    if (!targetRange) return;
    const targetBlock = note.blocks.find((b) => b.id === targetRange.blockId);
    if (!targetBlock) return;
    const result = toggleInlineDelimiter(
      targetBlock.content,
      targetRange.start,
      targetRange.end,
      prefix,
      suffix
    );
    if (!result) return;

    const nextBlocks = note.blocks.map((b) =>
      b.id === targetBlock.id ? { ...b, content: result.content } : b
    );
    setBlockHistory((prev) => pushHistory(prev, nextBlocks));
    updateNote(note.id, { blocks: nextBlocks });

    const el = inputRefs.current[targetBlock.id];
    setSelectionFmt(null);
    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(result.selectionStart, result.selectionEnd);
      }
    });
  };

  const handleCopyMarkdown = () => {
    const md = noteToMarkdown(note, folderName);
    navigator.clipboard?.writeText(md).catch(() => {});
    pushToast('Als Markdown kopiert', note.title, 'success');
    setMoreMenuOpen(false);
  };

  const handleCopyPlainText = () => {
    const plain = `${note.title}\n\n${extractPlainTextFromBlocks(note.blocks)}`;
    navigator.clipboard?.writeText(plain).catch(() => {});
    pushToast('Als reinen Text kopiert', note.title, 'success');
    setMoreMenuOpen(false);
  };

  const handlePrintNote = () => {
    setMoreMenuOpen(false);
    setReadMode(true);
    requestAnimationFrame(() => {
      window.print();
    });
  };

  const handleDownloadMarkdown = () => {
    const md = noteToMarkdown(note, folderName);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = note.title.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '-').replace(/^-|-$/g, '') || 'notiz';
    a.href = url;
    a.download = `${safeName}.md`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Markdown heruntergeladen', `${safeName}.md`, 'success');
    setMoreMenuOpen(false);
  };

  // Slash command menu state
  const [slashState, setSlashState] = useState<{
    blockId: string;
    query: string;
    selectedIdx: number;
  } | null>(null);

  // Wikilink autocomplete state
  const [wikiState, setWikiState] = useState<{
    blockId: string;
    query: string;
    selectedIdx: number;
  } | null>(null);

  const inputRefs = useRef<Record<string, HTMLTextAreaElement | HTMLInputElement | null>>({});

  useEffect(() => {
    setActiveBlockId(null);
    setIconPickerOpen(false);
    setSelectionFmt(null);
    setSlashState(null);
    setWikiState(null);
    setBlockHistory(createHistoryStack(note.blocks));
    lastHistoryPushRef.current = 0;
  }, [note.id]);

  const setBlocks = (
    updater: (blocks: NoteBlock[]) => NoteBlock[],
    options?: { coalesceTyping?: boolean }
  ) => {
    const next = updater(note.blocks);
    const now = Date.now();
    setBlockHistory((prev) => {
      if (options?.coalesceTyping && now - lastHistoryPushRef.current < 900 && prev.past.length > 0) {
        return { ...prev, present: next, future: [] };
      }
      lastHistoryPushRef.current = now;
      return pushHistory(prev, next);
    });
    updateNote(note.id, { blocks: next });
  };

  const handleUndo = () => {
    if (!canUndo(blockHistory)) return;
    const nextStack = undoHistory(blockHistory);
    setBlockHistory(nextStack);
    updateNote(note.id, { blocks: nextStack.present });
  };

  const handleRedo = () => {
    if (!canRedo(blockHistory)) return;
    const nextStack = redoHistory(blockHistory);
    setBlockHistory(nextStack);
    updateNote(note.id, { blocks: nextStack.present });
  };

  // Note-scoped Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z undo/redo shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.key.toLowerCase() !== 'z') return;
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLInputElement && target.type === 'text');
      // Only intercept when we have structural history and user isn't inside an unrelated modal input
      if (target?.closest('[role="dialog"]')) return;
      if (e.shiftKey) {
        if (canRedo(blockHistory)) {
          e.preventDefault();
          handleRedo();
        }
      } else if (!isTextInput || canUndo(blockHistory)) {
        if (canUndo(blockHistory)) {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blockHistory, note.id]);

  const focusBlock = (id: string) => {
    setActiveBlockId(id);
    requestAnimationFrame(() => {
      const el = inputRefs.current[id];
      if (el) {
        el.focus();
      }
    });
  };

  const updateBlock = (
    id: string,
    patch: Partial<NoteBlock>,
    options?: { coalesceTyping?: boolean }
  ) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)), options);
  };

  const duplicateBlock = (id: string) => {
    const source = note.blocks.find((b) => b.id === id);
    if (!source) return;
    const copy: NoteBlock = {
      ...source,
      id: `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      tableData: source.tableData ? source.tableData.map((r) => [...r]) : undefined,
    };
    setBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === id);
      if (idx === -1) return [...prev, copy];
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    focusBlock(copy.id);
  };

  const insertBlockAfter = (afterId: string | null, type: BlockType = 'paragraph') => {
    const fresh = createEmptyBlock(type);
    setBlocks((prev) => {
      if (!afterId) return [...prev, fresh];
      const idx = prev.findIndex((b) => b.id === afterId);
      if (idx === -1) return [...prev, fresh];
      const copy = [...prev];
      copy.splice(idx + 1, 0, fresh);
      return copy;
    });
    focusBlock(fresh.id);
    return fresh;
  };

  const removeBlock = (id: string) => {
    if (note.blocks.length <= 1) {
      updateBlock(id, { type: 'paragraph', content: '' });
      return;
    }
    const idx = note.blocks.findIndex((b) => b.id === id);
    const prevBlock = note.blocks[Math.max(0, idx - 1)];
    setBlocks((prev) => prev.filter((b) => b.id !== id));
    if (prevBlock && prevBlock.id !== id) {
      focusBlock(prevBlock.id);
    }
  };

  const moveBlock = (id: string, dir: -1 | 1) => {
    setBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === id);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const filteredSlashItems = useMemo(() => {
    if (!slashState) return [];
    const q = slashState.query.toLowerCase();
    return SLASH_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q)
    );
  }, [slashState]);

  const filteredWikiNotes = useMemo(() => {
    if (!wikiState) return [];
    const q = wikiState.query.toLowerCase();
    return notes
      .filter((n) => !n.deleted && n.id !== note.id && n.title.toLowerCase().includes(q))
      .slice(0, 6);
  }, [wikiState, notes, note.id]);

  const applySlashCommand = (blockId: string, type: BlockType) => {
    const template = createEmptyBlock(type);
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId
          ? {
              ...template,
              id: b.id,
              content:
                type === 'toggle'
                  ? 'Aufklappbarer Abschnitt'
                  : b.content.replace(/^\/[^\s]*\s?/, ''),
            }
          : b
      )
    );
    setSlashState(null);
    focusBlock(blockId);
  };

  const applyWikilink = (blockId: string, title: string) => {
    const targetNote = findOrCreateNoteByTitle(title);
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== blockId) return b;
        const replaced = b.content.replace(/\[\[[^[\]]*$/, `[[${targetNote.title}]] `);
        return { ...b, content: replaced };
      })
    );
    setWikiState(null);
    focusBlock(blockId);
  };

  const handleTextChange = (block: NoteBlock, value: string) => {
    // Live Markdown shortcuts
    if (block.type === 'paragraph') {
      if (value.startsWith('# ')) {
        updateBlock(block.id, { type: 'h1', content: value.slice(2) });
        return;
      }
      if (value.startsWith('## ')) {
        updateBlock(block.id, { type: 'h2', content: value.slice(3) });
        return;
      }
      if (value.startsWith('### ')) {
        updateBlock(block.id, { type: 'h3', content: value.slice(4) });
        return;
      }
      if (value.startsWith('- ')) {
        updateBlock(block.id, { type: 'bullet', content: value.slice(2) });
        return;
      }
      if (value.startsWith('1. ')) {
        updateBlock(block.id, { type: 'numbered', content: value.slice(3) });
        return;
      }
      if (value.startsWith('[] ') || value.startsWith('[ ] ')) {
        updateBlock(block.id, {
          type: 'todo',
          checked: false,
          content: value.replace(/^\[ ?\] /, ''),
        });
        return;
      }
      if (value.startsWith('> ')) {
        updateBlock(block.id, { type: 'quote', content: value.slice(2) });
        return;
      }
      if (value.trim() === '---') {
        updateBlock(block.id, { type: 'divider', content: '' });
        insertBlockAfter(block.id, 'paragraph');
        return;
      }
      if (value.startsWith('```')) {
        updateBlock(block.id, { type: 'code', language: 'typescript', content: '' });
        return;
      }
    }

    updateBlock(block.id, { content: value }, { coalesceTyping: true });

    // Trigger `/` Slash menu
    if (value.startsWith('/')) {
      setSlashState({ blockId: block.id, query: value.slice(1), selectedIdx: 0 });
    } else if (slashState?.blockId === block.id) {
      setSlashState(null);
    }

    // Trigger `[[` Wikilink menu
    const wikiMatch = value.match(/\[\[([^[\]]*)$/);
    if (wikiMatch) {
      setWikiState({ blockId: block.id, query: wikiMatch[1], selectedIdx: 0 });
    } else if (wikiState?.blockId === block.id) {
      setWikiState(null);
    }
  };

  const handleBlockKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>,
    block: NoteBlock,
    index: number
  ) => {
    // Slash menu navigation
    if (slashState && slashState.blockId === block.id && filteredSlashItems.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashState((s) =>
          s ? { ...s, selectedIdx: (s.selectedIdx + 1) % filteredSlashItems.length } : null
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashState((s) =>
          s
            ? {
                ...s,
                selectedIdx:
                  (s.selectedIdx - 1 + filteredSlashItems.length) % filteredSlashItems.length,
              }
            : null
        );
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        applySlashCommand(block.id, filteredSlashItems[slashState.selectedIdx].type);
        return;
      }
      if (e.key === 'Escape') {
        setSlashState(null);
        return;
      }
    }

    // Wikilink menu navigation
    if (wikiState && wikiState.blockId === block.id) {
      if (e.key === 'ArrowDown' && filteredWikiNotes.length > 0) {
        e.preventDefault();
        setWikiState((s) =>
          s ? { ...s, selectedIdx: (s.selectedIdx + 1) % filteredWikiNotes.length } : null
        );
        return;
      }
      if (e.key === 'ArrowUp' && filteredWikiNotes.length > 0) {
        e.preventDefault();
        setWikiState((s) =>
          s
            ? {
                ...s,
                selectedIdx:
                  (s.selectedIdx - 1 + filteredWikiNotes.length) % filteredWikiNotes.length,
              }
            : null
        );
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (filteredWikiNotes[wikiState.selectedIdx]) {
          applyWikilink(block.id, filteredWikiNotes[wikiState.selectedIdx].title);
        } else if (wikiState.query.trim()) {
          applyWikilink(block.id, wikiState.query.trim());
        }
        return;
      }
      if (e.key === 'Escape') {
        setWikiState(null);
        return;
      }
    }

    // Native Cmd/Ctrl + B / I / E inline formatting shortcuts
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && block.type !== 'code') {
      const lower = e.key.toLowerCase();
      const start = e.currentTarget.selectionStart ?? 0;
      const end = e.currentTarget.selectionEnd ?? 0;
      if (end > start && (lower === 'b' || lower === 'i' || lower === 'e')) {
        e.preventDefault();
        const delim = lower === 'b' ? '**' : lower === 'i' ? '*' : '`';
        applyInlineFormat(delim, delim, { blockId: block.id, start, end });
        return;
      }
    }

    // Standard Enter -> create next block (keep todo/bullet/numbered continuation)
    if (e.key === 'Enter' && !e.shiftKey && block.type !== 'code') {
      e.preventDefault();
      const nextType: BlockType =
        block.type === 'todo' || block.type === 'bullet' || block.type === 'numbered'
          ? block.content.trim()
            ? block.type
            : 'paragraph'
          : 'paragraph';
      if (
        !block.content.trim() &&
        (block.type === 'todo' || block.type === 'bullet' || block.type === 'numbered')
      ) {
        updateBlock(block.id, { type: 'paragraph' });
      } else {
        insertBlockAfter(block.id, nextType);
      }
      return;
    }

    // Backspace on empty block removes it cleanly
    if (e.key === 'Backspace' && block.content === '' && note.blocks.length > 1) {
      e.preventDefault();
      removeBlock(block.id);
      return;
    }

    // ArrowUp / ArrowDown across blocks
    if (e.key === 'ArrowUp' && index > 0 && e.currentTarget.selectionStart === 0) {
      e.preventDefault();
      focusBlock(note.blocks[index - 1].id);
    } else if (
      e.key === 'ArrowDown' &&
      index < note.blocks.length - 1 &&
      e.currentTarget.selectionEnd === block.content.length
    ) {
      e.preventDefault();
      focusBlock(note.blocks[index + 1].id);
    }
  };

  // Document Outline headings
  const headings = useMemo(
    () => note.blocks.filter((b) => b.type === 'h1' || b.type === 'h2' || b.type === 'h3'),
    [note.blocks]
  );

  // Outgoing links, Backlinks & Unlinked Mentions
  const outgoingLinks = useMemo(() => extractWikilinksFromBlocks(note.blocks), [note.blocks]);

  const backlinks = useMemo(() => {
    const titleLower = note.title.toLowerCase();
    return notes.filter(
      (other) =>
        !other.deleted &&
        other.id !== note.id &&
        extractWikilinksFromBlocks(other.blocks).some((l) => l.toLowerCase() === titleLower)
    );
  }, [notes, note.id, note.title]);

  const unlinkedMentions = useMemo(() => {
    if (note.title.trim().length < 4) return [];
    const titleLower = note.title.toLowerCase();
    const backlinkIds = new Set(backlinks.map((b) => b.id));
    return notes.filter((other) => {
      if (other.deleted || other.id === note.id || backlinkIds.has(other.id)) return false;
      const plain = extractPlainTextFromBlocks(other.blocks).toLowerCase();
      return plain.includes(titleLower);
    });
  }, [notes, note.id, note.title, backlinks]);

  const relatedMatches = useMemo(() => findRelatedNotes(note, notes, 3), [note, notes]);
  const smartTagSuggestions = useMemo(() => suggestSmartTags(note, notes, 3), [note, notes]);

  const appendWikilinkToNote = (targetTitle: string) => {
    updateNote(note.id, {
      blocks: [
        ...note.blocks,
        {
          id: `rel_${Date.now().toString(36)}`,
          type: 'paragraph',
          content: `Siehe auch: [[${targetTitle}]]`,
        },
      ],
    });
    pushToast('Verknüpft', `[[${targetTitle}]] wurde ergänzt.`, 'success');
  };

  const addTag = () => {
    const clean = newTagInput.trim().replace(/^#/, '').toLowerCase();
    if (!clean) return;
    if (!note.tags.includes(clean)) {
      updateNote(note.id, { tags: [...note.tags, clean] });
    }
    setNewTagInput('');
  };

  // Numbered list index computation
  let numberedCounter = 0;

  const tintTokens = getTintVisualTokens(note.tint);

  return (
    <div className={`flex h-full min-h-0 flex-1 ${seamless ? '' : 'gap-4'}`}>
      {/* Main Distraction-Free Paper Writing Surface */}
      <div
        data-print-paper="true"
        className={`relative flex min-w-0 flex-1 flex-col bg-[var(--aether-editor-bg)] overflow-hidden ${
          seamless
            ? ''
            : 'rounded-2xl border border-[var(--aether-border)] shadow-xs'
        }`}
      >
        {/* Whisper-subtle Tint Strip for Colored Notes */}
        {note.tint !== 'neutral' && (
          <div className={`h-[2.5px] w-full shrink-0 ${tintTokens.topStrip}`} aria-hidden="true" />
        )}

        {/* Calm, Uncluttered Top Editor Bar */}
        <div
          data-no-print="true"
          className="flex items-center justify-between gap-2 border-b border-[var(--aether-hairline)] px-4 sm:px-6 py-2.5 text-xs"
        >
          <div className="flex min-w-0 items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
            <span className="truncate font-medium">
              {folders.find((f) => f.id === note.folderId)?.name ?? 'Alltag'}
            </span>
            {!compactHeader && (
              <>
                <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600">/</span>
                <span className="truncate text-zinc-700 dark:text-zinc-200">{note.objectType}</span>
              </>
            )}
            {note.aiBlinded && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex shrink-0 items-center gap-1 text-rose-500 dark:text-rose-400 font-medium">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Privat
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Undo / Redo (only shown when active history exists) */}
            {(canUndo(blockHistory) || canRedo(blockHistory)) && !readMode && !compactHeader && (
              <div className="mr-0.5 flex items-center gap-0.5 border-r border-[var(--aether-border)] pr-1.5">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!canUndo(blockHistory)}
                  aria-label="Rückgängig (Cmd/Ctrl + Z)"
                  title="Rückgängig (⌘Z)"
                  className="rounded-lg p-1.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={!canRedo(blockHistory)}
                  aria-label="Wiederholen (Cmd/Ctrl + Shift + Z)"
                  title="Wiederholen (⌘⇧Z)"
                  className="rounded-lg p-1.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Intuitive Segmented Schreiben / Lesen Toggle */}
            <button
              type="button"
              data-testid="toggle-read-mode"
              onClick={() => {
                setReadMode((v) => !v);
                setSelectionFmt(null);
                setSlashState(null);
                setWikiState(null);
              }}
              aria-pressed={readMode}
              aria-label={readMode ? 'In Schreibmodus wechseln' : 'In Lesemodus wechseln'}
              title={readMode ? 'Schreibmodus aktivieren' : 'Lesemodus aktivieren'}
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                readMode
                  ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                  : 'border border-[var(--aether-border)] bg-[var(--aether-surface)] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {readMode ? <PenLine className="h-3.5 w-3.5" /> : <BookOpen className="h-3.5 w-3.5" />}
              <span>{readMode ? 'Schreiben' : 'Lesen'}</span>
            </button>

            <motion.button
              whileTap={{ scale: 0.94 }}
              transition={SPRING_SNAPPY}
              type="button"
              onClick={() => updateNote(note.id, { pinned: !note.pinned })}
              aria-label={note.pinned ? 'Notiz lösen' : 'Notiz anpinnen'}
              title={note.pinned ? 'Angepinnt (lösen)' : 'Notiz anpinnen'}
              className={`inline-flex items-center justify-center rounded-xl p-1.5 transition-colors ${
                note.pinned
                  ? 'bg-amber-500/12 text-amber-500'
                  : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.94 }}
              transition={SPRING_SNAPPY}
              type="button"
              onClick={() => setPropsOpen((v) => !v)}
              aria-expanded={propsOpen}
              aria-label="Eigenschaften umschalten"
              title="Eigenschaften & Details"
              className={`inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 transition-colors ${
                propsOpen
                  ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)] font-medium'
                  : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {!compactHeader && <span className="hidden lg:inline">Details</span>}
            </motion.button>

            {!compactHeader && (
              <>
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_SNAPPY}
                  type="button"
                  onClick={() => setVersionDrawerNoteId(note.id)}
                  aria-label="Zeitmaschine öffnen"
                  title="Verlauf & Versionen"
                  className="hidden xl:inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  <Clock className="h-3.5 w-3.5" />
                  {note.versions.length > 0 && (
                    <span className="tabular-nums text-[11px]">{note.versions.length}</span>
                  )}
                </motion.button>

                <motion.button
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_SNAPPY}
                  type="button"
                  onClick={() => setOutlineOpen((v) => !v)}
                  aria-label="Dokument-Gliederung umschalten"
                  title="Gliederung"
                  className={`hidden xl:inline-flex items-center justify-center rounded-xl p-1.5 transition-colors ${
                    outlineOpen
                      ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <ListTree className="h-3.5 w-3.5" />
                </motion.button>

                <motion.button
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_SNAPPY}
                  type="button"
                  onClick={() => setFocusMode(!focusMode)}
                  aria-label={focusMode ? 'Fokus-Modus beenden' : 'Fokus-Modus aktivieren'}
                  title="Fokus-Modus (Cmd/Ctrl + .)"
                  className={`inline-flex items-center justify-center rounded-xl p-1.5 transition-colors ${
                    focusMode
                      ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {focusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </motion.button>
              </>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-label="Weitere Notiz-Aktionen"
                aria-expanded={moreMenuOpen}
                className="rounded-xl p-1.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              <AnimatePresence>
                {moreMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setMoreMenuOpen(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={SPRING_SNAPPY}
                      className="absolute right-0 top-9 z-40 w-56"
                    >
                      <GlassSurface strong className="rounded-2xl p-1.5 shadow-2xl text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setVersionDrawerNoteId(note.id);
                            setMoreMenuOpen(false);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07]"
                        >
                          <span className="flex items-center gap-2">
                            <Clock className="h-3.5 w-3.5 text-zinc-400" />
                            Verlauf &amp; Versionen
                          </span>
                          {note.versions.length > 0 && (
                            <span className="text-[11px] text-zinc-400 tabular-nums">
                              {note.versions.length}
                            </span>
                          )}
                        </button>
                        {!compactHeader && (
                          <button
                            type="button"
                            onClick={() => {
                              setOutlineOpen((v) => !v);
                              setMoreMenuOpen(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07]"
                          >
                            <ListTree className="h-3.5 w-3.5 text-zinc-400" />
                            {outlineOpen ? 'Gliederung ausblenden' : 'Gliederung anzeigen'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            duplicateNote(note.id);
                            setMoreMenuOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07]"
                        >
                          <CopyPlus className="h-3.5 w-3.5 text-zinc-400" />
                          Notiz duplizieren
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            createManualSnapshot(note.id, 'Manueller Snapshot');
                            setMoreMenuOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-zinc-400" />
                          Stand sichern (Snapshot)
                        </button>
                        <div className="my-1 border-t border-[var(--aether-hairline)]" />
                        <button
                          type="button"
                          onClick={handleCopyMarkdown}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07]"
                        >
                          <Copy className="h-3.5 w-3.5 text-zinc-400" />
                          Als Markdown kopieren
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyPlainText}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07]"
                        >
                          <FileText className="h-3.5 w-3.5 text-zinc-400" />
                          Als Text kopieren
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadMarkdown}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07]"
                        >
                          <Download className="h-3.5 w-3.5 text-zinc-400" />
                          Als .md exportieren
                        </button>
                        <button
                          type="button"
                          onClick={handlePrintNote}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07]"
                        >
                          <Printer className="h-3.5 w-3.5 text-zinc-400" />
                          Drucken / als PDF
                        </button>
                        <div className="my-1 border-t border-[var(--aether-hairline)]" />
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            deleteNote(note.id);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          In den Papierkorb
                        </button>
                      </GlassSurface>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Scrollable Digital Paper Document Body */}
        <div
          className={`flex-1 overflow-y-auto ${
            compactHeader ? 'px-5 py-6 pb-24' : 'px-8 py-9 sm:px-12 md:px-16'
          }`}
        >
          <div
            className="mx-auto w-full transition-[max-width] duration-200"
            style={{ maxWidth: 'var(--aether-editor-max-width)' }}
          >
            {/* Notion-style Title Row with Optional Page Icon (auto-wrapping on Mobile) */}
            <div className="relative flex items-start gap-2.5">
              {note.icon && (
                <button
                  type="button"
                  onClick={() => setIconPickerOpen((v) => !v)}
                  aria-label="Seitensymbol ändern"
                  title="Symbol ändern"
                  className="mt-0.5 shrink-0 rounded-xl p-1 text-2xl sm:text-3xl leading-none hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
                >
                  {note.icon}
                </button>
              )}
              <AutoTextarea
                value={note.title}
                onChange={(e) =>
                  updateNote(note.id, { title: e.target.value.replace(/\r?\n/g, ' ') })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const first = note.blocks[0];
                    if (first) focusBlock(first.id);
                  }
                }}
                placeholder="Titel der Notiz…"
                aria-label="Notiz-Titel"
                className="w-full bg-transparent text-[26px] sm:text-[32px] font-bold leading-tight tracking-[-0.025em] text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none"
              />

              {/* Minimalist Page Icon Picker Popover */}
              <AnimatePresence>
                {iconPickerOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setIconPickerOpen(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      className="absolute left-0 top-full z-30 mt-2 w-64"
                    >
                      <GlassSurface
                        strong
                        className="rounded-2xl p-2.5 shadow-lg space-y-2"
                      >
                        <div className="flex items-center justify-between px-1">
                          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                            Seitensymbol
                          </span>
                          {note.icon && (
                            <button
                              type="button"
                              onClick={() => {
                                updateNote(note.id, { icon: undefined });
                                setIconPickerOpen(false);
                              }}
                              className="text-[11px] text-rose-500 hover:underline"
                            >
                              Entfernen
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-7 gap-1">
                          {PAGE_ICON_PRESETS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              aria-label={`Symbol ${emoji} wählen`}
                              onClick={() => {
                                updateNote(note.id, { icon: emoji });
                                setIconPickerOpen(false);
                              }}
                              className={`flex h-8 w-8 items-center justify-center rounded-lg text-base transition-colors ${
                                note.icon === emoji
                                  ? 'bg-[var(--aether-accent-soft)] ring-1 ring-[var(--aether-accent)]/40'
                                  : 'hover:bg-zinc-200/70 dark:hover:bg-white/[0.08]'
                              }`}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      </GlassSurface>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            {/* Clean Human-Readable Metadata Line */}
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
              {!note.icon && (
                <>
                  <button
                    type="button"
                    onClick={() => setIconPickerOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                  >
                    <SmilePlus className="h-3.5 w-3.5" />
                    Symbol
                  </button>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>Bearbeitet {formatRelativeTimeDe(note.updatedAt)}</span>
              {preferences.showWordCount && metrics.wordCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {metrics.wordCount} {metrics.wordCount === 1 ? 'Wort' : 'Wörter'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{metrics.readingMinutes} Min. Lesezeit</span>
                </>
              )}
              {note.tags.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {note.tags.slice(0, 4).map((t) => `#${t}`).join('  ')}
                  </span>
                </>
              )}
            </div>

            {/* Serene Checklist Progress Bar (shown only when note contains tasks) */}
            {metrics.todoTotal > 0 && (
              <div className="mt-4 flex items-center gap-3 text-[11.5px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.08]">
                  <motion.div
                    initial={false}
                    animate={{ width: `${metrics.todoPercent}%` }}
                    transition={SPRING_SNAPPY}
                    className={`h-full rounded-full ${
                      metrics.todoPercent === 100
                        ? 'bg-emerald-500'
                        : 'bg-[var(--aether-accent)]'
                    }`}
                  />
                </div>
                <span className="shrink-0 font-medium">
                  {metrics.todoCompleted} von {metrics.todoTotal} erledigt
                </span>
              </div>
            )}

            {/* Collapsible Properties Panel */}
            <AnimatePresence initial={false}>
              {propsOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={SPRING_FLUID}
                  className="overflow-hidden"
                >
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.025] p-3.5 text-xs">
                    <label className="flex flex-col gap-1">
                      <span className="text-slate-500 dark:text-slate-400">Ordner</span>
                      <select
                        value={note.folderId}
                        onChange={(e) => updateNote(note.id, { folderId: e.target.value })}
                        className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/90 px-2.5 py-1.5 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      >
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-slate-500 dark:text-slate-400">Objekttyp</span>
                      <select
                        value={note.objectType}
                        onChange={(e) =>
                          updateNote(note.id, { objectType: e.target.value as ObjectType })
                        }
                        className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/90 px-2.5 py-1.5 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      >
                        {OBJECT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-slate-500 dark:text-slate-400">Status</span>
                      <select
                        value={note.status}
                        onChange={(e) =>
                          updateNote(note.id, { status: e.target.value as NoteStatus })
                        }
                        className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/90 px-2.5 py-1.5 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      >
                        {STATUS_LIST.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-slate-500 dark:text-slate-400">Priorität</span>
                      <select
                        value={note.priority}
                        onChange={(e) =>
                          updateNote(note.id, { priority: e.target.value as NotePriority })
                        }
                        className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/90 px-2.5 py-1.5 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      >
                        {PRIORITY_LIST.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        <Bell className="h-3 w-3" /> Lokale Erinnerung
                      </span>
                      <input
                        type="datetime-local"
                        value={note.reminderAt ?? ''}
                        onChange={(e) =>
                          updateNote(note.id, {
                            reminderAt: e.target.value || undefined,
                            dueDate: e.target.value ? e.target.value.slice(0, 10) : note.dueDate,
                            reminderFired: false,
                          })
                        }
                        className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/90 px-2.5 py-1.5 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      />
                    </label>

                    <div className="flex flex-col justify-between gap-1">
                      <span className="text-slate-500 dark:text-slate-400">KI-Sperrzone (Zero-Trust)</span>
                      <button
                        type="button"
                        onClick={() => updateNote(note.id, { aiBlinded: !note.aiBlinded })}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                          note.aiBlinded
                            ? 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : 'border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
                        }`}
                      >
                        {note.aiBlinded ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        {note.aiBlinded ? '🛡️ KI-Unsichtbar aktiv' : 'Für lokale KI sichtbar'}
                      </button>
                    </div>

                    {/* Tags & Card Tint row */}
                    <div className="sm:col-span-2 flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-slate-500 dark:text-slate-400 mr-1">Tags:</span>
                      {note.tags.map((t) => (
                        <span
                          key={t}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-200/70 dark:bg-white/[0.08] px-2 py-0.5 text-slate-700 dark:text-slate-200"
                        >
                          #{t}
                          <button
                            type="button"
                            aria-label={`Tag ${t} entfernen`}
                            onClick={() =>
                              updateNote(note.id, {
                                tags: note.tags.filter((x) => x !== t),
                              })
                            }
                            className="text-slate-400 hover:text-rose-500"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                      <input
                        type="text"
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTag();
                          }
                        }}
                        placeholder="+ Tag"
                        aria-label="Neuen Tag hinzufügen"
                        className="w-24 rounded-md border border-slate-200 dark:border-white/10 bg-transparent px-2 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <span className="text-slate-500 dark:text-slate-400 mr-1">Farbe:</span>
                      {TINT_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          title={opt.label}
                          aria-label={`Kartenfarbe ${opt.label}`}
                          onClick={() => updateNote(note.id, { tint: opt.value })}
                          className={`h-4 w-4 rounded-full ${opt.dot} transition-transform ${
                            note.tint === opt.value
                              ? 'scale-125 ring-2 ring-offset-1 ring-sky-400 dark:ring-offset-slate-900'
                              : 'opacity-65 hover:opacity-100'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Rich Reading Mode (XSS-safe formatted text + clickable [[Wikilinks]]) */}
            {readMode ? (
              <div
                data-testid="editor-reading-view"
                className="mt-6 space-y-3.5 pb-8 text-[length:var(--aether-editor-font-size)] leading-relaxed text-[var(--aether-ink)]"
              >
                {(() => {
                  let readNumbered = 0;
                  const openWikiTarget = (targetTitle: string) => {
                    const dest = findOrCreateNoteByTitle(targetTitle);
                    openNoteInEditor(dest.id);
                  };

                  return note.blocks.map((block) => {
                    if (block.type === 'numbered') {
                      readNumbered += 1;
                    } else {
                      readNumbered = 0;
                    }

                    if (block.type === 'divider') {
                      return (
                        <hr
                          key={block.id}
                          className="my-4 border-zinc-200/80 dark:border-white/[0.08]"
                        />
                      );
                    }
                    if (block.type === 'h1') {
                      return (
                        <h1 key={block.id} className="pt-3 text-2xl font-semibold tracking-tight">
                          {renderFormattedInline(block.content, openWikiTarget)}
                        </h1>
                      );
                    }
                    if (block.type === 'h2') {
                      return (
                        <h2 key={block.id} className="pt-2 text-xl font-semibold tracking-tight">
                          {renderFormattedInline(block.content, openWikiTarget)}
                        </h2>
                      );
                    }
                    if (block.type === 'h3') {
                      return (
                        <h3 key={block.id} className="pt-1 text-base font-semibold tracking-tight">
                          {renderFormattedInline(block.content, openWikiTarget)}
                        </h3>
                      );
                    }
                    if (block.type === 'todo') {
                      return (
                        <div key={block.id} className="flex items-start gap-2.5 py-0.5">
                          <motion.button
                            type="button"
                            role="checkbox"
                            aria-checked={Boolean(block.checked)}
                            aria-label={`Aufgabe "${block.content || 'Aufgabe'}" abhaken`}
                            whileTap={{ scale: 0.85 }}
                            transition={SPRING_BOUNCY}
                            onClick={() => updateBlock(block.id, { checked: !block.checked })}
                            className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                              block.checked
                                ? 'border-[var(--aether-accent)] bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)]'
                                : 'border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900'
                            }`}
                          >
                            {block.checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                          </motion.button>
                          <div
                            className={`flex-1 ${
                              block.checked ? 'line-through text-zinc-400 dark:text-zinc-500' : ''
                            }`}
                          >
                            {renderFormattedInline(block.content, openWikiTarget)}
                          </div>
                        </div>
                      );
                    }
                    if (block.type === 'bullet' || block.type === 'numbered') {
                      return (
                        <div key={block.id} className="flex items-start gap-2.5">
                          <span className="mt-0.5 w-5 shrink-0 text-center text-xs font-medium text-zinc-400 tabular-nums">
                            {block.type === 'bullet' ? '•' : `${readNumbered}.`}
                          </span>
                          <div className="flex-1">
                            {renderFormattedInline(block.content, openWikiTarget)}
                          </div>
                        </div>
                      );
                    }
                    if (block.type === 'quote') {
                      return (
                        <blockquote
                          key={block.id}
                          className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-100/60 dark:bg-white/[0.03] px-4 py-3 italic text-zinc-700 dark:text-zinc-200"
                        >
                          {renderFormattedInline(block.content, openWikiTarget)}
                        </blockquote>
                      );
                    }
                    if (block.type === 'callout') {
                      return (
                        <div
                          key={block.id}
                          className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-sm ${
                            block.calloutTone === 'warning'
                              ? 'border-amber-500/30 bg-amber-500/[0.08]'
                              : block.calloutTone === 'idea'
                                ? 'border-violet-500/30 bg-violet-500/[0.08]'
                                : block.calloutTone === 'success'
                                  ? 'border-emerald-500/30 bg-emerald-500/[0.08]'
                                  : 'border-sky-500/30 bg-sky-500/[0.08]'
                          }`}
                        >
                          <div className="mt-0.5 shrink-0">
                            {block.calloutTone === 'warning' ? (
                              <AlertTriangle className="h-4 w-4 text-amber-500" />
                            ) : block.calloutTone === 'idea' ? (
                              <Lightbulb className="h-4 w-4 text-violet-400" />
                            ) : block.calloutTone === 'success' ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            ) : (
                              <Info className="h-4 w-4 text-sky-500" />
                            )}
                          </div>
                          <div className="flex-1">
                            {renderFormattedInline(block.content, openWikiTarget)}
                          </div>
                        </div>
                      );
                    }
                    if (block.type === 'toggle') {
                      return (
                        <div
                          key={block.id}
                          className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] p-3"
                        >
                          <button
                            type="button"
                            onClick={() => updateBlock(block.id, { toggleOpen: !block.toggleOpen })}
                            aria-expanded={Boolean(block.toggleOpen)}
                            className="flex w-full items-center gap-2 text-left text-sm font-medium"
                          >
                            {block.toggleOpen ? (
                              <ChevronDown className="h-4 w-4 text-zinc-400" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-zinc-400" />
                            )}
                            <span>{renderFormattedInline(block.content, openWikiTarget)}</span>
                          </button>
                          {block.toggleOpen && block.toggleContent && (
                            <div className="mt-2 whitespace-pre-wrap pl-6 text-sm text-zinc-600 dark:text-zinc-300">
                              {renderFormattedInline(block.toggleContent, openWikiTarget)}
                            </div>
                          )}
                        </div>
                      );
                    }
                    if (block.type === 'code') {
                      return (
                        <div
                          key={block.id}
                          className="overflow-hidden rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-900 text-zinc-100"
                        >
                          <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-xs text-zinc-400">
                            <span className="font-mono">{block.language ?? 'code'}</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(block.content).catch(() => {});
                                pushToast('Code kopiert', 'In die Zwischenablage kopiert.', 'success');
                              }}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-zinc-300 hover:bg-white/10"
                            >
                              <Copy className="h-3 w-3" />
                              Kopieren
                            </button>
                          </div>
                          <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed">
                            <code>{block.content}</code>
                          </pre>
                        </div>
                      );
                    }
                    if (block.type === 'columns') {
                      return (
                        <div key={block.id} className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div className="whitespace-pre-wrap rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] p-3.5 text-sm">
                            {renderFormattedInline(block.leftColumn ?? '', openWikiTarget)}
                          </div>
                          <div className="whitespace-pre-wrap rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] p-3.5 text-sm">
                            {renderFormattedInline(block.rightColumn ?? '', openWikiTarget)}
                          </div>
                        </div>
                      );
                    }
                    if (block.type === 'table' && block.tableData) {
                      return (
                        <div
                          key={block.id}
                          className="overflow-x-auto rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/60 dark:bg-white/[0.02]"
                        >
                          <table className="w-full border-collapse text-xs">
                            <tbody>
                              {block.tableData.map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className={
                                    rIdx === 0
                                      ? 'bg-zinc-100/80 dark:bg-white/[0.05] font-semibold'
                                      : 'border-t border-zinc-200/70 dark:border-white/[0.07]'
                                  }
                                >
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="border-r last:border-r-0 border-zinc-200/70 dark:border-white/[0.07] px-3 py-2"
                                    >
                                      {renderFormattedInline(cell, openWikiTarget)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    }
                    if (block.type === 'sketch') {
                      return block.sketchDataUrl && isSafeSketchDataUrl(block.sketchDataUrl) ? (
                        <div
                          key={block.id}
                          className="overflow-hidden rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/80 dark:bg-zinc-950/60 p-2"
                        >
                          <img
                            src={block.sketchDataUrl}
                            alt="Gespeicherte Skizze"
                            className="h-auto w-full rounded-lg"
                          />
                        </div>
                      ) : null;
                    }
                    if (!block.content.trim()) {
                      return <div key={block.id} className="h-2" />;
                    }
                    return (
                      <p key={block.id} className="whitespace-pre-wrap">
                        {renderFormattedInline(block.content, openWikiTarget)}
                      </p>
                    );
                  });
                })()}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setReadMode(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--aether-accent)] hover:bg-[var(--aether-accent-soft)] transition-colors"
                  >
                    <PenLine className="h-3.5 w-3.5" />
                    In Schreibmodus wechseln
                  </button>
                </div>
              </div>
            ) : (
            /* Structured Blocks List (Calm Digital Paper, Zero Permanent Toolbar Clutter) */
            <div className="mt-6 space-y-2 pb-6">
              {note.blocks.map((block, index) => {
                if (block.type === 'numbered') {
                  numberedCounter += 1;
                } else {
                  numberedCounter = 0;
                }
                const isSelected = activeBlockId === block.id;
                const showSlash = slashState?.blockId === block.id;
                const showWiki = wikiState?.blockId === block.id;

                return (
                  <motion.div
                    layout
                    key={block.id}
                    transition={SPRING_FLUID}
                    onClick={() => setActiveBlockId(block.id)}
                    className="group relative rounded-xl transition-colors"
                  >
                    {/* Notion-style Floating Selection Formatting Bar */}
                    <AnimatePresence>
                      {selectionFmt?.blockId === block.id && (
                        <motion.div
                          data-testid="selection-format-bar"
                          initial={{ opacity: 0, y: -4, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -4, scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          className="absolute top-full left-2 z-20 mt-1.5 flex items-center gap-0.5 rounded-xl border border-zinc-200/80 dark:border-white/15 bg-zinc-900 dark:bg-zinc-100 px-1.5 py-1 text-white dark:text-zinc-900 shadow-lg"
                        >
                          <button
                            type="button"
                            aria-label="Fett formatieren"
                            title="Fett"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyInlineFormat('**', '**');
                            }}
                            className="rounded-lg p-1.5 hover:bg-white/15 dark:hover:bg-black/10 transition-colors"
                          >
                            <Bold className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Kursiv formatieren"
                            title="Kursiv"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyInlineFormat('*', '*');
                            }}
                            className="rounded-lg p-1.5 hover:bg-white/15 dark:hover:bg-black/10 transition-colors"
                          >
                            <Italic className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Durchgestrichen formatieren"
                            title="Durchgestrichen"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyInlineFormat('~~', '~~');
                            }}
                            className="rounded-lg p-1.5 hover:bg-white/15 dark:hover:bg-black/10 transition-colors"
                          >
                            <Strikethrough className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Inline-Code formatieren"
                            title="Code"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyInlineFormat('`', '`');
                            }}
                            className="rounded-lg p-1.5 hover:bg-white/15 dark:hover:bg-black/10 transition-colors"
                          >
                            <Code className="h-3.5 w-3.5" />
                          </button>
                          <div className="mx-0.5 h-3.5 w-px bg-white/20 dark:bg-black/15" />
                          <button
                            type="button"
                            aria-label="Als Wikilink verknüpfen"
                            title="Wikilink [[]]"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyInlineFormat('[[', ']]');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-medium hover:bg-white/15 dark:hover:bg-black/10 transition-colors"
                          >
                            <Link2 className="h-3 w-3" />
                            Link
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Quiet Inline Block Controls (visible only on hover or active focus) */}
                    <div
                      className={`absolute -top-2.5 right-1 z-10 flex items-center gap-0.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-[var(--aether-surface)] px-1 py-0.5 transition-opacity ${
                        isSelected
                          ? 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                          : 'opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto'
                      }`}
                    >
                      <button
                        type="button"
                        aria-label="Block nach oben verschieben"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveBlock(block.id, -1);
                        }}
                        className="rounded p-1 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label="Block nach unten verschieben"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveBlock(block.id, 1);
                        }}
                        className="rounded p-1 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label="Block duplizieren"
                        title="Block duplizieren"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateBlock(block.id);
                        }}
                        className="rounded p-1 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100"
                      >
                        <CopyPlus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label="Block entfernen"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeBlock(block.id);
                        }}
                        className="rounded p-1 text-zinc-400 hover:text-rose-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    {/* Divider */}
                    {block.type === 'divider' && (
                      <div className="py-3 px-2 flex items-center gap-2">
                        <hr className="flex-1 border-slate-200 dark:border-white/10" />
                      </div>
                    )}

                    {/* Headings */}
                    {(block.type === 'h1' || block.type === 'h2' || block.type === 'h3') && (
                      <input
                        ref={(el) => {
                          inputRefs.current[block.id] = el;
                        }}
                        type="text"
                        value={block.content}
                        onFocus={() => setActiveBlockId(block.id)}
                        onChange={(e) => handleTextChange(block, e.target.value)}
                        onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                        placeholder={
                          block.type === 'h1'
                            ? 'Überschrift 1'
                            : block.type === 'h2'
                              ? 'Überschrift 2'
                              : 'Überschrift 3'
                        }
                        className={`w-full bg-transparent px-2 py-1 font-semibold tracking-tight text-slate-900 dark:text-slate-50 placeholder:text-slate-400 focus:outline-none ${
                          block.type === 'h1'
                            ? 'text-2xl mt-3'
                            : block.type === 'h2'
                              ? 'text-xl mt-2'
                              : 'text-base mt-1'
                        }`}
                      />
                    )}

                    {/* Paragraph */}
                    {block.type === 'paragraph' && (
                      <AutoTextarea
                        inputRef={(el) => {
                          inputRefs.current[block.id] = el;
                        }}
                        value={block.content}
                        spellCheck={preferences.spellCheck}
                        onFocus={() => setActiveBlockId(block.id)}
                        onSelect={(e) => handleTextSelect(block.id, e)}
                        onBlur={() =>
                          setSelectionFmt((prev) => (prev?.blockId === block.id ? null : prev))
                        }
                        onChange={(e) => handleTextChange(block, e.target.value)}
                        onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                        placeholder="Tippe „/“ für Blöcke oder „[[“ für Wikilinks…"
                        className="w-full bg-transparent px-2 py-1 text-[length:var(--aether-editor-font-size)] leading-relaxed text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
                      />
                    )}

                    {/* Todo with Bouncy Checkbox */}
                    {block.type === 'todo' && (
                      <div className="flex items-start gap-2.5 px-2 py-1">
                        <motion.button
                          type="button"
                          role="checkbox"
                          aria-checked={Boolean(block.checked)}
                          aria-label={`Aufgabe "${block.content || 'Neu'}" abhaken`}
                          whileTap={{ scale: 0.85 }}
                          animate={{ scale: block.checked ? [1, 1.18, 1] : 1 }}
                          transition={SPRING_BOUNCY}
                          onClick={() => updateBlock(block.id, { checked: !block.checked })}
                          className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            block.checked
                              ? 'border-[var(--aether-accent)] bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)]'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                          }`}
                        >
                          {block.checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                        </motion.button>
                        <AutoTextarea
                          inputRef={(el) => {
                            inputRefs.current[block.id] = el;
                          }}
                          value={block.content}
                          spellCheck={preferences.spellCheck}
                          onFocus={() => setActiveBlockId(block.id)}
                          onSelect={(e) => handleTextSelect(block.id, e)}
                          onBlur={() =>
                            setSelectionFmt((prev) => (prev?.blockId === block.id ? null : prev))
                          }
                          onChange={(e) => handleTextChange(block, e.target.value)}
                          onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                          placeholder="Aufgabe eingeben…"
                          className={`flex-1 bg-transparent py-0.5 text-[length:var(--aether-editor-font-size)] leading-relaxed focus:outline-none transition-opacity ${
                            block.checked
                              ? 'line-through text-zinc-400 dark:text-zinc-500 opacity-75'
                              : 'text-zinc-800 dark:text-zinc-100'
                          }`}
                        />
                      </div>
                    )}

                    {/* Bullet & Numbered */}
                    {(block.type === 'bullet' || block.type === 'numbered') && (
                      <div className="flex items-start gap-2.5 px-2 py-1">
                        <span className="mt-1.5 w-5 shrink-0 text-center text-xs font-medium text-zinc-400 tabular-nums">
                          {block.type === 'bullet' ? '•' : `${numberedCounter}.`}
                        </span>
                        <AutoTextarea
                          inputRef={(el) => {
                            inputRefs.current[block.id] = el;
                          }}
                          value={block.content}
                          spellCheck={preferences.spellCheck}
                          onFocus={() => setActiveBlockId(block.id)}
                          onSelect={(e) => handleTextSelect(block.id, e)}
                          onBlur={() =>
                            setSelectionFmt((prev) => (prev?.blockId === block.id ? null : prev))
                          }
                          onChange={(e) => handleTextChange(block, e.target.value)}
                          onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                          placeholder="Listenpunkt…"
                          className="flex-1 bg-transparent py-0.5 text-[length:var(--aether-editor-font-size)] leading-relaxed text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 focus:outline-none"
                        />
                      </div>
                    )}

                    {/* Quote (subtle all-around editorial surface, no thick left bar) */}
                    {block.type === 'quote' && (
                      <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-100/60 dark:bg-white/[0.03] px-4 py-3">
                        <AutoTextarea
                          inputRef={(el) => {
                            inputRefs.current[block.id] = el;
                          }}
                          value={block.content}
                          spellCheck={preferences.spellCheck}
                          onFocus={() => setActiveBlockId(block.id)}
                          onSelect={(e) => handleTextSelect(block.id, e)}
                          onBlur={() =>
                            setSelectionFmt((prev) => (prev?.blockId === block.id ? null : prev))
                          }
                          onChange={(e) => handleTextChange(block, e.target.value)}
                          onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                          placeholder="Zitat eingeben…"
                          className="w-full bg-transparent italic text-[length:var(--aether-editor-font-size)] leading-relaxed text-zinc-700 dark:text-zinc-200 focus:outline-none"
                        />
                      </div>
                    )}

                    {/* Callout Box */}
                    {block.type === 'callout' && (
                      <div
                        className={`rounded-xl border p-3.5 ${
                          block.calloutTone === 'warning'
                            ? 'border-amber-500/30 bg-amber-500/[0.08]'
                            : block.calloutTone === 'idea'
                              ? 'border-violet-500/30 bg-violet-500/[0.08]'
                              : block.calloutTone === 'success'
                                ? 'border-emerald-500/30 bg-emerald-500/[0.08]'
                                : 'border-sky-500/30 bg-sky-500/[0.08]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5 shrink-0">
                            {block.calloutTone === 'warning' ? (
                              <AlertTriangle className="h-4 w-4 text-amber-500" />
                            ) : block.calloutTone === 'idea' ? (
                              <Lightbulb className="h-4 w-4 text-violet-400" />
                            ) : block.calloutTone === 'success' ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            ) : (
                              <Info className="h-4 w-4 text-sky-500" />
                            )}
                          </div>
                          <AutoTextarea
                            inputRef={(el) => {
                              inputRefs.current[block.id] = el;
                            }}
                            value={block.content}
                            onFocus={() => setActiveBlockId(block.id)}
                            onSelect={(e) => handleTextSelect(block.id, e)}
                            onBlur={() =>
                              setSelectionFmt((prev) => (prev?.blockId === block.id ? null : prev))
                            }
                            onChange={(e) => handleTextChange(block, e.target.value)}
                            placeholder="Hinweis-Text…"
                            className="flex-1 bg-transparent text-sm leading-relaxed text-zinc-800 dark:text-zinc-100 focus:outline-none"
                          />
                        </div>
                        <div className="mt-2 hidden group-hover:flex group-focus-within:flex items-center gap-1.5 pl-6 text-[11px]">
                          {(['info', 'idea', 'warning', 'success'] as CalloutTone[]).map((tone) => (
                            <button
                              key={tone}
                              type="button"
                              onClick={() => updateBlock(block.id, { calloutTone: tone })}
                              className={`rounded-md px-2 py-0.5 capitalize transition-colors ${
                                (block.calloutTone ?? 'info') === tone
                                  ? 'bg-slate-900/10 dark:bg-white/15 font-medium text-slate-900 dark:text-white'
                                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              {tone === 'info'
                                ? 'Info'
                                : tone === 'idea'
                                  ? 'Idee'
                                  : tone === 'warning'
                                    ? 'Warnung'
                                    : 'Erfolg'}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Toggle Block */}
                    {block.type === 'toggle' && (
                      <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-expanded={Boolean(block.toggleOpen)}
                            onClick={() =>
                              updateBlock(block.id, { toggleOpen: !block.toggleOpen })
                            }
                            className="rounded-md p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10"
                          >
                            {block.toggleOpen ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </button>
                          <input
                            ref={(el) => {
                              inputRefs.current[block.id] = el;
                            }}
                            type="text"
                            value={block.content}
                            onFocus={() => setActiveBlockId(block.id)}
                            onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                            className="flex-1 bg-transparent font-medium text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                          />
                        </div>
                        <AnimatePresence initial={false}>
                          {block.toggleOpen && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={SPRING_SNAPPY}
                              className="overflow-hidden pl-7 pt-2"
                            >
                              <textarea
                                rows={3}
                                value={block.toggleContent ?? ''}
                                onChange={(e) =>
                                  updateBlock(block.id, { toggleContent: e.target.value })
                                }
                                placeholder="Verborgenen Inhalt hier schreiben…"
                                className="w-full resize-none bg-transparent text-sm leading-relaxed text-slate-700 dark:text-slate-300 focus:outline-none"
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}

                    {/* Code Block */}
                    {block.type === 'code' && (
                      <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-900 text-slate-100 overflow-hidden">
                        <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-xs text-slate-400">
                          <input
                            type="text"
                            value={block.language ?? 'typescript'}
                            onChange={(e) => updateBlock(block.id, { language: e.target.value })}
                            aria-label="Programmiersprache"
                            className="w-28 bg-transparent font-mono text-sky-300 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(block.content).catch(() => {});
                              pushToast('Code kopiert', 'In die Zwischenablage kopiert.', 'success');
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 hover:bg-white/10 text-slate-300 transition-colors"
                          >
                            <Copy className="h-3 w-3" />
                            Kopieren
                          </button>
                        </div>
                        <textarea
                          ref={(el) => {
                            inputRefs.current[block.id] = el;
                          }}
                          rows={Math.max(3, block.content.split('\n').length + 1)}
                          value={block.content}
                          onFocus={() => setActiveBlockId(block.id)}
                          onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                          spellCheck={false}
                          placeholder="// Code hier eingeben…"
                          className="w-full resize-none bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none"
                        />
                      </div>
                    )}

                    {/* True 2-Column Layout Block */}
                    {block.type === 'columns' && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.025] p-3">
                          <div className="mb-1 text-[11px] font-medium text-slate-400">Spalte 1</div>
                          <textarea
                            rows={5}
                            value={block.leftColumn ?? ''}
                            onChange={(e) => updateBlock(block.id, { leftColumn: e.target.value })}
                            placeholder="Inhalt linke Spalte…"
                            className="w-full resize-none bg-transparent text-sm leading-relaxed text-slate-800 dark:text-slate-200 focus:outline-none"
                          />
                        </div>
                        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.025] p-3">
                          <div className="mb-1 text-[11px] font-medium text-slate-400">Spalte 2</div>
                          <textarea
                            rows={5}
                            value={block.rightColumn ?? ''}
                            onChange={(e) => updateBlock(block.id, { rightColumn: e.target.value })}
                            placeholder="Inhalt rechte Spalte…"
                            className="w-full resize-none bg-transparent text-sm leading-relaxed text-slate-800 dark:text-slate-200 focus:outline-none"
                          />
                        </div>
                      </div>
                    )}

                    {/* Inline Editable Mini-Table Block */}
                    {block.type === 'table' && (
                      <div className="rounded-xl border border-slate-200/80 dark:border-white/10 overflow-x-auto bg-white/60 dark:bg-white/[0.02]">
                        <table className="w-full border-collapse text-xs">
                          <tbody>
                            {(block.tableData ?? [['Spalte 1', 'Spalte 2']]).map((row, rIdx) => (
                              <tr
                                key={rIdx}
                                className={
                                  rIdx === 0
                                    ? 'bg-slate-100/80 dark:bg-white/[0.05] font-semibold'
                                    : 'border-t border-slate-200/70 dark:border-white/[0.07]'
                                }
                              >
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="border-r last:border-r-0 border-slate-200/70 dark:border-white/[0.07] p-0"
                                  >
                                    <input
                                      type="text"
                                      value={cell}
                                      onChange={(e) => {
                                        const nextRows = (block.tableData ?? []).map((r, ri) =>
                                          ri === rIdx
                                            ? r.map((c, ci) => (ci === cIdx ? e.target.value : c))
                                            : r
                                        );
                                        updateBlock(block.id, { tableData: nextRows });
                                      }}
                                      className="w-full bg-transparent px-2.5 py-2 text-slate-800 dark:text-slate-200 focus:bg-sky-500/10 focus:outline-none"
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <div className="flex items-center gap-2 border-t border-slate-200/70 dark:border-white/[0.07] px-2.5 py-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              const cols = block.tableData?.[0]?.length ?? 2;
                              updateBlock(block.id, {
                                tableData: [...(block.tableData ?? []), Array(cols).fill('')],
                              });
                            }}
                            className="text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            + Zeile
                          </button>
                          <span className="text-slate-400">·</span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = (block.tableData ?? [['Spalte 1']]).map((r, ri) => [
                                ...r,
                                ri === 0 ? `Spalte ${r.length + 1}` : '',
                              ]);
                              updateBlock(block.id, { tableData: next });
                            }}
                            className="text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            + Spalte
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Sketch Block */}
                    {block.type === 'sketch' && (
                      <SketchCanvasBlock
                        dataUrl={block.sketchDataUrl}
                        onSave={(url) => updateBlock(block.id, { sketchDataUrl: url })}
                      />
                    )}

                    {/* Slash Command Popover */}
                    <AnimatePresence>
                      {showSlash && filteredSlashItems.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.96 }}
                          transition={SPRING_BOUNCY}
                          className="absolute left-2 top-full z-40 mt-1 w-72"
                        >
                          <GlassSurface strong className="rounded-xl p-1.5 max-h-64 overflow-y-auto">
                            <div className="px-2 py-1 text-[11px] font-medium text-slate-400">
                              Block einfügen (Enter)
                            </div>
                            {filteredSlashItems.map((item, idx) => (
                              <button
                                key={item.type}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  applySlashCommand(block.id, item.type);
                                }}
                                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                                  idx === slashState.selectedIdx
                                    ? 'bg-sky-500/20 text-sky-700 dark:text-sky-200'
                                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/10'
                                }`}
                              >
                                <span className="text-slate-500 dark:text-slate-400">
                                  {item.icon}
                                </span>
                                <span className="flex-1">
                                  <span className="block font-medium">{item.label}</span>
                                  <span className="text-[11px] text-slate-400">{item.hint}</span>
                                </span>
                              </button>
                            ))}
                          </GlassSurface>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Wikilink Autocomplete Popover */}
                    <AnimatePresence>
                      {showWiki && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.96 }}
                          transition={SPRING_BOUNCY}
                          className="absolute left-2 top-full z-40 mt-1 w-80"
                        >
                          <GlassSurface strong className="rounded-xl p-1.5">
                            <div className="px-2 py-1 text-[11px] font-medium text-slate-400">
                              [[Wikilink]] verknüpfen
                            </div>
                            {filteredWikiNotes.map((candidate, idx) => (
                              <button
                                key={candidate.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  applyWikilink(block.id, candidate.title);
                                }}
                                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                                  idx === wikiState.selectedIdx
                                    ? 'bg-sky-500/20 text-sky-700 dark:text-sky-200'
                                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/10'
                                }`}
                              >
                                <span className="truncate font-medium">{candidate.title}</span>
                                <span className="shrink-0 text-[11px] text-slate-400">
                                  {candidate.objectType}
                                </span>
                              </button>
                            ))}
                            {wikiState.query.trim() && (
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  applyWikilink(block.id, wikiState.query.trim());
                                }}
                                className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-slate-200/70 dark:border-white/10 px-2.5 py-2 text-left text-xs text-sky-600 dark:text-sky-300 hover:bg-sky-500/10"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Neue Notiz „{wikiState.query.trim()}“ erstellen &amp; verlinken
                              </button>
                            )}
                          </GlassSurface>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}

              {/* On-Demand Calm Block Inserter (replaces permanent noisy toolbar) */}
              <div className="pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      insertBlockAfter(note.blocks[note.blocks.length - 1]?.id ?? null, 'paragraph')
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Absatz (oder „/“ tippen)
                  </button>
                  <button
                    type="button"
                    onClick={() => setInsertMenuOpen((v) => !v)}
                    aria-expanded={insertMenuOpen}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                      insertMenuOpen
                        ? 'bg-zinc-900/10 dark:bg-white/10 text-zinc-800 dark:text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    Weitere Blöcke
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        insertMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {insertMenuOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={SPRING_SNAPPY}
                      className="overflow-hidden"
                    >
                      <div className="mt-2 flex flex-wrap gap-1.5 rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/80 dark:bg-white/[0.025] p-2 text-xs">
                        {(
                          [
                            { type: 'todo', label: 'Checkliste', icon: <CheckSquare className="h-3.5 w-3.5" /> },
                            { type: 'h2', label: 'Überschrift', icon: <Heading2 className="h-3.5 w-3.5" /> },
                            { type: 'columns', label: '2 Spalten', icon: <Columns2 className="h-3.5 w-3.5" /> },
                            { type: 'table', label: 'Tabelle', icon: <Table2 className="h-3.5 w-3.5" /> },
                            { type: 'callout', label: 'Hinweis', icon: <Info className="h-3.5 w-3.5" /> },
                            { type: 'toggle', label: 'Toggle', icon: <ChevronRight className="h-3.5 w-3.5" /> },
                            { type: 'code', label: 'Code', icon: <Code2 className="h-3.5 w-3.5" /> },
                            { type: 'sketch', label: 'Skizze', icon: <PenTool className="h-3.5 w-3.5" /> },
                          ] as const
                        ).map((item) => (
                          <button
                            key={item.type}
                            type="button"
                            onClick={() => {
                              insertBlockAfter(
                                activeBlockId ?? note.blocks[note.blocks.length - 1]?.id ?? null,
                                item.type
                              );
                              setInsertMenuOpen(false);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/70 dark:border-white/[0.07] bg-[var(--aether-surface)] px-2.5 py-1.5 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
                          >
                            {item.icon}
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
            )}

            {/* Outgoing Clickable Wikilinks */}
            {outgoingLinks.length > 0 && (
              <div className="mt-4 border-t border-slate-200/70 dark:border-white/[0.08] pt-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Link2 className="h-3.5 w-3.5" />
                  Verlinkte Notizen in diesem Dokument
                </div>
                <div className="flex flex-wrap gap-2">
                  {outgoingLinks.map((title) => {
                    const target = notes.find(
                      (n) => !n.deleted && n.title.toLowerCase() === title.toLowerCase()
                    );
                    return (
                      <button
                        key={title}
                        type="button"
                        onClick={() => {
                          const resolved = target ?? findOrCreateNoteByTitle(title);
                          openNoteInEditor(resolved.id);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/25 bg-sky-500/[0.08] px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/15 transition-colors"
                      >
                        <Link2 className="h-3 w-3" />
                        {title}
                        {!target && <span className="text-[10px] opacity-70">(erstellen)</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 100% Local Semantic Discovery: Related Notes & Smart Tag Suggestions */}
            {(relatedMatches.length > 0 || smartTagSuggestions.length > 0) && (
              <div
                data-no-print="true"
                className="mt-6 border-t border-slate-200/70 dark:border-white/[0.08] pt-4 space-y-3"
              >
                {relatedMatches.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                        Verwandte Gedanken (lokal erkannt)
                      </span>
                      <span className="text-[11px] text-zinc-400 tabular-nums">
                        {relatedMatches.length}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {relatedMatches.map((match) => (
                        <div
                          key={match.note.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/70 px-3 py-2 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => openNoteInEditor(match.note.id)}
                            className="min-w-0 flex-1 text-left group"
                          >
                            <div className="truncate font-medium text-zinc-800 dark:text-zinc-100 group-hover:text-[var(--aether-accent)] transition-colors">
                              {match.note.title}
                            </div>
                            {match.sharedTopics.length > 0 && (
                              <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                                Gemeinsam: {match.sharedTopics.join(' · ')}
                              </div>
                            )}
                          </button>

                          {!match.alreadyLinked && !readMode && (
                            <button
                              type="button"
                              onClick={() => appendWikilinkToNote(match.note.title)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--aether-border)] bg-[var(--aether-bg)]/60 px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:border-[var(--aether-accent)]/50 hover:text-[var(--aether-accent)] transition-colors"
                            >
                              <Link2 className="h-3 w-3" />
                              Verknüpfen
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {smartTagSuggestions.length > 0 && !readMode && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-zinc-400">Passende Tags:</span>
                    {smartTagSuggestions.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          if (!note.tags.includes(tag)) {
                            updateNote(note.id, { tags: [...note.tags, tag] });
                            pushToast('Tag ergänzt', `#${tag} hinzugefügt.`, 'info');
                          }
                        }}
                        className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--aether-border)] px-2 py-0.5 font-medium text-zinc-600 dark:text-zinc-300 hover:border-[var(--aether-accent)]/50 hover:text-[var(--aether-accent)] transition-colors"
                      >
                        <Plus className="h-2.5 w-2.5" />
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Backlinks & Unlinked Mentions */}
            <div className="mt-6 border-t border-slate-200/70 dark:border-white/[0.08] pt-4 pb-6">
              <button
                type="button"
                onClick={() => setBacklinksOpen((v) => !v)}
                aria-expanded={backlinksOpen}
                className="flex w-full items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                <span>
                  Backlinks ({backlinks.length}) · Unverlinkte Erwähnungen ({unlinkedMentions.length})
                </span>
                {backlinksOpen ? (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                )}
              </button>

              <AnimatePresence initial={false}>
                {backlinksOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={SPRING_SNAPPY}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 space-y-2">
                      {backlinks.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          Noch keine eingehenden [[Wikilinks]] auf diese Notiz.
                        </p>
                      ) : (
                        backlinks.map((src) => (
                          <button
                            key={src.id}
                            type="button"
                            onClick={() => openNoteInEditor(src.id)}
                            className="flex w-full items-center justify-between rounded-xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] px-3 py-2 text-left text-xs hover:border-sky-500/40 transition-colors"
                          >
                            <span className="font-medium text-slate-800 dark:text-slate-100">
                              {src.title}
                            </span>
                            <span className="text-slate-400">{src.objectType}</span>
                          </button>
                        ))
                      )}

                      {unlinkedMentions.length > 0 && (
                        <div className="pt-2">
                          <div className="mb-1.5 text-[11px] font-medium text-slate-400">
                            Unverlinkte Erwähnungen
                          </div>
                          {unlinkedMentions.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => openNoteInEditor(m.id)}
                              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                            >
                              <span>{m.title}</span>
                              <span className="text-sky-500">Öffnen</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Mobile Thumb-Friendly Writing Accessory Bar */}
        {compactHeader && !readMode && (
          <div
            data-testid="mobile-editor-bar"
            className="shrink-0 border-t border-[var(--aether-border)] bg-[var(--aether-surface-strong)] backdrop-blur-xl px-2 py-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {canUndo(blockHistory) && (
                <button
                  type="button"
                  onClick={handleUndo}
                  aria-label="Rückgängig"
                  className="inline-flex min-h-[44px] min-w-[44px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[10px] font-medium text-[var(--aether-accent)] active:scale-95 transition-transform"
                >
                  <Undo2 className="h-4 w-4" />
                  <span>Zurück</span>
                </button>
              )}
              {(
                [
                  { type: 'todo' as BlockType, label: 'Aufgabe', icon: <CheckSquare className="h-4 w-4" /> },
                  { type: 'h2' as BlockType, label: 'Titel', icon: <Heading2 className="h-4 w-4" /> },
                  { type: 'bullet' as BlockType, label: 'Liste', icon: <List className="h-4 w-4" /> },
                  { type: 'callout' as BlockType, label: 'Hinweis', icon: <Info className="h-4 w-4" /> },
                  { type: 'sketch' as BlockType, label: 'Skizze', icon: <PenTool className="h-4 w-4" /> },
                  { type: 'divider' as BlockType, label: 'Linie', icon: <Minus className="h-4 w-4" /> },
                ] as const
              ).map((tool) => (
                <button
                  key={tool.type}
                  type="button"
                  onClick={() =>
                    insertBlockAfter(
                      activeBlockId ?? note.blocks[note.blocks.length - 1]?.id ?? null,
                      tool.type
                    )
                  }
                  aria-label={`${tool.label} einfügen`}
                  className="inline-flex min-h-[44px] min-w-[52px] flex-1 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[10px] font-medium text-zinc-600 dark:text-zinc-300 active:scale-95 hover:bg-zinc-200/60 dark:hover:bg-white/[0.08] transition-all"
                >
                  {tool.icon}
                  <span>{tool.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Document Outline / Gliederung */}
      <AnimatePresence>
        {outlineOpen && (
          <motion.aside
            initial={{ opacity: 0, width: 0 }}
            animate={{ opacity: 1, width: 224 }}
            exit={{ opacity: 0, width: 0 }}
            transition={SPRING_FLUID}
            className="hidden lg:block shrink-0 overflow-hidden"
          >
            <GlassSurface className="h-full rounded-2xl p-4">
              <div className="mb-3 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span>Gliederung</span>
                <button
                  type="button"
                  onClick={() => setOutlineOpen(false)}
                  aria-label="Gliederung schließen"
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {headings.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Füge Überschriften (#, ##, ###) hinzu, um eine Gliederung zu sehen.
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {headings.map((h) => (
                    <li key={h.id}>
                      <button
                        type="button"
                        onClick={() => focusBlock(h.id)}
                        className={`block w-full truncate text-left text-slate-600 dark:text-slate-300 hover:text-sky-500 transition-colors ${
                          h.type === 'h2' ? 'pl-2.5' : h.type === 'h3' ? 'pl-5 text-[11px]' : 'font-medium'
                        }`}
                      >
                        {h.content || 'Unbenannte Überschrift'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </GlassSurface>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
