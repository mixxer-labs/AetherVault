import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  FolderSync,
  GitBranch,
  Hash,
  LayoutGrid,
  Mic,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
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
import type { ObjectType, SmartArea, ViewMode } from './types';
import { useVault, VaultProvider } from './context/VaultContext';
import { FocusTimerProvider } from './context/FocusTimerContext';
import { NOTE_TEMPLATES } from './utils/noteStats';
import { SPRING_BOUNCY, SPRING_FLUID, SPRING_SNAPPY } from './utils/motion';
import { parsePlayStoreLaunchIntent } from './utils/playStoreLaunch';
import { AetherLogo } from './components/AetherLogo';
import { GlassSurface } from './components/GlassSurface';
import { DocumentsView } from './components/DocumentsView';
import { LockScreen } from './components/LockScreen';
import { FocusTimerPopover } from './components/FocusTimerPopover';
import { OfflineIndicator } from './components/PWAInstallButton';

const MobileShell = lazy(() =>
  import('./components/MobileShell').then((m) => ({ default: m.MobileShell }))
);
const CardsView = lazy(() =>
  import('./components/CardsView').then((m) => ({ default: m.CardsView }))
);
const DailyView = lazy(() =>
  import('./components/DailyView').then((m) => ({ default: m.DailyView }))
);
const DatabaseView = lazy(() =>
  import('./components/DatabaseView').then((m) => ({ default: m.DatabaseView }))
);
const GraphView = lazy(() =>
  import('./components/GraphView').then((m) => ({ default: m.GraphView }))
);
const CanvasView = lazy(() =>
  import('./components/CanvasView').then((m) => ({ default: m.CanvasView }))
);
const VersionHistoryDrawer = lazy(() =>
  import('./components/VersionHistoryDrawer').then((m) => ({ default: m.VersionHistoryDrawer }))
);
const SecurityVaultModal = lazy(() =>
  import('./components/SecurityVaultModal').then((m) => ({ default: m.SecurityVaultModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const P2PSyncModal = lazy(() =>
  import('./components/P2PSyncModal').then((m) => ({ default: m.P2PSyncModal }))
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const VoiceCaptureModal = lazy(() =>
  import('./components/VoiceCaptureModal').then((m) => ({ default: m.VoiceCaptureModal }))
);
const LocalIntegrationsHubModal = lazy(() =>
  import('./components/LocalIntegrationsHubModal').then((m) => ({
    default: m.LocalIntegrationsHubModal,
  }))
);

const OnboardingFlow = lazy(() =>
  import('./components/OnboardingFlow').then((m) => ({ default: m.OnboardingFlow }))
);

function ViewChunkFallback() {
  const { t } = useVault();
  return (
    <div className="flex h-full min-h-[240px] items-center justify-center text-xs text-zinc-400">
      {t('app.loadingView')}
    </div>
  );
}

const OBJECT_TYPES: ObjectType[] = ['Notiz', 'Projekt', 'Aufgabe', 'Wissen', 'Meeting', 'Buch'];

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return isMobile;
}

function DesktopSidebar({ onOpenImportHub }: { onOpenImportHub: () => void }) {
  const {
    viewMode,
    setViewMode,
    smartArea,
    setSmartArea,
    selectedFolderId,
    setSelectedFolderId,
    selectedObjectType,
    setSelectedObjectType,
    selectedTag,
    setSelectedTag,
    notes,
    folders,
    allTags,
    dueTasksCount,
    trashCount,
    createFolder,
    deleteFolder,
    openSettings,
    setCommandPaletteOpen,
    setSecurityModalOpen,
    setP2pModalOpen,
    t,
  } = useVault();

  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryWorkspaces: { id: ViewMode; label: string; icon: React.ReactNode }[] = [
    { id: 'daily', label: t('nav.today'), icon: <CalendarDays className="h-4 w-4" /> },
    { id: 'documents', label: t('nav.notes'), icon: <FileText className="h-4 w-4" /> },
    { id: 'cards', label: t('nav.cards'), icon: <LayoutGrid className="h-4 w-4" /> },
  ];

  const extraWorkspaces: { id: ViewMode; label: string; icon: React.ReactNode }[] = [
    { id: 'database', label: t('nav.database'), icon: <Table2 className="h-4 w-4" /> },
    { id: 'graph', label: t('nav.graph'), icon: <GitBranch className="h-4 w-4" /> },
    { id: 'canvas', label: t('nav.canvas'), icon: <Waypoints className="h-4 w-4" /> },
  ];

  const counts = useMemo(() => {
    const active = notes.filter((n) => !n.deleted);
    const byFolder: Record<string, number> = {};
    let pinned = 0;
    let aiBlinded = 0;
    for (const n of active) {
      byFolder[n.folderId] = (byFolder[n.folderId] ?? 0) + 1;
      if (n.pinned) pinned += 1;
      if (n.aiBlinded) aiBlinded += 1;
    }
    return {
      all: active.length,
      pinned,
      aiBlinded,
      byFolder,
    };
  }, [notes]);

  const selectSmart = (area: SmartArea) => {
    setSmartArea(area);
    setSelectedFolderId(null);
    setSelectedObjectType(null);
    setSelectedTag(null);
    if (area === 'today') setViewMode('daily');
    else if (viewMode !== 'cards' && viewMode !== 'documents') setViewMode('documents');
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) {
      setAddingFolder(false);
      return;
    }
    const created = createFolder(newFolderName.trim());
    setSelectedFolderId(created.id);
    setSmartArea('all');
    setNewFolderName('');
    setAddingFolder(false);
  };

  return (
    <div className="flex h-full flex-col justify-between bg-[var(--aether-sidebar)] border-r border-[var(--aether-border)] px-3 pt-3.5 pb-3 text-[13px]">
      <div className="space-y-5 overflow-y-auto pr-0.5">
        {/* Clean Brand Wordmark */}
        <div className="flex items-center gap-2.5 px-2">
          <AetherLogo size={24} />
          <span className="text-[15px] font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap">
            Aether Vault
          </span>
        </div>

        {/* Unified Command & Search Trigger (No duplicate search inputs!) */}
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          aria-label={t('nav.searchAria')}
          className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-white/15 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <span className="truncate">{t('nav.searchTrigger')}</span>
          </span>
          <kbd className="shrink-0 rounded-md border border-[var(--aether-border)] bg-zinc-100/80 dark:bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
            ⌘K
          </kbd>
        </button>

        {/* Primary Daily Workspaces */}
        <nav aria-label={t('nav.primaryViews')} className="space-y-0.5">
          {primaryWorkspaces.map((item) => {
            const hasScopedFilter =
              smartArea !== 'all' ||
              Boolean(selectedFolderId) ||
              Boolean(selectedObjectType) ||
              Boolean(selectedTag);
            const active =
              viewMode === item.id && (item.id === 'daily' || !hasScopedFilter);
            const badge =
              item.id === 'daily'
                ? dueTasksCount > 0
                  ? dueTasksCount
                  : undefined
                : item.id === 'documents'
                  ? counts.all
                  : undefined;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'documents' || item.id === 'cards') {
                    setSmartArea('all');
                    setSelectedFolderId(null);
                    setSelectedObjectType(null);
                    setSelectedTag(null);
                  }
                  setViewMode(item.id);
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 font-medium transition-colors ${
                  active
                    ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.05] hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {badge !== undefined && (
                  <span
                    className={`text-[11px] tabular-nums ${
                      active
                        ? 'font-semibold text-[var(--aether-accent)]'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Smart Collections */}
        <div className="space-y-0.5">
          <div className="px-2.5 pb-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
            {t('nav.collections')}
          </div>
          {[
            {
              id: 'pinned' as SmartArea,
              label: t('nav.pinned'),
              icon: <Pin className="h-3.5 w-3.5 text-amber-500" />,
              count: counts.pinned,
            },
            {
              id: 'tasks' as SmartArea,
              label: t('nav.tasks'),
              icon: <CheckSquare className="h-3.5 w-3.5 text-emerald-500" />,
              count: dueTasksCount,
            },
            {
              id: 'ai-blinded' as SmartArea,
              label: t('nav.private'),
              icon: <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />,
              count: counts.aiBlinded,
            },
            {
              id: 'trash' as SmartArea,
              label: t('nav.trash'),
              icon: <Trash2 className="h-3.5 w-3.5 text-zinc-400" />,
              count: trashCount,
            },
          ].map((s) => {
            const active =
              (viewMode === 'documents' || viewMode === 'cards') &&
              smartArea === s.id &&
              !selectedFolderId &&
              !selectedObjectType &&
              !selectedTag;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => selectSmart(s.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  {s.icon}
                  <span className="truncate">{s.label}</span>
                </span>
                {s.count > 0 && (
                  <span
                    className={`text-[11px] tabular-nums ${
                      active
                        ? 'font-semibold text-[var(--aether-accent)]'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {s.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Folders */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between px-2.5 pb-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
            <span>{t('nav.folders')}</span>
            <button
              type="button"
              aria-label={t('nav.newFolderAria')}
              onClick={() => setAddingFolder((v) => !v)}
              className="rounded-md p-0.5 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          {addingFolder && (
            <form onSubmit={handleCreateFolder} className="px-1.5 pb-1.5">
              <input
                type="text"
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onBlur={() => {
                  if (!newFolderName.trim()) setAddingFolder(false);
                }}
                placeholder={t('nav.newFolder')}
                className="w-full rounded-lg border border-[var(--aether-accent)]/50 bg-[var(--aether-surface)] px-2.5 py-1.5 text-xs focus:outline-none"
              />
            </form>
          )}

          {folders.map((folder) => {
            const active = selectedFolderId === folder.id;
            const folderCount = counts.byFolder[folder.id] ?? 0;
            return (
              <div
                key={folder.id}
                className={`group flex w-full items-center justify-between gap-1 rounded-xl transition-colors ${
                  active
                    ? 'bg-zinc-900/[0.08] dark:bg-white/[0.09] text-zinc-950 dark:text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFolderId(active ? null : folder.id);
                    setSmartArea('all');
                    if (viewMode !== 'cards' && viewMode !== 'documents') setViewMode('documents');
                  }}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-medium text-left"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FolderIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    <span className="truncate">{folder.name}</span>
                  </span>
                  {folderCount > 0 && (
                    <span className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums group-hover:hidden">
                      {folderCount}
                    </span>
                  )}
                </button>
                {folders.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Ordner ${folder.name} entfernen`}
                    title="Ordner entfernen (Notizen bleiben erhalten)"
                    onClick={() => deleteFolder(folder.id)}
                    className="mr-1 hidden rounded p-1 text-zinc-400 group-hover:inline-flex focus:inline-flex hover:text-rose-500 transition-colors"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Progressive Disclosure: "Mehr" (Database, Graph, Canvas & Sync tucked away calmly) */}
        <div>
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            className="flex w-full items-center justify-between px-2.5 py-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          >
            <span>{t('nav.more')}</span>
            {moreOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          <AnimatePresence initial={false}>
            {moreOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={SPRING_SNAPPY}
                className="overflow-hidden pt-1 space-y-0.5"
              >
                {extraWorkspaces.map((item) => {
                  const active = viewMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setViewMode(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={onOpenImportHub}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  <FolderSync className="h-4 w-4" />
                  <span className="truncate">{t('nav.importHub')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setP2pModalOpen(true)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  <Wifi className="h-4 w-4" />
                  <span className="truncate">{t('nav.p2pSync')}</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Progressive Disclosure: Tags & Object Types */}
        <div>
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className="flex w-full items-center justify-between px-2.5 py-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          >
            <span>{t('nav.tagsAndTypes')}</span>
            {filtersOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          <AnimatePresence initial={false}>
            {filtersOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={SPRING_SNAPPY}
                className="overflow-hidden px-2 pt-2 space-y-2.5"
              >
                <div className="flex flex-wrap gap-1">
                  {OBJECT_TYPES.map((type) => {
                    const active = selectedObjectType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setSelectedObjectType(active ? null : type)}
                        className={`rounded-lg px-2 py-0.5 text-[11px] transition-colors ${
                          active
                            ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-medium'
                            : 'text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07]'
                        }`}
                      >
                        {type}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-1">
                  {allTags.slice(0, 10).map(({ tag }) => {
                    const active = selectedTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSelectedTag(active ? null : tag)}
                        className={`inline-flex items-center gap-0.5 rounded-lg px-1.5 py-0.5 text-[11px] transition-colors ${
                          active
                            ? 'bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] font-medium'
                            : 'text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07]'
                        }`}
                      >
                        <Hash className="h-2.5 w-2.5" />
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Compact Single-Row Consumer Utility Dock */}
      <div className="mt-3 border-t border-[var(--aether-border)] pt-2.5">
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setSecurityModalOpen(true)}
            title={t('nav.securityVault')}
            aria-label={t('nav.securityVault')}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>{t('app.localBadge')}</span>
          </button>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => openSettings('general')}
              title={`${t('nav.settings')} (⌘,)`}
              aria-label={t('nav.settings')}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>{t('nav.settings')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DesktopShell({
  onOpenVoice,
  onOpenImportHub,
}: {
  onOpenVoice: () => void;
  onOpenImportHub: () => void;
}) {
  const {
    theme,
    toggleTheme,
    viewMode,
    smartArea,
    setSmartArea,
    folders,
    filteredNotes,
    selectedFolderId,
    focusMode,
    createNote,
    createNoteFromTemplate,
    openNoteInEditor,
    openSettings,
    backupReminderDue,
    dismissBackupReminder,
    t,
  } = useVault();

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [templatesOpen, setTemplatesOpen] = useState(false);

  const viewLabels: Record<ViewMode, string> = {
    daily: t('nav.today'),
    documents: t('nav.notes'),
    cards: t('nav.cards'),
    database: t('nav.database'),
    graph: t('nav.graph'),
    canvas: t('nav.canvas'),
  };

  const activeHeading =
    smartArea === 'trash'
      ? t('nav.trash')
      : selectedFolderId
        ? folders.find((f) => f.id === selectedFolderId)?.name ?? t('nav.folders')
        : smartArea === 'pinned'
          ? t('nav.pinned')
          : smartArea === 'tasks'
            ? t('nav.tasks')
            : smartArea === 'ai-blinded'
              ? t('nav.private')
              : viewLabels[viewMode] ?? t('nav.notes');

  const isEdgeToEdge = viewMode === 'documents';

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[var(--aether-bg)] text-[var(--aether-text)]">
      {/* Calm Persistent Left Sidebar */}
      {!focusMode && (
        <AnimatePresence initial={false}>
          {sidebarOpen && (
            <motion.aside
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 248, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={SPRING_FLUID}
              className="h-full shrink-0 overflow-hidden"
            >
              <DesktopSidebar onOpenImportHub={onOpenImportHub} />
            </motion.aside>
          )}
        </AnimatePresence>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col h-full">
        {/* Clean, Uncluttered 52px Top Bar (No duplicate search!) */}
        <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-[var(--aether-border)] bg-[var(--aether-bg)] px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label={t('nav.toggleSidebar')}
              onClick={() => setSidebarOpen((v) => !v)}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>
            <div className="flex items-baseline gap-2 min-w-0">
              <h1 className="truncate text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                {activeHeading}
              </h1>
              {(viewMode === 'documents' || viewMode === 'cards') && (
                <span className="hidden sm:inline text-xs text-zinc-400 dark:text-zinc-500 tabular-nums whitespace-nowrap">
                  {filteredNotes.length}{' '}
                  {filteredNotes.length === 1
                    ? t('common.entrySingular')
                    : t('common.entryPlural')}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <FocusTimerPopover />

            <button
              type="button"
              onClick={onOpenVoice}
              aria-label={t('nav.voiceNote')}
              title={t('nav.voiceNote')}
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <Mic className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t('nav.themeLight') : t('nav.themeDark')}
              title={theme === 'dark' ? t('nav.themeLight') : t('nav.themeDark')}
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="relative flex items-center shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSmartArea('all');
                  const created = createNote({ title: t('note.untitled') });
                  openNoteInEditor(created.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-l-xl bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] pl-3.5 pr-2.5 py-1.5 text-xs font-semibold hover:opacity-92 transition-opacity whitespace-nowrap shadow-xs"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.4]" />
                {t('nav.newNote')}
              </button>
              <button
                type="button"
                aria-label={t('nav.fromTemplate')}
                aria-expanded={templatesOpen}
                onClick={() => setTemplatesOpen((v) => !v)}
                className="inline-flex items-center justify-center rounded-r-xl border-l border-black/15 dark:border-black/20 bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] px-2 py-1.5 hover:opacity-92 transition-opacity shadow-xs"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              <AnimatePresence>
                {templatesOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setTemplatesOpen(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={SPRING_SNAPPY}
                      className="absolute right-0 top-10 z-40 w-72"
                    >
                      <GlassSurface strong className="rounded-2xl p-2 shadow-2xl">
                        <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-400">
                          <Sparkles className="h-3 w-3 text-[var(--aether-accent)]" />
                          {t('nav.startWithTemplate')}
                        </div>
                        <div className="space-y-0.5">
                          {NOTE_TEMPLATES.map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => {
                                createNoteFromTemplate(tpl.id);
                                setTemplatesOpen(false);
                              }}
                              className="flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                            >
                              <span
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-white/[0.06] text-base leading-none"
                                aria-hidden="true"
                              >
                                {tpl.icon}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                  {tpl.name}
                                </span>
                                <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                                  {tpl.description}
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                      </GlassSurface>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Calm Monthly Backup Reminder Banner */}
        {backupReminderDue && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/[0.08] px-4 py-2 text-xs text-amber-900 dark:text-amber-200"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Download className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="font-semibold">{t('settings.backupReminderDue')}:</span>
              <span className="truncate opacity-85">{t('settings.backupReminderDueDesc')}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => openSettings('data')}
                className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 transition-colors"
              >
                {t('settings.backupNow')}
              </button>
              <button
                type="button"
                onClick={dismissBackupReminder}
                className="rounded-lg px-2 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-500/15 transition-colors"
              >
                {t('common.dismiss')}
              </button>
            </div>
          </div>
        )}

        {/* Workspace Viewport: Edge-to-Edge for Documents, Calm Padding for Boards/Hubs */}
        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 min-h-0 focus:outline-none ${
            isEdgeToEdge ? 'overflow-hidden' : 'overflow-y-auto p-5 lg:p-7'
          }`}
        >
          <Suspense fallback={<ViewChunkFallback />}>
            {viewMode === 'documents' && <DocumentsView />}
            {viewMode === 'cards' && <CardsView />}
            {viewMode === 'daily' && <DailyView />}
            {viewMode === 'database' && <DatabaseView />}
            {viewMode === 'graph' && <GraphView />}
            {viewMode === 'canvas' && <CanvasView />}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function VaultWorkspaceShell() {
  const {
    ready,
    security,
    recoveryAlert,
    migrationRecoveryWords,
    acknowledgeMigrationRecovery,
    lastSaveError,
    toasts,
    dismissToast,
    pushToast,
    createNote,
    openNoteInEditor,
    setViewMode,
    versionDrawerNoteId,
    settingsModalOpen,
    securityModalOpen,
    p2pModalOpen,
    commandPaletteOpen,
    needsOnboarding,
    t,
  } = useVault();
  const isMobile = useIsMobileViewport();
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [importHubOpen, setImportHubOpen] = useState(false);
  const [mobileLaunchNoteId, setMobileLaunchNoteId] = useState<string | null>(null);
  const [mobileLaunchTab, setMobileLaunchTab] = useState<'notes' | 'today' | null>(null);
  const [copiedMigrationWords, setCopiedMigrationWords] = useState(false);
  const launchHandledRef = useRef(false);

  const downloadRecoveryBackup = () => {
    if (!recoveryAlert) return;
    const payload =
      recoveryAlert.rawBackupJson ??
      JSON.stringify(
        {
          code: recoveryAlert.code,
          title: recoveryAlert.title,
          detail: recoveryAlert.detail,
          timestamp: new Date(recoveryAlert.timestamp).toISOString(),
        },
        null,
        2
      );
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aether-vault-recovery-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Handle Android TWA App Shortcuts (?action=new-note|voice|today) & Web Share Target (?share_*)
  useEffect(() => {
    if (!ready || recoveryAlert || security.locked || needsOnboarding || launchHandledRef.current || typeof window === 'undefined') return;
    const search = window.location.search;
    if (!search) return;

    const intent = parsePlayStoreLaunchIntent(search, `sh_${Date.now().toString(36)}`);
    if (intent.kind === 'none') return;
    launchHandledRef.current = true;

    if (intent.kind === 'voice') {
      setVoiceModalOpen(true);
    } else if (intent.kind === 'today') {
      setViewMode('daily');
      setMobileLaunchTab('today');
    } else if (intent.kind === 'new-note') {
      const created = createNote({ title: 'Neue Notiz' });
      openNoteInEditor(created.id);
      setMobileLaunchNoteId(created.id);
    } else if (intent.kind === 'share') {
      const created = createNote({
        title: intent.title,
        icon: '🔗',
        tags: ['geteilt'],
        blocks: intent.blocks,
      });
      openNoteInEditor(created.id);
      setMobileLaunchNoteId(created.id);
      pushToast('Geteilter Inhalt gespeichert', `„${created.title}“ lokal abgelegt.`, 'success');
    }

    try {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', cleanUrl);
    } catch {
      // ignore restricted history environments
    }
  }, [ready, recoveryAlert, security.locked, needsOnboarding, createNote, openNoteInEditor, setViewMode, pushToast]);

  // Ensure local modal states are cleared whenever the vault locks (P1-1, A8)
  useEffect(() => {
    if (security.locked) {
      setVoiceModalOpen(false);
      setImportHubOpen(false);
      setMobileLaunchNoteId(null);
      setMobileLaunchTab(null);
    }
  }, [security.locked]);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--aether-bg)] text-sm text-zinc-400">
        {t('app.loading')}
      </div>
    );
  }

  // Strict Read-Only Recovery Screen on Storage / Payload Errors (zero writes, zero overwrites)
  if (recoveryAlert) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--aether-bg)] p-4">
        <div className="w-full max-w-lg">
          <GlassSurface strong className="rounded-3xl p-7 space-y-5">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                  {recoveryAlert.title}
                </h1>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Geschützter Lesemodus · Auto-Save pausiert · Keine Daten überschrieben
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.07] p-3.5 text-xs leading-relaxed text-rose-700 dark:text-rose-200">
              {recoveryAlert.detail}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={downloadRecoveryBackup}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-4 py-2.5 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
              >
                <Download className="h-3.5 w-3.5" />
                {recoveryAlert.rawBackupJson
                  ? 'Rohdaten / Ciphertext sichern (.json)'
                  : 'Fehlerdiagnose exportieren (.json)'}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl border border-[var(--aether-border)] px-4 py-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-white/10"
              >
                Erneut versuchen
              </button>
            </div>
          </GlassSurface>
        </div>
      </div>
    );
  }

  // Strict DOM Isolation when locked (P1-1, A8): unmount workspace, editor, undo stack, focus timer & modals completely
  if (security.locked) {
    return (
      <>
        <LockScreen />
        <OfflineIndicator />
      </>
    );
  }

  // First-Run Onboarding (<= 3 screens, < 30s to first note)
  if (needsOnboarding) {
    return (
      <Suspense
        fallback={
          <div className="flex h-screen items-center justify-center bg-[var(--aether-bg)] text-sm text-zinc-400">
            {t('app.loading')}
          </div>
        }
      >
        <OnboardingFlow />
        <OfflineIndicator />
      </Suspense>
    );
  }

  return (
    <FocusTimerProvider
      onSessionComplete={(preset, linkedTitle) => {
        pushToast(
          preset.kind === 'focus' ? 'Fokus-Sitzung abgeschlossen' : 'Pause beendet',
          linkedTitle
            ? `${preset.minutes} Min. auf „${linkedTitle}“ geschafft.`
            : `${preset.minutes} Min. erfolgreich abgeschlossen.`,
          'success'
        );
      }}
    >
      <a href="#main-content" className="skip-link">
        Zum Inhalt springen
      </a>

      {lastSaveError && (
        <div
          role="alert"
          className="fixed top-3 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-800 dark:text-amber-200 backdrop-blur-md shadow-lg"
        >
          Speichern fehlgeschlagen: {lastSaveError}
        </div>
      )}

      {isMobile ? (
        <Suspense
          fallback={
            <div className="flex h-screen items-center justify-center bg-[var(--aether-bg)] text-sm text-zinc-400">
              Ansicht wird geladen…
            </div>
          }
        >
          <MobileShell
            onOpenVoice={() => setVoiceModalOpen(true)}
            onOpenImportHub={() => setImportHubOpen(true)}
            launchNoteId={mobileLaunchNoteId}
            launchTab={mobileLaunchTab}
            onConsumeLaunch={() => {
              setMobileLaunchNoteId(null);
              setMobileLaunchTab(null);
            }}
          />
        </Suspense>
      ) : (
        <DesktopShell
          onOpenVoice={() => setVoiceModalOpen(true)}
          onOpenImportHub={() => setImportHubOpen(true)}
        />
      )}

      {/* Shared Modals & Drawers — lazy-loaded on first open */}
      <Suspense fallback={null}>
        {versionDrawerNoteId && <VersionHistoryDrawer />}
        {settingsModalOpen && <SettingsModal />}
        {securityModalOpen && <SecurityVaultModal />}
        {p2pModalOpen && <P2PSyncModal />}
        {voiceModalOpen && (
          <VoiceCaptureModal open={voiceModalOpen} onClose={() => setVoiceModalOpen(false)} />
        )}
        {importHubOpen && (
          <LocalIntegrationsHubModal open={importHubOpen} onClose={() => setImportHubOpen(false)} />
        )}
        {commandPaletteOpen && (
          <CommandPalette
            onOpenVoice={() => setVoiceModalOpen(true)}
            onOpenImportHub={() => setImportHubOpen(true)}
          />
        )}
      </Suspense>
      <OfflineIndicator />

      {/* One-time Recovery Words Dialog after automatic v1 -> v2 Migration */}
      {migrationRecoveryWords && !security.locked && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label="Tresor sicher auf Format v2 aktualisiert"
        >
          <div className="w-full max-w-lg">
            <GlassSurface strong className="rounded-3xl p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                    Tresor sicher auf Format v2 aktualisiert
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Dein bisheriger Tresor wurde vorher gesichert. Diese 12 neuen Recovery-Wörter können deinen Tresor künftig auch bei vergessener Passphrase entschlüsseln.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-amber-800 dark:text-amber-200">
                    Einmalige Anzeige — bitte offline sicher notieren
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(migrationRecoveryWords.join(' ')).catch(() => {});
                      setCopiedMigrationWords(true);
                      setTimeout(() => setCopiedMigrationWords(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-300 hover:underline"
                  >
                    {copiedMigrationWords ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedMigrationWords ? 'Kopiert' : 'Kopieren'}
                  </button>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 font-mono text-[11px]">
                  {migrationRecoveryWords.map((w, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg bg-white/80 dark:bg-zinc-950/70 px-2 py-1 text-zinc-900 dark:text-zinc-100 tabular-nums"
                    >
                      <span className="mr-1 text-zinc-400">{idx + 1}.</span>
                      {w}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={acknowledgeMigrationRecovery}
                  className="rounded-xl bg-[var(--aether-accent)] px-4 py-2 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90"
                >
                  Ich habe die 12 Wörter sicher notiert
                </button>
              </div>
            </GlassSurface>
          </div>
        </div>
      )}

      {/* Quiet Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-24 md:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-xs pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={SPRING_BOUNCY}
              className="pointer-events-auto"
            >
              <GlassSurface strong className="rounded-2xl px-4 py-3 text-xs">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="font-semibold text-zinc-900 dark:text-zinc-50">
                      {toast.title}
                    </div>
                    {toast.description && (
                      <div className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {toast.description}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {toast.action && (
                      <button
                        type="button"
                        onClick={() => {
                          toast.action?.onClick();
                          dismissToast(toast.id);
                        }}
                        className="rounded-lg bg-[var(--aether-accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
                      >
                        {toast.action.label}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Hinweis schließen"
                      onClick={() => dismissToast(toast.id)}
                      className="text-zinc-400 hover:text-zinc-700 dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </GlassSurface>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </FocusTimerProvider>
  );
}

export default function App() {
  return (
    <VaultProvider>
      <VaultWorkspaceShell />
    </VaultProvider>
  );
}
