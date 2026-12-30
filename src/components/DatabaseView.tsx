import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Eye,
  EyeOff,
  LayoutGrid,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import type { NotePriority, NoteStatus, ObjectType, VaultNote } from '../types';
import { useVault } from '../context/VaultContext';
import { getTodayIso } from '../data/seedVault';
import { computeVirtualRange } from '../utils/virtualWindow';
import { SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';

type DbLayout = 'kanban' | 'table' | 'gallery' | 'calendar';

const DB_TABLE_ROW_HEIGHT = 48;
const DB_TABLE_VIEWPORT_HEIGHT = 560;
const DB_KANBAN_PAGE_SIZE = 40;
const DB_GALLERY_PAGE_SIZE = 60;

const STATUS_COLUMNS: NoteStatus[] = ['Entwurf', 'Aktiv', 'Wartend', 'Erledigt'];
const PRIORITIES: NotePriority[] = ['Niedrig', 'Mittel', 'Hoch'];
const OBJECT_TYPES: ObjectType[] = ['Notiz', 'Projekt', 'Aufgabe', 'Wissen', 'Meeting', 'Buch'];

export function DatabaseView() {
  const { notes, folders, allTags, updateNote, createNote, openNoteInEditor } = useVault();

  const [layout, setLayout] = useState<DbLayout>('kanban');
  const [query, setQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [aiFilter, setAiFilter] = useState<'all' | 'visible' | 'blinded'>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'priority'>('updated');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [tableScrollTop, setTableScrollTop] = useState(0);
  const [kanbanLimit, setKanbanLimit] = useState(DB_KANBAN_PAGE_SIZE);
  const [galleryLimit, setGalleryLimit] = useState(DB_GALLERY_PAGE_SIZE);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const todayIso = getTodayIso();
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const activeFilterCount = [
    folderFilter !== 'all',
    typeFilter !== 'all',
    statusFilter !== 'all',
    priorityFilter !== 'all',
    tagFilter !== 'all',
    aiFilter !== 'all',
  ].filter(Boolean).length;

  const resetFilters = () => {
    setFolderFilter('all');
    setTypeFilter('all');
    setStatusFilter('all');
    setPriorityFilter('all');
    setTagFilter('all');
    setAiFilter('all');
    setQuery('');
  };

  const folderMap = useMemo(
    () => Object.fromEntries(folders.map((f) => [f.id, f.name])),
    [folders]
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const prioWeight: Record<NotePriority, number> = { Hoch: 3, Mittel: 2, Niedrig: 1 };

    return notes
      .filter((n) => !n.deleted)
      .filter((n) => {
        if (folderFilter !== 'all' && n.folderId !== folderFilter) return false;
        if (typeFilter !== 'all' && n.objectType !== typeFilter) return false;
        if (statusFilter !== 'all' && n.status !== statusFilter) return false;
        if (priorityFilter !== 'all' && n.priority !== priorityFilter) return false;
        if (tagFilter !== 'all' && !n.tags.includes(tagFilter)) return false;
        if (aiFilter === 'visible' && n.aiBlinded) return false;
        if (aiFilter === 'blinded' && !n.aiBlinded) return false;
        if (q) {
          const hay = `${n.title} ${n.objectType} ${n.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title, 'de');
        if (sortBy === 'priority') return prioWeight[b.priority] - prioWeight[a.priority];
        return b.updatedAt - a.updatedAt;
      });
  }, [
    notes,
    query,
    folderFilter,
    typeFilter,
    statusFilter,
    priorityFilter,
    tagFilter,
    aiFilter,
    sortBy,
  ]);

  const moveNoteStatus = (note: VaultNote, targetStatus: NoteStatus) => {
    if (note.status === targetStatus) return;
    updateNote(note.id, { status: targetStatus });
  };

  // Calendar grid & dated items index
  const { calendarCells, itemsByDate, undatedRows } = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { iso: string; day: number }[] = [];
    for (let i = 0; i < startOffset; i++) cells.push({ iso: '', day: 0 });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        day: d,
      });
    }

    const byDate = new Map<string, VaultNote[]>();
    const undated: VaultNote[] = [];
    for (const item of rows) {
      const dateKey = item.dueDate || item.reminderAt?.slice(0, 10) || item.dailyDate;
      if (dateKey) {
        const list = byDate.get(dateKey) ?? [];
        list.push(item);
        byDate.set(dateKey, list);
      } else {
        undated.push(item);
      }
    }
    return { calendarCells: cells, itemsByDate: byDate, undatedRows: undated };
  }, [calendarMonth, rows]);

  const tableVirtual = useMemo(
    () =>
      computeVirtualRange({
        itemCount: rows.length,
        itemHeight: DB_TABLE_ROW_HEIGHT,
        gap: 0,
        viewportHeight: DB_TABLE_VIEWPORT_HEIGHT,
        scrollTop: tableScrollTop,
        overscan: 8,
      }),
    [rows.length, tableScrollTop]
  );

  const visibleTableRows = useMemo(
    () => rows.slice(tableVirtual.startIndex, tableVirtual.endIndex),
    [rows, tableVirtual.startIndex, tableVirtual.endIndex]
  );

  const tableBottomSpacerHeight = Math.max(
    0,
    tableVirtual.totalHeight -
      tableVirtual.offsetTop -
      visibleTableRows.length * DB_TABLE_ROW_HEIGHT
  );

  return (
    <div className="space-y-4 pb-8">
      {/* Filter, Search & View Switcher Bar */}
      <GlassSurface strong className="rounded-2xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented View Switcher */}
          <div
            role="tablist"
            aria-label="Datenbank-Ansicht"
            className="inline-flex items-center gap-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.06] p-1 text-xs"
          >
            {(
              [
                { id: 'kanban', label: 'Kanban', icon: <Columns3 className="h-3.5 w-3.5" /> },
                { id: 'table', label: 'Tabelle', icon: <Table2 className="h-3.5 w-3.5" /> },
                { id: 'gallery', label: 'Galerie', icon: <LayoutGrid className="h-3.5 w-3.5" /> },
                { id: 'calendar', label: 'Kalender', icon: <CalendarDays className="h-3.5 w-3.5" /> },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={layout === tab.id}
                onClick={() => setLayout(tab.id)}
                className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  layout === tab.id
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {layout === tab.id && (
                  <motion.span
                    layoutId="db-layout-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-white/15 shadow-sm"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  {tab.icon}
                  {tab.label}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Objekte filtern…"
                aria-label="Datenbank durchsuchen"
                className="w-44 sm:w-56 rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/70 pl-8 pr-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>

            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                filtersOpen || activeFilterCount > 0
                  ? 'border-zinc-900/20 dark:border-white/20 bg-zinc-900/[0.06] dark:bg-white/[0.09] text-zinc-900 dark:text-white'
                  : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filter
              {activeFilterCount > 0 && (
                <span className="tabular-nums text-[11px] font-semibold">({activeFilterCount})</span>
              )}
            </button>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                Zurücksetzen
              </button>
            )}

            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              type="button"
              onClick={() => {
                const created = createNote({
                  title: 'Neues Datenbank-Objekt',
                  objectType: typeFilter !== 'all' ? (typeFilter as ObjectType) : 'Projekt',
                  status: statusFilter !== 'all' ? (statusFilter as NoteStatus) : 'Aktiv',
                });
                openNoteInEditor(created.id);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-3 py-1.5 text-xs font-medium text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
            >
              <Plus className="h-3.5 w-3.5" />
              Neues Objekt
            </motion.button>
          </div>
        </div>

        {/* Progressive-Disclosure Filter Controls */}
        <AnimatePresence initial={false}>
          {filtersOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={SPRING_SNAPPY}
              className="overflow-hidden"
            >
              <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200/70 dark:border-white/[0.07] pt-3 text-xs">
                <select
                  value={folderFilter}
                  onChange={(e) => setFolderFilter(e.target.value)}
                  aria-label="Nach Ordner filtern"
                  className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white/80 dark:bg-zinc-900/80 px-2.5 py-1.5 text-zinc-700 dark:text-zinc-200"
                >
                  <option value="all">Alle Ordner</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>

                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  aria-label="Nach Objekttyp filtern"
                  className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white/80 dark:bg-zinc-900/80 px-2.5 py-1.5 text-zinc-700 dark:text-zinc-200"
                >
                  <option value="all">Alle Typen</option>
                  {OBJECT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Nach Status filtern"
                  className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white/80 dark:bg-zinc-900/80 px-2.5 py-1.5 text-zinc-700 dark:text-zinc-200"
                >
                  <option value="all">Alle Status</option>
                  {STATUS_COLUMNS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>

                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  aria-label="Nach Priorität filtern"
                  className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white/80 dark:bg-zinc-900/80 px-2.5 py-1.5 text-zinc-700 dark:text-zinc-200"
                >
                  <option value="all">Alle Prioritäten</option>
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>

                <select
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  aria-label="Nach Tag filtern"
                  className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white/80 dark:bg-zinc-900/80 px-2.5 py-1.5 text-zinc-700 dark:text-zinc-200"
                >
                  <option value="all">Alle Tags</option>
                  {allTags.map((t) => (
                    <option key={t.tag} value={t.tag}>
                      #{t.tag} ({t.count})
                    </option>
                  ))}
                </select>

                <select
                  value={aiFilter}
                  onChange={(e) => setAiFilter(e.target.value as 'all' | 'visible' | 'blinded')}
                  aria-label="Nach KI-Freigabe filtern"
                  className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white/80 dark:bg-zinc-900/80 px-2.5 py-1.5 text-zinc-700 dark:text-zinc-200"
                >
                  <option value="all">KI-Status: Alle</option>
                  <option value="visible">KI-Sichtbar</option>
                  <option value="blinded">KI-Sperrzone (Privat)</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'updated' | 'title' | 'priority')}
                  aria-label="Sortierung"
                  className="ml-auto rounded-lg border border-zinc-200 dark:border-white/10 bg-white/80 dark:bg-zinc-900/80 px-2.5 py-1.5 text-zinc-700 dark:text-zinc-200"
                >
                  <option value="updated">Sortiert: Zuletzt geändert</option>
                  <option value="priority">Sortiert: Priorität</option>
                  <option value="title">Sortiert: Titel (A–Z)</option>
                </select>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </GlassSurface>

      {/* 1. KANBAN BOARD */}
      {layout === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {STATUS_COLUMNS.map((colStatus) => {
            const colItems = rows.filter((n) => n.status === colStatus);
            const nextStatusIdx = (STATUS_COLUMNS.indexOf(colStatus) + 1) % STATUS_COLUMNS.length;
            const nextStatus = STATUS_COLUMNS[nextStatusIdx];

            return (
              <div
                key={colStatus}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedNoteId) {
                    const target = notes.find((n) => n.id === draggedNoteId);
                    if (target) moveNoteStatus(target, colStatus);
                    setDraggedNoteId(null);
                  }
                }}
                className="flex flex-col rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-100/50 dark:bg-white/[0.02] p-3 min-h-[380px]"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {colStatus}
                  </h3>
                  <span className="text-xs text-slate-400 tabular-nums">{colItems.length}</span>
                </div>

                <div className="flex-1 space-y-2.5">
                  {colItems.slice(0, kanbanLimit).map((item) => (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDraggedNoteId(item.id)}
                      onDragEnd={() => setDraggedNoteId(null)}
                      className="cursor-grab active:cursor-grabbing"
                    >
                      <GlassSurface tint={item.tint} className="rounded-xl p-3">
                        <button
                          type="button"
                          onClick={() => openNoteInEditor(item.id)}
                          className="text-left text-sm font-semibold text-slate-900 dark:text-slate-50 hover:text-sky-500 transition-colors"
                        >
                          {item.title}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{item.objectType}</span>
                          <span aria-hidden="true">·</span>
                          <span>{folderMap[item.folderId] ?? 'Alltag'}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              item.priority === 'Hoch'
                                ? 'text-rose-500 font-medium'
                                : item.priority === 'Mittel'
                                  ? 'text-amber-500'
                                  : 'text-slate-400'
                            }
                          >
                            {item.priority}
                          </span>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between border-t border-slate-200/60 dark:border-white/[0.07] pt-2 text-[11px]">
                          <span className="text-slate-400">
                            {item.aiBlinded ? '🛡️ KI-Unsichtbar' : item.tags.slice(0, 2).map((t) => `#${t}`).join(' ')}
                          </span>
                          <button
                            type="button"
                            onClick={() => moveNoteStatus(item, nextStatus)}
                            title={`Nach „${nextStatus}“ verschieben`}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sky-600 dark:text-sky-400 hover:bg-sky-500/10"
                          >
                            {nextStatus}
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      </GlassSurface>
                    </div>
                  ))}

                  {colItems.length > kanbanLimit && (
                    <button
                      type="button"
                      onClick={() => setKanbanLimit((n) => n + DB_KANBAN_PAGE_SIZE)}
                      className="w-full rounded-xl border border-dashed border-slate-300 dark:border-white/15 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/[0.06] transition-colors"
                    >
                      +{Math.min(DB_KANBAN_PAGE_SIZE, colItems.length - kanbanLimit)} weitere laden ({colItems.length - kanbanLimit} verbleibend)
                    </button>
                  )}

                  {colItems.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-300/70 dark:border-white/10 p-5 text-center text-xs text-slate-400">
                      Karte hierher ziehen
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 2. VIRTUALIZED INLINE EDITABLE TABLE */}
      {layout === 'table' && (
        <GlassSurface className="rounded-2xl overflow-hidden">
          <div
            ref={tableScrollRef}
            onScroll={(e) => setTableScrollTop(e.currentTarget.scrollTop)}
            data-testid="database-table-scroll"
            className="max-h-[560px] overflow-auto"
          >
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[var(--aether-surface)]">
                <tr className="border-b border-slate-200/70 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 font-medium">Titel</th>
                  <th className="px-3 py-3 font-medium">Ordner</th>
                  <th className="px-3 py-3 font-medium">Typ</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Priorität</th>
                  <th className="px-3 py-3 font-medium">Fälligkeit</th>
                  <th className="px-3 py-3 font-medium">KI-Schutz</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
                {tableVirtual.offsetTop > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={7} style={{ height: `${tableVirtual.offsetTop}px`, padding: 0 }} />
                  </tr>
                )}
                {visibleTableRows.map((item) => (
                  <tr
                    key={item.id}
                    data-testid="database-table-row"
                    style={{ height: `${DB_TABLE_ROW_HEIGHT}px` }}
                    className="hover:bg-slate-100/60 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">
                      <button
                        type="button"
                        onClick={() => openNoteInEditor(item.id)}
                        className="text-left hover:text-sky-500 transition-colors"
                      >
                        {item.title}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-slate-500 dark:text-slate-400">
                      {folderMap[item.folderId] ?? 'Alltag'}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                      {item.objectType}
                    </td>
                    <td className="px-3 py-2">
                      <select
                        aria-label={`Status für ${item.title}`}
                        value={item.status}
                        onChange={(e) =>
                          updateNote(item.id, { status: e.target.value as NoteStatus })
                        }
                        className="rounded-md border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-900/80 px-2 py-1 text-xs"
                      >
                        {STATUS_COLUMNS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        aria-label={`Priorität für ${item.title}`}
                        value={item.priority}
                        onChange={(e) =>
                          updateNote(item.id, { priority: e.target.value as NotePriority })
                        }
                        className="rounded-md border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-900/80 px-2 py-1 text-xs"
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      <input
                        type="date"
                        aria-label={`Fälligkeit für ${item.title}`}
                        value={item.dueDate ?? ''}
                        onChange={(e) =>
                          updateNote(item.id, { dueDate: e.target.value || undefined })
                        }
                        className="rounded-md border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-900/80 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => updateNote(item.id, { aiBlinded: !item.aiBlinded })}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                          item.aiBlinded
                            ? 'bg-rose-500/15 text-rose-500'
                            : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10'
                        }`}
                      >
                        {item.aiBlinded ? (
                          <>
                            <EyeOff className="h-3 w-3" /> KI-Privat
                          </>
                        ) : (
                          <>
                            <Eye className="h-3 w-3" /> Freigegeben
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
                {tableBottomSpacerHeight > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={7} style={{ height: `${tableBottomSpacerHeight}px`, padding: 0 }} />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-400">
              Keine Objekte entsprechen den aktiven Filtern.
            </div>
          )}
        </GlassSurface>
      )}

      {/* 3. GALLERY VIEW (progressive window for 5,000+ notes) */}
      {layout === 'gallery' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {rows.slice(0, galleryLimit).map((item) => (
              <GlassSurface
                key={item.id}
                tint={item.tint}
                onClick={() => openNoteInEditor(item.id)}
                className="rounded-2xl p-4 cursor-pointer hover:shadow-xl transition-shadow"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    {item.title}
                  </h3>
                  {item.aiBlinded && <ShieldAlert className="h-4 w-4 shrink-0 text-rose-500" />}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {folderMap[item.folderId] ?? 'Alltag'} · {item.objectType} · {item.status} ·{' '}
                  {item.priority}
                </div>
                <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
                  {item.blocks.find((b) => b.content)?.content || 'Keine Vorschau'}
                </p>
              </GlassSurface>
            ))}
          </div>
          {rows.length > galleryLimit && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setGalleryLimit((n) => n + DB_GALLERY_PAGE_SIZE)}
                className="rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-[var(--aether-accent)]/50 transition-colors"
              >
                +{Math.min(DB_GALLERY_PAGE_SIZE, rows.length - galleryLimit)} weitere Karten laden ({rows.length - galleryLimit} verbleibend)
              </button>
            </div>
          )}
        </div>
      )}

      {/* 4. CALENDAR VIEW */}
      {layout === 'calendar' && (
        <div className="space-y-4">
          <GlassSurface className="rounded-2xl p-4">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-[var(--aether-accent)]" />
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {calendarMonth.toLocaleDateString('de-DE', {
                    month: 'long',
                    year: 'numeric',
                  })}
                </h3>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  }}
                  className="rounded-lg border border-[var(--aether-border)] px-2.5 py-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  Heute
                </button>
                <button
                  type="button"
                  aria-label="Vorheriger Monat"
                  onClick={() =>
                    setCalendarMonth(
                      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1)
                    )
                  }
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/10"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Nächster Monat"
                  onClick={() =>
                    setCalendarMonth(
                      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1)
                    )
                  }
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/10"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-zinc-400 mb-1.5">
              {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell.iso) {
                  return <div key={`empty-${idx}`} className="min-h-[92px] rounded-xl bg-transparent" />;
                }
                const dayItems = itemsByDate.get(cell.iso) ?? [];
                const isToday = cell.iso === todayIso;
                return (
                  <div
                    key={cell.iso}
                    className={`group flex min-h-[92px] flex-col rounded-xl border p-2 transition-colors ${
                      isToday
                        ? 'border-[var(--aether-accent)] bg-[var(--aether-accent-soft)]/50'
                        : 'border-[var(--aether-border)] bg-[var(--aether-surface)]/70 hover:border-zinc-300 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span
                        className={`text-[11px] tabular-nums ${
                          isToday
                            ? 'font-bold text-[var(--aether-accent)]'
                            : 'font-medium text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {cell.day}
                      </span>
                      <button
                        type="button"
                        aria-label={`Neues Objekt am ${cell.iso} anlegen`}
                        title="Eintrag für diesen Tag erstellen"
                        onClick={() => {
                          const created = createNote({
                            title: `Eintrag ${cell.iso.slice(8, 10)}.${cell.iso.slice(5, 7)}.`,
                            objectType: typeFilter !== 'all' ? (typeFilter as ObjectType) : 'Aufgabe',
                            status: 'Aktiv',
                            dueDate: cell.iso,
                          });
                          openNoteInEditor(created.id);
                        }}
                        className="rounded p-0.5 text-zinc-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-zinc-200/70 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white transition-all"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="space-y-1 overflow-hidden">
                      {dayItems.slice(0, 3).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => openNoteInEditor(item.id)}
                          className="flex w-full items-center gap-1 rounded-md bg-zinc-900/[0.06] dark:bg-white/[0.08] px-1.5 py-0.5 text-left text-[11px] text-zinc-800 dark:text-zinc-100 hover:bg-[var(--aether-accent-soft)] hover:text-[var(--aether-accent)] transition-colors"
                        >
                          {item.icon && <span className="shrink-0 text-[10px]">{item.icon}</span>}
                          <span className="truncate font-medium">{item.title}</span>
                        </button>
                      ))}
                      {dayItems.length > 3 && (
                        <div className="px-1 text-[10px] text-zinc-400 tabular-nums">
                          +{dayItems.length - 3} weitere
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </GlassSurface>

          {undatedRows.length > 0 && (
            <GlassSurface className="rounded-2xl p-4">
              <div className="mb-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                  Ohne Fälligkeitsdatum ({undatedRows.length})
                </span>
                <span className="text-zinc-400">Zum Terminieren anklicken</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {undatedRows.slice(0, 12).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openNoteInEditor(item.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-2.5 py-1.5 text-xs text-zinc-700 dark:text-zinc-200 hover:border-[var(--aether-accent)]/50 transition-colors"
                  >
                    {item.icon && <span>{item.icon}</span>}
                    <span className="max-w-[180px] truncate font-medium">{item.title}</span>
                    <span className="text-[10px] text-zinc-400">{item.objectType}</span>
                  </button>
                ))}
              </div>
            </GlassSurface>
          )}
        </div>
      )}
    </div>
  );
}
