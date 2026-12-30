import type { SupportedLocale } from './i18n/types';

export type { SupportedLocale };

export type ThemeMode = 'dark' | 'light';

export type ThemePreference = 'system' | 'dark' | 'light';

export type AccentTheme = 'blue' | 'graphite' | 'emerald' | 'amber';

export type EditorFontSize = 'compact' | 'normal' | 'large';

export type EditorWidth = 'focused' | 'wide';

export type ViewMode = 'cards' | 'documents' | 'daily' | 'database' | 'graph' | 'canvas';

export type SmartArea = 'all' | 'today' | 'tasks' | 'pinned' | 'ai-blinded' | 'trash';

export type ObjectType = 'Notiz' | 'Projekt' | 'Aufgabe' | 'Wissen' | 'Meeting' | 'Buch';

export type NoteStatus = 'Entwurf' | 'Aktiv' | 'Wartend' | 'Erledigt';

export type NotePriority = 'Niedrig' | 'Mittel' | 'Hoch';

export type CardTint = 'neutral' | 'sky' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'violet';

export interface UserPreferences {
  language: SupportedLocale;
  themePreference: ThemePreference;
  accent: AccentTheme;
  editorFontSize: EditorFontSize;
  editorWidth: EditorWidth;
  defaultView: ViewMode;
  spellCheck: boolean;
  showWordCount: boolean;
  reducedMotion: boolean;
  autoSnapshotMinutes: number; // 1, 2, 5, 10
  requireMcpTokenForWindowApi: boolean;
  onboardingCompleted: boolean;
  monthlyBackupReminder: boolean;
  lastBackupAt?: number | null;
  lastBackupVerifiedAt?: number | null;
  autoBackupFileName?: string | null;
  lastAutoBackupAt?: number | null;
  backupReminderDismissedAt?: number | null;
}

export type BlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'todo'
  | 'bullet'
  | 'numbered'
  | 'quote'
  | 'divider'
  | 'toggle'
  | 'callout'
  | 'code'
  | 'columns'
  | 'table'
  | 'sketch'
  | 'attachment';

export type CalloutTone = 'info' | 'idea' | 'warning' | 'success';

export interface NoteBlock {
  id: string;
  type: BlockType;
  content: string;
  checked?: boolean;
  /** Toggle child body text */
  toggleContent?: string;
  toggleOpen?: boolean;
  /** Callout styling */
  calloutTone?: CalloutTone;
  /** Code language */
  language?: string;
  /** Two-column layout content */
  leftColumn?: string;
  rightColumn?: string;
  /** Inline mini-table */
  tableData?: string[][];
  /** Embedded HTML5 sketch Data URL (strictly PNG/JPEG/WEBP base64) */
  sketchDataUrl?: string;
  /** Encrypted-at-rest attachment/image payload stored inside the AES-256-GCM note record */
  attachmentId?: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentSize?: number;
  attachmentDataUrl?: string;
}

export interface NoteVersion {
  id: string;
  timestamp: number;
  label: string;
  author: 'Nutzer' | 'KI-Agent' | 'Auto-Snapshot' | 'Rollback';
  title: string;
  blocks: NoteBlock[];
  tags: string[];
  status: NoteStatus;
  priority: NotePriority;
}

export interface VaultNote {
  id: string;
  title: string;
  icon?: string;
  folderId: string;
  objectType: ObjectType;
  status: NoteStatus;
  priority: NotePriority;
  tags: string[];
  pinned: boolean;
  tint: CardTint;
  aiBlinded: boolean;
  dueDate?: string; // ISO date string YYYY-MM-DD
  reminderAt?: string; // ISO datetime string YYYY-MM-DDTHH:mm
  reminderFired?: boolean;
  isDailyNote?: boolean;
  dailyDate?: string; // YYYY-MM-DD
  blocks: NoteBlock[];
  versions: NoteVersion[];
  createdAt: number;
  updatedAt: number;
  version: number; // Monotonic CRDT-like revision counter
  deleted?: boolean;
  deletedAt?: number;
}

export interface Folder {
  id: string;
  name: string;
  icon: string;
  createdAt: number;
}

export interface CanvasNode {
  id: string;
  kind: 'note' | 'card';
  noteId?: string;
  title: string;
  body: string;
  x: number;
  y: number;
  width: number;
  height: number;
  tint: CardTint;
}

export interface CanvasEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  label?: string;
}

export type McpPermissionLevel = 'disabled' | 'read-only' | 'approval' | 'full';

export interface McpPolicy {
  level: McpPermissionLevel;
  blindedTags: string[];
  bearerToken: string;
  port: number;
  ollamaEndpoint: string;
  lmStudioEndpoint: string;
}

export type McpAuditStatus = 'allowed' | 'blocked' | 'queued' | 'approved' | 'rejected' | 'rolled_back' | 'error';

export interface McpAuditEntry {
  id: string;
  timestamp: number;
  client: string;
  method: string;
  toolName?: string;
  status: McpAuditStatus;
  noteId?: string;
  noteTitle?: string;
  summary: string;
  rollbackVersionId?: string;
  rolledBack?: boolean;
}

export interface McpApprovalItem {
  id: string;
  timestamp: number;
  client: string;
  toolName: 'note_create' | 'note_append_block' | 'note_update_properties';
  params: Record<string, unknown>;
  targetNoteId?: string;
  targetNoteTitle?: string;
  diffPreview: {
    before: string;
    after: string;
  };
  status: 'pending' | 'approved' | 'rejected';
}

export interface SyncLogEntry {
  id: string;
  timestamp: number;
  channel: 'WebRTC' | 'BroadcastChannel' | 'Datei-Merge';
  direction: 'in' | 'out' | 'merge';
  peerName: string;
  summary: string;
}

export interface SyncState {
  deviceId: string;
  deviceName: string;
  safetyNumber: string;
  emojiFingerprint: string[];
  meshEnabled: boolean;
  connectedPeers: { id: string; name: string; lastSeen: number; safetyNumber: string }[];
  webrtcStatus: 'idle' | 'creating-offer' | 'awaiting-answer' | 'awaiting-offer' | 'connected';
  lastSyncedAt: number | null;
  logs: SyncLogEntry[];
}

export interface WrappedKeyEnvelope {
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltHex: string;
  ivHex: string;
  wrappedKeyBase64: string;
  version: 2;
}

export interface VaultRecoveryAlert {
  code:
    | 'STORAGE_READ_ERROR'
    | 'CORRUPT_PAYLOAD'
    | 'MISSING_ENCRYPTED_PAYLOAD'
    | 'STORAGE_WRITE_ERROR';
  title: string;
  detail: string;
  rawBackupJson?: string;
  timestamp: number;
}

export interface PasskeyWrappedKeyEnvelope {
  alg: 'AES-256-GCM';
  kdf: 'WebAuthn-PRF-HKDF-SHA256';
  credentialIdBase64: string;
  prfSaltHex: string;
  ivHex: string;
  wrappedKeyBase64: string;
  createdAt: number;
  label?: string;
  version: 2;
}

export interface VaultSecurityMeta {
  encryptionEnabled: boolean;
  locked: boolean;
  autoLockMinutes: number; // 0 = disabled
  /** Key format version: 1 = legacy direct passphrase key, 2 = random DEK wrapped by passphrase & recovery */
  keyFormatVersion?: 1 | 2;
  /** Persisted PBKDF2 iterations for safe upgrades across KDF changes */
  kdfIterations?: number;
  saltHex?: string;
  verifierCiphertext?: string;
  verifierIv?: string;
  /** v2 wrapped DEK envelopes (neither plaintext DEK nor recovery words are ever persisted) */
  wrappedByPassphrase?: WrappedKeyEnvelope;
  wrappedByRecovery?: WrappedKeyEnvelope;
  /** Optional Passkey / WebAuthn PRF wrapped DEK (passphrase always stays fallback) */
  wrappedByPasskey?: PasskeyWrappedKeyEnvelope;
  /** Salted SHA-256 hash of recovery phrase — plaintext words are NEVER persisted to storage */
  recoveryHashHex?: string;
  recoverySaltHex?: string;
  recoveryConfiguredAt?: number;
  /** Set after automatic v1 -> v2 migration until user confirms the new 12 recovery words */
  pendingMigrationRecoveryAck?: boolean;
  failedUnlockAttempts?: number;
  lockoutUntil?: number;
  cloudCallsCount: number; // Always 0
}

export interface VaultSnapshot {
  schemaVersion: number;
  exportedAt: number;
  deviceId: string;
  folders: Folder[];
  notes: VaultNote[];
  canvasNodes: CanvasNode[];
  canvasEdges: CanvasEdge[];
  mcpPolicy: McpPolicy;
  mcpAudit: McpAuditEntry[];
  mcpApprovals: McpApprovalItem[];
}

export interface MergeSummary {
  added: number;
  updated: number;
  conflictsPreserved: number;
  unchanged: number;
}
