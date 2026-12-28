import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CanvasEdge,
  CanvasNode,
  Folder,
  McpApprovalItem,
  McpAuditEntry,
  McpPolicy,
  MergeSummary,
  NoteBlock,
  NotePriority,
  NoteStatus,
  NoteVersion,
  ObjectType,
  SmartArea,
  SyncLogEntry,
  SyncState,
  ThemeMode,
  UserPreferences,
  VaultNote,
  VaultSecurityMeta,
  VaultSnapshot,
  ViewMode,
} from '../types';
import {
  createDefaultMcpPolicy,
  createSeedCanvas,
  createSeedFolders,
  createSeedNotes,
  getTodayIso,
} from '../data/seedVault';
import { platformAdapter, type StorageStats } from '../services/platformAdapter';
import {
  constantTimeEqual,
  decryptWithPassphrase,
  deriveAesKey,
  encryptPayloadWithKey,
  encryptWithPassphrase,
  generateBearerToken,
  generateDeviceIdentityFingerprint,
  generateRecoveryPhrase,
  generateSaltHex,
  hashRecoveryPhrase,
  type EncryptedEnvelope,
} from '../services/cryptoVault';
import { mergeVaultSnapshots } from '../services/p2pSync';
import {
  applyWriteToolDirectly,
  executeMcpRequest,
  getVisibleNotesForAgent,
  MCP_SPEC_VERSION,
  MCP_TOOLS,
  McpRateLimiter,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from '../services/mcpEngine';
import { exportVaultAsMarkdownBundle, importMarkdownBundle } from '../services/markdownCodec';
import {
  clampString,
  isPlainObject,
  safeJsonParse,
  sanitizeIncomingSnapshot,
  validateEncryptedEnvelope,
} from '../services/vaultValidator';
import { NOTE_TEMPLATES, sortNotes, type NoteSortMode } from '../utils/noteStats';

export type SettingsTab = 'general' | 'editor' | 'security' | 'sync' | 'mcp' | 'data';

export const DEFAULT_PREFERENCES: UserPreferences = {
  accent: 'blue',
  editorFontSize: 'normal',
  editorWidth: 'focused',
  defaultView: 'documents',
  spellCheck: true,
  showWordCount: true,
  reducedMotion: false,
  autoSnapshotMinutes: 2,
  requireMcpTokenForWindowApi: false,
};

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone?: 'info' | 'success' | 'warning';
  action?: ToastAction;
}

interface StoredVaultRecord {
  encrypted: boolean;
  envelope?: EncryptedEnvelope;
  snapshot?: VaultSnapshot;
}

const STORAGE_VAULT_KEY = 'vault_payload_v1';
const STORAGE_SECURITY_KEY = 'vault_security_meta_v1';
const STORAGE_DEVICE_KEY = 'vault_device_identity_v1';
const STORAGE_THEME_KEY = 'vault_theme_v1';
const STORAGE_PREFS_KEY = 'vault_prefs_v1';

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

interface VaultContextValue {
  ready: boolean;
  theme: ThemeMode;
  toggleTheme: () => void;

  // Navigation & Filters
  viewMode: ViewMode;
  setViewMode: (v: ViewMode) => void;
  smartArea: SmartArea;
  setSmartArea: (a: SmartArea) => void;
  selectedFolderId: string | null;
  setSelectedFolderId: (id: string | null) => void;
  selectedObjectType: ObjectType | null;
  setSelectedObjectType: (t: ObjectType | null) => void;
  selectedTag: string | null;
  setSelectedTag: (tag: string | null) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  activeNoteId: string | null;
  setActiveNoteId: (id: string | null) => void;
  openNoteInEditor: (id: string) => void;
  focusMode: boolean;
  setFocusMode: (v: boolean) => void;
  noteSortMode: NoteSortMode;
  setNoteSortMode: (m: NoteSortMode) => void;

  // Preferences & Settings
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences>) => void;
  settingsModalOpen: boolean;
  setSettingsModalOpen: (v: boolean) => void;
  settingsTab: SettingsTab;
  setSettingsTab: (t: SettingsTab) => void;
  openSettings: (tab?: SettingsTab) => void;

  // Modals & Drawers
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (v: boolean) => void;
  securityModalOpen: boolean;
  setSecurityModalOpen: (v: boolean) => void;
  p2pModalOpen: boolean;
  setP2pModalOpen: (v: boolean) => void;
  mcpModalOpen: boolean;
  setMcpModalOpen: (v: boolean) => void;
  versionDrawerNoteId: string | null;
  setVersionDrawerNoteId: (id: string | null) => void;

  // Data
  folders: Folder[];
  notes: VaultNote[];
  filteredNotes: VaultNote[];
  trashedNotes: VaultNote[];
  trashCount: number;
  allTags: { tag: string; count: number }[];
  dueTasksCount: number;
  canvasNodes: CanvasNode[];
  canvasEdges: CanvasEdge[];

  // Note & Folder CRUD
  createFolder: (name: string) => Folder;
  deleteFolder: (id: string) => void;
  createNote: (input?: Partial<VaultNote> & { initialContent?: string }) => VaultNote;
  createNoteFromTemplate: (templateId: string) => VaultNote | null;
  duplicateNote: (id: string) => VaultNote | null;
  updateNote: (id: string, patch: Partial<VaultNote>, snapshotReason?: string) => void;
  deleteNote: (id: string) => void;
  restoreNote: (id: string) => void;
  permanentlyDeleteNote: (id: string) => void;
  emptyTrash: () => void;
  createManualSnapshot: (noteId: string, label?: string) => void;
  restoreNoteVersion: (noteId: string, versionId: string, author?: NoteVersion['author']) => boolean;
  getOrCreateDailyNote: (dateIso?: string) => VaultNote;
  rolloverOpenTasksToDaily: (dateIso?: string) => number;
  findOrCreateNoteByTitle: (title: string) => VaultNote;

  // Canvas CRUD
  setCanvasNodes: React.Dispatch<React.SetStateAction<CanvasNode[]>>;
  setCanvasEdges: React.Dispatch<React.SetStateAction<CanvasEdge[]>>;
  addNoteToCanvas: (noteId: string) => void;
  addFreeCanvasCard: (title?: string, body?: string) => void;

  // Security & Lock
  security: VaultSecurityMeta;
  enablePassphraseEncryption: (passphrase: string, autoLockMinutes: number) => Promise<string[]>;
  updateAutoLockMinutes: (minutes: number) => void;
  lockVault: () => void;
  unlockVault: (passphrase: string) => Promise<boolean>;
  verifyRecoveryPhrase: (wordsInput: string) => Promise<boolean>;
  getStorageStats: () => Promise<StorageStats>;
  exportMarkdownArchive: () => string;
  importMarkdownArchive: (raw: string) => number;
  exportEncryptedAetherFile: (passphrase: string) => Promise<string>;
  importEncryptedAetherFile: (
    rawJson: string,
    passphrase: string
  ) => Promise<{ ok: boolean; summary?: MergeSummary; error?: string }>;
  resetDemoVault: (clearOnly?: boolean) => Promise<void>;

  // P2P Sync
  syncState: SyncState;
  toggleBroadcastMesh: (enabled: boolean) => void;
  broadcastSyncPulse: () => void;
  mergeIncomingSnapshot: (
    snapshot: VaultSnapshot,
    channel: SyncLogEntry['channel'],
    peerName: string
  ) => MergeSummary;
  exportCurrentSnapshot: () => VaultSnapshot;
  appendSyncLog: (entry: Omit<SyncLogEntry, 'id' | 'timestamp'>) => void;
  setWebRtcStatus: (status: SyncState['webrtcStatus']) => void;
  setDeviceName: (name: string) => void;

  // Zero-Trust MCP
  mcpPolicy: McpPolicy;
  updateMcpPolicy: (patch: Partial<McpPolicy>) => void;
  rotateMcpBearerToken: () => string;
  mcpAudit: McpAuditEntry[];
  mcpApprovals: McpApprovalItem[];
  runMcpJsonRpc: (req: JsonRpcRequest) => JsonRpcResponse;
  approveMcpItem: (approvalId: string) => void;
  rejectMcpItem: (approvalId: string) => void;
  rollbackMcpAuditEntry: (auditId: string) => boolean;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (
    title: string,
    description?: string,
    tone?: ToastMessage['tone'],
    action?: ToastAction
  ) => void;
  dismissToast: (id: string) => void;
}

const VaultContext = createContext<VaultContextValue | null>(null);

declare global {
  interface Window {
    aetherAPI?: {
      specVersion: string;
      request: (req: JsonRpcRequest) => JsonRpcResponse;
      search: (query: string) => JsonRpcResponse;
      listTools: () => typeof MCP_TOOLS;
      getPrivacyStatus: () => { localOnly: boolean; cloudCalls: number; encryption: string };
    };
  }
}

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('dark');

  const [viewMode, setViewMode] = useState<ViewMode>('documents');
  const [smartArea, setSmartArea] = useState<SmartArea>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedObjectType, setSelectedObjectType] = useState<ObjectType | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeNoteId, setActiveNoteId] = useState<string | null>('note-willkommen');
  const [focusMode, setFocusMode] = useState(false);
  const [noteSortMode, setNoteSortMode] = useState<NoteSortMode>('updated');

  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [p2pModalOpen, setP2pModalOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [versionDrawerNoteId, setVersionDrawerNoteId] = useState<string | null>(null);

  const [folders, setFolders] = useState<Folder[]>(() => createSeedFolders());
  const [notes, setNotes] = useState<VaultNote[]>(() => createSeedNotes());
  const seedCanvas = useMemo(() => createSeedCanvas(), []);
  const [canvasNodes, setCanvasNodes] = useState<CanvasNode[]>(seedCanvas.nodes);
  const [canvasEdges, setCanvasEdges] = useState<CanvasEdge[]>(seedCanvas.edges);

  const [mcpPolicy, setMcpPolicy] = useState<McpPolicy>(() => createDefaultMcpPolicy());
  const [mcpAudit, setMcpAudit] = useState<McpAuditEntry[]>([]);
  const [mcpApprovals, setMcpApprovals] = useState<McpApprovalItem[]>([]);

  const [security, setSecurity] = useState<VaultSecurityMeta>({
    encryptionEnabled: false,
    locked: false,
    autoLockMinutes: 15,
    cloudCallsCount: 0,
  });

  const [syncState, setSyncState] = useState<SyncState>({
    deviceId: 'dev_init',
    deviceName: 'Dieses Gerät',
    safetyNumber: '00000 00000 00000 00000 00000 00000',
    emojiFingerprint: ['🛡️', '🔐', '🧭', '🌌', '💎', '🦉'],
    meshEnabled: false,
    connectedPeers: [],
    webrtcStatus: 'idle',
    lastSyncedAt: null,
    logs: [],
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const cryptoKeyRef = useRef<CryptoKey | null>(null);
  const meshChannelRef = useRef<BroadcastChannel | null>(null);
  const mcpRateLimiterRef = useRef<McpRateLimiter>(new McpRateLimiter(60, 60_000));
  const lastActivityRef = useRef<number>(Date.now());
  const hydratedRef = useRef(false);

  // Refs for fresh closures inside MCP / BroadcastChannel
  const stateRef = useRef({
    folders,
    notes,
    canvasNodes,
    canvasEdges,
    mcpPolicy,
    mcpAudit,
    mcpApprovals,
    syncState,
    security,
    preferences,
  });
  stateRef.current = {
    folders,
    notes,
    canvasNodes,
    canvasEdges,
    mcpPolicy,
    mcpAudit,
    mcpApprovals,
    syncState,
    security,
    preferences,
  };

  const pushToast = useCallback(
    (
      title: string,
      description?: string,
      tone: ToastMessage['tone'] = 'info',
      action?: ToastAction
    ) => {
      const id = uid('toast');
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone, action }]);
      setTimeout(
        () => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        },
        action ? 6000 : 4200
      );
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Theme & CI Preferences sync on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', theme === 'dark' ? '#0D0F13' : '#F6F6F3');
    }
    root.dataset.accent = preferences.accent;
    root.dataset.editorSize = preferences.editorFontSize;
    root.dataset.editorWidth = preferences.editorWidth;
    root.dataset.reducedMotion = preferences.reducedMotion ? 'true' : 'false';

    if (hydratedRef.current) {
      platformAdapter.storage.setItem(STORAGE_THEME_KEY, theme).catch(() => {});
      platformAdapter.storage.setItem(STORAGE_PREFS_KEY, preferences).catch(() => {});
    }
  }, [theme, preferences]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const openSettings = useCallback((tab: SettingsTab = 'general') => {
    setSettingsTab(tab);
    setSettingsModalOpen(true);
  }, []);

  // Initial Hydration from IndexedDB + Device Identity Fingerprint
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const savedTheme = await platformAdapter.storage.getItem<ThemeMode>(STORAGE_THEME_KEY);
        if (active && (savedTheme === 'dark' || savedTheme === 'light')) {
          setTheme(savedTheme);
        }

        const savedPrefs = await platformAdapter.storage.getItem<Partial<UserPreferences>>(STORAGE_PREFS_KEY);
        if (active && savedPrefs && isPlainObject(savedPrefs)) {
          const mergedPrefs: UserPreferences = {
            ...DEFAULT_PREFERENCES,
            ...savedPrefs,
          };
          setPreferences(mergedPrefs);
          if (mergedPrefs.defaultView) {
            setViewMode(mergedPrefs.defaultView);
          }
        }

        // Device cryptographic identity
        let identity = await platformAdapter.storage.getItem<{
          deviceId: string;
          deviceName: string;
          safetyNumber: string;
          emojiFingerprint: string[];
        }>(STORAGE_DEVICE_KEY);

        if (!identity) {
          const fp = await generateDeviceIdentityFingerprint();
          const tabHint = Math.floor(100 + Math.random() * 899);
          identity = {
            deviceId: `aether_${fp.publicKeyHex.slice(0, 10)}`,
            deviceName: `Aether Gerät #${tabHint}`,
            safetyNumber: fp.safetyNumber,
            emojiFingerprint: fp.emojiFingerprint,
          };
          await platformAdapter.storage.setItem(STORAGE_DEVICE_KEY, identity);
        }
        if (active) {
          setSyncState((prev) => ({
            ...prev,
            deviceId: identity!.deviceId,
            deviceName: identity!.deviceName,
            safetyNumber: identity!.safetyNumber,
            emojiFingerprint: identity!.emojiFingerprint,
          }));
        }

        const savedSec =
          await platformAdapter.storage.getItem<VaultSecurityMeta>(STORAGE_SECURITY_KEY);
        const storedRecord =
          await platformAdapter.storage.getItem<StoredVaultRecord>(STORAGE_VAULT_KEY);

        if (active && savedSec && savedSec.encryptionEnabled) {
          setSecurity({ ...savedSec, locked: true, cloudCallsCount: 0 });
          hydratedRef.current = true;
          setReady(true);
          return;
        }

        if (active && storedRecord && !storedRecord.encrypted && storedRecord.snapshot) {
          const snap = storedRecord.snapshot;
          setFolders(snap.folders.length ? snap.folders : createSeedFolders());
          setNotes(snap.notes);
          setCanvasNodes(snap.canvasNodes);
          setCanvasEdges(snap.canvasEdges);
          if (snap.mcpPolicy) setMcpPolicy(snap.mcpPolicy);
          if (snap.mcpAudit) setMcpAudit(snap.mcpAudit);
          if (snap.mcpApprovals) setMcpApprovals(snap.mcpApprovals);
          if (snap.notes.length > 0) {
            setActiveNoteId(snap.notes[0].id);
          }
        }
      } catch {
        // Fallback to seed data cleanly
      } finally {
        if (active) {
          hydratedRef.current = true;
          setReady(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const exportCurrentSnapshot = useCallback((): VaultSnapshot => {
    const s = stateRef.current;
    return {
      schemaVersion: 1,
      exportedAt: Date.now(),
      deviceId: s.syncState.deviceId,
      folders: s.folders,
      notes: s.notes,
      canvasNodes: s.canvasNodes,
      canvasEdges: s.canvasEdges,
      mcpPolicy: s.mcpPolicy,
      mcpAudit: s.mcpAudit,
      mcpApprovals: s.mcpApprovals,
    };
  }, []);

  // Auto-Save to IndexedDB (AES-256-GCM encrypted when enabled!)
  useEffect(() => {
    if (!hydratedRef.current || security.locked) return;
    const timer = setTimeout(async () => {
      const snapshot: VaultSnapshot = {
        schemaVersion: 1,
        exportedAt: Date.now(),
        deviceId: syncState.deviceId,
        folders,
        notes,
        canvasNodes,
        canvasEdges,
        mcpPolicy,
        mcpAudit,
        mcpApprovals,
      };

      try {
        if (security.encryptionEnabled && cryptoKeyRef.current && security.saltHex) {
          const envelope = await encryptPayloadWithKey(
            JSON.stringify(snapshot),
            cryptoKeyRef.current,
            security.saltHex
          );
          await platformAdapter.storage.setItem<StoredVaultRecord>(STORAGE_VAULT_KEY, {
            encrypted: true,
            envelope,
          });
        } else if (!security.encryptionEnabled) {
          await platformAdapter.storage.setItem<StoredVaultRecord>(STORAGE_VAULT_KEY, {
            encrypted: false,
            snapshot,
          });
        }
      } catch {
        // Ignore transient storage errors
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [
    folders,
    notes,
    canvasNodes,
    canvasEdges,
    mcpPolicy,
    mcpAudit,
    mcpApprovals,
    security.encryptionEnabled,
    security.locked,
    security.saltHex,
    syncState.deviceId,
  ]);

  // Auto-Lock inactivity monitor
  useEffect(() => {
    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', markActive, { passive: true });
    window.addEventListener('keydown', markActive, { passive: true });

    const interval = setInterval(() => {
      if (
        security.encryptionEnabled &&
        !security.locked &&
        security.autoLockMinutes > 0 &&
        Date.now() - lastActivityRef.current > security.autoLockMinutes * 60_000
      ) {
        cryptoKeyRef.current = null;
        setSecurity((prev) => ({ ...prev, locked: true }));
      }
    }, 15_000);

    return () => {
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
      clearInterval(interval);
    };
  }, [security.encryptionEnabled, security.locked, security.autoLockMinutes]);

  // Local Reminder Checker (every 30s, zero cloud)
  useEffect(() => {
    const checkReminders = () => {
      const now = Date.now();
      setNotes((prev) => {
        let changed = false;
        const next = prev.map((note) => {
          if (note.deleted || !note.reminderAt || note.reminderFired) return note;
          const dueTs = Date.parse(note.reminderAt);
          if (!Number.isNaN(dueTs) && dueTs <= now) {
            changed = true;
            pushToast(
              `Erinnerung: ${note.title}`,
              'Lokale Erinnerung fällig – ohne Cloud-Kalender.',
              'warning'
            );
            platformAdapter.notifications.notify(
              `Aether Vault Erinnerung`,
              note.title
            );
            return { ...note, reminderFired: true };
          }
          return note;
        });
        return changed ? next : prev;
      });
    };
    const interval = setInterval(checkReminders, 30_000);
    return () => clearInterval(interval);
  }, [pushToast]);

  // Global keyboard shortcuts (Cmd/Ctrl+K, Cmd/Ctrl+,, Cmd/Ctrl+L, Cmd/Ctrl+., Alt+1..6)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCommandPaletteOpen(false);
        setSettingsModalOpen(false);
        setMcpModalOpen(false);
        setP2pModalOpen(false);
        setSecurityModalOpen(false);
        setVersionDrawerNoteId(null);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsModalOpen((v) => !v);
      } else if (mod && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (security.encryptionEnabled) {
          cryptoKeyRef.current = null;
          setSecurity((prev) => ({ ...prev, locked: true }));
        } else {
          setSettingsTab('security');
          setSettingsModalOpen(true);
          pushToast(
            'Tresor-Sperre einrichten',
            'Vergib zuerst eine Master-Passphrase in den Sicherheits-Einstellungen.',
            'info'
          );
        }
      } else if (mod && e.key === '.') {
        e.preventDefault();
        setFocusMode((v) => !v);
      } else if (e.altKey && ['1', '2', '3', '4', '5', '6'].includes(e.key)) {
        e.preventDefault();
        const map: Record<string, ViewMode> = {
          '1': 'cards',
          '2': 'documents',
          '3': 'daily',
          '4': 'database',
          '5': 'graph',
          '6': 'canvas',
        };
        setViewMode(map[e.key]);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [security.encryptionEnabled, pushToast]);

  // Helper: Snapshot builder
  const snapshotFromNote = (
    note: VaultNote,
    label: string,
    author: NoteVersion['author']
  ): NoteVersion => ({
    id: uid('ver'),
    timestamp: Date.now(),
    label,
    author,
    title: note.title,
    blocks: JSON.parse(JSON.stringify(note.blocks)),
    tags: [...note.tags],
    status: note.status,
    priority: note.priority,
  });

  // CRUD Functions
  const createFolder = useCallback((name: string): Folder => {
    const clean = name.trim() || 'Neuer Ordner';
    const folder: Folder = {
      id: uid('folder'),
      name: clean,
      icon: 'folder',
      createdAt: Date.now(),
    };
    setFolders((prev) => [...prev, folder]);
    return folder;
  }, []);

  const deleteFolder = useCallback(
    (id: string) => {
      const currentFolders = stateRef.current.folders;
      if (currentFolders.length <= 1) {
        pushToast('Letzter Ordner geschützt', 'Mindestens ein Ordner bleibt erhalten.', 'warning');
        return;
      }
      const target = currentFolders.find((f) => f.id === id);
      const fallback = currentFolders.find((f) => f.id !== id);
      if (!target || !fallback) return;

      setNotes((prev) =>
        prev.map((n) => (n.folderId === id ? { ...n, folderId: fallback.id } : n))
      );
      setFolders((prev) => prev.filter((f) => f.id !== id));
      if (selectedFolderId === id) {
        setSelectedFolderId(null);
      }
      pushToast(
        'Ordner entfernt',
        `Notizen wurden sicher nach „${fallback.name}“ verschoben.`,
        'info'
      );
    },
    [selectedFolderId, pushToast]
  );

  const createNote = useCallback(
    (input?: Partial<VaultNote> & { initialContent?: string }): VaultNote => {
      const now = Date.now();
      const blocks: NoteBlock[] =
        input?.blocks && input.blocks.length > 0
          ? input.blocks
          : [
              {
                id: uid('blk'),
                type: 'paragraph',
                content: input?.initialContent ?? '',
              },
            ];

      const note: VaultNote = {
        id: input?.id ?? uid('note'),
        title: input?.title?.trim() || 'Unbenannte Notiz',
        icon: input?.icon,
        folderId: input?.folderId ?? selectedFolderId ?? stateRef.current.folders[0]?.id ?? 'folder-alltag',
        objectType: input?.objectType ?? 'Notiz',
        status: input?.status ?? 'Aktiv',
        priority: input?.priority ?? 'Mittel',
        tags: input?.tags ?? [],
        pinned: input?.pinned ?? false,
        tint: input?.tint ?? 'neutral',
        aiBlinded: input?.aiBlinded ?? false,
        dueDate: input?.dueDate,
        reminderAt: input?.reminderAt,
        isDailyNote: input?.isDailyNote,
        dailyDate: input?.dailyDate,
        blocks,
        versions: [],
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      setNotes((prev) => [note, ...prev]);
      return note;
    },
    [selectedFolderId]
  );

  const updateNote = useCallback(
    (id: string, patch: Partial<VaultNote>, snapshotReason?: string) => {
      setNotes((prev) =>
        prev.map((note) => {
          if (note.id !== id) return note;
          const now = Date.now();
          let versions = note.versions;
          const lastVersionTs = versions[0]?.timestamp ?? 0;

          const snapIntervalMs = Math.max(1, stateRef.current.preferences.autoSnapshotMinutes) * 60_000;
          if (snapshotReason || now - lastVersionTs > snapIntervalMs) {
            const snap = snapshotFromNote(
              note,
              snapshotReason ?? 'Auto-Snapshot',
              snapshotReason ? 'Nutzer' : 'Auto-Snapshot'
            );
            versions = [snap, ...versions].slice(0, 25);
          }

          return {
            ...note,
            ...patch,
            versions,
            updatedAt: now,
            version: note.version + 1,
          };
        })
      );
    },
    []
  );

  const restoreNote = useCallback(
    (id: string) => {
      const target = stateRef.current.notes.find((n) => n.id === id);
      if (!target) return;
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id
            ? { ...n, deleted: false, deletedAt: undefined, updatedAt: Date.now() }
            : n
        )
      );
      setActiveNoteId(id);
      pushToast('Notiz wiederhergestellt', target.title, 'success');
    },
    [pushToast]
  );

  const deleteNote = useCallback(
    (id: string) => {
      const target = stateRef.current.notes.find((n) => n.id === id);
      if (!target || target.deleted) return;
      const now = Date.now();
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, deleted: true, deletedAt: now, pinned: false } : n
        )
      );
      if (activeNoteId === id) {
        const remaining = stateRef.current.notes.filter((n) => n.id !== id && !n.deleted);
        setActiveNoteId(remaining[0]?.id ?? null);
      }
      pushToast('In den Papierkorb verschoben', target.title, 'info', {
        label: 'Rückgängig',
        onClick: () => restoreNote(id),
      });
    },
    [activeNoteId, pushToast, restoreNote]
  );

  const permanentlyDeleteNote = useCallback(
    (id: string) => {
      const target = stateRef.current.notes.find((n) => n.id === id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      if (activeNoteId === id) {
        const remaining = stateRef.current.notes.filter((n) => n.id !== id && !n.deleted);
        setActiveNoteId(remaining[0]?.id ?? null);
      }
      if (target) {
        pushToast('Endgültig gelöscht', target.title, 'info');
      }
    },
    [activeNoteId, pushToast]
  );

  const emptyTrash = useCallback(() => {
    const count = stateRef.current.notes.filter((n) => n.deleted).length;
    if (count === 0) return;
    setNotes((prev) => prev.filter((n) => !n.deleted));
    pushToast(
      'Papierkorb geleert',
      `${count} ${count === 1 ? 'Notiz' : 'Notizen'} dauerhaft entfernt.`,
      'info'
    );
  }, [pushToast]);

  const duplicateNote = useCallback(
    (id: string): VaultNote | null => {
      const source = stateRef.current.notes.find((n) => n.id === id && !n.deleted);
      if (!source) return null;
      const clonedBlocks: NoteBlock[] = source.blocks.map((b) => ({
        ...b,
        id: uid('blk'),
      }));
      const copy = createNote({
        title: `${source.title} (Kopie)`,
        icon: source.icon,
        folderId: source.folderId,
        objectType: source.objectType,
        status: source.status,
        priority: source.priority,
        tags: [...source.tags],
        tint: source.tint,
        aiBlinded: source.aiBlinded,
        blocks: clonedBlocks,
      });
      setActiveNoteId(copy.id);
      pushToast('Notiz dupliziert', copy.title, 'success');
      return copy;
    },
    [createNote, pushToast]
  );

  const createNoteFromTemplate = useCallback(
    (templateId: string): VaultNote | null => {
      const tpl = NOTE_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) return null;
      const created = createNote({
        title: tpl.name,
        icon: tpl.icon,
        objectType: tpl.objectType,
        tint: tpl.tint,
        tags: [...tpl.tags],
        blocks: tpl.createBlocks(),
        folderId: selectedFolderId ?? stateRef.current.folders[0]?.id ?? 'folder-alltag',
      });
      setSmartArea('all');
      setActiveNoteId(created.id);
      setViewMode('documents');
      pushToast('Aus Vorlage erstellt', tpl.name, 'success');
      return created;
    },
    [createNote, selectedFolderId, pushToast]
  );

  const createManualSnapshot = useCallback(
    (noteId: string, label = 'Manueller Snapshot') => {
      setNotes((prev) =>
        prev.map((note) => {
          if (note.id !== noteId) return note;
          const snap = snapshotFromNote(note, label, 'Nutzer');
          return { ...note, versions: [snap, ...note.versions].slice(0, 30) };
        })
      );
      pushToast('Snapshot gespeichert', 'In der lokalen Zeitmaschine gesichert.', 'success');
    },
    [pushToast]
  );

  const restoreNoteVersion = useCallback(
    (noteId: string, versionId: string, author: NoteVersion['author'] = 'Rollback'): boolean => {
      let restored = false;
      setNotes((prev) =>
        prev.map((note) => {
          if (note.id !== noteId) return note;
          const target = note.versions.find((v) => v.id === versionId);
          if (!target) return note;
          restored = true;
          const backupBeforeRestore = snapshotFromNote(note, 'Vor Wiederherstellung', author);
          return {
            ...note,
            title: target.title,
            blocks: JSON.parse(JSON.stringify(target.blocks)),
            tags: [...target.tags],
            status: target.status,
            priority: target.priority,
            versions: [backupBeforeRestore, ...note.versions].slice(0, 30),
            updatedAt: Date.now(),
            version: note.version + 1,
          };
        })
      );
      if (restored) {
        pushToast('Version wiederhergestellt', 'Zeitmaschine hat den Zustand zurückgesetzt.', 'success');
      }
      return restored;
    },
    [pushToast]
  );

  const openNoteInEditor = useCallback((id: string) => {
    setActiveNoteId(id);
    setViewMode('documents');
  }, []);

  // Productivity shortcuts: Cmd/Ctrl+N (New Note) & Cmd/Ctrl+S (Snapshot)
  useEffect(() => {
    const handleWriteKeys = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'n' && !e.shiftKey && !e.altKey) {
        const activeTag = document.activeElement?.tagName;
        // Allow shortcut everywhere when not typing inside an input/textarea? Even better: Shift or global works great; avoid hijacking if browser tab is fine, let's handle Cmd+N cleanly.
        if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA') {
          e.preventDefault();
          const created = createNote({ title: 'Neue Notiz' });
          setSmartArea('all');
          openNoteInEditor(created.id);
        }
      } else if (key === 's' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (activeNoteId) {
          createManualSnapshot(activeNoteId, 'Schnell-Snapshot (⌘S)');
        }
      }
    };
    window.addEventListener('keydown', handleWriteKeys);
    return () => window.removeEventListener('keydown', handleWriteKeys);
  }, [activeNoteId, createManualSnapshot, createNote, openNoteInEditor]);

  const getOrCreateDailyNote = useCallback(
    (dateIso?: string): VaultNote => {
      const targetDate = dateIso ?? getTodayIso();
      const existing = stateRef.current.notes.find((n) => n.dailyDate === targetDate && !n.deleted);
      if (existing) return existing;

      const formatted = new Date(`${targetDate}T12:00:00`).toLocaleDateString('de-DE', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });

      return createNote({
        title: `Tagesnotiz · ${formatted}`,
        folderId: 'folder-alltag',
        objectType: 'Notiz',
        status: 'Aktiv',
        priority: 'Mittel',
        tags: ['daily', 'journal'],
        tint: 'sky',
        isDailyNote: true,
        dailyDate: targetDate,
        blocks: [
          { id: uid('blk'), type: 'h2', content: 'Fokus des Tages' },
          { id: uid('blk'), type: 'todo', checked: false, content: 'Wichtigste Aufgabe festlegen' },
          { id: uid('blk'), type: 'h2', content: 'Notizen & Gedanken' },
          { id: uid('blk'), type: 'paragraph', content: '' },
        ],
      });
    },
    [createNote]
  );

  const rolloverOpenTasksToDaily = useCallback(
    (dateIso?: string): number => {
      const targetDate = dateIso ?? getTodayIso();
      const daily = getOrCreateDailyNote(targetDate);
      const existingTaskTexts = new Set(
        daily.blocks.filter((b) => b.type === 'todo').map((b) => b.content.trim().toLowerCase())
      );

      const candidates: NoteBlock[] = [];
      for (const note of stateRef.current.notes) {
        if (note.id === daily.id || note.deleted) continue;
        for (const blk of note.blocks) {
          if (blk.type === 'todo' && !blk.checked && blk.content.trim()) {
            const label = `${blk.content.trim()} (aus [[${note.title}]])`;
            if (
              !existingTaskTexts.has(blk.content.trim().toLowerCase()) &&
              !existingTaskTexts.has(label.toLowerCase())
            ) {
              candidates.push({
                id: uid('blk'),
                type: 'todo',
                checked: false,
                content: label,
              });
              existingTaskTexts.add(label.toLowerCase());
            }
          }
        }
      }

      if (candidates.length > 0) {
        updateNote(
          daily.id,
          { blocks: [...daily.blocks, ...candidates] },
          'Rollover offener Aufgaben'
        );
        pushToast(
          `${candidates.length} Aufgaben übernommen`,
          'Offene Checklisten-Punkte wurden in deine Tagesnotiz übertragen.',
          'success'
        );
      } else {
        pushToast('Alles aktuell', 'Keine weiteren offenen Aufgaben zum Übertragen gefunden.', 'info');
      }
      return candidates.length;
    },
    [getOrCreateDailyNote, updateNote, pushToast]
  );

  const findOrCreateNoteByTitle = useCallback(
    (title: string): VaultNote => {
      const clean = title.trim();
      const existing = stateRef.current.notes.find(
        (n) => !n.deleted && n.title.toLowerCase() === clean.toLowerCase()
      );
      if (existing) return existing;
      const created = createNote({
        title: clean,
        objectType: 'Wissen',
        tags: ['verlinkt'],
        initialContent: `Erstellt über [[${clean}]].`,
      });
      pushToast('Neue verlinkte Notiz', `„${clean}“ wurde im Tresor angelegt.`, 'success');
      return created;
    },
    [createNote, pushToast]
  );

  // Canvas helpers
  const addNoteToCanvas = useCallback(
    (noteId: string) => {
      const note = stateRef.current.notes.find((n) => n.id === noteId);
      if (!note) return;
      const offset = (stateRef.current.canvasNodes.length % 6) * 34;
      const newNode: CanvasNode = {
        id: uid('cn'),
        kind: 'note',
        noteId: note.id,
        title: note.title,
        body: note.blocks.find((b) => b.content)?.content.slice(0, 100) || note.objectType,
        x: 160 + offset,
        y: 160 + offset,
        width: 260,
        height: 132,
        tint: note.tint,
      };
      setCanvasNodes((prev) => [...prev, newNode]);
      pushToast('Auf Canvas platziert', `„${note.title}“ wurde hinzugefügt.`, 'success');
    },
    [pushToast]
  );

  const addFreeCanvasCard = useCallback((title = 'Freie Idee', body = 'Doppelklick zum Bearbeiten…') => {
    const offset = (stateRef.current.canvasNodes.length % 6) * 32;
    const node: CanvasNode = {
      id: uid('cn'),
      kind: 'card',
      title,
      body,
      x: 200 + offset,
      y: 140 + offset,
      width: 250,
      height: 126,
      tint: 'sky',
    };
    setCanvasNodes((prev) => [...prev, node]);
  }, []);

  // Security & Lock Screen (Zero-Cleartext Recovery + Progressive Brute-Force Backoff)
  const enablePassphraseEncryption = useCallback(
    async (passphrase: string, autoLockMinutes: number): Promise<string[]> => {
      const saltHex = generateSaltHex();
      const key = await deriveAesKey(passphrase, saltHex);
      const verifier = await encryptPayloadWithKey('AETHER_VAULT_OK_V1', key, saltHex);
      const recoveryWords = generateRecoveryPhrase();
      const recoveryHashHex = await hashRecoveryPhrase(recoveryWords, saltHex);

      cryptoKeyRef.current = key;

      const snapshot = exportCurrentSnapshot();
      const envelope = await encryptPayloadWithKey(JSON.stringify(snapshot), key, saltHex);
      await platformAdapter.storage.setItem<StoredVaultRecord>(STORAGE_VAULT_KEY, {
        encrypted: true,
        envelope,
      });

      const meta: VaultSecurityMeta = {
        encryptionEnabled: true,
        locked: false,
        autoLockMinutes,
        saltHex,
        verifierCiphertext: verifier.ciphertextBase64,
        verifierIv: verifier.ivHex,
        recoveryHashHex,
        recoveryConfiguredAt: Date.now(),
        failedUnlockAttempts: 0,
        lockoutUntil: undefined,
        cloudCallsCount: 0,
      };
      await platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, meta);
      setSecurity(meta);
      pushToast(
        'AES-256-GCM Tresor aktiviert',
        'Alle lokalen Daten sind verschlüsselt. Recovery-Wörter werden nur einmalig angezeigt.',
        'success'
      );
      return recoveryWords;
    },
    [exportCurrentSnapshot, pushToast]
  );

  const verifyRecoveryPhrase = useCallback(async (wordsInput: string): Promise<boolean> => {
    const sec = stateRef.current.security;
    if (!sec.saltHex || !sec.recoveryHashHex) return false;
    const words = wordsInput
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length !== 12) return false;
    const computed = await hashRecoveryPhrase(words, sec.saltHex);
    return constantTimeEqual(computed, sec.recoveryHashHex);
  }, []);

  const getStorageStats = useCallback(() => platformAdapter.storage.getStorageStats(), []);

  const updateAutoLockMinutes = useCallback((minutes: number) => {
    setSecurity((prev) => {
      const next = { ...prev, autoLockMinutes: minutes };
      platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  const lockVault = useCallback(() => {
    if (!security.encryptionEnabled) {
      setSettingsTab('security');
      setSettingsModalOpen(true);
      return;
    }
    cryptoKeyRef.current = null;
    setSecurity((prev) => ({ ...prev, locked: true }));
  }, [security.encryptionEnabled]);

  const unlockVault = useCallback(
    async (passphrase: string): Promise<boolean> => {
      const currentSec = stateRef.current.security;
      if (!currentSec.saltHex || !currentSec.verifierCiphertext || !currentSec.verifierIv) {
        return false;
      }
      if (currentSec.lockoutUntil && Date.now() < currentSec.lockoutUntil) {
        return false;
      }

      const recordFailure = () => {
        const attempts = (currentSec.failedUnlockAttempts ?? 0) + 1;
        const lockoutMs =
          attempts >= 5 ? Math.min(300_000, 15_000 * Math.pow(2, attempts - 5)) : 0;
        const nextMeta: VaultSecurityMeta = {
          ...currentSec,
          failedUnlockAttempts: attempts,
          lockoutUntil: lockoutMs > 0 ? Date.now() + lockoutMs : undefined,
        };
        setSecurity(nextMeta);
        platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, nextMeta).catch(() => {});
      };

      try {
        const key = await deriveAesKey(passphrase, currentSec.saltHex);
        const check = await platformAdapter.crypto.decrypt(
          {
            alg: 'AES-256-GCM',
            kdf: 'PBKDF2-SHA256',
            iterations: 300_000,
            saltHex: currentSec.saltHex,
            ivHex: currentSec.verifierIv,
            ciphertextBase64: currentSec.verifierCiphertext,
            version: 1,
          },
          key
        );
        if (check !== 'AETHER_VAULT_OK_V1') {
          recordFailure();
          return false;
        }

        cryptoKeyRef.current = key;
        const record = await platformAdapter.storage.getItem<StoredVaultRecord>(STORAGE_VAULT_KEY);
        if (record?.encrypted && record.envelope) {
          const raw = await platformAdapter.crypto.decrypt(record.envelope, key);
          const parsed = safeJsonParse<VaultSnapshot>(raw);
          if (parsed.ok && isPlainObject(parsed.value)) {
            const snap = parsed.value;
            const validated = sanitizeIncomingSnapshot(snap);
            if (validated.ok) {
              setFolders(
                validated.snapshot.folders.length
                  ? validated.snapshot.folders
                  : createSeedFolders()
              );
              setNotes(validated.snapshot.notes);
              setCanvasNodes(validated.snapshot.canvasNodes);
              setCanvasEdges(validated.snapshot.canvasEdges);
            }
            if (snap.mcpPolicy) setMcpPolicy(snap.mcpPolicy);
            if (Array.isArray(snap.mcpAudit)) setMcpAudit(snap.mcpAudit);
            if (Array.isArray(snap.mcpApprovals)) setMcpApprovals(snap.mcpApprovals);
          }
        }
        lastActivityRef.current = Date.now();
        const unlockedMeta: VaultSecurityMeta = {
          ...currentSec,
          locked: false,
          failedUnlockAttempts: 0,
          lockoutUntil: undefined,
        };
        setSecurity(unlockedMeta);
        platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, unlockedMeta).catch(() => {});
        pushToast('Tresor entsperrt', 'Lokaler AES-256-GCM-Schlüssel aktiv.', 'success');
        return true;
      } catch {
        recordFailure();
        return false;
      }
    },
    [pushToast]
  );

  // Markdown & .aether Export / Import
  const exportMarkdownArchive = useCallback(() => {
    const folderLookup = Object.fromEntries(
      stateRef.current.folders.map((f) => [f.id, f.name])
    );
    return exportVaultAsMarkdownBundle(stateRef.current.notes, folderLookup);
  }, []);

  const importMarkdownArchive = useCallback(
    (raw: string): number => {
      const imported = importMarkdownBundle(raw, stateRef.current.folders[0]?.id ?? 'folder-alltag');
      if (imported.length === 0) return 0;
      setNotes((prev) => {
        const existingIds = new Set(prev.map((n) => n.id));
        const deduped = imported.map((n) =>
          existingIds.has(n.id) ? { ...n, id: uid('note_imp') } : n
        );
        return [...deduped, ...prev];
      });
      pushToast('Markdown importiert', `${imported.length} Notiz(en) übernommen.`, 'success');
      return imported.length;
    },
    [pushToast]
  );

  const exportEncryptedAetherFile = useCallback(
    async (passphrase: string): Promise<string> => {
      const snap = exportCurrentSnapshot();
      const envelope = await encryptWithPassphrase(JSON.stringify(snap), passphrase);
      return JSON.stringify(
        {
          format: 'aether-vault-encrypted-archive',
          version: 1,
          exportedAt: new Date().toISOString(),
          envelope,
        },
        null,
        2
      );
    },
    [exportCurrentSnapshot]
  );

  const appendSyncLog = useCallback((entry: Omit<SyncLogEntry, 'id' | 'timestamp'>) => {
    setSyncState((prev) => ({
      ...prev,
      lastSyncedAt: Date.now(),
      logs: [{ ...entry, id: uid('slog'), timestamp: Date.now() }, ...prev.logs].slice(0, 30),
    }));
  }, []);

  const mergeIncomingSnapshot = useCallback(
    (
      snapshot: VaultSnapshot,
      channel: SyncLogEntry['channel'],
      peerName: string
    ): MergeSummary => {
      const current = stateRef.current;
      const merged = mergeVaultSnapshots(
        {
          folders: current.folders,
          notes: current.notes,
          canvasNodes: current.canvasNodes,
          canvasEdges: current.canvasEdges,
        },
        {
          folders: snapshot.folders ?? [],
          notes: snapshot.notes ?? [],
          canvasNodes: snapshot.canvasNodes ?? [],
          canvasEdges: snapshot.canvasEdges ?? [],
        },
        peerName
      );

      setFolders(merged.folders);
      setNotes(merged.notes);
      setCanvasNodes(merged.canvasNodes);
      setCanvasEdges(merged.canvasEdges);

      appendSyncLog({
        channel,
        direction: 'merge',
        peerName,
        summary: `Merge: +${merged.summary.added} neu, ${merged.summary.updated} aktualisiert, ${merged.summary.conflictsPreserved} Konflikte gesichert.`,
      });

      return merged.summary;
    },
    [appendSyncLog]
  );

  const importEncryptedAetherFile = useCallback(
    async (
      rawJson: string,
      passphrase: string
    ): Promise<{ ok: boolean; summary?: MergeSummary; error?: string }> => {
      try {
        const outer = safeJsonParse<{ envelope?: unknown }>(rawJson);
        if (!outer.ok || !isPlainObject(outer.value) || !outer.value.envelope) {
          return { ok: false, error: 'Ungültige .aether-Dateistruktur.' };
        }
        const envCheck = validateEncryptedEnvelope(outer.value.envelope);
        if (!envCheck.ok) {
          return { ok: false, error: envCheck.error };
        }
        const plaintext = await decryptWithPassphrase(envCheck.envelope, passphrase);
        const snapRes = safeJsonParse<VaultSnapshot>(plaintext);
        if (!snapRes.ok) {
          return { ok: false, error: 'Entschlüsselter Tresor-Inhalt ist ungültig.' };
        }
        const validated = sanitizeIncomingSnapshot(snapRes.value);
        if (!validated.ok) {
          return { ok: false, error: validated.error };
        }
        const summary = mergeIncomingSnapshot(
          {
            schemaVersion: 1,
            exportedAt: Date.now(),
            deviceId: 'air-gapped',
            ...validated.snapshot,
            mcpPolicy: stateRef.current.mcpPolicy,
            mcpAudit: [],
            mcpApprovals: [],
          },
          'Datei-Merge',
          'Air-Gapped .aether'
        );
        pushToast(
          '.aether-Tresor zusammengeführt',
          `+${summary.added} neu · ${summary.updated} aktualisiert · ${summary.conflictsPreserved} Konflikte geschützt.`,
          'success'
        );
        return { ok: true, summary };
      } catch {
        return {
          ok: false,
          error: 'Entschlüsselung fehlgeschlagen. Passphrase prüfen.',
        };
      }
    },
    [mergeIncomingSnapshot, pushToast]
  );

  const resetDemoVault = useCallback(
    async (clearOnly = false) => {
      cryptoKeyRef.current = null;
      await platformAdapter.storage.clearAll();
      const freshFolders = createSeedFolders();
      const freshNotes = clearOnly ? [] : createSeedNotes();
      const freshCanvas = clearOnly ? { nodes: [], edges: [] } : createSeedCanvas();
      setFolders(freshFolders);
      setNotes(freshNotes);
      setCanvasNodes(freshCanvas.nodes);
      setCanvasEdges(freshCanvas.edges);
      setMcpPolicy(createDefaultMcpPolicy());
      setMcpAudit([]);
      setMcpApprovals([]);
      setSecurity({
        encryptionEnabled: false,
        locked: false,
        autoLockMinutes: 15,
        cloudCallsCount: 0,
      });
      setActiveNoteId(freshNotes[0]?.id ?? null);
      pushToast(
        clearOnly ? 'Alle lokalen Daten gelöscht' : 'Beispiel-Notizen geladen',
        clearOnly
          ? 'Dein Tresor ist jetzt komplett leer und bereit für dich.'
          : 'Die 5 Beispiel-Notizen wurden wiederhergestellt.',
        'info'
      );
    },
    [pushToast]
  );

  // BroadcastChannel Local Tab Mesh Sync
  const broadcastSyncPulse = useCallback(() => {
    const ch = meshChannelRef.current;
    if (!ch) return;
    const s = stateRef.current.syncState;
    ch.postMessage({
      kind: 'sync-snapshot',
      fromId: s.deviceId,
      fromName: s.deviceName,
      safetyNumber: s.safetyNumber,
      snapshot: exportCurrentSnapshot(),
    });
    appendSyncLog({
      channel: 'BroadcastChannel',
      direction: 'out',
      peerName: 'Lokales Tab-Mesh',
      summary: `${stateRef.current.notes.length} Notizen an verbundene Tabs gesendet.`,
    });
  }, [exportCurrentSnapshot, appendSyncLog]);

  const toggleBroadcastMesh = useCallback(
    (enabled: boolean) => {
      if (!enabled) {
        meshChannelRef.current?.close();
        meshChannelRef.current = null;
        setSyncState((prev) => ({ ...prev, meshEnabled: false, connectedPeers: [] }));
        return;
      }

      const channel = platformAdapter.p2p.createMeshChannel('aether-vault-local-mesh-v1');
      if (!channel) {
        pushToast('BroadcastChannel nicht verfügbar', 'Dieser Browser unterstützt kein lokales Tab-Mesh.', 'warning');
        return;
      }
      meshChannelRef.current = channel;
      setSyncState((prev) => ({ ...prev, meshEnabled: true }));

      channel.onmessage = (ev) => {
        if (!isPlainObject(ev.data)) return;
        const raw = ev.data;
        const fromId = clampString(raw.fromId, 80, '').trim();
        const fromName = clampString(raw.fromName, 64, 'Tab-Peer').trim() || 'Tab-Peer';
        const safetyNumber = clampString(raw.safetyNumber, 64, '');
        const kind = typeof raw.kind === 'string' ? raw.kind : '';
        if (!fromId || fromId === stateRef.current.syncState.deviceId) return;

        setSyncState((prev) => {
          const others = prev.connectedPeers.filter((p) => p.id !== fromId);
          return {
            ...prev,
            connectedPeers: [
              ...others,
              {
                id: fromId,
                name: fromName,
                lastSeen: Date.now(),
                safetyNumber,
              },
            ],
          };
        });

        if (kind === 'hello') {
          channel.postMessage({
            kind: 'hello-ack',
            fromId: stateRef.current.syncState.deviceId,
            fromName: stateRef.current.syncState.deviceName,
            safetyNumber: stateRef.current.syncState.safetyNumber,
          });
        } else if (kind === 'sync-snapshot' && raw.snapshot && !stateRef.current.security.locked) {
          const validated = sanitizeIncomingSnapshot(raw.snapshot);
          if (!validated.ok) return;
          const summary = mergeIncomingSnapshot(
            {
              schemaVersion: 1,
              exportedAt: Date.now(),
              deviceId: fromId,
              ...validated.snapshot,
              mcpPolicy: stateRef.current.mcpPolicy,
              mcpAudit: [],
              mcpApprovals: [],
            },
            'BroadcastChannel',
            fromName
          );
          if (summary.added > 0 || summary.updated > 0 || summary.conflictsPreserved > 0) {
            pushToast(
              `Live-Sync von ${fromName}`,
              `+${summary.added} neu · ${summary.updated} aktualisiert.`,
              'success'
            );
          }
        }
      };

      channel.postMessage({
        kind: 'hello',
        fromId: stateRef.current.syncState.deviceId,
        fromName: stateRef.current.syncState.deviceName,
        safetyNumber: stateRef.current.syncState.safetyNumber,
      });

      appendSyncLog({
        channel: 'BroadcastChannel',
        direction: 'out',
        peerName: 'Lokales Tab-Mesh',
        summary: 'Geräte-Mesh aktiviert – öffne einen zweiten Browser-Tab für Echtzeit-Sync.',
      });
    },
    [appendSyncLog, mergeIncomingSnapshot, pushToast]
  );

  useEffect(() => {
    return () => {
      meshChannelRef.current?.close();
    };
  }, []);

  const setWebRtcStatus = useCallback((webrtcStatus: SyncState['webrtcStatus']) => {
    setSyncState((prev) => ({ ...prev, webrtcStatus }));
  }, []);

  const setDeviceName = useCallback((deviceName: string) => {
    const clean = clampString(deviceName, 48, '').trim() || 'Dieses Gerät';
    setSyncState((prev) => {
      const next = { ...prev, deviceName: clean };
      platformAdapter.storage
        .setItem(STORAGE_DEVICE_KEY, {
          deviceId: next.deviceId,
          deviceName: clean,
          safetyNumber: next.safetyNumber,
          emojiFingerprint: next.emojiFingerprint,
        })
        .catch(() => {});
      return next;
    });
  }, []);

  // Zero-Trust MCP Execution & Approval Queue
  const updateMcpPolicy = useCallback((patch: Partial<McpPolicy>) => {
    setMcpPolicy((prev) => ({ ...prev, ...patch }));
  }, []);

  const rotateMcpBearerToken = useCallback((): string => {
    const freshToken = generateBearerToken();
    setMcpPolicy((prev) => ({ ...prev, bearerToken: freshToken }));
    pushToast(
      'MCP-Token rotiert',
      'Ein neuer kryptografischer Bearer-Token wurde lokal erzeugt.',
      'success'
    );
    return freshToken;
  }, [pushToast]);

  const makeMcpExecutionContext = useCallback((options?: { requireBearerAuth?: boolean }) => {
    const s = stateRef.current;
    return {
      notes: s.notes,
      folders: s.folders,
      policy: s.mcpPolicy,
      locked: s.security.locked,
      requireBearerAuth: options?.requireBearerAuth ?? false,
      rateLimiter: mcpRateLimiterRef.current,
      onCreateNote: (input: {
        title: string;
        folderId: string;
        objectType: ObjectType;
        tags: string[];
        blocks: NoteBlock[];
      }) => {
        const now = Date.now();
        const emptyInitialVersion: NoteVersion = {
          id: uid('ver_mcp'),
          timestamp: now,
          label: 'Vor KI-Agenten-Erstellung',
          author: 'KI-Agent',
          title: input.title,
          blocks: [],
          tags: [],
          status: 'Entwurf',
          priority: 'Mittel',
        };
        const created: VaultNote = {
          id: uid('note_mcp'),
          title: input.title,
          folderId: input.folderId,
          objectType: input.objectType,
          status: 'Aktiv',
          priority: 'Mittel',
          tags: input.tags,
          pinned: false,
          tint: 'violet',
          aiBlinded: false,
          blocks: input.blocks,
          versions: [emptyInitialVersion],
          createdAt: now,
          updatedAt: now,
          version: 1,
        };
        setNotes((prev) => [created, ...prev]);
        return { note: created, versionId: emptyInitialVersion.id };
      },
      onAppendBlock: (noteId: string, block: NoteBlock) => {
        const target = stateRef.current.notes.find((n) => n.id === noteId);
        if (!target) return null;
        const preSnap = snapshotFromNote(target, 'Vor KI-Agenten-Änderung', 'KI-Agent');
        const updated: VaultNote = {
          ...target,
          blocks: [...target.blocks, block],
          versions: [preSnap, ...target.versions].slice(0, 30),
          updatedAt: Date.now(),
          version: target.version + 1,
        };
        setNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
        return { note: updated, versionId: preSnap.id };
      },
      onUpdateProperties: (
        noteId: string,
        updates: {
          status?: NoteStatus;
          priority?: NotePriority;
          tags?: string[];
          dueDate?: string;
        }
      ) => {
        const target = stateRef.current.notes.find((n) => n.id === noteId);
        if (!target) return null;
        const preSnap = snapshotFromNote(target, 'Vor KI-Eigenschafts-Update', 'KI-Agent');
        const updated: VaultNote = {
          ...target,
          ...(updates.status ? { status: updates.status } : {}),
          ...(updates.priority ? { priority: updates.priority } : {}),
          ...(updates.tags ? { tags: updates.tags } : {}),
          ...(updates.dueDate ? { dueDate: updates.dueDate } : {}),
          versions: [preSnap, ...target.versions].slice(0, 30),
          updatedAt: Date.now(),
          version: target.version + 1,
        };
        setNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
        return { note: updated, versionId: preSnap.id };
      },
      onQueueApproval: (item: McpApprovalItem) => {
        setMcpApprovals((prev) => [item, ...prev]);
      },
      onAppendAudit: (entry: McpAuditEntry) => {
        setMcpAudit((prev) => [entry, ...prev].slice(0, 80));
      },
    };
  }, []);

  const runMcpJsonRpc = useCallback(
    (req: JsonRpcRequest): JsonRpcResponse => {
      return executeMcpRequest(req, makeMcpExecutionContext());
    },
    [makeMcpExecutionContext]
  );

  const approveMcpItem = useCallback(
    (approvalId: string) => {
      const item = stateRef.current.mcpApprovals.find((a) => a.id === approvalId);
      if (!item || item.status !== 'pending') return;

      const ctx = makeMcpExecutionContext();
      const visible = getVisibleNotesForAgent(ctx.notes, ctx.policy);
      const outcome = applyWriteToolDirectly(item.toolName, item.params, ctx, visible);

      setMcpApprovals((prev) =>
        prev.map((a) => (a.id === approvalId ? { ...a, status: 'approved' } : a))
      );

      if (outcome) {
        ctx.onAppendAudit({
          id: uid('aud'),
          timestamp: Date.now(),
          client: item.client,
          method: 'tools/call',
          toolName: item.toolName,
          status: 'approved',
          noteId: outcome.note.id,
          noteTitle: outcome.note.title,
          rollbackVersionId: outcome.versionId,
          summary: `Freigabe erteilt: „${item.toolName}“ auf „${outcome.note.title}“ angewendet.`,
        });
        pushToast('KI-Änderung genehmigt', `Auf „${outcome.note.title}“ angewendet.`, 'success');
      }
    },
    [makeMcpExecutionContext, pushToast]
  );

  const rejectMcpItem = useCallback(
    (approvalId: string) => {
      const item = stateRef.current.mcpApprovals.find((a) => a.id === approvalId);
      if (!item || item.status !== 'pending') return;
      setMcpApprovals((prev) =>
        prev.map((a) => (a.id === approvalId ? { ...a, status: 'rejected' } : a))
      );
      setMcpAudit((prev) => [
        {
          id: uid('aud'),
          timestamp: Date.now(),
          client: item.client,
          method: 'tools/call',
          toolName: item.toolName,
          status: 'rejected',
          noteId: item.targetNoteId,
          noteTitle: item.targetNoteTitle,
          summary: `Freigabe abgelehnt: „${item.toolName}“ verworfen.`,
        },
        ...prev,
      ]);
      pushToast('KI-Anfrage abgelehnt', 'Es wurden keine Änderungen am Tresor vorgenommen.', 'info');
    },
    [pushToast]
  );

  const rollbackMcpAuditEntry = useCallback(
    (auditId: string): boolean => {
      const entry = stateRef.current.mcpAudit.find((a) => a.id === auditId);
      if (!entry || !entry.noteId || !entry.rollbackVersionId || entry.rolledBack) {
        return false;
      }

      if (entry.toolName === 'note_create') {
        setNotes((prev) => prev.filter((n) => n.id !== entry.noteId));
      } else {
        const ok = restoreNoteVersion(entry.noteId, entry.rollbackVersionId, 'Rollback');
        if (!ok) return false;
      }

      setMcpAudit((prev) =>
        prev.map((a) =>
          a.id === auditId ? { ...a, rolledBack: true, status: 'rolled_back' } : a
        )
      );
      pushToast('1-Klick-Rollback ausgeführt', `Agenten-Änderung an „${entry.noteTitle}“ rückgängig gemacht.`, 'success');
      return true;
    },
    [restoreNoteVersion, pushToast]
  );

  // Expose live `window.aetherAPI` for local scripts & browser agents (lock-aware + optional token auth)
  useEffect(() => {
    const dispatchExternal = (req: JsonRpcRequest) =>
      executeMcpRequest(
        req,
        makeMcpExecutionContext({
          requireBearerAuth: stateRef.current.preferences.requireMcpTokenForWindowApi,
        })
      );

    window.aetherAPI = {
      specVersion: MCP_SPEC_VERSION,
      request: (req) => dispatchExternal(req),
      search: (query) =>
        dispatchExternal({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: { name: 'vault_search', arguments: { query } },
          meta: { client: 'window.aetherAPI' },
        }),
      listTools: () => MCP_TOOLS,
      getPrivacyStatus: () => ({
        localOnly: true,
        cloudCalls: 0,
        encryption: security.encryptionEnabled ? 'AES-256-GCM (Aktiv)' : 'Bereit (AES-256-GCM)',
      }),
    };
    return () => {
      delete window.aetherAPI;
    };
  }, [makeMcpExecutionContext, security.encryptionEnabled]);

  // Derived data: tags, due tasks count, filtered notes
  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      if (n.deleted) continue;
      for (const t of n.tags) {
        const clean = t.replace(/^#/, '');
        counts.set(clean, (counts.get(clean) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);
  }, [notes]);

  const dueTasksCount = useMemo(() => {
    let count = 0;
    for (const n of notes) {
      if (n.deleted) continue;
      const openTodos = n.blocks.filter((b) => b.type === 'todo' && !b.checked).length;
      if (openTodos > 0 || n.reminderAt) {
        count += Math.max(openTodos, n.reminderAt ? 1 : 0);
      }
    }
    return count;
  }, [notes]);

  const trashedNotes = useMemo(() => {
    return notes
      .filter((n) => Boolean(n.deleted))
      .sort((a, b) => (b.deletedAt ?? b.updatedAt) - (a.deletedAt ?? a.updatedAt));
  }, [notes]);

  const trashCount = trashedNotes.length;

  const filteredNotes = useMemo(() => {
    const today = getTodayIso();
    const q = searchQuery.trim().toLowerCase();

    const matchesQuery = (n: VaultNote) => {
      if (!q) return true;
      const hay = [
        n.title,
        n.objectType,
        n.status,
        ...n.tags,
        ...n.blocks.map(
          (b) => `${b.content} ${b.toggleContent ?? ''} ${b.leftColumn ?? ''} ${b.rightColumn ?? ''}`
        ),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    };

    if (smartArea === 'trash') {
      return trashedNotes.filter(matchesQuery);
    }

    const list = notes
      .filter((n) => !n.deleted)
      .filter((n) => {
        if (smartArea === 'pinned' && !n.pinned) return false;
        if (smartArea === 'ai-blinded') {
          const tagBlinded = n.tags.some((t) =>
            mcpPolicy.blindedTags.includes(t.toLowerCase().replace(/^#/, ''))
          );
          if (!n.aiBlinded && !tagBlinded) return false;
        }
        if (smartArea === 'today') {
          if (n.dailyDate !== today && n.dueDate !== today && !n.reminderAt?.startsWith(today)) {
            return false;
          }
        }
        if (smartArea === 'tasks') {
          const hasTodo = n.blocks.some((b) => b.type === 'todo' && !b.checked);
          if (!hasTodo && !n.reminderAt && n.objectType !== 'Aufgabe') return false;
        }
        if (selectedFolderId && n.folderId !== selectedFolderId) return false;
        if (selectedObjectType && n.objectType !== selectedObjectType) return false;
        if (selectedTag && !n.tags.some((t) => t.replace(/^#/, '') === selectedTag)) return false;

        return matchesQuery(n);
      });

    return sortNotes(list, noteSortMode);
  }, [
    notes,
    trashedNotes,
    smartArea,
    selectedFolderId,
    selectedObjectType,
    selectedTag,
    searchQuery,
    mcpPolicy.blindedTags,
    noteSortMode,
  ]);

  const value: VaultContextValue = {
    ready,
    theme,
    toggleTheme,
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
    searchQuery,
    setSearchQuery,
    activeNoteId,
    setActiveNoteId,
    openNoteInEditor,
    focusMode,
    setFocusMode,
    noteSortMode,
    setNoteSortMode,
    preferences,
    updatePreferences,
    settingsModalOpen,
    setSettingsModalOpen,
    settingsTab,
    setSettingsTab,
    openSettings,
    commandPaletteOpen,
    setCommandPaletteOpen,
    securityModalOpen,
    setSecurityModalOpen,
    p2pModalOpen,
    setP2pModalOpen,
    mcpModalOpen,
    setMcpModalOpen,
    versionDrawerNoteId,
    setVersionDrawerNoteId,
    folders,
    notes,
    filteredNotes,
    trashedNotes,
    trashCount,
    allTags,
    dueTasksCount,
    canvasNodes,
    canvasEdges,
    createFolder,
    deleteFolder,
    createNote,
    createNoteFromTemplate,
    duplicateNote,
    updateNote,
    deleteNote,
    restoreNote,
    permanentlyDeleteNote,
    emptyTrash,
    createManualSnapshot,
    restoreNoteVersion,
    getOrCreateDailyNote,
    rolloverOpenTasksToDaily,
    findOrCreateNoteByTitle,
    setCanvasNodes,
    setCanvasEdges,
    addNoteToCanvas,
    addFreeCanvasCard,
    security,
    enablePassphraseEncryption,
    updateAutoLockMinutes,
    lockVault,
    unlockVault,
    verifyRecoveryPhrase,
    getStorageStats,
    exportMarkdownArchive,
    importMarkdownArchive,
    exportEncryptedAetherFile,
    importEncryptedAetherFile,
    resetDemoVault,
    syncState,
    toggleBroadcastMesh,
    broadcastSyncPulse,
    mergeIncomingSnapshot,
    exportCurrentSnapshot,
    appendSyncLog,
    setWebRtcStatus,
    setDeviceName,
    mcpPolicy,
    updateMcpPolicy,
    rotateMcpBearerToken,
    mcpAudit,
    mcpApprovals,
    runMcpJsonRpc,
    approveMcpItem,
    rejectMcpItem,
    rollbackMcpAuditEntry,
    toasts,
    pushToast,
    dismissToast,
  };

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) throw new Error('useVault muss innerhalb von VaultProvider verwendet werden.');
  return ctx;
}
