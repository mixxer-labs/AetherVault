import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Bell,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronRight,
  CopyPlus,
  EyeOff,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  FolderSync,
  GitBranch,
  Layers,
  Lightbulb,
  Mic,
  Moon,
  MoreHorizontal,
  Pause,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Table2,
  Timer,
  Trash2,
  Waypoints,
  Wifi,
  X,
} from 'lucide-react';
import type { CardTint, NoteBlock, SmartArea, VaultNote } from '../types';
import { useVault } from '../context/VaultContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { getTodayIso } from '../data/seedVault';
import { computeNoteMetrics, NOTE_TEMPLATES } from '../utils/noteStats';
import {
  computeDailyProgress,
  formatRelativeTimeDe,
  getTimeOfDayGreetingDe,
  getTintVisualTokens,
  stripWikilinkBrackets,
} from '../utils/consumerFormat';
import { computeSerendipitySpotlight } from '../utils/knowledgePulse';
import { formatFocusCountdown } from '../utils/focusTimer';
import { formatNoteForShare } from '../utils/playStoreLaunch';
import { SPRING_BOUNCY, SPRING_FLUID, SPRING_SNAPPY } from '../utils/motion';
import { computePillScrubState } from '../utils/pillScrub';
import { resolveScrollNavVisibility } from '../utils/scrollNav';
import { AetherLogo } from './AetherLogo';
import { BlockEditor } from './BlockEditor';
import { DatabaseView } from './DatabaseView';
import { GraphView } from './GraphView';
import { CanvasView } from './CanvasView';
import { ProgressRing } from './ProgressRing';
import { PWAInstallButton } from './PWAInstallButton';

type MobileTab = 'notes' | 'today' | 'search' | 'folders';
type MobileExtraView = 'database' | 'graph' | 'canvas' | null;

const MOBILE_TAB_ORDER: MobileTab[] = ['notes', 'today', 'search', 'folders'];

const QUICK_TINTS: { value: CardTint; dot: string; label: string }[] = [
  { value: 'neutral', dot: 'bg-zinc-400', label: 'Neutral' },
  { value: 'sky', dot: 'bg-sky-400', label: 'Himmel' },
  { value: 'emerald', dot: 'bg-emerald-400', label: 'Smaragd' },
  { value: 'amber', dot: 'bg-amber-400', label: 'Bernstein' },
  { value: 'rose', dot: 'bg-rose-400', label: 'Rosé' },
  { value: 'violet', dot: 'bg-violet-400', label: 'Violett' },
];

interface MobileShellProps {
  onOpenVoice?: () => void;
  onOpenImportHub?: () => void;
  launchNoteId?: string | null;
  launchTab?: 'notes' | 'today' | null;
  onConsumeLaunch?: () => void;
}

export function MobileShell({
  onOpenVoice,
  onOpenImportHub,
  launchNoteId = null,
  launchTab = null,
  onConsumeLaunch,
}: MobileShellProps) {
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
    duplicateNote,
    deleteNote,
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
    pushToast,
  } = useVault();

  const [activeTab, setActiveTab] = useState<MobileTab>('notes');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [extraView, setExtraView] = useState<MobileExtraView>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [composeSheetOpen, setComposeSheetOpen] = useState(false);
  const [actionNoteId, setActionNoteId] = useState<string | null>(null);
  const [navVisible, setNavVisible] = useState(true);
  const [scrolledHeader, setScrolledHeader] = useState(false);

  // Android Launch Shortcut / Share Target handoff
  useEffect(() => {
    if (launchNoteId) {
      setActiveNoteId(launchNoteId);
      setEditingNoteId(launchNoteId);
      setExtraView(null);
      onConsumeLaunch?.();
    } else if (launchTab) {
      setActiveTab(launchTab);
      setEditingNoteId(null);
      setExtraView(null);
      onConsumeLaunch?.();
    }
  }, [launchNoteId, launchTab, onConsumeLaunch, setActiveNoteId]);

  // Android System Back-Button / Gesture History Support (prevents accidental app exit)
  const backStackDepthRef = useRef(0);
  const ignoreNextPopRef = useRef(false);
  const hasOverlayOpen = Boolean(
    editingNoteId || extraView || sheetOpen || composeSheetOpen || actionNoteId
  );
  const prevOverlayRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (hasOverlayOpen && !prevOverlayRef.current) {
      try {
        window.history.pushState({ aetherMobileLayer: true }, '');
        backStackDepthRef.current += 1;
      } catch {
        // ignore restricted history environments
      }
    } else if (!hasOverlayOpen && prevOverlayRef.current && backStackDepthRef.current > 0) {
      backStackDepthRef.current = Math.max(0, backStackDepthRef.current - 1);
      if (window.history.state?.aetherMobileLayer) {
        ignoreNextPopRef.current = true;
        window.history.back();
      }
    }
    prevOverlayRef.current = hasOverlayOpen;
  }, [hasOverlayOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (ignoreNextPopRef.current) {
        ignoreNextPopRef.current = false;
        return;
      }
      backStackDepthRef.current = Math.max(0, backStackDepthRef.current - 1);
      if (actionNoteId) {
        setActionNoteId(null);
      } else if (composeSheetOpen) {
        setComposeSheetOpen(false);
      } else if (sheetOpen) {
        setSheetOpen(false);
      } else if (editingNoteId) {
        setEditingNoteId(null);
      } else if (extraView) {
        setExtraView(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [actionNoteId, composeSheetOpen, sheetOpen, editingNoteId, extraView]);

  const handleShareNote = async (note: VaultNote) => {
    const payload = formatNoteForShare(note);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: payload.title, text: payload.text });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard?.writeText(payload.text);
      pushToast('Notiz kopiert', 'Bereit zum Teilen in jeder App.', 'success');
    } catch {
      pushToast('Teilen bereit', 'Markiere den Text direkt im Editor zum Kopieren.', 'info');
    }
  };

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
    setScrolledHeader(false);
    lastScrollYRef.current = 0;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [activeTab, extraView, editingNoteId]);

  const handleScrollPosition = (currentY: number) => {
    setScrolledHeader(currentY > 36);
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
  const [quickTint, setQuickTint] = useState<CardTint>('neutral');
  const [quickFolderId, setQuickFolderId] = useState<string>('');

  // Inline folder creation
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const todayIso = getTodayIso();
  const [selectedMobileDate, setSelectedMobileDate] = useState(todayIso);
  const [quickTaskText, setQuickTaskText] = useState('');

  const greeting = getTimeOfDayGreetingDe(new Date().getHours());
  const dailyProgress = useMemo(() => computeDailyProgress(notes), [notes]);
  const serendipitySpotlight = useMemo(() => computeSerendipitySpotlight(notes), [notes]);
  const {
    preset: focusPreset,
    remainingSeconds: focusRemaining,
    running: focusRunning,
    soundscape: focusSound,
    todayFocusMinutes,
    toggleRunning: toggleFocusRunning,
    resetTimer: resetFocusTimer,
    setSoundscape: setFocusSound,
  } = useFocusTimer();

  const weekDays = useMemo(() => {
    const base = new Date(`${todayIso}T12:00:00`);
    const dayOfWeek = (base.getDay() + 6) % 7;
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

  const actionNote = useMemo(
    () => (actionNoteId ? notes.find((n) => n.id === actionNoteId && !n.deleted) ?? null : null),
    [actionNoteId, notes]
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
      folderId: quickFolderId || selectedFolderId || folders[0]?.id,
      tint: quickTint,
      blocks,
    });

    setQuickTitle('');
    setQuickBody('');
    setQuickChecklist(false);
    setQuickTint('neutral');
    setQuickFolderId('');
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

  const pinnedNotes = useMemo(
    () => filteredNotes.filter((n) => n.pinned),
    [filteredNotes]
  );
  const regularNotes = useMemo(
    () => filteredNotes.filter((n) => !n.pinned),
    [filteredNotes]
  );

  const compactHeaderTitle = editingNote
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

  const renderPinnedCard = (note: VaultNote) => {
    const snippet =
      stripWikilinkBrackets(
        note.blocks
          .filter((b) => b.content && b.type !== 'divider')
          .map((b) => b.content)
          .join(' ')
      ).slice(0, 88) || 'Tippen zum Schreiben…';
    const metrics = computeNoteMetrics(note.blocks);
    const tintTokens = getTintVisualTokens(note.tint);

    return (
      <div
        key={note.id}
        className={`relative flex w-[232px] shrink-0 snap-start flex-col justify-between rounded-2xl border p-3.5 transition-transform active:scale-[0.98] ${tintTokens.cardWash}`}
      >
        <button
          type="button"
          onClick={() => openNoteMobile(note.id)}
          className="text-left focus:outline-none"
        >
          <div className="flex items-start justify-between gap-2">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base leading-none ${tintTokens.iconTile}`}
              aria-hidden="true"
            >
              {note.icon ? note.icon : <FileText className="h-4 w-4" />}
            </span>
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-amber-500">
              <Pin className="h-3 w-3" />
            </span>
          </div>

          <h3 className="mt-2.5 line-clamp-2 text-[14.5px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50">
            {note.title}
          </h3>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            {snippet}
          </p>
        </button>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--aether-hairline)] pt-2 text-[11px] text-zinc-400 tabular-nums">
          <span className="truncate">{formatRelativeTimeDe(note.updatedAt)}</span>
          {metrics.todoTotal > 0 ? (
            <span className="inline-flex shrink-0 items-center gap-1 text-zinc-500 dark:text-zinc-300 font-medium">
              <CheckSquare className="h-3 w-3 text-[var(--aether-accent)]" />
              {metrics.todoCompleted}/{metrics.todoTotal}
            </span>
          ) : (
            <span className="truncate">{folderNameById[note.folderId] ?? 'Alltag'}</span>
          )}
        </div>
      </div>
    );
  };

  const renderNoteRow = (note: VaultNote) => {
    const snippet =
      stripWikilinkBrackets(
        note.blocks
          .filter((b) => b.content && b.type !== 'divider')
          .map((b) => b.content)
          .join(' ')
      ).slice(0, 110) || 'Leere Notiz';
    const timeLabel = formatRelativeTimeDe(note.updatedAt);
    const metrics = computeNoteMetrics(note.blocks);
    const tintTokens = getTintVisualTokens(note.tint);

    return (
      <div
        key={note.id}
        className="flex items-center gap-1 pr-1.5 transition-colors active:bg-zinc-200/50 dark:active:bg-white/[0.05]"
      >
        <button
          type="button"
          onClick={() => openNoteMobile(note.id)}
          className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3.5 text-left"
        >
          <span
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base leading-none ${tintTokens.iconTile}`}
            aria-hidden="true"
          >
            {note.icon ? note.icon : <FileText className="h-4 w-4" />}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">
                {note.title}
              </span>
              {note.pinned && <Pin className="h-3 w-3 shrink-0 text-amber-500" />}
              {note.aiBlinded && <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-500" />}
            </div>

            <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-zinc-500 dark:text-zinc-400">
              {snippet}
            </p>

            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-zinc-400 tabular-nums">
              <span>{timeLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{folderNameById[note.folderId] ?? 'Alltag'}</span>
              {metrics.todoTotal > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-zinc-500 dark:text-zinc-300">
                    <span className="h-1.5 w-7 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                      <span
                        className="block h-full rounded-full bg-[var(--aether-accent)]"
                        style={{ width: `${metrics.todoPercent}%` }}
                      />
                    </span>
                    {metrics.todoCompleted}/{metrics.todoTotal}
                  </span>
                </>
              )}
              {note.reminderAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-amber-600 dark:text-amber-400">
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
        </button>

        <button
          type="button"
          onClick={() => setActionNoteId(note.id)}
          aria-label={`Aktionen für ${note.title}`}
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-zinc-400 active:bg-zinc-200/70 dark:active:bg-white/10"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>
    );
  };

  return (
    <div
      ref={scrollContainerRef}
      onScroll={(e) => handleScrollPosition(e.currentTarget.scrollTop)}
      data-testid="mobile-scroll-container"
      className="flex h-[100dvh] w-full flex-col overflow-y-auto overscroll-y-contain bg-[var(--aether-bg)] text-[var(--aether-text)]"
    >
      {/* Compact Dynamic Top Bar with Android Safe-Area Top Support */}
      <header
        className={`sticky top-0 z-30 flex min-h-12 shrink-0 items-center justify-between px-3 pt-[env(safe-area-inset-top)] transition-colors duration-200 ${
          scrolledHeader || editingNote || extraView
            ? 'border-b border-[var(--aether-border)] bg-[var(--aether-bg)]/88 backdrop-blur-xl'
            : 'border-b border-transparent bg-[var(--aether-bg)]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {editingNote || extraView ? (
            <button
              type="button"
              onClick={() => {
                setEditingNoteId(null);
                setExtraView(null);
              }}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2 text-sm font-semibold text-[var(--aether-accent)] active:opacity-70"
            >
              <ArrowLeft className="h-4 w-4" />
              Zurück
            </button>
          ) : (
            <div className="flex items-center gap-2 pl-1">
              <AetherLogo size={20} />
              <span
                className={`text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 transition-opacity duration-200 ${
                  scrolledHeader ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                {compactHeaderTitle}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {editingNote && (
            <button
              type="button"
              onClick={() => void handleShareNote(editingNote)}
              aria-label="Aktuelle Notiz teilen"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 active:bg-zinc-200/70 dark:active:bg-white/10"
            >
              <Share2 className="h-[18px] w-[18px]" />
            </button>
          )}
          {!editingNote && !extraView && (
            <>
              <button
                type="button"
                onClick={() => onOpenVoice?.()}
                aria-label="Sprachnotiz aufnehmen"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 active:bg-zinc-200/70 dark:active:bg-white/10"
              >
                <Mic className="h-[18px] w-[18px]" />
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={
                  theme === 'dark' ? 'Zum hellen Design wechseln' : 'Zum dunklen Design wechseln'
                }
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 active:bg-zinc-200/70 dark:active:bg-white/10"
              >
                {theme === 'dark' ? (
                  <Sun className="h-[18px] w-[18px]" />
                ) : (
                  <Moon className="h-[18px] w-[18px]" />
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-label="Tresor und weitere Werkzeuge öffnen"
            className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 active:bg-zinc-200/70 dark:active:bg-white/10"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Mobile Main Content Area */}
      <main className={`flex-1 ${editingNote ? 'pb-0' : 'pb-28'}`}>
        {/* LEVEL 2: Seamless Edge-to-Edge Mobile Editor */}
        {editingNote ? (
          <div className="h-[calc(100dvh-3rem)]">
            <BlockEditor note={editingNote} compactHeader seamless />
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
            initial={{ opacity: 0.65, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {/* TAB 1: NOTIZEN (Large Title + Pinned Carousel + Rich Tap Rows) */}
            {activeTab === 'notes' && (
              <div className="space-y-5 pt-1">
                {/* Expressive Large Title Header */}
                <div className="flex items-end justify-between gap-2 px-4">
                  <div>
                    <h1 className="text-[28px] font-bold leading-tight tracking-[-0.015em] text-zinc-950 dark:text-zinc-50">
                      {activeFilterLabel ?? 'Notizen'}
                    </h1>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {smartArea === 'trash'
                        ? `${trashedNotes.length} im Papierkorb`
                        : `${filteredNotes.length} ${
                            filteredNotes.length === 1 ? 'Notiz' : 'Notizen'
                          } · ${openTodos.length} offene Aufgaben`}
                    </p>
                  </div>

                  {activeFilterLabel && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      aria-label="Filter zurücksetzen"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[var(--aether-accent-soft)] px-3 text-xs font-semibold text-[var(--aether-accent)]"
                    >
                      <X className="h-3.5 w-3.5" />
                      Alle
                    </button>
                  )}
                </div>

                {/* Clean Segmented Quick-Filter Strip */}
                {!selectedFolderId && !selectedTag && smartArea !== 'trash' && (
                  <div className="px-4">
                    <div
                      role="tablist"
                      aria-label="Schnellfilter"
                      className="grid grid-cols-4 gap-1 rounded-2xl bg-zinc-200/70 dark:bg-white/[0.05] p-1"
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
                            className={`min-h-[42px] rounded-xl text-xs font-medium transition-all ${
                              active
                                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs ring-1 ring-black/[0.06] dark:ring-white/[0.12] font-semibold'
                                : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            {f.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {smartArea === 'trash' ? (
                  <div className="px-4 space-y-3">
                    {trashedNotes.length > 0 && (
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={emptyTrash}
                          className="text-xs font-semibold text-rose-500"
                        >
                          Papierkorb leeren
                        </button>
                      </div>
                    )}

                    {trashedNotes.length === 0 ? (
                      <div className="py-16 text-center px-6">
                        <Trash2 className="mx-auto h-8 w-8 text-zinc-400" />
                        <p className="mt-3 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                          Der Papierkorb ist leer
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] divide-y divide-[var(--aether-hairline)]">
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
                                Gelöscht {formatRelativeTimeDe(item.deletedAt ?? item.updatedAt)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => restoreNote(item.id)}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--aether-accent)] px-3 text-xs font-semibold text-[var(--aether-accent-contrast)]"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Zurück
                              </button>
                              <button
                                type="button"
                                aria-label="Endgültig löschen"
                                onClick={() => permanentlyDeleteNote(item.id)}
                                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-rose-500 active:bg-rose-500/10"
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
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]">
                      <FileText className="h-6 w-6" />
                    </div>
                    <p className="mt-3.5 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                      Noch keine Notizen hier
                    </p>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Tippe unten rechts auf +, um deinen nächsten Gedanken festzuhalten.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Horizontal Pinned Highlights Carousel */}
                    {pinnedNotes.length > 0 && (
                      <section aria-label="Angepinnte Notizen" className="space-y-2.5">
                        <div className="flex items-center justify-between px-4">
                          <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                            Angepinnt
                          </h2>
                          <span className="text-[11px] text-zinc-400 tabular-nums">
                            {pinnedNotes.length}
                          </span>
                        </div>
                        <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory px-4 pb-1 no-scrollbar">
                          {pinnedNotes.map(renderPinnedCard)}
                        </div>
                      </section>
                    )}

                    {/* Regular Notes Group */}
                    {regularNotes.length > 0 && (
                      <section aria-label="Weitere Notizen" className="px-4 space-y-2">
                        <div className="flex items-center justify-between px-1">
                          <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                            {pinnedNotes.length > 0 ? 'Zuletzt bearbeitet' : 'Alle Notizen'}
                          </h2>
                          <span className="text-[11px] text-zinc-400 tabular-nums">
                            {regularNotes.length}
                          </span>
                        </div>
                        <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] divide-y divide-[var(--aether-hairline)]">
                          {regularNotes.map(renderNoteRow)}
                        </div>
                      </section>
                    )}
                  </>
                )}
              </div>
            )}

            {/* TAB 2: HEUTE (Personal Mobile Daily Companion with Progress Ring) */}
            {activeTab === 'today' && (
              <div className="px-4 pt-1 space-y-4">
                <div>
                  <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {new Date(`${selectedMobileDate}T12:00:00`).toLocaleDateString('de-DE', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    })}
                  </div>
                  <h1 className="mt-0.5 text-[28px] font-bold leading-tight tracking-[-0.015em] text-zinc-950 dark:text-zinc-50">
                    {selectedMobileDate === todayIso ? greeting : 'Tagesfokus'}
                  </h1>
                </div>

                {/* Interactive 7-Day Week Strip */}
                <div
                  data-testid="mobile-week-strip"
                  className="grid grid-cols-7 gap-1 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] p-1.5"
                >
                  {weekDays.map((day) => {
                    const selected = day.iso === selectedMobileDate;
                    return (
                      <button
                        key={day.iso}
                        type="button"
                        onClick={() => setSelectedMobileDate(day.iso)}
                        className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-xl transition-all tabular-nums ${
                          selected
                            ? 'bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] shadow-xs'
                            : day.isToday
                              ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                              : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        <span className="text-[10px] font-semibold">{day.shortDay}</span>
                        <span className="text-sm font-bold">{day.dayNum}</span>
                        <span
                          className={`h-1 w-1 rounded-full ${
                            day.hasActivity
                              ? selected
                                ? 'bg-[var(--aether-accent-contrast)]'
                                : 'bg-[var(--aether-accent)]'
                              : 'bg-transparent'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Daily Progress Ring + Primary Daily Note Action */}
                <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] p-4 space-y-4">
                  <div className="flex items-center gap-3.5">
                    <ProgressRing
                      percent={dailyProgress.percent}
                      size={56}
                      strokeWidth={5}
                      label={`${dailyProgress.completedTodos} von ${dailyProgress.totalTodos} Aufgaben erledigt`}
                    />
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">
                        Dein Tagesfortschritt
                      </h2>
                      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {dailyProgress.openTodos === 0
                          ? 'Alles erledigt — genieße deinen Tag!'
                          : `${dailyProgress.completedTodos} von ${dailyProgress.totalTodos} Aufgaben erledigt`}
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const daily = getOrCreateDailyNote(selectedMobileDate);
                        openNoteMobile(daily.id);
                      }}
                      className="flex-1 min-h-[44px] rounded-xl bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] text-xs font-semibold px-3 active:scale-[0.98] transition-transform"
                    >
                      Tagesnotiz öffnen
                    </button>
                    <button
                      type="button"
                      onClick={() => rolloverOpenTasksToDaily(selectedMobileDate)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/50 px-3.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 active:scale-[0.98] transition-transform"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Übernehmen
                    </button>
                  </div>
                </div>

                {/* Mobile Deep-Focus Timer Companion */}
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-4 py-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]">
                      <Timer className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="font-mono text-lg font-bold leading-tight text-zinc-950 dark:text-white tabular-nums">
                        {formatFocusCountdown(focusRemaining)}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                        {focusPreset.label}
                        {todayFocusMinutes > 0 ? ` · ${todayFocusMinutes}m heute` : ' · Klang offline'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setFocusSound(
                          focusSound === 'off' ? 'rain' : focusSound === 'rain' ? 'brown' : 'off'
                        )
                      }
                      aria-label="Klangwelt wechseln"
                      className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium transition-colors ${
                        focusSound !== 'off'
                          ? 'border-[var(--aether-accent)]/40 bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                          : 'border-[var(--aether-border)] text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {focusSound === 'off' ? 'Stille' : focusSound === 'rain' ? 'Regen' : 'Rauschen'}
                    </button>
                    <button
                      type="button"
                      onClick={toggleFocusRunning}
                      aria-label={focusRunning ? 'Fokus pausieren' : 'Fokus starten'}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] active:scale-95 transition-transform"
                    >
                      {focusRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-[1px]" />}
                    </button>
                    {focusRunning && (
                      <button
                        type="button"
                        onClick={resetFocusTimer}
                        aria-label="Timer zurücksetzen"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--aether-border)] text-zinc-400"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Quick-Add Task Input */}
                <form
                  onSubmit={handleQuickAddTodayTask}
                  className="flex items-center gap-2 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] p-1.5 pl-4"
                >
                  <input
                    type="text"
                    value={quickTaskText}
                    onChange={(e) => setQuickTaskText(e.target.value)}
                    placeholder="Neue Aufgabe für heute…"
                    aria-label="Neue Aufgabe für heute"
                    className="min-h-[42px] flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Aufgabe speichern"
                    className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] active:scale-95 transition-transform"
                  >
                    <Plus className="h-4 w-4 stroke-[2.5]" />
                  </button>
                </form>

                {/* Open Checklist Tasks */}
                <section className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      Offene Aufgaben
                    </h3>
                    <span className="text-[11px] text-zinc-400 tabular-nums">
                      {openTodos.length}
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] divide-y divide-[var(--aether-hairline)]">
                    {openTodos.length === 0 ? (
                      <div className="p-6 text-center text-xs text-zinc-400">
                        Alle Aufgaben erledigt.
                      </div>
                    ) : (
                      openTodos.slice(0, 8).map(({ note, block }) => (
                        <div
                          key={`${note.id}-${block.id}`}
                          className="flex items-center gap-2 pl-2 pr-4 py-2"
                        >
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={false}
                            aria-label={`Aufgabe "${block.content}" abhaken`}
                            onClick={() => {
                              if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                                navigator.vibrate(8);
                              }
                              updateNote(note.id, {
                                blocks: note.blocks.map((b) =>
                                  b.id === block.id ? { ...b, checked: true } : b
                                ),
                              });
                            }}
                            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center"
                          >
                            <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-zinc-300 dark:border-zinc-600 active:bg-[var(--aether-accent)] active:border-[var(--aether-accent)] active:text-white transition-colors">
                              <Check className="h-3.5 w-3.5 opacity-0" />
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openNoteMobile(note.id)}
                            className="min-w-0 flex-1 py-1.5 text-left"
                          >
                            <div className="truncate text-[14px] font-medium text-zinc-800 dark:text-zinc-100">
                              {stripWikilinkBrackets(block.content)}
                            </div>
                            <div className="truncate text-[11.5px] text-zinc-400">{note.title}</div>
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
                      Erinnerungen
                    </h3>
                    <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] divide-y divide-[var(--aether-hairline)]">
                      {upcomingReminders.map((rem) => (
                        <button
                          key={rem.id}
                          type="button"
                          onClick={() => openNoteMobile(rem.id)}
                          className="flex w-full min-h-[52px] items-center justify-between gap-2 px-4 py-3 text-left active:bg-zinc-100 dark:active:bg-white/[0.05]"
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Bell className="h-4 w-4 shrink-0 text-amber-500" />
                            <span className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">
                              {rem.title}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs font-medium text-amber-600 dark:text-amber-400 tabular-nums">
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

                {/* Mobile Serendipity Knowledge Pulse ("Aus deinem Archiv") */}
                {serendipitySpotlight && (
                  <section className="space-y-2">
                    <div className="flex items-center gap-1.5 px-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                      <span>Aus deinem Archiv</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openNoteMobile(serendipitySpotlight.note.id)}
                      className="flex w-full items-center gap-3 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] p-3.5 text-left active:scale-[0.99] transition-transform"
                    >
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base leading-none ${
                          getTintVisualTokens(serendipitySpotlight.note.tint).iconTile
                        }`}
                        aria-hidden="true"
                      >
                        {serendipitySpotlight.note.icon ? (
                          serendipitySpotlight.note.icon
                        ) : (
                          <FileText className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                          {serendipitySpotlight.note.title}
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                          {serendipitySpotlight.reason}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
                    </button>
                  </section>
                )}
              </div>
            )}

            {/* TAB 3: SUCHE (Dedicated First-Class Mobile Search) */}
            {activeTab === 'search' && (
              <div className="px-4 pt-1 space-y-4">
                <div>
                  <h1 className="text-[28px] font-bold leading-tight tracking-[-0.015em] text-zinc-950 dark:text-zinc-50">
                    Suche
                  </h1>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Durchsucht alle lokalen Notizen, Aufgaben &amp; Tags sofort
                  </p>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Suchen nach Titel, Inhalt oder #Tag…"
                    aria-label="Mobile Suche"
                    className="w-full min-h-[48px] rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] pl-10 pr-10 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-[var(--aether-accent)]/60 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Suchfeld leeren"
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Interactive Tag Filter Row */}
                {allTags.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    {allTags.slice(0, 10).map(({ tag }) => {
                      const active = selectedTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSelectedTag(active ? null : tag)}
                          className={`shrink-0 min-h-[36px] rounded-xl px-3 text-xs font-medium transition-colors ${
                            active
                              ? 'bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] font-semibold'
                              : 'border border-[var(--aether-border)] bg-[var(--aether-surface)] text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          #{tag}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] divide-y divide-[var(--aether-hairline)]">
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
              <div className="px-4 pt-1 space-y-5">
                <div>
                  <h1 className="text-[28px] font-bold leading-tight tracking-[-0.015em] text-zinc-950 dark:text-zinc-50">
                    Ordner
                  </h1>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {folders.length} Ordner · {notes.filter((n) => !n.deleted).length} Notizen lokal
                  </p>
                </div>

                <section className="space-y-2">
                  <div className="px-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                    Sammlungen
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] divide-y divide-[var(--aether-hairline)]">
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
                        label: 'Privat',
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
                        className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left text-sm active:bg-zinc-100 dark:active:bg-white/[0.05]"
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

                <section className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      Deine Ordner
                    </span>
                    <button
                      type="button"
                      onClick={() => setAddingFolder((v) => !v)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl px-2 text-xs font-semibold text-[var(--aether-accent)]"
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
                        className="flex-1 min-h-[44px] rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3.5 text-sm focus:border-[var(--aether-accent)]/60 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] px-4 text-xs font-semibold"
                      >
                        Anlegen
                      </button>
                    </form>
                  )}

                  <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] divide-y divide-[var(--aether-hairline)]">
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
                          className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left text-sm active:bg-zinc-100 dark:active:bg-white/[0.05]"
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

      {/* Floating Liquid Glass Pill Navigation Bar + Joyful Accent Compose FAB */}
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
          className="pointer-events-none fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex items-center justify-center gap-2.5"
        >
          <nav
            aria-label="Mobile Navigation"
            data-testid="mobile-pill-nav"
            data-scrubbing={scrubState.active ? 'true' : 'false'}
            className={`liquid-glass-pill flex h-[60px] flex-1 max-w-[304px] items-center rounded-full p-1.5 select-none touch-none ${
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
                        ? 'text-[var(--aether-accent)] font-semibold'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    <motion.span
                      animate={{
                        scale: underLens ? 1.12 : active ? 1.04 : 0.96,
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
              className={`liquid-accent-fab flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-full ${
                navVisible ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              <Plus className="h-6 w-6 stroke-[2.5]" />
            </motion.button>
          )}
        </motion.div>
      )}

      {/* Mobile Per-Note Quick Action Sheet (1-Thumb Pin, Duplicate, Privacy, Trash) */}
      <AnimatePresence>
        {actionNote && (
          <div
            className="fixed inset-0 z-50 flex items-end bg-zinc-950/55 backdrop-blur-[2px]"
            onClick={() => setActionNoteId(null)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={SPRING_BOUNCY}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-label={`Aktionen für ${actionNote.title}`}
              className="w-full rounded-t-3xl border-t border-[var(--aether-border)] bg-[var(--aether-surface)] p-5 pb-8 space-y-4"
            >
              <div className="mx-auto h-1.5 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base ${
                    getTintVisualTokens(actionNote.tint).iconTile
                  }`}
                >
                  {actionNote.icon || <FileText className="h-4 w-4" />}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                    {actionNote.title}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {folderNameById[actionNote.folderId] ?? 'Alltag'} ·{' '}
                    {formatRelativeTimeDe(actionNote.updatedAt)}
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] divide-y divide-[var(--aether-hairline)] text-sm">
                <button
                  type="button"
                  onClick={() => {
                    updateNote(actionNote.id, { pinned: !actionNote.pinned });
                    setActionNoteId(null);
                  }}
                  className="flex w-full min-h-[52px] items-center gap-3 px-4 py-3 text-left font-medium text-zinc-800 dark:text-zinc-100 active:bg-zinc-100 dark:active:bg-white/[0.05]"
                >
                  <Pin className="h-4 w-4 text-amber-500" />
                  {actionNote.pinned ? 'Von Angepinnt lösen' : 'Oben anpinnen'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = actionNote;
                    setActionNoteId(null);
                    void handleShareNote(target);
                  }}
                  className="flex w-full min-h-[52px] items-center gap-3 px-4 py-3 text-left font-medium text-zinc-800 dark:text-zinc-100 active:bg-zinc-100 dark:active:bg-white/[0.05]"
                >
                  <Share2 className="h-4 w-4 text-[var(--aether-accent)]" />
                  Notiz teilen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    duplicateNote(actionNote.id);
                    setActionNoteId(null);
                  }}
                  className="flex w-full min-h-[52px] items-center gap-3 px-4 py-3 text-left font-medium text-zinc-800 dark:text-zinc-100 active:bg-zinc-100 dark:active:bg-white/[0.05]"
                >
                  <CopyPlus className="h-4 w-4 text-zinc-400" />
                  Notiz duplizieren
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateNote(actionNote.id, { aiBlinded: !actionNote.aiBlinded });
                    setActionNoteId(null);
                  }}
                  className="flex w-full min-h-[52px] items-center gap-3 px-4 py-3 text-left font-medium text-zinc-800 dark:text-zinc-100 active:bg-zinc-100 dark:active:bg-white/[0.05]"
                >
                  <EyeOff className="h-4 w-4 text-rose-500" />
                  {actionNote.aiBlinded ? 'Privat-Schutz aufheben' : 'Als Privat schützen'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteNote(actionNote.id);
                    setActionNoteId(null);
                  }}
                  className="flex w-full min-h-[52px] items-center gap-3 px-4 py-3 text-left font-medium text-rose-500 active:bg-rose-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                  In den Papierkorb
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Quick-Capture Bottom Sheet */}
      <AnimatePresence>
        {composeSheetOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end bg-zinc-950/55 backdrop-blur-[2px]"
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
              className="w-full rounded-t-3xl border-t border-[var(--aether-border)] bg-[var(--aether-surface)] p-5 pb-7 space-y-3.5"
            >
              <div className="mx-auto h-1.5 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />

              {/* Mode Switcher + Tint Dots */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-zinc-200/70 dark:bg-white/[0.06] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setQuickChecklist(false)}
                    className={`rounded-lg px-3 py-1 font-medium transition-colors ${
                      !quickChecklist
                        ? 'bg-[var(--aether-surface)] text-zinc-950 dark:text-white shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    Notiz
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickChecklist(true)}
                    className={`rounded-lg px-3 py-1 font-medium transition-colors ${
                      quickChecklist
                        ? 'bg-[var(--aether-surface)] text-zinc-950 dark:text-white shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    Checkliste
                  </button>
                </div>

                <div className="flex items-center gap-0.5">
                  {QUICK_TINTS.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      aria-label={`Farbe ${t.label}`}
                      onClick={() => setQuickTint(t.value)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full"
                    >
                      <span
                        className={`h-4 w-4 rounded-full ${t.dot} transition-transform ${
                          quickTint === t.value
                            ? 'ring-2 ring-[var(--aether-accent)] ring-offset-2 ring-offset-[var(--aether-surface)] scale-110'
                            : 'opacity-55'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* 1-Tap Quick Templates */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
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
                    className="inline-flex shrink-0 min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/70 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 active:scale-95 transition-transform"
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
                  className="w-full bg-transparent text-lg font-semibold text-zinc-900 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none"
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

                {/* Folder selector strip */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {folders.map((f) => {
                    const active = (quickFolderId || selectedFolderId || folders[0]?.id) === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setQuickFolderId(f.id)}
                        className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                            : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                        }`}
                      >
                        {f.name}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--aether-hairline)]">
                  <button
                    type="button"
                    onClick={() => {
                      setComposeSheetOpen(false);
                      const created = createNote({
                        title: quickTitle.trim() || 'Neue Notiz',
                        folderId: quickFolderId || selectedFolderId || folders[0]?.id,
                        tint: quickTint,
                      });
                      setQuickTitle('');
                      setQuickBody('');
                      setQuickTint('neutral');
                      openNoteMobile(created.id);
                    }}
                    className="min-h-[44px] rounded-xl px-3 text-xs font-medium text-zinc-500 dark:text-zinc-400"
                  >
                    Vollbild-Editor
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] flex-1 max-w-[180px] rounded-xl bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] px-4 text-xs font-semibold active:scale-[0.98] transition-transform"
                  >
                    Speichern
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Sheet: Consumer-Friendly Vault, Views & Settings */}
      <AnimatePresence>
        {sheetOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end bg-zinc-950/55 backdrop-blur-[2px]"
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
              className="w-full max-h-[85dvh] overflow-y-auto rounded-t-3xl border-t border-[var(--aether-border)] bg-[var(--aether-surface)] p-5 pb-8 space-y-5"
            >
              <div className="mx-auto h-1.5 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <AetherLogo size={30} />
                  <div>
                    <h2 className="text-[15px] font-bold text-zinc-900 dark:text-zinc-50">
                      Aether Vault
                    </h2>
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                      100 % lokal auf deinem Gerät
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/60 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200"
                >
                  {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  {theme === 'dark' ? 'Hell' : 'Dunkel'}
                </button>
              </div>

              {/* Studio Views */}
              <div className="space-y-2">
                <div className="px-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  Studio-Ansichten
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {(
                    [
                      { id: 'database', label: 'Datenbank', icon: <Table2 className="h-4 w-4 text-sky-500" /> },
                      { id: 'graph', label: 'Graph', icon: <GitBranch className="h-4 w-4 text-violet-500" /> },
                      { id: 'canvas', label: 'Canvas', icon: <Waypoints className="h-4 w-4 text-emerald-500" /> },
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
                      className="flex min-h-[60px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/60 font-medium text-zinc-800 dark:text-zinc-100 active:scale-[0.97] transition-transform"
                    >
                      {ext.icon}
                      <span>{ext.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Consumer-Friendly Settings & Protection Group */}
              <div className="space-y-2">
                <div className="px-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  Einstellungen &amp; Schutz
                </div>
                <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] divide-y divide-[var(--aether-hairline)] text-sm">
                  <button
                    type="button"
                    onClick={() => {
                      setSheetOpen(false);
                      openSettings('general');
                    }}
                    className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left active:bg-zinc-100 dark:active:bg-white/[0.05]"
                  >
                    <span className="flex items-center gap-3">
                      <Settings className="h-4 w-4 text-[var(--aether-accent)]" />
                      <span>
                        <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                          Einstellungen
                        </span>
                        <span className="block text-[11px] text-zinc-500">
                          Farben, Schriftgröße &amp; Export
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-zinc-400" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSheetOpen(false);
                      setSecurityModalOpen(true);
                    }}
                    className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left active:bg-zinc-100 dark:active:bg-white/[0.05]"
                  >
                    <span className="flex items-center gap-3">
                      <ShieldCheck className="h-4 w-4 text-emerald-500" />
                      <span>
                        <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                          Privatsphäre &amp; Tresor
                        </span>
                        <span className="block text-[11px] text-zinc-500">
                          Passwort-Sperre &amp; AES-256-Backup
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-zinc-400" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSheetOpen(false);
                      setP2pModalOpen(true);
                    }}
                    className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left active:bg-zinc-100 dark:active:bg-white/[0.05]"
                  >
                    <span className="flex items-center gap-3">
                      <Wifi className="h-4 w-4 text-sky-500" />
                      <span>
                        <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                          Geräte verbinden (P2P)
                        </span>
                        <span className="block text-[11px] text-zinc-500">
                          Direkter Abgleich per QR ohne Cloud
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-zinc-400" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSheetOpen(false);
                      onOpenImportHub?.();
                    }}
                    className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left active:bg-zinc-100 dark:active:bg-white/[0.05]"
                  >
                    <span className="flex items-center gap-3">
                      <FolderSync className="h-4 w-4 text-emerald-500" />
                      <span>
                        <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                          Ordner-Sync, Kalender &amp; Import
                        </span>
                        <span className="block text-[11px] text-zinc-500">
                          Lokale Ordner, .ics-Termine &amp; Markdown
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-zinc-400" />
                  </button>

                  <PWAInstallButton variant="row" />
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
