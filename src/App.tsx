import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronRight,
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
import { MobileShell } from './components/MobileShell';
import { CardsView } from './components/CardsView';
import { DocumentsView } from './components/DocumentsView';
import { DailyView } from './components/DailyView';
import { DatabaseView } from './components/DatabaseView';
import { GraphView } from './components/GraphView';
import { CanvasView } from './components/CanvasView';
import { VersionHistoryDrawer } from './components/VersionHistoryDrawer';
import { SecurityVaultModal } from './components/SecurityVaultModal';
import { SettingsModal } from './components/SettingsModal';
import { P2PSyncModal } from './components/P2PSyncModal';
import { McpAgentHubModal } from './components/McpAgentHubModal';
import { CommandPalette } from './components/CommandPalette';
import { LockScreen } from './components/LockScreen';
import { FocusTimerPopover } from './components/FocusTimerPopover';
import { VoiceCaptureModal } from './components/VoiceCaptureModal';
import { LocalIntegrationsHubModal } from './components/LocalIntegrationsHubModal';
import { OfflineIndicator } from './components/PWAInstallButton';

const PRIMARY_WORKSPACES: { id: ViewMode; label: string; icon: React.ReactNode }[] = [
  { id: 'daily', label: 'Heute', icon: <CalendarDays className="h-4 w-4" /> },
  { id: 'documents', label: 'Notizen', icon: <FileText className="h-4 w-4" /> },
  { id: 'cards', label: 'Karten', icon: <LayoutGrid className="h-4 w-4" /> },
];

const EXTRA_WORKSPACES: { id: ViewMode; label: string; icon: React.ReactNode }[] = [
  { id: 'database', label: 'Datenbank', icon: <Table2 className="h-4 w-4" /> },
  { id: 'graph', label: 'Wissensgraph', icon: <GitBranch className="h-4 w-4" /> },
  { id: 'canvas', label: 'Canvas', icon: <Waypoints className="h-4 w-4" /> },
];

const ALL_VIEW_LABELS: Record<ViewMode, string> = {
  daily: 'Heute',
  documents: 'Notizen',
  cards: 'Karten',
  database: 'Datenbank',
  graph: 'Wissensgraph',
  canvas: 'Canvas',
};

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
  } = useVault();

  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);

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
          aria-label="Globale Suche und Befehle öffnen"
          className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-white/15 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <span className="truncate">Suchen &amp; springen…</span>
          </span>
          <kbd className="shrink-0 rounded-md border border-[var(--aether-border)] bg-zinc-100/80 dark:bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
            ⌘K
          </kbd>
        </button>

        {/* Primary Daily Workspaces */}
        <nav aria-label="Hauptansichten" className="space-y-0.5">
          {PRIMARY_WORKSPACES.map((item) => {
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
                        : 'text-zinc-400 dark:text-zinc-500'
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
          <div className="px-2.5 pb-1 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500">
            Sammlungen
          </div>
          {[
            {
              id: 'pinned' as SmartArea,
              label: 'Angepinnt',
              icon: <Pin className="h-3.5 w-3.5 text-amber-500" />,
              count: counts.pinned,
            },
            {
              id: 'tasks' as SmartArea,
              label: 'Aufgaben',
              icon: <CheckSquare className="h-3.5 w-3.5 text-emerald-500" />,
              count: dueTasksCount,
            },
            {
              id: 'ai-blinded' as SmartArea,
              label: 'Privat',
              icon: <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />,
              count: counts.aiBlinded,
            },
            {
              id: 'trash' as SmartArea,
              label: 'Papierkorb',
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
                        : 'text-zinc-400 dark:text-zinc-500'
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
          <div className="flex items-center justify-between px-2.5 pb-1 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500">
            <span>Ordner</span>
            <button
              type="button"
              aria-label="Neuen Ordner erstellen"
              onClick={() => setAddingFolder((v) => !v)}
              className="rounded-md p-0.5 text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] hover:text-zinc-800 dark:hover:text-zinc-100 transition-colors"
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
                placeholder="Neuer Ordner…"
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
                    <span className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums group-hover:hidden">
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

        {/* Studio / Visual Views */}
        <div className="space-y-0.5">
          <div className="px-2.5 pb-1 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500">
            Studio
          </div>
          {EXTRA_WORKSPACES.map((item) => {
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
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Progressive Disclosure: Tags & Object Types */}
        <div>
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className="flex w-full items-center justify-between px-2.5 py-1 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
          >
            <span>Tags &amp; Typen</span>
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
            title="Privatsphäre & Tresor (100 % lokal)"
            aria-label="Privatsphäre und Tresor öffnen"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Lokal</span>
          </button>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={onOpenImportHub}
              title="Ordner-Sync, Kalender (.ics) & Offline-App"
              aria-label="Ordner-Sync, Kalender und Import öffnen"
              className="rounded-lg p-1.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <FolderSync className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setP2pModalOpen(true)}
              title="Geräte-Sync (P2P & QR)"
              aria-label="Geräte-Sync öffnen"
              className="rounded-lg p-1.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <Wifi className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => openSettings('general')}
              title="Einstellungen (⌘,)"
              aria-label="Einstellungen öffnen"
              className="rounded-lg p-1.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <Settings className="h-3.5 w-3.5" />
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
  } = useVault();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [templatesOpen, setTemplatesOpen] = useState(false);

  const activeHeading =
    smartArea === 'trash'
      ? 'Papierkorb'
      : selectedFolderId
        ? folders.find((f) => f.id === selectedFolderId)?.name ?? 'Ordner'
        : smartArea === 'pinned'
          ? 'Angepinnt'
          : smartArea === 'tasks'
            ? 'Aufgaben'
            : smartArea === 'ai-blinded'
              ? 'Privat'
              : ALL_VIEW_LABELS[viewMode] ?? 'Notizen';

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
              aria-label="Seitenleiste umschalten"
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
                  {filteredNotes.length === 1 ? 'Eintrag' : 'Einträge'}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <FocusTimerPopover />

            <button
              type="button"
              onClick={onOpenVoice}
              aria-label="Sprachnotiz und Brain-Dump öffnen"
              title="Sprachnotiz & Brain-Dump"
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <Mic className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? 'Zum hellen Design wechseln' : 'Zum dunklen Design wechseln'
              }
              title={theme === 'dark' ? 'Helles Design' : 'Dunkles Design'}
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="relative flex items-center shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSmartArea('all');
                  const created = createNote({ title: 'Neue Notiz' });
                  openNoteInEditor(created.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-l-xl bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] pl-3.5 pr-2.5 py-1.5 text-xs font-semibold hover:opacity-92 transition-opacity whitespace-nowrap shadow-xs"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.4]" />
                Neue Notiz
              </button>
              <button
                type="button"
                aria-label="Aus Vorlage erstellen"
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
                          Starten mit Vorlage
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

        {/* Workspace Viewport: Edge-to-Edge for Documents, Calm Padding for Boards/Hubs */}
        <main
          className={`flex-1 min-h-0 ${
            isEdgeToEdge ? 'overflow-hidden' : 'overflow-y-auto p-5 lg:p-7'
          }`}
        >
          {viewMode === 'documents' && <DocumentsView />}
          {viewMode === 'cards' && <CardsView />}
          {viewMode === 'daily' && <DailyView />}
          {viewMode === 'database' && <DatabaseView />}
          {viewMode === 'graph' && <GraphView />}
          {viewMode === 'canvas' && <CanvasView />}
        </main>
      </div>
    </div>
  );
}

function VaultWorkspaceShell() {
  const {
    ready,
    security,
    toasts,
    dismissToast,
    pushToast,
    createNote,
    openNoteInEditor,
    setViewMode,
  } = useVault();
  const isMobile = useIsMobileViewport();
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [importHubOpen, setImportHubOpen] = useState(false);
  const [mobileLaunchNoteId, setMobileLaunchNoteId] = useState<string | null>(null);
  const [mobileLaunchTab, setMobileLaunchTab] = useState<'notes' | 'today' | null>(null);
  const launchHandledRef = useRef(false);

  // Handle Android TWA App Shortcuts (?action=new-note|voice|today) & Web Share Target (?share_*)
  useEffect(() => {
    if (!ready || launchHandledRef.current || typeof window === 'undefined') return;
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
  }, [ready, createNote, openNoteInEditor, setViewMode, pushToast]);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--aether-bg)] text-sm text-zinc-400">
        Tresor wird geladen…
      </div>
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
      {isMobile ? (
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
      ) : (
        <DesktopShell
          onOpenVoice={() => setVoiceModalOpen(true)}
          onOpenImportHub={() => setImportHubOpen(true)}
        />
      )}

      {/* Shared Modals, Drawers & Lock Screen */}
      <VersionHistoryDrawer />
      <SettingsModal />
      <SecurityVaultModal />
      <P2PSyncModal />
      <McpAgentHubModal />
      <VoiceCaptureModal open={voiceModalOpen} onClose={() => setVoiceModalOpen(false)} />
      <LocalIntegrationsHubModal open={importHubOpen} onClose={() => setImportHubOpen(false)} />
      <CommandPalette
        onOpenVoice={() => setVoiceModalOpen(true)}
        onOpenImportHub={() => setImportHubOpen(true)}
      />
      <OfflineIndicator />
      {security.locked && <LockScreen />}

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
