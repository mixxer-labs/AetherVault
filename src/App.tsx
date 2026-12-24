import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  GitBranch,
  Hash,
  Layers,
  LayoutGrid,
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
import { NOTE_TEMPLATES } from './utils/noteStats';
import { SPRING_BOUNCY, SPRING_FLUID, SPRING_SNAPPY } from './utils/motion';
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

const DESKTOP_VIEWS: { id: ViewMode; label: string; icon: React.ReactNode }[] = [
  { id: 'documents', label: 'Notizen', icon: <FileText className="h-4 w-4" /> },
  { id: 'cards', label: 'Karten', icon: <LayoutGrid className="h-4 w-4" /> },
  { id: 'daily', label: 'Heute', icon: <CalendarDays className="h-4 w-4" /> },
  { id: 'database', label: 'Bases', icon: <Table2 className="h-4 w-4" /> },
  { id: 'graph', label: 'Wissensgraph', icon: <GitBranch className="h-4 w-4" /> },
  { id: 'canvas', label: 'Canvas', icon: <Waypoints className="h-4 w-4" /> },
];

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

function DesktopSidebar() {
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
    folders,
    allTags,
    dueTasksCount,
    trashCount,
    createFolder,
    deleteFolder,
    openSettings,
    setSecurityModalOpen,
    setP2pModalOpen,
    setMcpModalOpen,
    mcpApprovals,
  } = useVault();

  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const pendingApprovals = mcpApprovals.filter((a) => a.status === 'pending').length;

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
    <div className="flex h-full flex-col justify-between bg-[var(--aether-sidebar)] border-r border-[var(--aether-border)] px-3 py-4 text-[13px]">
      <div className="space-y-6 overflow-y-auto pr-0.5">
        {/* Brand */}
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2">
            <AetherLogo size={22} />
            <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Aether Vault
            </span>
          </div>
          <button
            type="button"
            onClick={() => openSettings('security')}
            title="100 % Lokal · 0 Cloud-Calls"
            aria-label="Privatsphäre-Status: 100% Lokal"
            className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            Lokal
          </button>
        </div>

        {/* Primary Desktop Views */}
        <nav aria-label="Ansichten" className="space-y-0.5">
          {DESKTOP_VIEWS.map((item) => {
            const active = viewMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setViewMode(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors ${
                  active
                    ? 'bg-zinc-900/[0.08] dark:bg-white/[0.09] text-zinc-950 dark:text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Smart Filters */}
        <div className="space-y-0.5">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-400">Sammlungen</div>
          {[
            { id: 'all' as SmartArea, label: 'Alle Notizen', icon: <Layers className="h-3.5 w-3.5" /> },
            {
              id: 'tasks' as SmartArea,
              label: 'Aufgaben',
              icon: <CheckSquare className="h-3.5 w-3.5" />,
              count: dueTasksCount,
            },
            { id: 'pinned' as SmartArea, label: 'Angepinnt', icon: <Pin className="h-3.5 w-3.5" /> },
            {
              id: 'ai-blinded' as SmartArea,
              label: 'Privat (KI-gesperrt)',
              icon: <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />,
            },
            {
              id: 'trash' as SmartArea,
              label: 'Papierkorb',
              icon: <Trash2 className="h-3.5 w-3.5 text-zinc-400" />,
              count: trashCount,
            },
          ].map((s) => {
            const active =
              smartArea === s.id && !selectedFolderId && !selectedObjectType && !selectedTag;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => selectSmart(s.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-zinc-900/[0.06] dark:bg-white/[0.07] text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04]'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  {s.icon}
                  <span className="truncate">{s.label}</span>
                </span>
                {s.count !== undefined && s.count > 0 && (
                  <span className="text-[11px] text-zinc-400 tabular-nums">{s.count}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Folders */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between px-2.5 pb-1 text-[11px] font-medium text-zinc-400">
            <span>Ordner</span>
            <button
              type="button"
              aria-label="Neuen Ordner erstellen"
              onClick={() => setAddingFolder((v) => !v)}
              className="rounded p-0.5 hover:text-zinc-800 dark:hover:text-zinc-100"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          {addingFolder && (
            <form onSubmit={handleCreateFolder} className="px-1.5 pb-1">
              <input
                type="text"
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onBlur={() => {
                  if (!newFolderName.trim()) setAddingFolder(false);
                }}
                placeholder="Ordnername…"
                className="w-full rounded-lg border border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs focus:outline-none"
              />
            </form>
          )}

          {folders.map((folder) => {
            const active = selectedFolderId === folder.id;
            return (
              <div
                key={folder.id}
                className={`group flex w-full items-center justify-between gap-1 rounded-lg transition-colors ${
                  active
                    ? 'bg-zinc-900/[0.08] dark:bg-white/[0.09] text-zinc-950 dark:text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.04]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFolderId(active ? null : folder.id);
                    setSmartArea('all');
                    if (viewMode !== 'cards' && viewMode !== 'documents') setViewMode('documents');
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-left"
                >
                  <FolderIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <span className="truncate">{folder.name}</span>
                </button>
                {folders.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Ordner ${folder.name} entfernen`}
                    title="Ordner entfernen (Notizen bleiben erhalten)"
                    onClick={() => deleteFolder(folder.id)}
                    className="mr-1 rounded p-1 text-zinc-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-rose-500 transition-opacity"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Progressive Disclosure: Tags & Object Types (collapsed by default!) */}
        <div>
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className="flex w-full items-center justify-between px-2.5 py-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <span>Tags &amp; Objekttypen</span>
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
                        className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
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
                        className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] transition-colors ${
                          active
                            ? 'bg-sky-500 text-white font-medium'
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

      {/* Quiet Bottom Vault Utilities (1 click away, zero top-bar clutter!) */}
      <div className="mt-4 border-t border-[var(--aether-border)] pt-3 space-y-0.5 text-xs">
        <button
          type="button"
          onClick={() => openSettings('general')}
          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.05] hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <span className="flex items-center gap-2">
            <Settings className="h-3.5 w-3.5 text-[var(--aether-accent)]" />
            <span>Einstellungen</span>
          </span>
          <kbd className="text-[10px] text-zinc-400">⌘,</kbd>
        </button>
        <button
          type="button"
          onClick={() => setP2pModalOpen(true)}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.05] hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <Wifi className="h-3.5 w-3.5 text-sky-500" />
          <span>P2P-Sync</span>
        </button>
        <button
          type="button"
          onClick={() => setMcpModalOpen(true)}
          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.05] hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <span className="flex items-center gap-2">
            <Bot className="h-3.5 w-3.5 text-violet-500" />
            <span>MCP &amp; KI-Agenten</span>
          </span>
          {pendingApprovals > 0 && (
            <span className="rounded bg-amber-500 px-1.5 py-0.2 text-[10px] font-semibold text-white tabular-nums">
              {pendingApprovals}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSecurityModalOpen(true)}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.05] hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          <span>Privatsphäre &amp; Tresor</span>
        </button>
      </div>
    </div>
  );
}

function DesktopShell() {
  const {
    theme,
    toggleTheme,
    viewMode,
    smartArea,
    setSmartArea,
    folders,
    selectedFolderId,
    searchQuery,
    setSearchQuery,
    focusMode,
    setCommandPaletteOpen,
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
        : DESKTOP_VIEWS.find((v) => v.id === viewMode)?.label ?? 'Notizen';

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[var(--aether-bg)] text-[var(--aether-text)]">
      {/* Calm Persistent Left Sidebar */}
      {!focusMode && (
        <AnimatePresence initial={false}>
          {sidebarOpen && (
            <motion.aside
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 236, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={SPRING_FLUID}
              className="h-full shrink-0 overflow-hidden"
            >
              <DesktopSidebar />
            </motion.aside>
          )}
        </AnimatePresence>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col h-full">
        {/* Ultra-Clean Minimal Top Bar (52px, zero clutter) */}
        <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-[var(--aether-border)] bg-[var(--aether-bg)] px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label="Seitenleiste umschalten"
              onClick={() => setSidebarOpen((v) => !v)}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>
            <h1 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {activeHeading}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative w-56 lg:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Suchen…"
                aria-label="Notizen durchsuchen"
                className="w-full rounded-lg border border-[var(--aether-border)] bg-[var(--aether-surface)] pl-8 pr-11 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                aria-label="Command Palette öffnen"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded border border-[var(--aether-border)] px-1.5 py-0.5 text-[10px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                ⌘K
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? 'Zum hellen Design wechseln' : 'Zum dunklen Design wechseln'
              }
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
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
                className="inline-flex items-center gap-1.5 rounded-l-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 pl-3 pr-2.5 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Neue Notiz
              </button>
              <button
                type="button"
                aria-label="Aus Vorlage erstellen"
                aria-expanded={templatesOpen}
                onClick={() => setTemplatesOpen((v) => !v)}
                className="inline-flex items-center justify-center rounded-r-lg border-l border-white/15 dark:border-zinc-900/15 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 px-2 py-1.5 hover:opacity-90 transition-opacity"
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
                      className="absolute right-0 top-10 z-40 w-64"
                    >
                      <GlassSurface strong className="rounded-xl p-1.5 shadow-xl">
                        <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-400">
                          <Sparkles className="h-3 w-3 text-sky-500" />
                          Vorlagen
                        </div>
                        {NOTE_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => {
                              createNoteFromTemplate(tpl.id);
                              setTemplatesOpen(false);
                            }}
                            className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                          >
                            <span className="text-base leading-none mt-0.5" aria-hidden="true">
                              {tpl.icon}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs font-medium text-zinc-900 dark:text-zinc-100">
                                {tpl.name}
                              </span>
                              <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                                {tpl.description}
                              </span>
                            </span>
                          </button>
                        ))}
                      </GlassSurface>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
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
  const { ready, security, toasts, dismissToast } = useVault();
  const isMobile = useIsMobileViewport();

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--aether-bg)] text-sm text-zinc-400">
        Tresor wird geladen…
      </div>
    );
  }

  return (
    <>
      {isMobile ? <MobileShell /> : <DesktopShell />}

      {/* Shared Modals, Drawers & Lock Screen */}
      <VersionHistoryDrawer />
      <SettingsModal />
      <SecurityVaultModal />
      <P2PSyncModal />
      <McpAgentHubModal />
      <CommandPalette />
      {security.locked && <LockScreen />}

      {/* Quiet Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-20 md:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-xs pointer-events-none"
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
              <GlassSurface strong className="rounded-xl px-3.5 py-2.5 text-xs">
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
                        className="rounded-md bg-zinc-900 dark:bg-zinc-100 px-2 py-1 text-[11px] font-medium text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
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
    </>
  );
}

export default function App() {
  return (
    <VaultProvider>
      <VaultWorkspaceShell />
    </VaultProvider>
  );
}
