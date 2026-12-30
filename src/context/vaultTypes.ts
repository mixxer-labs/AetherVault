import type React from 'react';
import type {
  CanvasEdge,
  CanvasNode,
  Folder,
  McpApprovalItem,
  McpAuditEntry,
  McpPolicy,
  MergeSummary,
  NoteVersion,
  ObjectType,
  SmartArea,
  SupportedLocale,
  SyncLogEntry,
  SyncState,
  ThemeMode,
  ThemePreference,
  UserPreferences,
  VaultNote,
  VaultRecoveryAlert,
  VaultSecurityMeta,
  VaultSnapshot,
  ViewMode,
} from '../types';
import type { TranslationKey } from '../i18n';
import { detectBrowserLocale } from '../i18n';
import { detectReducedMotionPreference } from '../utils/vaultMaintenance';
import type { JsonRpcRequest, JsonRpcResponse } from '../services/mcpEngine';
import type { StorageStats } from '../services/platformAdapter';
import type { NoteSortMode } from '../utils/noteStats';
import type { FuzzySearchHit } from '../utils/fuzzySearch';

export type SettingsTab = 'general' | 'editor' | 'security' | 'sync' | 'data';

export const DEFAULT_PREFERENCES: UserPreferences = {
  language: detectBrowserLocale(),
  themePreference: 'system',
  accent: 'blue',
  editorFontSize: 'normal',
  editorWidth: 'focused',
  defaultView: 'documents',
  spellCheck: true,
  showWordCount: true,
  reducedMotion: detectReducedMotionPreference(),
  autoSnapshotMinutes: 2,
  requireMcpTokenForWindowApi: true,
  onboardingCompleted: false,
  monthlyBackupReminder: true,
  lastBackupAt: null,
  lastBackupVerifiedAt: null,
  autoBackupFileName: null,
  lastAutoBackupAt: null,
  backupReminderDismissedAt: null,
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

export interface VaultContextValue {
  ready: boolean;
  theme: ThemeMode;
  themePreference: ThemePreference;
  setThemePreference: (pref: ThemePreference) => void;
  toggleTheme: () => void;

  // i18n
  locale: SupportedLocale;
  setLanguage: (locale: SupportedLocale) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;

  // First-Run Onboarding & Backup Reminder
  needsOnboarding: boolean;
  completeOnboarding: (options?: { loadDemoNotes?: boolean }) => void;
  backupReminderDue: boolean;
  dismissBackupReminder: () => void;
  markBackupCompleted: () => void;
  markBackupVerified: () => void;
  fuzzySearchNotes: (query: string, limit?: number) => FuzzySearchHit[];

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
  recoveryAlert: VaultRecoveryAlert | null;
  migrationRecoveryWords: string[] | null;
  acknowledgeMigrationRecovery: () => void;
  lastSaveError: string | null;
  enablePassphraseEncryption: (passphrase: string, autoLockMinutes: number) => Promise<string[]>;
  updateAutoLockMinutes: (minutes: number) => void;
  lockVault: () => Promise<void>;
  unlockVault: (passphrase: string) => Promise<boolean>;
  unlockVaultWithPasskey: () => Promise<{ ok: boolean; error?: string }>;
  registerVaultPasskey: (passphrase: string) => Promise<{ ok: boolean; error?: string }>;
  removeVaultPasskey: () => Promise<void>;
  recoverVaultWithPhrase: (
    recoveryWordsInput: string,
    newPassphrase: string
  ) => Promise<{ ok: boolean; error?: string }>;
  verifyRecoveryPhrase: (wordsInput: string) => Promise<boolean>;
  getStorageStats: () => Promise<StorageStats>;
  exportMarkdownArchive: () => string;
  importMarkdownArchive: (raw: string) => number;
  importExternalNotes: (importedNotes: VaultNote[], sourceLabel: string) => number;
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

  // Internal Policy / Audit (hidden from browser UI until real local companion exists)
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
