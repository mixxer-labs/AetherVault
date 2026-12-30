import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import type { SmartArea } from '../types';
import { useVault } from '../context/VaultContext';
import { formatRelativeTimeLocalized } from '../i18n';
import { computeNoteMetrics, type NoteSortMode } from '../utils/noteStats';
import {
  getTintVisualTokens,
  stripWikilinkBrackets,
} from '../utils/consumerFormat';
import {
  computeVirtualRange,
  getScrollOffsetForIndex,
} from '../utils/virtualWindow';
import { BlockEditor } from './BlockEditor';

const NOTE_ROW_HEIGHT = 112;
const NOTE_ROW_GAP = 4;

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
    locale,
    t,
  } = useVault();

  const sortLabels: Record<NoteSortMode, string> = {
    updated: t('notes.sortUpdated'),
    created: t('notes.sortCreated'),
    title: 'A–Z',
  };

  const quickFilters: { id: SmartArea; label: string }[] = [
    { id: 'all', label: t('notes.filterAll') },
    { id: 'pinned', label: t('nav.pinned') },
    { id: 'tasks', label: t('nav.tasks') },
    { id: 'ai-blinded', label: t('nav.private') },
  ];

  const isTrashView = smartArea === 'trash';

  const activeNote = isTrashView
    ? filteredNotes.find((n) => n.id === activeNoteId) ?? filteredNotes[0] ?? null
    : notes.find((n) => n.id === activeNoteId && !n.deleted) ?? filteredNotes[0] ?? null;

  const hasExtraFilter =
    !isTrashView &&
    (Boolean(selectedFolderId) || Boolean(selectedTag) || Boolean(selectedObjectType));

  const activeFilterSummary = [
    selectedFolderId ? folders.find((f) => f.id === selectedFolderId)?.name : null,
    selectedObjectType,
    selectedTag ? `#${selectedTag}` : null,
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
    const created = createNote({ title: t('note.untitled') });
    setActiveNoteId(created.id);
  };

  const cycleSort = () => {
    const order: NoteSortMode[] = ['updated', 'created', 'title'];
    const next = order[(order.indexOf(noteSortMode) + 1) % order.length];
    setNoteSortMode(next);
  };

  // Virtualized scroll state for 5,000+ notes in the list rail
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const [listScrollTop, setListScrollTop] = useState(0);
  const [listViewportHeight, setListViewportHeight] = useState(640);

  useEffect(() => {
    const el = listScrollRef.current;
    if (!el) return;
    const syncHeight = () => {
      if (el.clientHeight > 0) setListViewportHeight(el.clientHeight);
    };
    syncHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [focusMode]);

  // Keep active note scrolled into view when changed externally (CommandPalette, shortcuts)
  useEffect(() => {
    const el = listScrollRef.current;
    if (!el || !activeNote) return;
    const idx = filteredNotes.findIndex((n) => n.id === activeNote.id);
    if (idx < 0) return;
    const nextScroll = getScrollOffsetForIndex(
      idx,
      NOTE_ROW_HEIGHT,
      NOTE_ROW_GAP,
      el.clientHeight || listViewportHeight,
      el.scrollTop
    );
    if (nextScroll !== null) {
      el.scrollTop = nextScroll;
      setListScrollTop(nextScroll);
    }
  }, [activeNote?.id, filteredNotes, listViewportHeight]);

  const virtualRange = useMemo(
    () =>
      computeVirtualRange({
        itemCount: filteredNotes.length,
        itemHeight: NOTE_ROW_HEIGHT,
        gap: NOTE_ROW_GAP,
        viewportHeight: listViewportHeight,
        scrollTop: listScrollTop,
        overscan: 6,
      }),
    [filteredNotes.length, listViewportHeight, listScrollTop]
  );

  const visibleNotes = useMemo(
    () => filteredNotes.slice(virtualRange.startIndex, virtualRange.endIndex),
    [filteredNotes, virtualRange.startIndex, virtualRange.endIndex]
  );

  return (
    <div className="flex h-full min-h-0 w-full">
      {/* Seamless Edge-to-Edge Note List Rail */}
      {!focusMode && (
        <aside className="hidden md:flex w-[312px] shrink-0 flex-col border-r border-[var(--aether-border)] bg-[var(--aether-list-bg)]">
          {/* Search + Sort Header */}
          <div className="space-y-2.5 border-b border-[var(--aether-border)] px-3.5 py-3">
            {!isTrashView ? (
              <>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('notes.filterPlaceholder')}
                      aria-label={t('notes.filterPlaceholder')}
                      className="w-full rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] pl-8 pr-7 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-[var(--aether-accent)]/60 focus:outline-none transition-colors"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label={t('common.close')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={cycleSort}
                    title={sortLabels[noteSortMode]}
                    aria-label={sortLabels[noteSortMode]}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-2.5 py-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white transition-colors"
                  >
                    <ArrowUpDown className="h-3 w-3" />
                    <span>{sortLabels[noteSortMode]}</span>
                  </button>
                </div>

                {/* Instant 1-Click Quick-Filter Segmented Strip */}
                <div
                  role="tablist"
                  aria-label={t('nav.collections')}
                  className="grid grid-cols-4 gap-1 rounded-xl bg-zinc-200/60 dark:bg-white/[0.04] p-1"
                >
                  {quickFilters.map((f) => {
                    const active = smartArea === f.id && !hasExtraFilter;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setSmartArea(f.id);
                          setSelectedFolderId(null);
                          setSelectedObjectType(null);
                          setSelectedTag(null);
                        }}
                        className={`rounded-lg py-1 text-[11px] font-medium transition-all whitespace-nowrap ${
                          active
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs ring-1 ring-black/[0.06] dark:ring-white/[0.12] font-semibold'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {filteredNotes.length} · {t('nav.trash')}
                </span>
                {filteredNotes.length > 0 && (
                  <button
                    type="button"
                    onClick={emptyTrash}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 className="h-3 w-3" />
                    {t('notes.emptyTrash')}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Active Folder / Tag / Type Context Strip */}
          {hasExtraFilter && (
            <div className="flex items-center justify-between gap-2 border-b border-[var(--aether-border)] bg-[var(--aether-accent-soft)]/50 px-3.5 py-1.5 text-[11px]">
              <span className="truncate font-medium text-zinc-700 dark:text-zinc-200">
                {activeFilterSummary}
              </span>
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[var(--aether-accent)] hover:underline"
              >
                <X className="h-3 w-3" />
                Zurücksetzen
              </button>
            </div>
          )}

          {/* Rich Scannable Virtualized Note List (smooth at 5,000+ notes) */}
          <div
            ref={listScrollRef}
            onScroll={(e) => setListScrollTop(e.currentTarget.scrollTop)}
            data-testid="documents-note-list"
            className="flex-1 overflow-y-auto px-2 py-2"
          >
            {filteredNotes.length > 0 && (
              <div
                className="relative w-full"
                style={{ height: `${virtualRange.totalHeight}px` }}
              >
                <div
                  className="absolute inset-x-0 top-0 space-y-1"
                  style={{ transform: `translateY(${virtualRange.offsetTop}px)` }}
                >
                  {visibleNotes.map((item) => {
                    const selected = activeNote?.id === item.id;
                    const snippet =
                      stripWikilinkBrackets(
                        item.blocks
                          .filter((b) => b.content && b.type !== 'divider')
                          .map((b) => b.content)
                          .join(' ')
                      ).slice(0, 120) || t('notes.emptySnippet');
                    const timeLabel = formatRelativeTimeLocalized(
                      isTrashView ? (item.deletedAt ?? item.updatedAt) : item.updatedAt,
                      locale
                    );
                    const metrics = computeNoteMetrics(item.blocks);
                    const tintTokens = getTintVisualTokens(item.tint);

                    return (
                      <div
                        key={item.id}
                        data-testid="note-list-item"
                        style={{ height: `${NOTE_ROW_HEIGHT}px` }}
                        className={`group relative rounded-xl transition-all overflow-hidden ${
                          selected
                            ? 'bg-[var(--aether-surface)] shadow-xs ring-1 ring-[var(--aether-accent)]/35'
                            : 'hover:bg-zinc-900/[0.035] dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveNoteId(item.id)}
                          aria-current={selected ? 'true' : undefined}
                          className="flex h-full w-full items-start gap-3 px-3 py-3 text-left"
                        >
                          {/* Subtle Tinted Icon Tile */}
                          <span
                            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm leading-none ${tintTokens.iconTile}`}
                            aria-hidden="true"
                          >
                            {item.icon ? item.icon : <FileText className="h-3.5 w-3.5" />}
                          </span>

                          <div className="min-w-0 flex-1 flex flex-col justify-between h-full">
                            <div>
                              <div className="flex items-center gap-1.5 pr-11">
                                <span
                                  className={`truncate text-[13.5px] font-semibold leading-snug ${
                                    selected
                                      ? 'text-zinc-950 dark:text-white'
                                      : 'text-zinc-800 dark:text-zinc-100'
                                  }`}
                                >
                                  {item.title}
                                </span>
                              </div>

                              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--aether-text-muted)]">
                                {snippet}
                              </p>
                            </div>

                            {/* Quiet Metadata + Inline Micro Task Bar */}
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--aether-text-muted)] tabular-nums">
                              <div className="flex items-center gap-1.5 truncate">
                                <span>{timeLabel}</span>
                                {item.aiBlinded && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400 font-medium">
                                      <ShieldAlert className="h-3 w-3" />
                                      {t('nav.private')}
                                    </span>
                                  </>
                                )}
                              </div>

                              {metrics.todoTotal > 0 && (
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <span className="h-1.5 w-10 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                                    <span
                                      className="block h-full rounded-full bg-[var(--aether-accent)] transition-all duration-300"
                                      style={{ width: `${metrics.todoPercent}%` }}
                                    />
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 text-[10.5px] text-[var(--aether-text-muted)]">
                                    <CheckSquare className="h-2.5 w-2.5" />
                                    {metrics.todoCompleted}/{metrics.todoTotal}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </button>

                        {/* Rest Pin Indicator + Hover/Focus Quick Actions */}
                        <div className="absolute right-2.5 top-2.5 flex items-center gap-0.5">
                          {!isTrashView && (
                            <>
                              {item.pinned && (
                                <Pin
                                  className="h-3 w-3 text-amber-600 dark:text-amber-400 group-hover:hidden group-focus-within:hidden"
                                  aria-label="Angepinnt"
                                />
                              )}
                              <button
                                type="button"
                                aria-label={item.pinned ? `"${item.title}" lösen` : `"${item.title}" anpinnen`}
                                title={item.pinned ? 'Lösen' : 'Anpinnen'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateNote(item.id, { pinned: !item.pinned });
                                }}
                                className={`hidden group-hover:inline-flex group-focus-within:inline-flex rounded-md p-1 min-h-[24px] min-w-[24px] items-center justify-center transition-colors ${
                                  item.pinned
                                    ? 'text-amber-600 dark:text-amber-400 hover:bg-amber-500/10'
                                    : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10 hover:text-zinc-800 dark:hover:text-zinc-100'
                                }`}
                              >
                                <Pin className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={`"${item.title}" duplizieren`}
                                title="Duplizieren"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  duplicateNote(item.id);
                                }}
                                className="hidden group-hover:inline-flex group-focus-within:inline-flex rounded-md p-1 min-h-[24px] min-w-[24px] items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10 hover:text-zinc-800 dark:hover:text-zinc-100 transition-colors"
                              >
                                <CopyPlus className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={`"${item.title}" in den Papierkorb`}
                                title="In den Papierkorb"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteNote(item.id);
                                }}
                                className="hidden group-hover:inline-flex group-focus-within:inline-flex rounded-md p-1 min-h-[24px] min-w-[24px] items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}

                          {isTrashView && (
                            <button
                              type="button"
                              aria-label={`"${item.title}" wiederherstellen`}
                              title="Wiederherstellen"
                              onClick={(e) => {
                                e.stopPropagation();
                                restoreNote(item.id);
                              }}
                              className="rounded-md p-1 min-h-[24px] min-w-[24px] inline-flex items-center justify-center text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredNotes.length === 0 && (
              <div className="px-4 py-12 text-center space-y-2">
                <FileText className="mx-auto h-7 w-7 text-zinc-400/70" />
                <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  {isTrashView ? 'Der Papierkorb ist leer.' : 'Keine passenden Notizen'}
                </p>
                {!isTrashView && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-xs font-medium text-[var(--aether-accent)] hover:underline"
                  >
                    Alle Notizen anzeigen
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Seamless Full-Bleed Digital Paper Editor */}
      <div className="flex min-w-0 flex-1 flex-col bg-[var(--aether-editor-bg)]">
        {activeNote && isTrashView ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--aether-border)] bg-zinc-50/70 dark:bg-white/[0.02] px-6 py-4">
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
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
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
          </div>
        ) : activeNote ? (
          <BlockEditor note={activeNote} seamless />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            {isTrashView ? (
              <>
                <Trash2 className="h-9 w-9 text-zinc-400" />
                <h3 className="mt-3 text-base font-semibold text-zinc-800 dark:text-zinc-100">
                  Papierkorb ist leer
                </h3>
                <p className="mt-1 max-w-sm text-sm text-zinc-500 dark:text-zinc-400">
                  Gelöschte Notizen landen zuerst sicher hier und lassen sich jederzeit wiederherstellen.
                </p>
              </>
            ) : (
              <>
                <FileText className="h-9 w-9 text-zinc-400" />
                <h3 className="mt-3 text-base font-semibold text-zinc-800 dark:text-zinc-100">
                  Starte deinen nächsten Gedanken
                </h3>
                <p className="mt-1 max-w-sm text-sm text-zinc-500 dark:text-zinc-400">
                  Wähle links eine Notiz aus oder lege sofort eine neue an.
                </p>
                <button
                  type="button"
                  onClick={handleNewDocument}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-4 py-2 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
                >
                  <Plus className="h-4 w-4" />
                  Neue Notiz anlegen
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
