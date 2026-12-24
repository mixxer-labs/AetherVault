import React from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpDown,
  CheckSquare,
  CopyPlus,
  FileText,
  Pin,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { computeNoteMetrics, type NoteSortMode } from '../utils/noteStats';
import { SPRING_SNAPPY } from '../utils/motion';
import { BlockEditor } from './BlockEditor';
import { GlassSurface } from './GlassSurface';

const SORT_LABELS: Record<NoteSortMode, string> = {
  updated: 'Geändert',
  created: 'Erstellt',
  title: 'Titel A–Z',
};

export function DocumentsView() {
  const {
    filteredNotes,
    notes,
    folders,
    activeNoteId,
    setActiveNoteId,
    createNote,
    updateNote,
    duplicateNote,
    deleteNote,
    restoreNote,
    permanentlyDeleteNote,
    emptyTrash,
    focusMode,
    smartArea,
    setSmartArea,
    selectedFolderId,
    setSelectedFolderId,
    selectedTag,
    setSelectedTag,
    selectedObjectType,
    setSelectedObjectType,
    searchQuery,
    setSearchQuery,
    noteSortMode,
    setNoteSortMode,
  } = useVault();

  const isTrashView = smartArea === 'trash';

  const activeNote = isTrashView
    ? filteredNotes.find((n) => n.id === activeNoteId) ?? filteredNotes[0] ?? null
    : notes.find((n) => n.id === activeNoteId && !n.deleted) ?? filteredNotes[0] ?? null;

  const hasActiveFilter =
    !isTrashView &&
    (smartArea !== 'all' ||
      Boolean(selectedFolderId) ||
      Boolean(selectedTag) ||
      Boolean(selectedObjectType) ||
      Boolean(searchQuery.trim()));

  const activeFilterSummary = [
    smartArea === 'pinned' ? 'Angepinnt' : null,
    smartArea === 'tasks' ? 'Aufgaben' : null,
    smartArea === 'ai-blinded' ? 'Privat' : null,
    selectedFolderId ? folders.find((f) => f.id === selectedFolderId)?.name : null,
    selectedObjectType,
    selectedTag ? `#${selectedTag}` : null,
    searchQuery.trim() ? `„${searchQuery.trim()}“` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const clearFilters = () => {
    setSmartArea('all');
    setSelectedFolderId(null);
    setSelectedTag(null);
    setSelectedObjectType(null);
    setSearchQuery('');
  };

  const handleNewDocument = () => {
    if (isTrashView) setSmartArea('all');
    const created = createNote({ title: 'Neue Notiz' });
    setActiveNoteId(created.id);
  };

  const cycleSort = () => {
    const order: NoteSortMode[] = ['updated', 'created', 'title'];
    const next = order[(order.indexOf(noteSortMode) + 1) % order.length];
    setNoteSortMode(next);
  };

  return (
    <div className="flex h-[calc(100vh-5.25rem)] min-h-[520px] gap-4">
      {/* Calm Searchable Note List (hidden in Focus Mode) */}
      {!focusMode && (
        <aside className="hidden md:flex w-[284px] shrink-0 flex-col">
          <GlassSurface className="flex h-full flex-col rounded-2xl overflow-hidden">
            {/* List Header */}
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200/80 dark:border-white/[0.07] px-3.5 py-2.5">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                {filteredNotes.length}{' '}
                {isTrashView
                  ? 'im Papierkorb'
                  : filteredNotes.length === 1
                    ? 'Notiz'
                    : 'Notizen'}
              </span>

              {isTrashView ? (
                filteredNotes.length > 0 && (
                  <button
                    type="button"
                    onClick={emptyTrash}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 className="h-3 w-3" />
                    Leeren
                  </button>
                )
              ) : (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={cycleSort}
                    title="Sortierung wechseln"
                    aria-label={`Sortierung: ${SORT_LABELS[noteSortMode]}`}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
                  >
                    <ArrowUpDown className="h-3 w-3" />
                    {SORT_LABELS[noteSortMode]}
                  </button>
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    type="button"
                    onClick={handleNewDocument}
                    aria-label="Neues Dokument erstellen"
                    className="inline-flex items-center justify-center rounded-lg p-1 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </motion.button>
                </div>
              )}
            </div>

            {/* Instant Inline Note List Filter */}
            {!isTrashView && (
              <div className="border-b border-zinc-200/60 dark:border-white/[0.06] px-2.5 py-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Liste filtern…"
                    aria-label="Notizliste filtern"
                    className="w-full rounded-lg border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.03] pl-8 pr-7 py-1.5 text-xs text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-[var(--aether-accent)]/50 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Filter leeren"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Active Filter Summary Strip */}
            {hasActiveFilter && (
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200/60 dark:border-white/[0.06] bg-zinc-100/60 dark:bg-white/[0.025] px-3.5 py-1.5 text-[11px]">
                <span className="truncate text-zinc-600 dark:text-zinc-300">
                  Filter: {activeFilterSummary}
                </span>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex shrink-0 items-center gap-0.5 font-medium text-[var(--aether-accent)] hover:underline"
                >
                  <X className="h-3 w-3" />
                  Alle
                </button>
              </div>
            )}

            {/* List Items */}
            <div className="flex-1 overflow-y-auto p-1.5 divide-y divide-zinc-100/80 dark:divide-white/[0.04]">
              {filteredNotes.map((item) => {
                const selected = activeNote?.id === item.id;
                const snippet =
                  item.blocks.find((b) => b.content && b.type !== 'divider')?.content.slice(0, 72) ||
                  'Leere Notiz';
                const dateLabel = new Date(
                  isTrashView ? (item.deletedAt ?? item.updatedAt) : item.updatedAt
                ).toLocaleDateString('de-DE', {
                  day: '2-digit',
                  month: 'short',
                });
                const metrics = computeNoteMetrics(item.blocks);

                return (
                  <div
                    key={item.id}
                    className={`group relative rounded-xl transition-colors ${
                      selected
                        ? 'bg-zinc-900/[0.07] dark:bg-white/[0.09] text-zinc-950 dark:text-white'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100/80 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveNoteId(item.id)}
                      className="w-full px-3 py-2.5 text-left"
                    >
                      <div className="flex items-center gap-1.5 pr-10">
                        {item.icon && (
                          <span className="shrink-0 text-sm leading-none" aria-hidden="true">
                            {item.icon}
                          </span>
                        )}
                        <span className="truncate text-[13px] font-semibold">{item.title}</span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                        {snippet}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-400 tabular-nums">
                        <span>{dateLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.objectType}</span>
                        {metrics.todoTotal > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5">
                              <CheckSquare className="h-3 w-3" />
                              {metrics.todoCompleted}/{metrics.todoTotal}
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    {/* Status Icons (rest state) + Quiet Hover Quick Actions */}
                    <div className="absolute right-2 top-2.5 flex items-center gap-0.5">
                      {!isTrashView && (
                        <>
                          {item.aiBlinded && (
                            <ShieldAlert
                              className="h-3 w-3 text-rose-500 group-hover:hidden"
                              aria-label="KI-gesperrt"
                            />
                          )}
                          {item.pinned && (
                            <Pin
                              className="h-3 w-3 text-[var(--aether-accent)] group-hover:hidden"
                              aria-label="Angepinnt"
                            />
                          )}
                          <button
                            type="button"
                            aria-label={item.pinned ? 'Lösen' : 'Anpinnen'}
                            title={item.pinned ? 'Lösen' : 'Anpinnen'}
                            onClick={(e) => {
                              e.stopPropagation();
                              updateNote(item.id, { pinned: !item.pinned });
                            }}
                            className={`hidden group-hover:inline-flex rounded p-1 transition-colors ${
                              item.pinned
                                ? 'text-[var(--aether-accent)] hover:bg-[var(--aether-accent-soft)]'
                                : 'text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10 hover:text-zinc-700 dark:hover:text-zinc-200'
                            }`}
                          >
                            <Pin className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="Notiz duplizieren"
                            title="Duplizieren"
                            onClick={(e) => {
                              e.stopPropagation();
                              duplicateNote(item.id);
                            }}
                            className="hidden group-hover:inline-flex rounded p-1 text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                          >
                            <CopyPlus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="In den Papierkorb"
                            title="In den Papierkorb"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteNote(item.id);
                            }}
                            className="hidden group-hover:inline-flex rounded p-1 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </>
                      )}

                      {isTrashView && (
                        <button
                          type="button"
                          aria-label="Notiz wiederherstellen"
                          title="Wiederherstellen"
                          onClick={(e) => {
                            e.stopPropagation();
                            restoreNote(item.id);
                          }}
                          className="rounded p-1 text-emerald-500 hover:bg-emerald-500/10 transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {filteredNotes.length === 0 && (
                <div className="px-3 py-10 text-center text-xs text-zinc-400">
                  {isTrashView
                    ? 'Der Papierkorb ist leer.'
                    : 'Keine Notizen im aktuellen Filter.'}
                </div>
              )}
            </div>
          </GlassSurface>
        </aside>
      )}

      {/* Main Editor Area (or Safe Read-Only Trash Preview) */}
      <div className="flex min-w-0 flex-1 flex-col">
        {activeNote && isTrashView ? (
          <GlassSurface className="flex flex-1 flex-col rounded-2xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 dark:border-white/[0.07] bg-zinc-50/70 dark:bg-white/[0.02] px-6 py-4">
              <div>
                <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Im Papierkorb · Zum Bearbeiten zuerst wiederherstellen
                </div>
                <h2 className="mt-0.5 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  {activeNote.title}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    restoreNote(activeNote.id);
                    setSmartArea('all');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-3.5 py-2 text-xs font-medium text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Wiederherstellen
                </button>
                <button
                  type="button"
                  onClick={() => permanentlyDeleteNote(activeNote.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3.5 py-2 text-xs font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Endgültig löschen
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-8 py-6 max-w-[740px] space-y-3 text-sm text-zinc-600 dark:text-zinc-300">
              {activeNote.blocks.map((b) =>
                b.type === 'divider' ? (
                  <hr key={b.id} className="border-zinc-200 dark:border-white/10" />
                ) : (
                  <p key={b.id} className="whitespace-pre-wrap leading-relaxed">
                    {b.type === 'todo' ? (b.checked ? '☑ ' : '☐ ') : ''}
                    {b.content}
                  </p>
                )
              )}
            </div>
          </GlassSurface>
        ) : activeNote ? (
          <BlockEditor note={activeNote} />
        ) : (
          <GlassSurface className="flex flex-1 flex-col items-center justify-center rounded-2xl p-8 text-center">
            {isTrashView ? (
              <>
                <Trash2 className="h-9 w-9 text-zinc-400" />
                <h3 className="mt-3 text-base font-semibold text-zinc-800 dark:text-zinc-100">
                  Papierkorb ist leer
                </h3>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  Gelöschte Notizen landen zuerst sicher hier und lassen sich jederzeit wiederherstellen.
                </p>
              </>
            ) : (
              <>
                <FileText className="h-9 w-9 text-zinc-400" />
                <h3 className="mt-3 text-base font-semibold text-zinc-800 dark:text-zinc-100">
                  Keine Notiz ausgewählt
                </h3>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  Wähle links eine Notiz aus oder starte eine neue.
                </p>
                <button
                  type="button"
                  onClick={handleNewDocument}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-4 py-2 text-xs font-medium text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
                >
                  <Plus className="h-4 w-4" />
                  Neue Notiz anlegen
                </button>
              </>
            )}
          </GlassSurface>
        )}
      </div>
    </div>
  );
}
