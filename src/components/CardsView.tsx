import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Check,
  CheckSquare,
  EyeOff,
  Pin,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { CardTint, NoteBlock, ObjectType, VaultNote } from '../types';
import { useVault } from '../context/VaultContext';
import { computeNoteMetrics } from '../utils/noteStats';
import { SPRING_BOUNCY, SPRING_FLUID, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';

const QUICK_TINTS: { value: CardTint; dot: string; label: string }[] = [
  { value: 'neutral', dot: 'bg-slate-400', label: 'Neutral' },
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
    updateNote,
    deleteNote,
    openNoteInEditor,
    pushToast,
  } = useVault();

  // Inline 0-Second Quick Capture State
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [checklistMode, setChecklistMode] = useState(false);
  const [objectType, setObjectType] = useState<ObjectType>('Notiz');
  const [tint, setTint] = useState<CardTint>('neutral');
  const [reminderAt, setReminderAt] = useState('');
  const [aiBlinded, setAiBlinded] = useState(false);
  const [showOptions, setShowOptions] = useState(false);

  const handleSaveQuickNote = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!title.trim() && !body.trim()) {
      setExpanded(false);
      return;
    }

    const lines = body
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const blocks: NoteBlock[] = checklistMode
      ? lines.length > 0
        ? lines.map((line, i) => ({
            id: `qc_${Date.now()}_${i}`,
            type: 'todo',
            checked: false,
            content: line,
          }))
        : [{ id: `qc_${Date.now()}_0`, type: 'todo', checked: false, content: title.trim() }]
      : lines.length > 0
        ? lines.map((line, i) => ({
            id: `qc_${Date.now()}_${i}`,
            type: 'paragraph',
            content: line,
          }))
        : [{ id: `qc_${Date.now()}_0`, type: 'paragraph', content: '' }];

    createNote({
      title: title.trim() || lines[0]?.slice(0, 48) || 'Schnellnotiz',
      objectType,
      tint,
      reminderAt: reminderAt || undefined,
      dueDate: reminderAt ? reminderAt.slice(0, 10) : undefined,
      aiBlinded,
      tags: aiBlinded ? ['privat'] : [],
      blocks,
    });

    setTitle('');
    setBody('');
    setChecklistMode(false);
    setTint('neutral');
    setReminderAt('');
    setAiBlinded(false);
    setShowOptions(false);
    setExpanded(false);
    pushToast('Schnellnotiz gespeichert', 'Lokal im Tresor abgelegt.', 'success');
  };

  const pinned = filteredNotes.filter((n) => n.pinned);
  const regular = filteredNotes.filter((n) => !n.pinned);

  const toggleTodoOnCard = (note: VaultNote, blockId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    updateNote(note.id, {
      blocks: note.blocks.map((b) => (b.id === blockId ? { ...b, checked: !b.checked } : b)),
    });
  };

  const renderCard = (note: VaultNote) => {
    const folderName = folders.find((f) => f.id === note.folderId)?.name ?? 'Alltag';
    const todos = note.blocks.filter((b) => b.type === 'todo').slice(0, 4);
    const metrics = computeNoteMetrics(note.blocks);
    const previewText = note.blocks
      .filter((b) => b.type !== 'todo' && b.type !== 'divider' && b.content)
      .map((b) => b.content)
      .join(' ')
      .slice(0, 155);

    return (
      <motion.article
        layout
        key={note.id}
        initial={{ opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={SPRING_FLUID}
        whileHover={{ y: -1.5 }}
        className="group"
      >
        <GlassSurface
          tint={note.tint}
          className="h-full rounded-2xl p-4 transition-colors hover:border-zinc-300 dark:hover:border-white/[0.15] cursor-pointer"
          onClick={() => openNoteInEditor(note.id)}
        >
          {/* Card Header */}
          <div className="flex items-start justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-[15px] font-semibold leading-snug text-slate-900 dark:text-slate-50 line-clamp-2">
              {note.icon && (
                <span className="shrink-0 text-base leading-none" aria-hidden="true">
                  {note.icon}
                </span>
              )}
              <span className="line-clamp-2">{note.title}</span>
            </h3>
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
                className="rounded-lg p-1.5 text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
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
                className={`rounded-lg p-1.5 transition-colors ${
                  note.pinned
                    ? 'text-[var(--aether-accent)] bg-[var(--aether-accent-soft)]'
                    : 'text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-slate-200/70 dark:hover:bg-white/10'
                }`}
              >
                <Pin className="h-3.5 w-3.5" />
              </motion.button>
            </div>
          </div>

          {/* Unboxed Quiet Metadata */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{folderName}</span>
            <span aria-hidden="true">·</span>
            <span>{note.objectType}</span>
            {metrics.todoTotal > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5">
                  <CheckSquare className="h-3 w-3" />
                  {metrics.todoCompleted}/{metrics.todoTotal}
                </span>
              </>
            )}
            {note.aiBlinded && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-rose-500 dark:text-rose-400 font-medium">
                  <ShieldAlert className="h-3 w-3" />
                  KI-Unsichtbar
                </span>
              </>
            )}
          </div>

          {/* Preview Text */}
          {previewText && (
            <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-3">
              {previewText}
            </p>
          )}

          {/* Interactive Checklist directly on card */}
          {todos.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {todos.map((todo) => (
                <li key={todo.id} className="flex items-start gap-2 text-xs">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={Boolean(todo.checked)}
                    aria-label={`Aufgabe "${todo.content}" umschalten`}
                    onClick={(e) => toggleTodoOnCard(note, todo.id, e)}
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      todo.checked
                        ? 'border-[var(--aether-accent)] bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)]'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {todo.checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                  </button>
                  <span
                    className={`leading-snug ${
                      todo.checked
                        ? 'line-through text-slate-400 dark:text-slate-500'
                        : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {todo.content}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {/* Footer metadata */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 dark:border-white/[0.06] pt-2.5 text-[11px] text-slate-400">
            <div className="truncate">
              {note.tags.length > 0
                ? note.tags.slice(0, 3).map((t) => `#${t}`).join('  ')
                : note.status}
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
      </motion.article>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-8">
      {/* Calm 0-Second Inline Quick Capture Bar */}
      <div className="mx-auto max-w-xl">
        <GlassSurface strong tint={tint} className="rounded-2xl p-3">
          <form onSubmit={handleSaveQuickNote}>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={title}
                onFocus={() => setExpanded(true)}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Notiz festhalten…"
                aria-label="Schnellnotiz Titel"
                className="flex-1 bg-transparent px-1.5 py-1 text-sm font-medium text-zinc-900 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none"
              />
              {!expanded && (
                <button
                  type="button"
                  aria-label="Neue Checkliste starten"
                  onClick={() => {
                    setChecklistMode(true);
                    setExpanded(true);
                  }}
                  className="rounded-lg p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-colors"
                >
                  <CheckSquare className="h-4 w-4" />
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
                      checklistMode
                        ? 'Ein Aufgabenpunkt pro Zeile…'
                        : 'Schreibe einfach los…'
                    }
                    aria-label="Schnellnotiz Inhalt"
                    className="mt-2 w-full resize-none bg-transparent px-1.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-200 placeholder:text-zinc-400 focus:outline-none"
                  />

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
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200/70 dark:border-white/[0.07] bg-zinc-50/70 dark:bg-white/[0.025] p-2 text-xs">
                          <select
                            value={objectType}
                            onChange={(e) => setObjectType(e.target.value as ObjectType)}
                            aria-label="Objekttyp wählen"
                            className="rounded-lg border border-zinc-200 dark:border-white/10 bg-[var(--aether-surface)] px-2 py-1 text-zinc-700 dark:text-zinc-200"
                          >
                            {(['Notiz', 'Aufgabe', 'Projekt', 'Wissen', 'Meeting', 'Buch'] as ObjectType[]).map(
                              (ot) => (
                                <option key={ot} value={ot}>
                                  {ot}
                                </option>
                              )
                            )}
                          </select>

                          <input
                            type="datetime-local"
                            value={reminderAt}
                            onChange={(e) => setReminderAt(e.target.value)}
                            aria-label="Erinnerungszeitpunkt"
                            className="rounded-lg border border-zinc-200 dark:border-white/10 bg-[var(--aether-surface)] px-2 py-1 text-zinc-700 dark:text-zinc-200"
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
                                  tint === t.value ? 'ring-2 ring-zinc-400 scale-120' : 'opacity-60'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-zinc-200/70 dark:border-white/[0.07] pt-2.5 text-xs">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setChecklistMode((v) => !v)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors ${
                          checklistMode
                            ? 'bg-zinc-900/10 dark:bg-white/10 text-zinc-900 dark:text-white font-medium'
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
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors ${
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
                        className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 dark:bg-zinc-100 px-3 py-1.5 font-medium text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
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
      </div>

      {/* Empty State */}
      {filteredNotes.length === 0 ? (
        <div className="mx-auto max-w-md py-16 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-slate-400" />
          <h3 className="mt-3 text-base font-semibold text-slate-800 dark:text-slate-100">
            Keine passenden Notizen gefunden
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Passe Filter oder Suchbegriff an oder halte oben sofort einen neuen Gedanken fest.
          </p>
        </div>
      ) : (
        <>
          {/* Pinned Section */}
          {pinned.length > 0 && (
            <section aria-label="Angepinnte Notizen" className="space-y-3">
              <h2 className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                Angepinnt ({pinned.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <AnimatePresence mode="popLayout">{pinned.map(renderCard)}</AnimatePresence>
              </div>
            </section>
          )}

          {/* Regular Section */}
          {regular.length > 0 && (
            <section aria-label="Weitere Notizen" className="space-y-3">
              {pinned.length > 0 && (
                <h2 className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                  Weitere Notizen ({regular.length})
                </h2>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <AnimatePresence mode="popLayout">{regular.map(renderCard)}</AnimatePresence>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
