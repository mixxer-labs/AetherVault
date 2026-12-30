import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Check,
  CheckSquare,
  EyeOff,
  FileText,
  Pin,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { CardTint, ObjectType, VaultNote } from '../types';
import { useVault } from '../context/VaultContext';
import { computeNoteMetrics, NOTE_TEMPLATES } from '../utils/noteStats';
import {
  formatRelativeTimeDe,
  getTintVisualTokens,
  stripWikilinkBrackets,
} from '../utils/consumerFormat';
import {
  buildNoteDraftFromCapture,
  parseUniversalCapture,
  type CaptureKind,
} from '../utils/universalCapture';
import {
  computeVirtualGridRange,
  resolveGridColumns,
} from '../utils/virtualWindow';
import { SPRING_FLUID, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';

const CARD_VIRTUAL_THRESHOLD = 24;
const CARD_ROW_HEIGHT = 248;
const CARD_ROW_GAP = 16;

const QUICK_TINTS: { value: CardTint; dot: string; label: string }[] = [
  { value: 'neutral', dot: 'bg-zinc-400', label: 'Neutral' },
  { value: 'sky', dot: 'bg-sky-400', label: 'Himmel' },
  { value: 'indigo', dot: 'bg-indigo-400', label: 'Indigo' },
  { value: 'emerald', dot: 'bg-emerald-400', label: 'Smaragd' },
  { value: 'amber', dot: 'bg-amber-400', label: 'Bernstein' },
  { value: 'rose', dot: 'bg-rose-400', label: 'Rosé' },
];

export function CardsView() {
  const {
    filteredNotes,
    folders,
    createNote,
    createNoteFromTemplate,
    updateNote,
    deleteNote,
    openNoteInEditor,
    pushToast,
  } = useVault();

  // Inline 0-Second Universal Capture State (no AI, 1-tap override)
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [checklistMode, setChecklistMode] = useState(false);
  const [kindOverride, setKindOverride] = useState<CaptureKind | null>(null);
  const [objectType, setObjectType] = useState<ObjectType>('Notiz');
  const [tint, setTint] = useState<CardTint>('neutral');
  const [reminderAt, setReminderAt] = useState('');
  const [aiBlinded, setAiBlinded] = useState(false);
  const [showOptions, setShowOptions] = useState(false);

  const combinedInput = title.trim() || body.trim();
  const parsedCapture = React.useMemo(
    () => parseUniversalCapture(title.trim() ? title : body),
    [title, body]
  );
  const effectiveKind: CaptureKind =
    kindOverride ?? (checklistMode ? 'task' : parsedCapture.kind);

  const handleSaveQuickNote = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!title.trim() && !body.trim()) {
      setExpanded(false);
      return;
    }

    const draft = buildNoteDraftFromCapture(parsedCapture, effectiveKind, body);
    const mergedReminder = reminderAt || draft.reminderAt;
    const mergedDue = reminderAt ? reminderAt.slice(0, 10) : draft.dueDate;
    const mergedTags = Array.from(
      new Set([...draft.tags, ...(aiBlinded ? ['privat'] : [])])
    );

    createNote({
      title: draft.title || title.trim() || 'Schnellnotiz',
      objectType: showOptions ? objectType : draft.objectType,
      tint: tint !== 'neutral' ? tint : draft.tint,
      reminderAt: mergedReminder || undefined,
      dueDate: mergedDue || undefined,
      aiBlinded,
      tags: mergedTags,
      blocks: draft.blocks,
    });

    setTitle('');
    setBody('');
    setChecklistMode(false);
    setKindOverride(null);
    setTint('neutral');
    setReminderAt('');
    setAiBlinded(false);
    setShowOptions(false);
    setExpanded(false);
    const kindName =
      effectiveKind === 'task'
        ? 'Aufgabe'
        : effectiveKind === 'event'
          ? 'Termin'
          : 'Notiz';
    pushToast(`${kindName} gespeichert`, 'Lokal im Tresor abgelegt.', 'success');
  };

  const pinned = useMemo(() => filteredNotes.filter((n) => n.pinned), [filteredNotes]);
  const regular = useMemo(() => filteredNotes.filter((n) => !n.pinned), [filteredNotes]);
  const folderNameById = useMemo(
    () => Object.fromEntries(folders.map((f) => [f.id, f.name])),
    [folders]
  );

  // Virtualized 2D grid windowing for large regular note sets (e.g. 5,000 notes)
  const regularGridRef = useRef<HTMLDivElement | null>(null);
  const [gridCols, setGridCols] = useState(3);
  const [gridScrollTop, setGridScrollTop] = useState(0);
  const [gridViewportHeight, setGridViewportHeight] = useState(760);

  const shouldVirtualizeRegular = regular.length > CARD_VIRTUAL_THRESHOLD;

  useEffect(() => {
    if (!shouldVirtualizeRegular) return;
    const gridEl = regularGridRef.current;
    if (!gridEl) return;

    const scrollParent = gridEl.closest('main') as HTMLElement | null;

    const syncMetrics = () => {
      const width = gridEl.clientWidth || window.innerWidth;
      setGridCols(resolveGridColumns(width));
      const vh = scrollParent ? scrollParent.clientHeight : window.innerHeight;
      setGridViewportHeight(Math.max(320, vh));

      if (scrollParent) {
        const parentRect = scrollParent.getBoundingClientRect();
        const gridRect = gridEl.getBoundingClientRect();
        const relScroll = Math.max(0, parentRect.top - gridRect.top);
        setGridScrollTop(relScroll);
      } else {
        const gridRect = gridEl.getBoundingClientRect();
        setGridScrollTop(Math.max(0, -gridRect.top));
      }
    };

    syncMetrics();

    const target: EventTarget = scrollParent ?? window;
    target.addEventListener('scroll', syncMetrics, { passive: true });
    window.addEventListener('resize', syncMetrics, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncMetrics);
      ro.observe(gridEl);
    }

    return () => {
      target.removeEventListener('scroll', syncMetrics);
      window.removeEventListener('resize', syncMetrics);
      ro?.disconnect();
    };
  }, [shouldVirtualizeRegular, regular.length]);

  const regularVirtualRange = useMemo(
    () =>
      computeVirtualGridRange({
        itemCount: regular.length,
        columns: gridCols,
        rowHeight: CARD_ROW_HEIGHT,
        rowGap: CARD_ROW_GAP,
        viewportHeight: gridViewportHeight,
        scrollTop: gridScrollTop,
        overscanRows: 2,
      }),
    [regular.length, gridCols, gridViewportHeight, gridScrollTop]
  );

  const visibleRegular = useMemo(
    () =>
      shouldVirtualizeRegular
        ? regular.slice(regularVirtualRange.startIndex, regularVirtualRange.endIndex)
        : regular,
    [shouldVirtualizeRegular, regular, regularVirtualRange.startIndex, regularVirtualRange.endIndex]
  );

  const toggleTodoOnCard = (note: VaultNote, blockId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    updateNote(note.id, {
      blocks: note.blocks.map((b) => (b.id === blockId ? { ...b, checked: !b.checked } : b)),
    });
  };

  const renderCard = (note: VaultNote, virtualized = false) => {
    const folderName = folderNameById[note.folderId] ?? 'Alltag';
    const todos = note.blocks.filter((b) => b.type === 'todo').slice(0, 4);
    const metrics = computeNoteMetrics(note.blocks);
    const tintTokens = getTintVisualTokens(note.tint);
    const previewText = stripWikilinkBrackets(
      note.blocks
        .filter((b) => b.type !== 'todo' && b.type !== 'divider' && b.content)
        .map((b) => b.content)
        .join(' ')
    ).slice(0, 165);

    const cardBody = (
      <GlassSurface
        tint={note.tint}
        className={`flex h-full flex-col justify-between rounded-2xl p-4.5 transition-colors hover:border-zinc-300 dark:hover:border-white/[0.18] cursor-pointer ${
          virtualized ? 'h-[248px] overflow-hidden' : ''
        }`}
        onClick={() => openNoteInEditor(note.id)}
      >
        <div>
          {/* Card Header with Tinted Icon Tile */}
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 items-start gap-2.5">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm leading-none ${tintTokens.iconTile}`}
                aria-hidden="true"
              >
                {note.icon ? note.icon : <FileText className="h-3.5 w-3.5" />}
              </span>
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50 line-clamp-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openNoteInEditor(note.id);
                    }}
                    className="text-left hover:text-[var(--aether-accent)] transition-colors"
                  >
                    {note.title}
                  </button>
                </h3>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    <span>{folderName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTimeDe(note.updatedAt)}</span>
                    {note.aiBlinded && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-0.5 text-rose-500 dark:text-rose-400 font-medium">
                          <ShieldAlert className="h-3 w-3" />
                          Privat
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  transition={SPRING_SNAPPY}
                  type="button"
                  aria-label={`"${note.title}" in den Papierkorb`}
                  title="In den Papierkorb"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteNote(note.id);
                  }}
                  className="rounded-lg p-1.5 text-zinc-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-rose-500/10 hover:text-rose-500 transition-all"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  transition={SPRING_SNAPPY}
                  type="button"
                  aria-label={note.pinned ? `"${note.title}" lösen` : `"${note.title}" anpinnen`}
                  onClick={(e) => {
                    e.stopPropagation();
                    updateNote(note.id, { pinned: !note.pinned });
                  }}
                  className={`rounded-lg p-1.5 transition-all ${
                    note.pinned
                      ? 'text-amber-500 bg-amber-500/10'
                      : 'text-zinc-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                  }`}
                >
                  <Pin className="h-3.5 w-3.5" />
                </motion.button>
              </div>
            </div>

            {/* Preview Text */}
            {previewText && (
              <p className="mt-3 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300 line-clamp-3">
                {previewText}
              </p>
            )}

            {/* Interactive Checklist directly on card */}
            {todos.length > 0 && (
              <div className="mt-3 space-y-2">
                <div className="flex items-center gap-2 text-[11px] text-zinc-400 tabular-nums">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[var(--aether-accent)] transition-all duration-300"
                      style={{ width: `${metrics.todoPercent}%` }}
                    />
                  </div>
                  <span>
                    {metrics.todoCompleted}/{metrics.todoTotal}
                  </span>
                </div>

                <ul className="space-y-1.5">
                  {todos.map((todo) => (
                    <li key={todo.id} className="flex items-start gap-2 text-xs">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={Boolean(todo.checked)}
                        aria-label={`Aufgabe "${todo.content}" umschalten`}
                        onClick={(e) => toggleTodoOnCard(note, todo.id, e)}
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          todo.checked
                            ? 'border-[var(--aether-accent)] bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)]'
                            : 'border-zinc-300 dark:border-zinc-600'
                        }`}
                      >
                        {todo.checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                      </button>
                      <span
                        className={`leading-snug ${
                          todo.checked
                            ? 'line-through text-zinc-400 dark:text-zinc-500'
                            : 'text-zinc-700 dark:text-zinc-200'
                        }`}
                      >
                        {stripWikilinkBrackets(todo.content)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Quiet Footer metadata */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--aether-hairline)] pt-2.5 text-[11px] text-zinc-400">
            <div className="truncate">
              {note.tags.length > 0
                ? note.tags
                    .slice(0, 3)
                    .map((t) => `#${t}`)
                    .join('  ')
                : note.objectType}
            </div>
            {note.reminderAt && (
              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 tabular-nums">
                <Bell className="h-3 w-3" />
                {new Date(note.reminderAt).toLocaleTimeString('de-DE', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )}
          </div>
        </GlassSurface>
    );

    if (virtualized) {
      return (
        <article
          key={note.id}
          data-testid="card-grid-item"
          className="group h-[248px]"
        >
          {cardBody}
        </article>
      );
    }

    return (
      <motion.article
        layout
        key={note.id}
        data-testid="card-grid-item"
        initial={{ opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={SPRING_FLUID}
        whileHover={{ y: -2 }}
        className="group"
      >
        {cardBody}
      </motion.article>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-8">
      {/* Elevated 0-Second Quick Capture Studio + Starter Templates */}
      <div className="mx-auto max-w-2xl space-y-2.5">
        <GlassSurface strong tint={tint} className="rounded-2xl p-3.5">
          <form onSubmit={handleSaveQuickNote}>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={title}
                onFocus={() => setExpanded(true)}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Neuen Gedanken, Idee oder Aufgabe festhalten…"
                aria-label="Schnellnotiz Titel"
                className="flex-1 bg-transparent px-1.5 py-1 text-sm font-medium text-zinc-900 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none"
              />
              {!expanded && (
                <button
                  type="button"
                  aria-label="Neue Checkliste starten"
                  title="Checkliste starten"
                  onClick={() => {
                    setChecklistMode(true);
                    setExpanded(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-colors"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Checkliste</span>
                </button>
              )}
            </div>

            <AnimatePresence initial={false}>
              {expanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={SPRING_SNAPPY}
                  className="overflow-hidden"
                >
                  <textarea
                    rows={3}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder={
                      effectiveKind === 'task'
                        ? 'Ein Aufgabenpunkt pro Zeile…'
                        : effectiveKind === 'event'
                          ? 'Details, Ort oder Agenda zum Termin…'
                          : 'Schreibe einfach los — z. B. „Morgen 14:30 Zahnarzt“ oder „Milch kaufen“…'
                    }
                    aria-label="Schnellnotiz Inhalt"
                    className="mt-2 w-full resize-none bg-transparent px-1.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-200 placeholder:text-zinc-400 focus:outline-none"
                  />

                  {/* Local Zero-AI Universal Capture Recognition + 1-Tap Correction */}
                  {combinedInput.length > 0 && (
                    <div
                      aria-label="Automatische Eingabe-Erkennung"
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--aether-border)] bg-zinc-50/75 dark:bg-white/[0.03] px-2.5 py-1.5 text-[11.5px]"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
                        <span>Erkannt als:</span>
                        <div
                          role="radiogroup"
                          aria-label="Eingabetyp korrigieren"
                          className="inline-flex items-center gap-0.5 rounded-lg bg-zinc-200/70 dark:bg-white/[0.07] p-0.5"
                        >
                          {(
                            [
                              { id: 'note', label: 'Notiz' },
                              { id: 'task', label: 'Aufgabe' },
                              { id: 'event', label: 'Termin' },
                            ] as const
                          ).map((opt) => {
                            const active = effectiveKind === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => {
                                  setKindOverride(opt.id);
                                  setChecklistMode(opt.id === 'task');
                                }}
                                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                  active
                                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {(parsedCapture.dueDate || parsedCapture.timeLabel) && (
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {[parsedCapture.dueDate, parsedCapture.timeLabel]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Progressive Disclosure: Extra options only when requested */}
                  <AnimatePresence initial={false}>
                    {showOptions && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={SPRING_SNAPPY}
                        className="overflow-hidden"
                      >
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--aether-border)] bg-zinc-50/70 dark:bg-white/[0.025] p-2 text-xs">
                          <select
                            value={objectType}
                            onChange={(e) => setObjectType(e.target.value as ObjectType)}
                            aria-label="Objekttyp wählen"
                            className="rounded-lg border border-[var(--aether-border)] bg-[var(--aether-surface)] px-2 py-1 text-zinc-700 dark:text-zinc-200"
                          >
                            {(
                              ['Notiz', 'Aufgabe', 'Projekt', 'Wissen', 'Meeting', 'Buch'] as ObjectType[]
                            ).map((ot) => (
                              <option key={ot} value={ot}>
                                {ot}
                              </option>
                            ))}
                          </select>

                          <input
                            type="datetime-local"
                            value={reminderAt}
                            onChange={(e) => setReminderAt(e.target.value)}
                            aria-label="Erinnerungszeitpunkt"
                            className="rounded-lg border border-[var(--aether-border)] bg-[var(--aether-surface)] px-2 py-1 text-zinc-700 dark:text-zinc-200"
                          />

                          <button
                            type="button"
                            onClick={() => setAiBlinded((v) => !v)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors ${
                              aiBlinded
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 font-medium'
                                : 'text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/10'
                            }`}
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                            KI-Privat
                          </button>

                          <div className="flex items-center gap-1.5 pl-1">
                            {QUICK_TINTS.map((t) => (
                              <button
                                key={t.value}
                                type="button"
                                aria-label={`Farbe ${t.label}`}
                                onClick={() => setTint(t.value)}
                                className={`h-3.5 w-3.5 rounded-full ${t.dot} ${
                                  tint === t.value ? 'ring-2 ring-zinc-400 scale-115' : 'opacity-60'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--aether-hairline)] pt-2.5 text-xs">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setChecklistMode((v) => !v)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors ${
                          checklistMode
                            ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)] font-medium'
                            : 'text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07]'
                        }`}
                      >
                        <CheckSquare className="h-3.5 w-3.5" />
                        Checkliste
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowOptions((v) => !v)}
                        aria-expanded={showOptions}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors ${
                          showOptions || aiBlinded || reminderAt || tint !== 'neutral'
                            ? 'bg-zinc-900/10 dark:bg-white/10 text-zinc-900 dark:text-white font-medium'
                            : 'text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07]'
                        }`}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Optionen
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowOptions(false);
                          setExpanded(false);
                        }}
                        className="rounded-lg px-2.5 py-1.5 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07]"
                      >
                        Abbrechen
                      </button>
                      <motion.button
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-xl bg-[var(--aether-accent)] px-3.5 py-1.5 font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Speichern
                      </motion.button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </form>
        </GlassSurface>

        {/* Quiet 1-Click Template Launch Strip */}
        <div className="flex items-center justify-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {NOTE_TEMPLATES.slice(0, 4).map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => createNoteFromTemplate(tpl.id)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20 hover:text-zinc-900 dark:hover:text-white transition-colors"
            >
              <span aria-hidden="true">{tpl.icon}</span>
              <span>{tpl.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {filteredNotes.length === 0 ? (
        <div className="mx-auto max-w-md py-16 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-zinc-400" />
          <h3 className="mt-3 text-base font-semibold text-zinc-800 dark:text-zinc-100">
            Keine passenden Notizen gefunden
          </h3>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Passe Filter oder Suchbegriff an oder halte oben sofort einen neuen Gedanken fest.
          </p>
        </div>
      ) : (
        <>
          {/* Pinned Section */}
          {pinned.length > 0 && (
            <section aria-label="Angepinnte Notizen" className="space-y-3">
              <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
                Angepinnt · {pinned.length}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {pinned.length <= CARD_VIRTUAL_THRESHOLD ? (
                  <AnimatePresence mode="popLayout">
                    {pinned.map((note) => renderCard(note, false))}
                  </AnimatePresence>
                ) : (
                  pinned.slice(0, 60).map((note) => renderCard(note, true))
                )}
              </div>
            </section>
          )}

          {/* Regular Section (virtualized automatically above 24 cards for 5,000+ notes) */}
          {regular.length > 0 && (
            <section aria-label="Weitere Notizen" className="space-y-3">
              {pinned.length > 0 && (
                <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
                  Weitere Notizen · {regular.length}
                </h2>
              )}
              {shouldVirtualizeRegular ? (
                <div
                  ref={regularGridRef}
                  data-testid="cards-virtual-grid"
                  className="relative w-full"
                  style={{ height: `${regularVirtualRange.totalHeight}px` }}
                >
                  <div
                    className="absolute inset-x-0 top-0 grid gap-4"
                    style={{
                      transform: `translateY(${regularVirtualRange.offsetTop}px)`,
                      gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
                    }}
                  >
                    {visibleRegular.map((note) => renderCard(note, true))}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <AnimatePresence mode="popLayout">
                    {regular.map((note) => renderCard(note, false))}
                  </AnimatePresence>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
