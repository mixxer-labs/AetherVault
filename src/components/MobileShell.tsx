import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Bell,
  Bot,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronRight,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  GitBranch,
  Layers,
  Lock,
  Moon,
  MoreHorizontal,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Table2,
  Trash2,
  Waypoints,
  Wifi,
  X,
} from 'lucide-react';
import type { NoteBlock, SmartArea, VaultNote } from '../types';
import { useVault } from '../context/VaultContext';
import { getTodayIso } from '../data/seedVault';
import { computeNoteMetrics, NOTE_TEMPLATES } from '../utils/noteStats';
import { SPRING_BOUNCY, SPRING_FLUID, SPRING_SNAPPY } from '../utils/motion';
import { computePillScrubState } from '../utils/pillScrub';
import { resolveScrollNavVisibility } from '../utils/scrollNav';
import { AetherLogo } from './AetherLogo';
import { BlockEditor } from './BlockEditor';
import { DatabaseView } from './DatabaseView';
import { GraphView } from './GraphView';
import { CanvasView } from './CanvasView';

type MobileTab = 'notes' | 'today' | 'search' | 'folders';
type MobileExtraView = 'database' | 'graph' | 'canvas' | null;

const MOBILE_TAB_ORDER: MobileTab[] = ['notes', 'today', 'search', 'folders'];

export function MobileShell() {
  const {
    theme,
    toggleTheme,
    notes,
    filteredNotes,
    trashedNotes,
    trashCount,
    folders,
    allTags,
    smartArea,
    setSmartArea,
    selectedFolderId,
    setSelectedFolderId,
    selectedTag,
    setSelectedTag,
    setSelectedObjectType,
    searchQuery,
    setSearchQuery,
    setActiveNoteId,
    createNote,
    createNoteFromTemplate,
    createFolder,
    updateNote,
    restoreNote,
    permanentlyDeleteNote,
    emptyTrash,
    getOrCreateDailyNote,
    rolloverOpenTasksToDaily,
    openSettings,
    setSecurityModalOpen,
    setP2pModalOpen,
    setMcpModalOpen,
    mcpApprovals,
    pushToast,
  } = useVault();

  const [activeTab, setActiveTab] = useState<MobileTab>('notes');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [extraView, setExtraView] = useState<MobileExtraView>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [composeSheetOpen, setComposeSheetOpen] = useState(false);
  const [navVisible, setNavVisible] = useState(true);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastScrollYRef = useRef(0);
  const navVisibleRef = useRef(true);
  navVisibleRef.current = navVisible;

  // Tactile iOS 26 Liquid Glass Pill Scrub State
  const pillTrackRef = useRef<HTMLDivElement | null>(null);
  const [pillTrackWidth, setPillTrackWidth] = useState(288);
  const [scrubState, setScrubState] = useState<{
    active: boolean;
    lensLeftPx: number;
    slotWidthPx: number;
    stretchX: number;
    stretchY: number;
    hoveredIdx: number;
  }>({
    active: false,
    lensLeftPx: 0,
    slotWidthPx: 72,
    stretchX: 1,
    stretchY: 1,
    hoveredIdx: 0,
  });
  const scrubPointerIdRef = useRef<number | null>(null);
  const lastPointerXRef = useRef<number | null>(null);

  useEffect(() => {
    const el = pillTrackRef.current;
    if (!el) return;
    const syncWidth = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setPillTrackWidth(w);
    };
    syncWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [editingNoteId]);

  const applyPillPointer = (clientX: number, isStart = false) => {
    const el = pillTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;

    const velocityPx =
      !isStart && lastPointerXRef.current !== null ? clientX - lastPointerXRef.current : 0;
    lastPointerXRef.current = clientX;

    const computed = computePillScrubState({
      clientX,
      trackLeft: rect.left,
      trackWidth: rect.width,
      tabCount: MOBILE_TAB_ORDER.length,
      velocityPx,
    });

    setPillTrackWidth(rect.width);
    setScrubState({
      active: true,
      lensLeftPx: computed.lensLeftPx,
      slotWidthPx: computed.slotWidthPx,
      stretchX: computed.stretchX,
      stretchY: computed.stretchY,
      hoveredIdx: computed.tabIndex,
    });

    const targetTab = MOBILE_TAB_ORDER[computed.tabIndex];
    if (targetTab && (targetTab !== activeTab || extraView !== null)) {
      setExtraView(null);
      setActiveTab(targetTab);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(5);
      }
    }
  };

  const handlePillPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    scrubPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events without active pointer
    }
    applyPillPointer(e.clientX, true);
  };

  const handlePillPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubPointerIdRef.current !== e.pointerId) return;
    applyPillPointer(e.clientX, false);
  };

  const endPillScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubPointerIdRef.current !== e.pointerId) return;
    scrubPointerIdRef.current = null;
    lastPointerXRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    setScrubState((prev) => ({ ...prev, active: false, stretchX: 1, stretchY: 1 }));
  };

  // Reset floating pill visibility & scroll position cleanly when switching tabs/views
  useEffect(() => {
    setNavVisible(true);
    lastScrollYRef.current = 0;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [activeTab, extraView, editingNoteId]);

  const handleScrollPosition = (currentY: number) => {
    const prevY = lastScrollYRef.current;
    const nextVisible = resolveScrollNavVisibility({
      prevVisible: navVisibleRef.current,
      prevScrollY: prevY,
      currentScrollY: currentY,
    });
    if (nextVisible !== navVisibleRef.current) {
      setNavVisible(nextVisible);
    }
    if (Math.abs(currentY - prevY) >= 4 || currentY <= 24) {
      lastScrollYRef.current = Math.max(0, currentY);
    }
  };

  // Also observe window scroll in case an outer viewport scrolls
  useEffect(() => {
    const onWindowScroll = () => {
      handleScrollPosition(window.scrollY || document.documentElement.scrollTop || 0);
    };
    window.addEventListener('scroll', onWindowScroll, { passive: true });
    return () => window.removeEventListener('scroll', onWindowScroll);
  }, []);

  // Quick-capture sheet inputs
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBody, setQuickBody] = useState('');
  const [quickChecklist, setQuickChecklist] = useState(false);

  // Inline folder creation
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const todayIso = getTodayIso();
  const [selectedMobileDate, setSelectedMobileDate] = useState(todayIso);
  const [quickTaskText, setQuickTaskText] = useState('');
  const pendingApprovalsCount = mcpApprovals.filter((a) => a.status === 'pending').length;

  // Build interactive 7-day week strip around today (Mon–Sun of current week)
  const weekDays = useMemo(() => {
    const base = new Date(`${todayIso}T12:00:00`);
    const dayOfWeek = (base.getDay() + 6) % 7; // Mon = 0
    const monday = new Date(base);
    monday.setDate(base.getDate() - dayOfWeek);

    const activeDates = new Set<string>();
    for (const n of notes) {
      if (n.deleted) continue;
      if (n.dailyDate) activeDates.add(n.dailyDate);
      if (n.dueDate) activeDates.add(n.dueDate);
      if (n.reminderAt) activeDates.add(n.reminderAt.slice(0, 10));
    }

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      return {
        iso,
        shortDay: d.toLocaleDateString('de-DE', { weekday: 'short' }).slice(0, 2),
        dayNum: d.getDate(),
        isToday: iso === todayIso,
        hasActivity: activeDates.has(iso),
      };
    });
  }, [todayIso, notes]);

  const handleQuickAddTodayTask = (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickTaskText.trim();
    if (!text) return;
    const daily = getOrCreateDailyNote(selectedMobileDate);
    const newBlock: NoteBlock = {
      id: `mtask_${Date.now().toString(36)}`,
      type: 'todo',
      checked: false,
      content: text,
    };
    updateNote(daily.id, { blocks: [...daily.blocks, newBlock] });
    setQuickTaskText('');
    pushToast('Aufgabe hinzugefügt', text, 'success');
  };

  const editingNote = useMemo(
    () => (editingNoteId ? notes.find((n) => n.id === editingNoteId && !n.deleted) ?? null : null),
    [editingNoteId, notes]
  );

  const openNoteMobile = (id: string) => {
    setActiveNoteId(id);
    setEditingNoteId(id);
    setExtraView(null);
  };

  const handleQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = quickBody
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const blocks: NoteBlock[] = quickChecklist
      ? (lines.length ? lines : [quickTitle.trim() || 'Neue Aufgabe']).map((line, i) => ({
          id: `mq_${Date.now()}_${i}`,
          type: 'todo',
          checked: false,
          content: line,
        }))
      : (lines.length ? lines : ['']).map((line, i) => ({
          id: `mq_${Date.now()}_${i}`,
          type: 'paragraph',
          content: line,
        }));

    const created = createNote({
      title: quickTitle.trim() || lines[0]?.slice(0, 42) || 'Neue Notiz',
      blocks,
    });

    setQuickTitle('');
    setQuickBody('');
    setQuickChecklist(false);
    setComposeSheetOpen(false);
    pushToast('Notiz gespeichert', 'Lokal im Tresor abgelegt.', 'success');
    if (!quickBody.trim()) {
      openNoteMobile(created.id);
    }
  };

  const handleAddFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) {
      setAddingFolder(false);
      return;
    }
    createFolder(newFolderName.trim());
    setNewFolderName('');
    setAddingFolder(false);
  };

  const folderNameById = useMemo(
    () => Object.fromEntries(folders.map((f) => [f.id, f.name])),
    [folders]
  );

  const openTodos = useMemo(() => {
    const items: { note: VaultNote; block: NoteBlock }[] = [];
    for (const n of notes) {
      if (n.deleted) continue;
      for (const b of n.blocks) {
        if (b.type === 'todo' && !b.checked) {
          items.push({ note: n, block: b });
        }
      }
    }
    return items;
  }, [notes]);

  const upcomingReminders = useMemo(
    () =>
      notes
        .filter((n) => !n.deleted && n.reminderAt)
        .sort((a, b) => (a.reminderAt ?? '').localeCompare(b.reminderAt ?? '')),
    [notes]
  );

  const activeFilterLabel = useMemo(() => {
    if (smartArea === 'trash') return 'Papierkorb';
    if (selectedFolderId) return folderNameById[selectedFolderId] ?? 'Ordner';
    if (selectedTag) return `#${selectedTag}`;
    if (smartArea === 'pinned') return 'Angepinnt';
    if (smartArea === 'tasks') return 'Aufgaben';
    if (smartArea === 'ai-blinded') return 'Privat';
    return null;
  }, [selectedFolderId, folderNameById, selectedTag, smartArea]);

  const clearFilters = () => {
    setSmartArea('all');
    setSelectedFolderId(null);
    setSelectedTag(null);
    setSelectedObjectType(null);
  };

  const headerTitle = editingNote
    ? ''
    : extraView === 'database'
      ? 'Datenbank'
      : extraView === 'graph'
        ? 'Wissensgraph'
        : extraView === 'canvas'
          ? 'Canvas'
          : activeTab === 'today'
            ? 'Heute'
            : activeTab === 'search'
              ? 'Suche'
              : activeTab === 'folders'
                ? 'Ordner'
                : activeFilterLabel ?? 'Notizen';

  const renderNoteRow = (note: VaultNote) => {
    const snippet =
      note.blocks.find((b) => b.content && b.type !== 'divider')?.content ?? 'Leere Notiz';
    const timeLabel = new Date(note.updatedAt).toLocaleDateString('de-DE', {
      day: '2-digit',
      month: 'short',
    });
    const metrics = computeNoteMetrics(note.blocks);

    return (
      <button
        key={note.id}
        type="button"
        onClick={() => openNoteMobile(note.id)}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-zinc-200/60 dark:active:bg-white/[0.06] transition-colors"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {note.icon && (
              <span className="shrink-0 text-base leading-none" aria-hidden="true">
                {note.icon}
              </span>
            )}
            {note.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-sky-500" />}
            {note.aiBlinded && <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-500" />}
            <span className="truncate text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
              {note.title}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[13px] text-zinc-500 dark:text-zinc-400">
            {snippet}
          </p>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-400 tabular-nums">
            <span>{timeLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{folderNameById[note.folderId] ?? 'Alltag'}</span>
            {metrics.todoTotal > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5">
                  <CheckSquare className="h-3 w-3" />
                  {metrics.todoCompleted}/{metrics.todoTotal}
                </span>
              </>
            )}
            {note.reminderAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                  <Bell className="h-3 w-3" />
                  {new Date(note.reminderAt).toLocaleTimeString('de-DE', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </>
            )}
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 dark:text-zinc-600" />
      </button>
    );
  };

  return (
    <div
      ref={scrollContainerRef}
      onScroll={(e) => handleScrollPosition(e.currentTarget.scrollTop)}
      data-testid="mobile-scroll-container"
      className="flex h-[100dvh] w-full flex-col overflow-y-auto overscroll-y-contain bg-[var(--aether-bg)] text-[var(--aether-text)]"
    >
      {/* Compact Native-Style Mobile Top Bar (52px) */}
      <header className="sticky top-0 z-30 flex h-13 shrink-0 items-center justify-between border-b border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-bg)]/90 backdrop-blur-md px-3">
        {editingNote || extraView ? (
          <button
            type="button"
            onClick={() => {
              setEditingNoteId(null);
              setExtraView(null);
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-sky-600 dark:text-sky-400 active:opacity-70"
          >
            <ArrowLeft className="h-4 w-4" />
            Zurück
          </button>
        ) : (
          <div className="flex min-w-0 items-center gap-2 pl-1">
            <h1 className="truncate text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              {headerTitle}
            </h1>
            {activeTab === 'notes' && activeFilterLabel && (
              <button
                type="button"
                onClick={clearFilters}
                aria-label="Filter zurücksetzen"
                className="inline-flex items-center gap-0.5 rounded-full bg-zinc-200/80 dark:bg-white/10 px-2 py-0.5 text-[11px] text-zinc-600 dark:text-zinc-300"
              >
                <X className="h-3 w-3" />
                Alle
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-1">
          {!editingNote && !extraView && (
            <button
              type="button"
              onClick={() => setSecurityModalOpen(true)}
              aria-label="Privatsphäre-Zentrum öffnen (100% Lokal)"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-emerald-600 dark:text-emerald-400"
              title="100% Lokal • 0 Cloud-Calls"
            >
              <Lock className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-label="Tresor und weitere Werkzeuge öffnen"
            className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 active:bg-zinc-200/70 dark:active:bg-white/10"
          >
            <MoreHorizontal className="h-5 w-5" />
            {pendingApprovalsCount > 0 && (
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-500" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Main Content Area */}
      <main className={`flex-1 ${editingNote ? 'pb-6' : 'pb-28'}`}>
        {/* LEVEL 2: Full-Screen Mobile Note Editor */}
        {editingNote ? (
          <div className="h-[calc(100vh-3.25rem)] p-2">
            <BlockEditor note={editingNote} compactHeader />
          </div>
        ) : extraView === 'database' ? (
          <div className="p-3">
            <DatabaseView />
          </div>
        ) : extraView === 'graph' ? (
          <div className="p-3">
            <GraphView />
          </div>
        ) : extraView === 'canvas' ? (
          <div className="p-3">
            <CanvasView />
          </div>
        ) : (
          <motion.div
            key={activeTab}
            initial={{ opacity: 0.55, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {/* TAB 1: NOTIZEN (Clean Apple-Notes Tap List + Quick Filters & Trash) */}
            {activeTab === 'notes' && (
              <div className="px-3 pt-3 space-y-4">
                {/* Horizontal Quick-Filter Strip (when browsing root notes) */}
                {!selectedFolderId && !selectedTag && smartArea !== 'trash' && (
                  <div
                    role="tablist"
                    aria-label="Schnellfilter"
                    className="flex items-center gap-1.5 overflow-x-auto px-0.5 pb-0.5"
                  >
                    {(
                      [
                        { id: 'all' as SmartArea, label: 'Alle' },
                        { id: 'pinned' as SmartArea, label: 'Angepinnt' },
                        { id: 'tasks' as SmartArea, label: 'Aufgaben' },
                        { id: 'ai-blinded' as SmartArea, label: 'Privat' },
                      ] as const
                    ).map((f) => {
                      const active = smartArea === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSmartArea(f.id)}
                          className={`shrink-0 min-h-[34px] rounded-full px-3.5 text-xs font-medium transition-colors ${
                            active
                              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                              : 'border border-zinc-200/80 dark:border-white/[0.08] bg-[var(--aether-surface)] text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {smartArea === 'trash' ? (
                  <div className="space-y-3">
                    {trashedNotes.length > 0 && (
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs text-zinc-500 tabular-nums">
                          {trashedNotes.length}{' '}
                          {trashedNotes.length === 1 ? 'Notiz' : 'Notizen'} im Papierkorb
                        </span>
                        <button
                          type="button"
                          onClick={emptyTrash}
                          className="text-xs font-medium text-rose-500"
                        >
                          Papierkorb leeren
                        </button>
                      </div>
                    )}

                    {trashedNotes.length === 0 ? (
                      <div className="py-16 text-center px-6">
                        <Trash2 className="mx-auto h-8 w-8 text-zinc-400" />
                        <p className="mt-3 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                          Der Papierkorb ist leer
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-surface)] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                        {trashedNotes.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 px-4 py-3.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                                {item.title}
                              </div>
                              <div className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                                Gelöscht am{' '}
                                {new Date(item.deletedAt ?? item.updatedAt).toLocaleDateString(
                                  'de-DE'
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => restoreNote(item.id)}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-3 text-xs font-medium text-white dark:text-zinc-900"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Zurück
                              </button>
                              <button
                                type="button"
                                aria-label="Endgültig löschen"
                                onClick={() => permanentlyDeleteNote(item.id)}
                                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-rose-500 active:bg-rose-500/10"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : filteredNotes.length === 0 ? (
                  <div className="py-16 text-center px-6">
                    <FileText className="mx-auto h-8 w-8 text-zinc-400" />
                    <p className="mt-3 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                      Keine Notizen in dieser Ansicht
                    </p>
                    <p className="mt-1 text-xs text-zinc-500">
                      Tippe unten rechts auf +, um sofort eine Notiz anzulegen.
                    </p>
                  </div>
                ) : (
                  <>
                    {filteredNotes.some((n) => n.pinned) && (
                      <section aria-label="Angepinnte Notizen">
                        <div className="mb-1.5 px-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                          Angepinnt
                        </div>
                        <div className="overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-surface)] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                          {filteredNotes.filter((n) => n.pinned).map(renderNoteRow)}
                        </div>
                      </section>
                    )}

                    {filteredNotes.some((n) => !n.pinned) && (
                      <section aria-label="Weitere Notizen">
                        <div className="mb-1.5 px-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                          Notizen
                        </div>
                        <div className="overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-surface)] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                          {filteredNotes.filter((n) => !n.pinned).map(renderNoteRow)}
                        </div>
                      </section>
                    )}
                  </>
                )}
              </div>
            )}

            {/* TAB 2: HEUTE (Focused Mobile Daily Hub with 7-Day Strip + Inline Quick Task) */}
            {activeTab === 'today' && (
              <div className="px-4 pt-3.5 space-y-4">
                {/* Interactive 7-Day Horizontal Week Strip */}
                <div
                  data-testid="mobile-week-strip"
                  className="grid grid-cols-7 gap-1 rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-surface)] p-1.5"
                >
                  {weekDays.map((day) => {
                    const selected = day.iso === selectedMobileDate;
                    return (
                      <button
                        key={day.iso}
                        type="button"
                        onClick={() => setSelectedMobileDate(day.iso)}
                        className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-xl transition-colors tabular-nums ${
                          selected
                            ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                            : day.isToday
                              ? 'bg-zinc-900/[0.06] dark:bg-white/[0.08] text-zinc-900 dark:text-zinc-100'
                              : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        <span className="text-[10px] font-medium uppercase">{day.shortDay}</span>
                        <span className="text-sm font-semibold">{day.dayNum}</span>
                        <span
                          className={`h-1 w-1 rounded-full ${
                            day.hasActivity
                              ? selected
                                ? 'bg-white dark:bg-zinc-900'
                                : 'bg-sky-500'
                              : 'bg-transparent'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Selected Day's Daily Note Card */}
                <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-surface)] p-4">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {new Date(`${selectedMobileDate}T12:00:00`).toLocaleDateString('de-DE', {
                      weekday: 'long',
                      day: '2-digit',
                      month: 'long',
                    })}
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-zinc-900 dark:text-zinc-50">
                    {selectedMobileDate === todayIso ? 'Deine Tagesnotiz' : 'Tagesnotiz'}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Halte Gedanken, Tagesziele und offene Aufgaben an einem ruhigen Ort fest.
                  </p>
                  <div className="mt-3.5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const daily = getOrCreateDailyNote(selectedMobileDate);
                        openNoteMobile(daily.id);
                      }}
                      className="flex-1 min-h-[44px] rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium px-3"
                    >
                      Tagesnotiz öffnen
                    </button>
                    <button
                      type="button"
                      onClick={() => rolloverOpenTasksToDaily(selectedMobileDate)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-white/10 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Rollover
                    </button>
                  </div>
                </div>

                {/* Inline Quick-Add Task Input */}
                <form
                  onSubmit={handleQuickAddTodayTask}
                  className="flex items-center gap-2 rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-[var(--aether-surface)] p-1.5 pl-3.5"
                >
                  <input
                    type="text"
                    value={quickTaskText}
                    onChange={(e) => setQuickTaskText(e.target.value)}
                    placeholder="Aufgabe für heute hinzufügen…"
                    aria-label="Neue Aufgabe für heute"
                    className="min-h-[40px] flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Aufgabe speichern"
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 active:scale-95 transition-transform"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </form>

                {/* Open Checklist Tasks (Thumb-tappable!) */}
                <section className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      Offene Aufgaben ({openTodos.length})
                    </h3>
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-surface)] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                    {openTodos.length === 0 ? (
                      <div className="p-5 text-center text-xs text-zinc-400">
                        Alle Aufgaben erledigt.
                      </div>
                    ) : (
                      openTodos.slice(0, 8).map(({ note, block }) => (
                        <div
                          key={`${note.id}-${block.id}`}
                          className="flex items-center gap-3 px-4 py-3"
                        >
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={false}
                            aria-label={`Aufgabe "${block.content}" abhaken`}
                            onClick={() =>
                              updateNote(note.id, {
                                blocks: note.blocks.map((b) =>
                                  b.id === block.id ? { ...b, checked: true } : b
                                ),
                              })
                            }
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-zinc-300 dark:border-zinc-600 active:bg-sky-500 active:border-sky-500 active:text-white"
                          >
                            <Check className="h-3.5 w-3.5 opacity-0" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openNoteMobile(note.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate text-sm text-zinc-800 dark:text-zinc-100">
                              {block.content}
                            </div>
                            <div className="truncate text-[11px] text-zinc-400">{note.title}</div>
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                {/* Upcoming Local Reminders */}
                {upcomingReminders.length > 0 && (
                  <section className="space-y-2">
                    <h3 className="px-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      Lokale Erinnerungen
                    </h3>
                    <div className="overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-surface)] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                      {upcomingReminders.map((rem) => (
                        <button
                          key={rem.id}
                          type="button"
                          onClick={() => openNoteMobile(rem.id)}
                          className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left"
                        >
                          <span className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">
                            {rem.title}
                          </span>
                          <span className="shrink-0 text-xs text-amber-600 dark:text-amber-400 tabular-nums">
                            {rem.reminderAt
                              ? new Date(rem.reminderAt).toLocaleTimeString('de-DE', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* TAB 3: SUCHE (Dedicated First-Class Mobile Search) */}
            {activeTab === 'search' && (
              <div className="px-4 pt-4 space-y-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Notizen, Aufgaben oder Tags suchen…"
                    aria-label="Mobile Suche"
                    className="w-full min-h-[46px] rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[var(--aether-surface)] pl-10 pr-4 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                  />
                </div>

                {/* Horizontal Scrollable Tag Filter Chips */}
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {allTags.slice(0, 10).map(({ tag }) => {
                    const active = selectedTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSelectedTag(active ? null : tag)}
                        className={`shrink-0 min-h-[36px] rounded-xl px-3 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                            : 'border border-zinc-200/80 dark:border-white/10 bg-[var(--aether-surface)] text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        #{tag}
                      </button>
                    );
                  })}
                </div>

                <div className="overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-surface)] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                  {filteredNotes.length === 0 ? (
                    <div className="p-8 text-center text-xs text-zinc-400">
                      Keine Treffer für deine Suche.
                    </div>
                  ) : (
                    filteredNotes.map(renderNoteRow)
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: ORDNER (Clean Drill-Down Directory) */}
            {activeTab === 'folders' && (
              <div className="px-4 pt-4 space-y-5">
                <section className="space-y-1.5">
                  <div className="px-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Bereiche
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-surface)] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                    {[
                      {
                        label: 'Alle Notizen',
                        count: notes.filter((n) => !n.deleted).length,
                        icon: <Layers className="h-4 w-4 text-sky-500" />,
                        onClick: () => {
                          clearFilters();
                          setActiveTab('notes');
                        },
                      },
                      {
                        label: 'Angepinnt',
                        count: notes.filter((n) => !n.deleted && n.pinned).length,
                        icon: <Pin className="h-4 w-4 text-amber-500" />,
                        onClick: () => {
                          clearFilters();
                          setSmartArea('pinned');
                          setActiveTab('notes');
                        },
                      },
                      {
                        label: 'Aufgaben & Erinnerungen',
                        count: openTodos.length,
                        icon: <CheckSquare className="h-4 w-4 text-emerald-500" />,
                        onClick: () => {
                          clearFilters();
                          setSmartArea('tasks');
                          setActiveTab('notes');
                        },
                      },
                      {
                        label: 'KI-Sperrzone (Privat)',
                        count: notes.filter((n) => !n.deleted && n.aiBlinded).length,
                        icon: <ShieldAlert className="h-4 w-4 text-rose-500" />,
                        onClick: () => {
                          clearFilters();
                          setSmartArea('ai-blinded');
                          setActiveTab('notes');
                        },
                      },
                      {
                        label: 'Papierkorb',
                        count: trashCount,
                        icon: <Trash2 className="h-4 w-4 text-zinc-400" />,
                        onClick: () => {
                          clearFilters();
                          setSmartArea('trash');
                          setActiveTab('notes');
                        },
                      },
                    ].map((row) => (
                      <button
                        key={row.label}
                        type="button"
                        onClick={row.onClick}
                        className="flex w-full min-h-[52px] items-center justify-between px-4 py-3 text-left text-sm active:bg-zinc-100 dark:active:bg-white/[0.05]"
                      >
                        <span className="flex items-center gap-3 font-medium text-zinc-800 dark:text-zinc-100">
                          {row.icon}
                          {row.label}
                        </span>
                        <span className="flex items-center gap-1.5 text-xs text-zinc-400 tabular-nums">
                          {row.count}
                          <ChevronRight className="h-4 w-4" />
                        </span>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-1.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      Ordner
                    </span>
                    <button
                      type="button"
                      onClick={() => setAddingFolder((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      Neu
                    </button>
                  </div>

                  {addingFolder && (
                    <form onSubmit={handleAddFolder} className="flex gap-2 pb-1">
                      <input
                        type="text"
                        autoFocus
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        placeholder="Ordnername…"
                        className="flex-1 min-h-[42px] rounded-xl border border-zinc-200 dark:border-white/10 bg-[var(--aether-surface)] px-3 text-sm"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 px-3.5 text-xs font-medium"
                      >
                        Anlegen
                      </button>
                    </form>
                  )}

                  <div className="overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-[var(--aether-surface)] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                    {folders.map((folder) => {
                      const count = notes.filter(
                        (n) => !n.deleted && n.folderId === folder.id
                      ).length;
                      return (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => {
                            clearFilters();
                            setSelectedFolderId(folder.id);
                            setActiveTab('notes');
                          }}
                          className="flex w-full min-h-[52px] items-center justify-between px-4 py-3 text-left text-sm active:bg-zinc-100 dark:active:bg-white/[0.05]"
                        >
                          <span className="flex items-center gap-3 font-medium text-zinc-800 dark:text-zinc-100">
                            <FolderIcon className="h-4 w-4 text-zinc-400" />
                            {folder.name}
                          </span>
                          <span className="flex items-center gap-1.5 text-xs text-zinc-400 tabular-nums">
                            {count}
                            <ChevronRight className="h-4 w-4" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}
          </motion.div>
        )}
      </main>

      {/* Floating Liquid Glass Pill Navigation Bar + Circular Compose Button (Auto-hides on scroll down, reappears on scroll up) */}
      {!editingNote && (
        <motion.div
          data-testid="mobile-floating-nav"
          data-nav-visible={navVisible ? 'true' : 'false'}
          initial={false}
          animate={{
            y: navVisible ? 0 : 104,
            opacity: navVisible ? 1 : 0,
            scale: navVisible ? 1 : 0.96,
          }}
          transition={SPRING_FLUID}
          className="pointer-events-none fixed inset-x-4 bottom-4 z-30 flex items-center justify-center gap-2.5"
        >
          <nav
            aria-label="Mobile Navigation"
            data-testid="mobile-pill-nav"
            data-scrubbing={scrubState.active ? 'true' : 'false'}
            className={`liquid-glass-pill flex h-[60px] flex-1 max-w-[308px] items-center rounded-full p-1.5 select-none touch-none ${
              navVisible ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <div
              ref={pillTrackRef}
              onPointerDown={handlePillPointerDown}
              onPointerMove={handlePillPointerMove}
              onPointerUp={endPillScrub}
              onPointerCancel={endPillScrub}
              className="relative flex h-full w-full items-center touch-none select-none cursor-grab active:cursor-grabbing"
            >
              {/* Continuous Tactile Liquid Glass Refraction Lens */}
              {!extraView && (
                <motion.div
                  aria-hidden="true"
                  data-testid="liquid-glass-lens"
                  initial={false}
                  animate={{
                    x: scrubState.active
                      ? scrubState.lensLeftPx
                      : MOBILE_TAB_ORDER.indexOf(activeTab) *
                        (pillTrackWidth / MOBILE_TAB_ORDER.length),
                    width: pillTrackWidth / MOBILE_TAB_ORDER.length,
                    scaleX: scrubState.active ? scrubState.stretchX : 1,
                    scaleY: scrubState.active ? scrubState.stretchY : 1,
                  }}
                  transition={
                    scrubState.active
                      ? { type: 'spring', stiffness: 580, damping: 32, mass: 0.42 }
                      : { type: 'spring', stiffness: 420, damping: 28, mass: 0.72 }
                  }
                  className={`pointer-events-none absolute inset-y-0 left-0 rounded-full transition-[background,box-shadow,border-color] duration-150 ${
                    scrubState.active ? 'liquid-glass-lens-scrubbing' : 'liquid-glass-lens'
                  }`}
                >
                  {/* Subtle top specular glass light gleam */}
                  <span
                    className={`pointer-events-none absolute inset-x-3 top-[2px] h-[1.5px] rounded-full transition-opacity duration-150 ${
                      scrubState.active
                        ? 'bg-white/90 dark:bg-white/60 opacity-100'
                        : 'bg-white/60 dark:bg-white/25 opacity-70'
                    }`}
                  />
                </motion.div>
              )}

              {(
                [
                  { id: 'notes', label: 'Notizen', icon: <FileText className="h-[18px] w-[18px]" /> },
                  { id: 'today', label: 'Heute', icon: <CalendarDays className="h-[18px] w-[18px]" /> },
                  { id: 'search', label: 'Suche', icon: <Search className="h-[18px] w-[18px]" /> },
                  { id: 'folders', label: 'Ordner', icon: <FolderIcon className="h-[18px] w-[18px]" /> },
                ] as const
              ).map((item, idx) => {
                const active = !extraView && activeTab === item.id;
                const underLens = scrubState.active && scrubState.hoveredIdx === idx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setExtraView(null);
                      setActiveTab(item.id);
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`relative z-10 flex h-full flex-1 flex-col items-center justify-center gap-0.5 rounded-full transition-colors ${
                      active || underLens
                        ? 'text-zinc-950 dark:text-white font-semibold'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    <motion.span
                      animate={{
                        scale: underLens ? 1.12 : active ? 1.03 : 0.96,
                        y: underLens ? -1.5 : 0,
                      }}
                      transition={SPRING_SNAPPY}
                      className="flex flex-col items-center justify-center gap-0.5"
                    >
                      <span>{item.icon}</span>
                      <span className="text-[10px] leading-none">{item.label}</span>
                    </motion.span>
                  </button>
                );
              })}
            </div>
          </nav>

          {!extraView && (
            <motion.button
              whileTap={{ scale: 0.92 }}
              transition={SPRING_SNAPPY}
              type="button"
              onClick={() => setComposeSheetOpen(true)}
              aria-label="Neue Notiz verfassen"
              className={`liquid-glass-pill flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-full text-zinc-900 dark:text-zinc-50 ${
                navVisible ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              <Plus className="h-5 w-5 stroke-[2.25]" />
            </motion.button>
          )}
        </motion.div>
      )}

      {/* Mobile Quick-Capture Bottom Sheet */}
      <AnimatePresence>
        {composeSheetOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end bg-zinc-950/55"
            onClick={() => setComposeSheetOpen(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={SPRING_BOUNCY}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-label="Schnelle Notiz erstellen"
              className="w-full rounded-t-3xl border-t border-zinc-200/80 dark:border-white/10 bg-[var(--aether-surface)] p-5 pb-7 space-y-3"
            >
              <div className="mx-auto h-1.5 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
              {/* 1-Tap Quick Templates */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <span className="inline-flex shrink-0 items-center gap-1 pr-1 text-[11px] font-medium text-zinc-400">
                  <Sparkles className="h-3 w-3 text-[var(--aether-accent)]" />
                  Vorlagen
                </span>
                {NOTE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      const created = createNoteFromTemplate(tpl.id);
                      setComposeSheetOpen(false);
                      if (created) openNoteMobile(created.id);
                    }}
                    className="inline-flex shrink-0 min-h-[34px] items-center gap-1.5 rounded-full border border-zinc-200/80 dark:border-white/10 bg-zinc-100/70 dark:bg-white/[0.05] px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 active:scale-95 transition-transform"
                  >
                    <span aria-hidden="true">{tpl.icon}</span>
                    {tpl.name}
                  </button>
                ))}
              </div>
              <form onSubmit={handleQuickCreate} className="space-y-3">
                <input
                  type="text"
                  autoFocus
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="Titel…"
                  aria-label="Titel der neuen Notiz"
                  className="w-full bg-transparent text-base font-semibold text-zinc-900 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none"
                />
                <textarea
                  rows={4}
                  value={quickBody}
                  onChange={(e) => setQuickBody(e.target.value)}
                  placeholder={
                    quickChecklist
                      ? 'Eine Aufgabe pro Zeile…'
                      : 'Gedanken einfach runterschreiben…'
                  }
                  aria-label="Inhalt der neuen Notiz"
                  className="w-full resize-none bg-transparent text-sm leading-relaxed text-zinc-700 dark:text-zinc-200 placeholder:text-zinc-400 focus:outline-none"
                />
                <div className="flex items-center justify-between pt-2 border-t border-zinc-200/70 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setQuickChecklist((v) => !v)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium ${
                      quickChecklist
                        ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                        : 'text-zinc-500'
                    }`}
                  >
                    <CheckSquare className="h-4 w-4" />
                    Checkliste
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setComposeSheetOpen(false);
                        const created = createNote({ title: quickTitle.trim() || 'Neue Notiz' });
                        setQuickTitle('');
                        setQuickBody('');
                        openNoteMobile(created.id);
                      }}
                      className="min-h-[40px] rounded-xl px-3 text-xs font-medium text-zinc-500"
                    >
                      Vollbild-Editor
                    </button>
                    <button
                      type="submit"
                      className="min-h-[40px] rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 px-4 text-xs font-semibold"
                    >
                      Speichern
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Sheet: Tresor, Sync, MCP & Erweiterte Ansichten */}
      <AnimatePresence>
        {sheetOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end bg-zinc-950/55"
            onClick={() => setSheetOpen(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={SPRING_BOUNCY}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-label="Tresor und Werkzeuge"
              className="w-full rounded-t-3xl border-t border-zinc-200/80 dark:border-white/10 bg-[var(--aether-surface)] p-5 pb-8 space-y-4"
            >
              <div className="mx-auto h-1.5 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <AetherLogo size={28} />
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                      Aether Vault
                    </h2>
                    <p className="text-xs text-zinc-500">100 % lokal · 0 Cloud-Calls</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    toggleTheme();
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-white/10 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200"
                >
                  {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  {theme === 'dark' ? 'Hell' : 'Dunkel'}
                </button>
              </div>

              <div className="overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] divide-y divide-zinc-100 dark:divide-white/[0.06] text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setSheetOpen(false);
                    openSettings('general');
                  }}
                  className="flex w-full min-h-[50px] items-center justify-between px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <Settings className="h-4 w-4 text-[var(--aether-accent)]" />
                    Einstellungen
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSheetOpen(false);
                    setSecurityModalOpen(true);
                  }}
                  className="flex w-full min-h-[50px] items-center justify-between px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <ShieldCheck className="h-4 w-4 text-emerald-500" />
                    Privatsphäre &amp; Verschlüsselung
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSheetOpen(false);
                    setP2pModalOpen(true);
                  }}
                  className="flex w-full min-h-[50px] items-center justify-between px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <Wifi className="h-4 w-4 text-sky-500" />
                    P2P-Geräte-Sync (QR &amp; Mesh)
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSheetOpen(false);
                    setMcpModalOpen(true);
                  }}
                  className="flex w-full min-h-[50px] items-center justify-between px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <Bot className="h-4 w-4 text-violet-500" />
                    Zero-Trust MCP &amp; KI-Agenten
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-zinc-400">
                    {pendingApprovalsCount > 0 && (
                      <span className="rounded-md bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        {pendingApprovalsCount}
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </button>
              </div>

              <div className="space-y-2">
                <div className="px-1 text-xs font-medium text-zinc-500">
                  Erweiterte Desktop-Ansichten
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {(
                    [
                      { id: 'database', label: 'Bases', icon: <Table2 className="h-4 w-4" /> },
                      { id: 'graph', label: 'Graph', icon: <GitBranch className="h-4 w-4" /> },
                      { id: 'canvas', label: 'Canvas', icon: <Waypoints className="h-4 w-4" /> },
                    ] as const
                  ).map((ext) => (
                    <button
                      key={ext.id}
                      type="button"
                      onClick={() => {
                        setSheetOpen(false);
                        setEditingNoteId(null);
                        setExtraView(ext.id);
                      }}
                      className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl border border-zinc-200/80 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-200"
                    >
                      {ext.icon}
                      <span>{ext.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
