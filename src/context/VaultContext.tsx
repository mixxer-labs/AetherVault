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
  VaultRecoveryAlert,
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
  createWrappedVaultKeyBundle,
  decryptWithPassphrase,
  deriveAesKey,
  encryptWithPassphrase,
  generateBearerToken,
  generateDeviceIdentityFingerprint,
  hashRecoveryPhrase,
  LEGACY_PBKDF2_ITERATIONS_V1,
  PBKDF2_ITERATIONS,
  rewrapVaultDataKeyWithPassphrase,
  unwrapVaultDataKeyWithPassphrase,
  unwrapVaultDataKeyWithRecovery,
  VAULT_VERIFIER_V1,
  VAULT_VERIFIER_V2,
} from '../services/cryptoVault';
import { MIN_VAULT_PASSPHRASE_LENGTH } from '../utils/passphraseStrength';
import { mergeVaultSnapshots } from '../services/p2pSync';
import {
  applyWriteToolDirectly,
  executeMcpRequest,
  getVisibleNotesForAgent,
  McpRateLimiter,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from '../services/mcpEngine';
import { exportVaultAsMarkdownBundle, importMarkdownBundle } from '../services/markdownCodec';
import { createFuzzySearchIndex, type FuzzySearchHit } from '../utils/fuzzySearch';
import { registerPasskeyForVault, unlockVaultWithPasskeyPrf } from '../services/webAuthnPrf';
import {
  clampString,
  isPlainObject,
  MAX_OWN_VAULT_BYTES,
  safeJsonParse,
  sanitizeIncomingSnapshot,
  validateEncryptedEnvelope,
  validateOwnVaultSnapshot,
} from '../services/vaultValidator';
import {
  buildNoteSignatureMap,
  createV1MigrationBackup,
  loadPersistedVault,
  persistVaultV2Incremental,
  STORAGE_SECURITY_KEY,
  STORAGE_VAULT_V1_KEY,
  type StoredVaultRecordV1,
} from '../services/vaultStorage';
import { NOTE_TEMPLATES, sortNotes, type NoteSortMode } from '../utils/noteStats';
import {
  detectBrowserLocale,
  normalizeLocale,
  translate,
  type SupportedLocale,
  type TranslationKey,
} from '../i18n';
import {
  DEFAULT_AUTO_LOCK_MINUTES,
  detectReducedMotionPreference,
  detectSystemTheme,
  isMonthlyBackupReminderDue,
  purgeExpiredTrashedNotes,
} from '../utils/vaultMaintenance';

import {
  DEFAULT_PREFERENCES,
  type SettingsTab,
  type ToastAction,
  type ToastMessage,
  type VaultContextValue,
} from './vaultTypes';

export { DEFAULT_PREFERENCES };
export type { SettingsTab, ToastAction, ToastMessage, VaultContextValue };

const STORAGE_VAULT_KEY = STORAGE_VAULT_V1_KEY;
const STORAGE_DEVICE_KEY = 'vault_device_identity_v1';
const STORAGE_THEME_KEY = 'vault_theme_v1';
const STORAGE_PREFS_KEY = 'vault_prefs_v1';

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => detectSystemTheme());

  const [viewMode, setViewMode] = useState<ViewMode>('documents');
  const [smartArea, setSmartArea] = useState<SmartArea>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedObjectType, setSelectedObjectType] = useState<ObjectType | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [noteSortMode, setNoteSortMode] = useState<NoteSortMode>('updated');

  const [preferences, setPreferences] = useState<UserPreferences>(() => ({
    ...DEFAULT_PREFERENCES,
    language: detectBrowserLocale(),
    reducedMotion: detectReducedMotionPreference(),
  }));
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [p2pModalOpen, setP2pModalOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [versionDrawerNoteId, setVersionDrawerNoteId] = useState<string | null>(null);

  const [folders, setFolders] = useState<Folder[]>(() => [
    {
      id: 'folder-alltag',
      name: translate(detectBrowserLocale(), 'folder.defaultName'),
      icon: 'folder',
      createdAt: Date.now(),
    },
  ]);
  const [notes, setNotes] = useState<VaultNote[]>([]);
  const [canvasNodes, setCanvasNodes] = useState<CanvasNode[]>([]);
  const [canvasEdges, setCanvasEdges] = useState<CanvasEdge[]>([]);

  const [mcpPolicy, setMcpPolicy] = useState<McpPolicy>(() => createDefaultMcpPolicy());
  const [mcpAudit, setMcpAudit] = useState<McpAuditEntry[]>([]);
  const [mcpApprovals, setMcpApprovals] = useState<McpApprovalItem[]>([]);

  const [security, setSecurity] = useState<VaultSecurityMeta>({
    encryptionEnabled: false,
    locked: false,
    autoLockMinutes: DEFAULT_AUTO_LOCK_MINUTES,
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
  const [recoveryAlert, setRecoveryAlert] = useState<VaultRecoveryAlert | null>(null);
  const [migrationRecoveryWords, setMigrationRecoveryWords] = useState<string[] | null>(null);
  const [lastSaveError, setLastSaveError] = useState<string | null>(null);

  const cryptoKeyRef = useRef<CryptoKey | null>(null);
  const meshChannelRef = useRef<BroadcastChannel | null>(null);
  const mcpRateLimiterRef = useRef<McpRateLimiter>(new McpRateLimiter(60, 60_000));
  const lastActivityRef = useRef<number>(Date.now());
  const hydratedRef = useRef(false);
  const readOnlyRecoveryRef = useRef(false);
  const persistedNoteSignaturesRef = useRef<Map<string, string>>(new Map());
  const persistedMetaRevisionRef = useRef<number>(0);
  const pendingSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasDirtyChangesRef = useRef(false);
  const persistInFlightRef = useRef<Promise<void> | null>(null);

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

  const locale = preferences.language;
  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale]
  );

  // Follow OS color scheme when themePreference === 'system'
  useEffect(() => {
    if (preferences.themePreference !== 'system') {
      setTheme(preferences.themePreference);
      return;
    }
    setTheme(detectSystemTheme());
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setTheme(mq.matches ? 'light' : 'dark');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [preferences.themePreference]);

  // Theme, lang & CI Preferences sync on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.lang = preferences.language;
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

  const setThemePreference = useCallback((pref: UserPreferences['themePreference']) => {
    setPreferences((prev) => ({ ...prev, themePreference: pref }));
    if (pref === 'system') {
      setTheme(detectSystemTheme());
    } else {
      setTheme(pref);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      setPreferences((p) => ({ ...p, themePreference: next }));
      return next;
    });
  }, []);

  const setLanguage = useCallback((nextLocale: SupportedLocale) => {
    setPreferences((prev) => ({ ...prev, language: nextLocale }));
  }, []);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const markBackupCompleted = useCallback(() => {
    setPreferences((prev) => ({
      ...prev,
      lastBackupAt: Date.now(),
      backupReminderDismissedAt: null,
    }));
  }, []);

  const markBackupVerified = useCallback(() => {
    setPreferences((prev) => ({
      ...prev,
      lastBackupVerifiedAt: Date.now(),
      lastBackupAt: prev.lastBackupAt ?? Date.now(),
      backupReminderDismissedAt: null,
    }));
  }, []);

  const dismissBackupReminder = useCallback(() => {
    setPreferences((prev) => ({
      ...prev,
      backupReminderDismissedAt: Date.now(),
    }));
  }, []);

  const openSettings = useCallback((tab: SettingsTab = 'general') => {
    setSettingsTab(tab);
    setSettingsModalOpen(true);
  }, []);

  // Initial Hydration from IndexedDB + Device Identity Fingerprint (strict empty vs. error separation)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        void platformAdapter.storage.requestPersistentStorage?.();
        const themeRes = await platformAdapter.storage.readItem<ThemeMode>(STORAGE_THEME_KEY);
        const prefsRes = await platformAdapter.storage.readItem<Partial<UserPreferences>>(STORAGE_PREFS_KEY);

        let mergedPrefs: UserPreferences = {
          ...DEFAULT_PREFERENCES,
          language: detectBrowserLocale(),
          reducedMotion: detectReducedMotionPreference(),
        };

        if (active && prefsRes.status === 'ok' && isPlainObject(prefsRes.value)) {
          const validLang = normalizeLocale(prefsRes.value.language) ?? mergedPrefs.language;
          const prefTheme =
            prefsRes.value.themePreference === 'dark' ||
            prefsRes.value.themePreference === 'light' ||
            prefsRes.value.themePreference === 'system'
              ? prefsRes.value.themePreference
              : themeRes.status === 'ok' && (themeRes.value === 'dark' || themeRes.value === 'light')
                ? themeRes.value
                : 'system';

          mergedPrefs = {
            ...mergedPrefs,
            ...prefsRes.value,
            language: validLang,
            themePreference: prefTheme,
          };
          setPreferences(mergedPrefs);
          setTheme(prefTheme === 'system' ? detectSystemTheme() : prefTheme);
          if (mergedPrefs.defaultView) {
            setViewMode(mergedPrefs.defaultView);
          }
        } else if (active && themeRes.status === 'ok' && (themeRes.value === 'dark' || themeRes.value === 'light')) {
          mergedPrefs = { ...mergedPrefs, themePreference: themeRes.value };
          setPreferences(mergedPrefs);
          setTheme(themeRes.value);
        }

        // Device cryptographic identity
        const identityRes = await platformAdapter.storage.readItem<{
          deviceId: string;
          deviceName: string;
          safetyNumber: string;
          emojiFingerprint: string[];
        }>(STORAGE_DEVICE_KEY);

        if (identityRes.status === 'error') {
          readOnlyRecoveryRef.current = true;
          if (active) {
            setRecoveryAlert({
              code: 'STORAGE_READ_ERROR',
              title: 'Lokaler Speicher konnte nicht gelesen werden',
              detail: `${identityRes.error}. Aether Vault befindet sich im geschützten Lesemodus und überschreibt keine Daten.`,
              timestamp: Date.now(),
            });
            setReady(true);
          }
          return;
        }

        let identity = identityRes.status === 'ok' ? identityRes.value : null;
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

        const secRes = await platformAdapter.storage.readItem<VaultSecurityMeta>(STORAGE_SECURITY_KEY);
        if (secRes.status === 'error') {
          readOnlyRecoveryRef.current = true;
          if (active) {
            setRecoveryAlert({
              code: 'STORAGE_READ_ERROR',
              title: 'Sicherheits-Metadaten konnten nicht gelesen werden',
              detail: `${secRes.error}. Um Datenverlust auszuschließen, wurden keine Beispieldaten geschrieben.`,
              timestamp: Date.now(),
            });
            setReady(true);
          }
          return;
        }

        const savedSec = secRes.status === 'ok' ? secRes.value : null;
        if (active && savedSec && savedSec.encryptionEnabled) {
          setFolders([]);
          setNotes([]);
          setCanvasNodes([]);
          setCanvasEdges([]);
          setActiveNoteId(null);
          setNeedsOnboarding(false);
          if (!mergedPrefs.onboardingCompleted) {
            setPreferences((prev) => ({ ...prev, onboardingCompleted: true }));
          }
          setSecurity({ ...savedSec, locked: true, cloudCallsCount: 0 });
          hydratedRef.current = true;
          setReady(true);
          return;
        }

        // Unencrypted vault hydration (v2 preferred, automatic backed-up migration from v1)
        const loadRes = await loadPersistedVault({
          storage: platformAdapter.storage,
          encrypted: false,
          cryptoKey: null,
        });

        if (loadRes.status === 'error') {
          readOnlyRecoveryRef.current = true;
          if (active) {
            setRecoveryAlert({
              code: loadRes.code,
              title: 'Tresor konnte nicht sicher geladen werden',
              detail: `${loadRes.error} Deine vorhandenen Daten bleiben unangetastet; Auto-Save ist pausiert.`,
              rawBackupJson: loadRes.rawBackupJson,
              timestamp: Date.now(),
            });
            setReady(true);
          }
          return;
        }

        if (active && loadRes.status === 'ok') {
          const loaded = loadRes.data;
          const purged = purgeExpiredTrashedNotes(loaded.notes);
          const cleanNotes = purged.notes;
          const nextFolders = loaded.folders.length
            ? loaded.folders
            : [
                {
                  id: 'folder-alltag',
                  name: translate(mergedPrefs.language, 'folder.defaultName'),
                  icon: 'folder',
                  createdAt: Date.now(),
                },
              ];
          setFolders(nextFolders);
          setNotes(cleanNotes);
          setCanvasNodes(loaded.canvasNodes);
          setCanvasEdges(loaded.canvasEdges);
          if (loaded.mcpPolicy) setMcpPolicy(loaded.mcpPolicy);
          if (loaded.mcpAudit) setMcpAudit(loaded.mcpAudit);
          if (loaded.mcpApprovals) setMcpApprovals(loaded.mcpApprovals);
          if (cleanNotes.length > 0) {
            setActiveNoteId(cleanNotes.find((n) => !n.deleted)?.id ?? cleanNotes[0].id);
          }

          // Existing users with persisted data skip onboarding automatically
          setNeedsOnboarding(false);
          if (!mergedPrefs.onboardingCompleted) {
            setPreferences((prev) => ({ ...prev, onboardingCompleted: true }));
          }

          if (loaded.format === 'v1') {
            await createV1MigrationBackup(platformAdapter.storage, loadRes.rawV1Record ?? null, savedSec);
            const persisted = await persistVaultV2Incremental({
              storage: platformAdapter.storage,
              snapshot: {
                schemaVersion: 2,
                exportedAt: Date.now(),
                deviceId: identity.deviceId,
                folders: nextFolders,
                notes: cleanNotes,
                canvasNodes: loaded.canvasNodes,
                canvasEdges: loaded.canvasEdges,
                mcpPolicy: loaded.mcpPolicy ?? stateRef.current.mcpPolicy,
                mcpAudit: loaded.mcpAudit ?? [],
                mcpApprovals: loaded.mcpApprovals ?? [],
              },
              encrypted: false,
              cryptoKey: null,
              knownRevision: 0,
              previousNoteSignatures: new Map(),
              forceWriteAllNotes: true,
            });
            persistedMetaRevisionRef.current = persisted.revision;
            persistedNoteSignaturesRef.current = persisted.nextSignatures;
          } else {
            persistedMetaRevisionRef.current = loaded.revision;
            persistedNoteSignaturesRef.current = buildNoteSignatureMap(cleanNotes);
          }
        } else if (active && loadRes.status === 'empty') {
          // Brand-new empty vault: show calm <=3-screen onboarding without forcing demo seed notes
          const defaultFolder: Folder = {
            id: 'folder-alltag',
            name: translate(mergedPrefs.language, 'folder.defaultName'),
            icon: 'folder',
            createdAt: Date.now(),
          };
          setFolders([defaultFolder]);
          setNotes([]);
          setCanvasNodes([]);
          setCanvasEdges([]);
          setActiveNoteId(null);
          if (!mergedPrefs.onboardingCompleted) {
            setNeedsOnboarding(true);
          }
        }
        if (active) {
          hydratedRef.current = true;
          setReady(true);
        }
      } catch (err) {
        readOnlyRecoveryRef.current = true;
        if (active) {
          const msg = err instanceof Error ? err.message : 'Unbekannter Speicherfehler';
          setRecoveryAlert({
            code: 'STORAGE_READ_ERROR',
            title: 'Speicher-Initialisierung fehlgeschlagen',
            detail: `${msg}. Um deinen Tresor zu schützen, wurden keine Daten überschrieben.`,
            timestamp: Date.now(),
          });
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
      schemaVersion: 2,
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

  const persistVaultNow = useCallback(
    async (options?: { forceWriteAllNotes?: boolean }) => {
      if (!hydratedRef.current || readOnlyRecoveryRef.current) return;
      const s = stateRef.current;
      if (s.security.locked) return;
      if (s.security.encryptionEnabled && (!cryptoKeyRef.current || !s.security.saltHex)) return;

      if (pendingSaveTimerRef.current) {
        clearTimeout(pendingSaveTimerRef.current);
        pendingSaveTimerRef.current = null;
      }

      const run = async () => {
        const current = stateRef.current;
        if (current.security.locked || readOnlyRecoveryRef.current) return;
        const snapshot: VaultSnapshot = {
          schemaVersion: 2,
          exportedAt: Date.now(),
          deviceId: current.syncState.deviceId,
          folders: current.folders,
          notes: current.notes,
          canvasNodes: current.canvasNodes,
          canvasEdges: current.canvasEdges,
          mcpPolicy: current.mcpPolicy,
          mcpAudit: current.mcpAudit,
          mcpApprovals: current.mcpApprovals,
        };

        try {
          const res = await persistVaultV2Incremental({
            storage: platformAdapter.storage,
            snapshot,
            encrypted: current.security.encryptionEnabled,
            cryptoKey: cryptoKeyRef.current,
            saltHex: current.security.saltHex,
            kdfIterations: current.security.kdfIterations ?? PBKDF2_ITERATIONS,
            knownRevision: persistedMetaRevisionRef.current,
            previousNoteSignatures: persistedNoteSignaturesRef.current,
            forceWriteAllNotes: options?.forceWriteAllNotes,
          });
          persistedMetaRevisionRef.current = res.revision;
          persistedNoteSignaturesRef.current = res.nextSignatures;
          hasDirtyChangesRef.current = false;
          setLastSaveError(null);
          if (res.externalRevisionConflict) {
            pushToast(
              'Anderer Tab hat ebenfalls gespeichert',
              'Änderungen wurden unter Web-Lock serialisiert. Prüfe bei mehreren offenen Tabs deine letzten Bearbeitungen.',
              'warning'
            );
          }
        } catch (err) {
          const detail =
            err instanceof Error
              ? err.message
              : 'Lokaler Speicherplatz voll oder Zugriff verweigert.';
          setLastSaveError(detail);
          pushToast(
            'Speichern fehlgeschlagen',
            `${detail} — Bitte sofort ein Backup exportieren.`,
            'warning'
          );
        }
      };

      const p = (persistInFlightRef.current ?? Promise.resolve()).then(run, run);
      persistInFlightRef.current = p;
      await p;
    },
    [pushToast]
  );

  // Debounced Auto-Save to IndexedDB v2 (per-note AES-256-GCM records + Web Locks)
  useEffect(() => {
    if (!hydratedRef.current || security.locked || readOnlyRecoveryRef.current) return;
    hasDirtyChangesRef.current = true;
    const timer = setTimeout(() => {
      pendingSaveTimerRef.current = null;
      void persistVaultNow();
    }, 350);
    pendingSaveTimerRef.current = timer;

    return () => {
      clearTimeout(timer);
      if (pendingSaveTimerRef.current === timer) {
        pendingSaveTimerRef.current = null;
      }
    };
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
    persistVaultNow,
  ]);

  // Flush pending auto-save immediately when tab hides or page unloads (P0-5)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && hasDirtyChangesRef.current) {
        void persistVaultNow();
      }
    };
    const handlePageHide = () => {
      if (hasDirtyChangesRef.current) {
        void persistVaultNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [persistVaultNow]);

  const performLockAndWipe = useCallback(async () => {
    if (!stateRef.current.security.encryptionEnabled) return;
    if (hasDirtyChangesRef.current) {
      await persistVaultNow();
    }
    cryptoKeyRef.current = null;
    hasDirtyChangesRef.current = false;
    persistedNoteSignaturesRef.current = new Map();
    // Lock immediately in ref before wiping plaintext state so Auto-Save can never fire on empty state
    stateRef.current.security = { ...stateRef.current.security, locked: true };
    setSecurity((prev) => ({ ...prev, locked: true }));
    setFolders([]);
    setNotes([]);
    setCanvasNodes([]);
    setCanvasEdges([]);
    setActiveNoteId(null);
    setSelectedFolderId(null);
    setSelectedObjectType(null);
    setSelectedTag(null);
    setSearchQuery('');
    setToasts([]);
    setCommandPaletteOpen(false);
    setSettingsModalOpen(false);
    setMcpModalOpen(false);
    setP2pModalOpen(false);
    setSecurityModalOpen(false);
    setVersionDrawerNoteId(null);
    setMigrationRecoveryWords(null);
  }, [persistVaultNow]);

  // Auto-Lock inactivity monitor (flushes pending changes & wipes RAM state before locking)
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
        void performLockAndWipe();
      }
    }, 15_000);

    return () => {
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
      clearInterval(interval);
    };
  }, [security.encryptionEnabled, security.locked, security.autoLockMinutes, performLockAndWipe]);

  // Local Reminder Checker (every 30s, zero cloud — strictly paused while locked, A9)
  useEffect(() => {
    const checkReminders = () => {
      if (stateRef.current.security.locked) return;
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

  // Global keyboard shortcuts (Cmd/Ctrl+K, Cmd/Ctrl+,, Cmd/Ctrl+L, Cmd/Ctrl+., Alt+1..6 — blocked while locked, A10)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (stateRef.current.security.locked) return;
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
          void performLockAndWipe();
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
  }, [security.encryptionEnabled, pushToast, performLockAndWipe]);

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

  // Productivity shortcuts: Cmd/Ctrl+N (New Note) & Cmd/Ctrl+S (Snapshot) — blocked while locked (A10)
  useEffect(() => {
    const handleWriteKeys = (e: KeyboardEvent) => {
      if (stateRef.current.security.locked) return;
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

  // Security & Lock Screen (v2 Key-Wrapping + v1 Migration with Backup + Strict Corrupt Abort)
  const enablePassphraseEncryption = useCallback(
    async (passphrase: string, autoLockMinutes: number): Promise<string[]> => {
      if (passphrase.length < MIN_VAULT_PASSPHRASE_LENGTH) {
        throw new Error(
          `Die Master-Passphrase muss mindestens ${MIN_VAULT_PASSPHRASE_LENGTH} Zeichen lang sein.`
        );
      }
      const bundle = await createWrappedVaultKeyBundle(passphrase, PBKDF2_ITERATIONS);
      cryptoKeyRef.current = bundle.dataKey;

      const snapshot = exportCurrentSnapshot();
      const persisted = await persistVaultV2Incremental({
        storage: platformAdapter.storage,
        snapshot,
        encrypted: true,
        cryptoKey: bundle.dataKey,
        saltHex: bundle.saltHex,
        kdfIterations: bundle.kdfIterations,
        knownRevision: persistedMetaRevisionRef.current,
        previousNoteSignatures: new Map(),
        forceWriteAllNotes: true,
      });
      persistedMetaRevisionRef.current = persisted.revision;
      persistedNoteSignaturesRef.current = persisted.nextSignatures;
      hasDirtyChangesRef.current = false;

      // Remove legacy plaintext v1 payload & any localStorage plaintext copies once encrypted v2 write succeeds
      await platformAdapter.storage.removeItem(STORAGE_VAULT_KEY).catch(() => {});
      platformAdapter.storage.cleanupLegacyPlaintextStorage?.();

      const meta: VaultSecurityMeta = {
        encryptionEnabled: true,
        locked: false,
        autoLockMinutes,
        keyFormatVersion: 2,
        kdfIterations: bundle.kdfIterations,
        saltHex: bundle.saltHex,
        verifierCiphertext: bundle.verifier.ciphertextBase64,
        verifierIv: bundle.verifier.ivHex,
        wrappedByPassphrase: bundle.wrappedByPassphrase,
        wrappedByRecovery: bundle.wrappedByRecovery,
        recoveryHashHex: bundle.recoveryHashHex,
        recoverySaltHex: bundle.recoverySaltHex,
        recoveryConfiguredAt: Date.now(),
        pendingMigrationRecoveryAck: false,
        failedUnlockAttempts: 0,
        lockoutUntil: undefined,
        cloudCallsCount: 0,
      };
      await platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, meta);
      setSecurity(meta);
      pushToast(
        'AES-256-GCM Tresor aktiviert (Format v2)',
        'Alle Notizen sind einzeln verschlüsselt. Die 12 Recovery-Wörter können deinen Tresor im Notfall wiederherstellen.',
        'success'
      );
      return bundle.recoveryWords;
    },
    [exportCurrentSnapshot, pushToast]
  );

  const acknowledgeMigrationRecovery = useCallback(() => {
    setMigrationRecoveryWords(null);
    setSecurity((prev) => {
      if (!prev.pendingMigrationRecoveryAck) return prev;
      const next = { ...prev, pendingMigrationRecoveryAck: false };
      platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  const verifyRecoveryPhrase = useCallback(async (wordsInput: string): Promise<boolean> => {
    const sec = stateRef.current.security;
    const salt = sec.recoverySaltHex ?? sec.saltHex;
    if (!salt || !sec.recoveryHashHex) return false;
    const words = wordsInput
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length !== 12) return false;
    const computed = await hashRecoveryPhrase(words, salt);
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

  const lockVault = useCallback(async () => {
    if (!security.encryptionEnabled) {
      setSettingsTab('security');
      setSettingsModalOpen(true);
      return;
    }
    await performLockAndWipe();
  }, [security.encryptionEnabled, performLockAndWipe]);

  const applyLoadedVaultToState = useCallback(
    (data: {
      revision: number;
      folders: Folder[];
      notes: VaultNote[];
      canvasNodes: CanvasNode[];
      canvasEdges: CanvasEdge[];
      mcpPolicy?: McpPolicy;
      mcpAudit?: McpAuditEntry[];
      mcpApprovals?: McpApprovalItem[];
    }) => {
      const purged = purgeExpiredTrashedNotes(data.notes);
      const cleanNotes = purged.notes;
      const nextFolders = data.folders.length
        ? data.folders
        : [
            {
              id: 'folder-alltag',
              name: translate(stateRef.current.preferences.language, 'folder.defaultName'),
              icon: 'folder',
              createdAt: Date.now(),
            },
          ];
      setFolders(nextFolders);
      setNotes(cleanNotes);
      setCanvasNodes(data.canvasNodes);
      setCanvasEdges(data.canvasEdges);
      if (data.mcpPolicy) setMcpPolicy(data.mcpPolicy);
      if (Array.isArray(data.mcpAudit)) setMcpAudit(data.mcpAudit);
      if (Array.isArray(data.mcpApprovals)) setMcpApprovals(data.mcpApprovals);
      setActiveNoteId(cleanNotes.find((n) => !n.deleted)?.id ?? cleanNotes[0]?.id ?? null);
      persistedMetaRevisionRef.current = data.revision;
      persistedNoteSignaturesRef.current = buildNoteSignatureMap(cleanNotes);
      hasDirtyChangesRef.current = purged.purgedCount > 0;
    },
    []
  );

  const recordUnlockFailure = useCallback((currentSec: VaultSecurityMeta) => {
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
  }, []);

  const unlockVault = useCallback(
    async (passphrase: string): Promise<boolean> => {
      const currentSec = stateRef.current.security;
      if (!currentSec.saltHex || !currentSec.verifierCiphertext || !currentSec.verifierIv) return false;
      if (currentSec.lockoutUntil && Date.now() < currentSec.lockoutUntil) return false;

      try {
        const isV2Key = currentSec.keyFormatVersion === 2 && Boolean(currentSec.wrappedByPassphrase);
        const iterations = currentSec.kdfIterations ?? (isV2Key ? PBKDF2_ITERATIONS : LEGACY_PBKDF2_ITERATIONS_V1);
        const key = isV2Key
          ? await unwrapVaultDataKeyWithPassphrase(currentSec.wrappedByPassphrase!, passphrase, false)
          : await deriveAesKey(passphrase, currentSec.saltHex, iterations);

        const check = await platformAdapter.crypto.decrypt(
          {
            alg: 'AES-256-GCM',
            kdf: 'PBKDF2-SHA256',
            iterations,
            saltHex: currentSec.saltHex,
            ivHex: currentSec.verifierIv,
            ciphertextBase64: currentSec.verifierCiphertext,
            version: isV2Key ? 2 : 1,
          },
          key
        );
        if (check !== VAULT_VERIFIER_V2 && check !== VAULT_VERIFIER_V1) {
          recordUnlockFailure(currentSec);
          return false;
        }

        cryptoKeyRef.current = key;
        const loadRes = await loadPersistedVault({
          storage: platformAdapter.storage,
          encrypted: true,
          cryptoKey: key,
        });

        if (loadRes.status === 'error') {
          cryptoKeyRef.current = null;
          readOnlyRecoveryRef.current = true;
          setRecoveryAlert({
            code: loadRes.code,
            title: 'Tresor-Daten beschädigt oder nicht lesbar',
            detail: `${loadRes.error} Der verschlüsselte Datenbestand blieb unverändert; Auto-Save ist gestoppt.`,
            rawBackupJson: loadRes.rawBackupJson,
            timestamp: Date.now(),
          });
          return false;
        }

        if (loadRes.status === 'empty') {
          const legacyRes = await platformAdapter.storage.readItem<StoredVaultRecordV1>(STORAGE_VAULT_KEY);
          if (legacyRes.status !== 'ok' || !legacyRes.value.encrypted || !legacyRes.value.envelope) {
            cryptoKeyRef.current = null;
            readOnlyRecoveryRef.current = true;
            setRecoveryAlert({
              code: 'MISSING_ENCRYPTED_PAYLOAD',
              title: 'Verschlüsselter Tresor nicht gefunden',
              detail: 'Keine verschlüsselten Nutzdaten gefunden. Abbruch zum Schutz vor Überschreiben.',
              timestamp: Date.now(),
            });
            return false;
          }
          const raw = await platformAdapter.crypto.decrypt(legacyRes.value.envelope, key);
          const parsed = safeJsonParse<VaultSnapshot>(raw, MAX_OWN_VAULT_BYTES);
          if (!parsed.ok || !isPlainObject(parsed.value) || !validateOwnVaultSnapshot(parsed.value).ok) {
            cryptoKeyRef.current = null;
            readOnlyRecoveryRef.current = true;
            setRecoveryAlert({
              code: 'CORRUPT_PAYLOAD',
              title: 'Entschlüsselter Tresor ist ungültig',
              detail: 'Die entschlüsselten Daten sind beschädigt. Ciphertext bleibt unverändert.',
              rawBackupJson: JSON.stringify(legacyRes.value, null, 2),
              timestamp: Date.now(),
            });
            return false;
          }
        }

        if (loadRes.status !== 'ok') {
          cryptoKeyRef.current = null;
          return false;
        }

        const loaded = loadRes.data;
        applyLoadedVaultToState(loaded);

        // Automatic safe v1 -> v2 upgrade with untouched v1 backup
        if (!isV2Key || loaded.format === 'v1') {
          await createV1MigrationBackup(
            platformAdapter.storage,
            loadRes.rawV1Record ?? null,
            currentSec
          );
          const bundle = await createWrappedVaultKeyBundle(passphrase, PBKDF2_ITERATIONS);
          cryptoKeyRef.current = bundle.dataKey;

          const migrated = await persistVaultV2Incremental({
            storage: platformAdapter.storage,
            snapshot: {
              schemaVersion: 2,
              exportedAt: Date.now(),
              deviceId: stateRef.current.syncState.deviceId,
              folders: loaded.folders.length ? loaded.folders : createSeedFolders(),
              notes: loaded.notes,
              canvasNodes: loaded.canvasNodes,
              canvasEdges: loaded.canvasEdges,
              mcpPolicy: loaded.mcpPolicy ?? stateRef.current.mcpPolicy,
              mcpAudit: loaded.mcpAudit ?? [],
              mcpApprovals: loaded.mcpApprovals ?? [],
            },
            encrypted: true,
            cryptoKey: bundle.dataKey,
            saltHex: bundle.saltHex,
            kdfIterations: bundle.kdfIterations,
            knownRevision: 0,
            previousNoteSignatures: new Map(),
            forceWriteAllNotes: true,
          });
          persistedMetaRevisionRef.current = migrated.revision;
          persistedNoteSignaturesRef.current = migrated.nextSignatures;

          const migratedMeta: VaultSecurityMeta = {
            ...currentSec,
            locked: false,
            keyFormatVersion: 2,
            kdfIterations: bundle.kdfIterations,
            saltHex: bundle.saltHex,
            verifierCiphertext: bundle.verifier.ciphertextBase64,
            verifierIv: bundle.verifier.ivHex,
            wrappedByPassphrase: bundle.wrappedByPassphrase,
            wrappedByRecovery: bundle.wrappedByRecovery,
            recoveryHashHex: bundle.recoveryHashHex,
            recoverySaltHex: bundle.recoverySaltHex,
            recoveryConfiguredAt: Date.now(),
            pendingMigrationRecoveryAck: true,
            failedUnlockAttempts: 0,
            lockoutUntil: undefined,
          };
          await platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, migratedMeta);
          platformAdapter.storage.cleanupLegacyPlaintextStorage?.();
          lastActivityRef.current = Date.now();
          setSecurity(migratedMeta);
          setMigrationRecoveryWords(bundle.recoveryWords);
          pushToast(
            'Tresor sicher auf Format v2 aktualisiert',
            'Automatisches v1-Backup wurde angelegt. Bitte notiere jetzt deine neuen 12 Recovery-Wörter.',
            'success'
          );
          return true;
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
        cryptoKeyRef.current = null;
        recordUnlockFailure(currentSec);
        return false;
      }
    },
    [applyLoadedVaultToState, pushToast, recordUnlockFailure]
  );

  const recoverVaultWithPhrase = useCallback(
    async (
      recoveryWordsInput: string,
      newPassphrase: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const currentSec = stateRef.current.security;
      if (newPassphrase.length < MIN_VAULT_PASSPHRASE_LENGTH) {
        return {
          ok: false,
          error: `Die neue Master-Passphrase muss mindestens ${MIN_VAULT_PASSPHRASE_LENGTH} Zeichen lang sein.`,
        };
      }
      if (currentSec.lockoutUntil && Date.now() < currentSec.lockoutUntil) {
        return { ok: false, error: 'Zu viele Fehlversuche. Bitte kurz warten.' };
      }
      if (!currentSec.wrappedByRecovery) {
        return {
          ok: false,
          error:
            'Dieser Tresor verwendet noch das ältere Format v1 ohne verpackten Recovery-Schlüssel und kann nur mit der ursprünglichen Passphrase entsperrt werden.',
        };
      }

      try {
        const extractableDek = await unwrapVaultDataKeyWithRecovery(
          currentSec.wrappedByRecovery,
          recoveryWordsInput,
          true
        );

        // Verify DEK against stored verifier before re-wrapping
        if (currentSec.saltHex && currentSec.verifierCiphertext && currentSec.verifierIv) {
          const check = await platformAdapter.crypto.decrypt(
            {
              alg: 'AES-256-GCM',
              kdf: 'PBKDF2-SHA256',
              iterations: currentSec.kdfIterations ?? LEGACY_PBKDF2_ITERATIONS_V1,
              saltHex: currentSec.saltHex,
              ivHex: currentSec.verifierIv,
              ciphertextBase64: currentSec.verifierCiphertext,
              version: 2,
            },
            extractableDek
          );
          if (check !== VAULT_VERIFIER_V2 && check !== VAULT_VERIFIER_V1) {
            return { ok: false, error: 'Recovery-Wörter passen nicht zu diesem Tresor.' };
          }
        }

        const iterations = PBKDF2_ITERATIONS;
        const rewrapped = await rewrapVaultDataKeyWithPassphrase(
          extractableDek,
          newPassphrase,
          iterations
        );

        const loadRes = await loadPersistedVault({
          storage: platformAdapter.storage,
          encrypted: true,
          cryptoKey: rewrapped.runtimeDataKey,
        });
        if (loadRes.status !== 'ok') {
          if (loadRes.status === 'error') {
            readOnlyRecoveryRef.current = true;
            setRecoveryAlert({
              code: loadRes.code,
              title: 'Tresor-Daten beschädigt oder nicht lesbar',
              detail: loadRes.error,
              rawBackupJson: loadRes.rawBackupJson,
              timestamp: Date.now(),
            });
          }
          return {
            ok: false,
            error:
              loadRes.status === 'error'
                ? loadRes.error
                : 'Verschlüsselte Tresor-Daten konnten nicht gefunden werden.',
          };
        }

        cryptoKeyRef.current = rewrapped.runtimeDataKey;
        applyLoadedVaultToState(loadRes.data);

        const nextMeta: VaultSecurityMeta = {
          ...currentSec,
          locked: false,
          keyFormatVersion: 2,
          kdfIterations: iterations,
          saltHex: rewrapped.saltHex,
          verifierCiphertext: rewrapped.verifier.ciphertextBase64,
          verifierIv: rewrapped.verifier.ivHex,
          wrappedByPassphrase: rewrapped.wrappedByPassphrase,
          failedUnlockAttempts: 0,
          lockoutUntil: undefined,
        };
        await platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, nextMeta);
        lastActivityRef.current = Date.now();
        setSecurity(nextMeta);
        pushToast(
          'Tresor wiederhergestellt',
          'Neue Master-Passphrase aktiv. Alle verschlüsselten Notizen wurden vollständig geladen.',
          'success'
        );
        return { ok: true };
      } catch {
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
        return {
          ok: false,
          error: 'Recovery-Phrase ungültig. Bitte alle 12 Wörter in richtiger Reihenfolge prüfen.',
        };
      }
    },
    [applyLoadedVaultToState, pushToast]
  );

  // Markdown & .aether Export / Import
  const exportMarkdownArchive = useCallback(() => {
    const folderLookup = Object.fromEntries(
      stateRef.current.folders.map((f) => [f.id, f.name])
    );
    markBackupCompleted();
    return exportVaultAsMarkdownBundle(stateRef.current.notes, folderLookup);
  }, [markBackupCompleted]);

  const registerVaultPasskey = useCallback(
    async (passphrase: string): Promise<{ ok: boolean; error?: string }> => {
      const currentSec = stateRef.current.security;
      if (!currentSec.encryptionEnabled || !currentSec.wrappedByPassphrase) {
        return {
          ok: false,
          error: 'Bitte aktiviere zuerst die Tresor-Verschlüsselung (Format v2).',
        };
      }
      try {
        const extractableDek = await unwrapVaultDataKeyWithPassphrase(
          currentSec.wrappedByPassphrase,
          passphrase,
          true
        );
        const reg = await registerPasskeyForVault(extractableDek, stateRef.current.syncState.deviceName);
        if (!reg.ok) return reg;
        const nextSec: VaultSecurityMeta = {
          ...currentSec,
          wrappedByPasskey: reg.envelope,
        };
        await platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, nextSec);
        setSecurity(nextSec);
        pushToast('Passkey eingerichtet', 'Entsperren per Passkey aktiv (Passphrase bleibt Rückfallweg).', 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Master-Passphrase stimmt nicht überein.' };
      }
    },
    [pushToast]
  );

  const removeVaultPasskey = useCallback(async () => {
    const currentSec = stateRef.current.security;
    const nextSec: VaultSecurityMeta = {
      ...currentSec,
      wrappedByPasskey: undefined,
    };
    await platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, nextSec);
    setSecurity(nextSec);
    pushToast('Passkey entfernt', 'Entsperren erfolgt weiterhin über deine Master-Passphrase.', 'info');
  }, [pushToast]);

  const unlockVaultWithPasskey = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const currentSec = stateRef.current.security;
    if (!currentSec.wrappedByPasskey || !currentSec.saltHex || !currentSec.verifierCiphertext || !currentSec.verifierIv) {
      return { ok: false, error: 'Kein Passkey für diesen Tresor eingerichtet.' };
    }
    if (currentSec.lockoutUntil && Date.now() < currentSec.lockoutUntil) {
      return { ok: false, error: 'Zu viele Fehlversuche. Bitte kurz warten.' };
    }

    const res = await unlockVaultWithPasskeyPrf(currentSec.wrappedByPasskey);
    if (!res.ok) return res;

    try {
      const iterations = currentSec.kdfIterations ?? PBKDF2_ITERATIONS;
      const check = await platformAdapter.crypto.decrypt(
        {
          alg: 'AES-256-GCM',
          kdf: 'PBKDF2-SHA256',
          iterations,
          saltHex: currentSec.saltHex,
          ivHex: currentSec.verifierIv,
          ciphertextBase64: currentSec.verifierCiphertext,
          version: 2,
        },
        res.dataKey
      );
      if (check !== VAULT_VERIFIER_V2 && check !== VAULT_VERIFIER_V1) {
        return { ok: false, error: 'Passkey-Schlüssel passt nicht zu diesem Tresor.' };
      }

      cryptoKeyRef.current = res.dataKey;
      const loadRes = await loadPersistedVault({
        storage: platformAdapter.storage,
        encrypted: true,
        cryptoKey: res.dataKey,
      });
      if (loadRes.status !== 'ok') {
        cryptoKeyRef.current = null;
        return { ok: false, error: 'Tresor-Daten konnten nicht geladen werden.' };
      }

      applyLoadedVaultToState(loadRes.data);
      const unlockedMeta: VaultSecurityMeta = {
        ...currentSec,
        locked: false,
        failedUnlockAttempts: 0,
        lockoutUntil: undefined,
      };
      await platformAdapter.storage.setItem(STORAGE_SECURITY_KEY, unlockedMeta);
      lastActivityRef.current = Date.now();
      setSecurity(unlockedMeta);
      pushToast('Per Passkey entsperrt', 'Lokaler AES-256-GCM Schlüssel aktiv.', 'success');
      return { ok: true };
    } catch {
      cryptoKeyRef.current = null;
      return { ok: false, error: 'Passkey-Entsperrung fehlgeschlagen. Nutze deine Passphrase.' };
    }
  }, [applyLoadedVaultToState, pushToast]);

  const importExternalNotes = useCallback(
    (importedNotes: VaultNote[], sourceLabel: string): number => {
      if (importedNotes.length === 0) return 0;
      const defaultFolderId = stateRef.current.folders[0]?.id ?? 'folder-alltag';
      setNotes((prev) => {
        const existingIds = new Set(prev.map((n) => n.id));
        const deduped = importedNotes.map((n) => ({
          ...n,
          id: existingIds.has(n.id) ? uid('note_imp') : n.id,
          folderId: n.folderId || defaultFolderId,
        }));
        return [...deduped, ...prev];
      });
      pushToast(
        `${sourceLabel} importiert`,
        `${importedNotes.length} ${importedNotes.length === 1 ? 'Notiz' : 'Notizen'} lokal übernommen.`,
        'success'
      );
      return importedNotes.length;
    },
    [pushToast]
  );

  const importMarkdownArchive = useCallback(
    (raw: string): number => {
      const imported = importMarkdownBundle(raw, stateRef.current.folders[0]?.id ?? 'folder-alltag');
      return importExternalNotes(imported, 'Markdown');
    },
    [importExternalNotes]
  );

  const exportEncryptedAetherFile = useCallback(
    async (passphrase: string): Promise<string> => {
      const snap = exportCurrentSnapshot();
      const envelope = await encryptWithPassphrase(JSON.stringify(snap), passphrase);
      markBackupCompleted();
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
    [exportCurrentSnapshot, markBackupCompleted]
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
        if (validated.warnings.length > 0) {
          pushToast(
            'Import-Hinweis (Schutzlimits erreicht)',
            validated.warnings[0],
            'warning'
          );
        }
        const summary = mergeIncomingSnapshot(
          {
            schemaVersion: 2,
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
      readOnlyRecoveryRef.current = false;
      setRecoveryAlert(null);
      setMigrationRecoveryWords(null);
      setLastSaveError(null);
      persistedMetaRevisionRef.current = 0;
      persistedNoteSignaturesRef.current = new Map();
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
        autoLockMinutes: DEFAULT_AUTO_LOCK_MINUTES,
        cloudCallsCount: 0,
      });
      setNeedsOnboarding(false);
      setPreferences((prev) => ({ ...prev, onboardingCompleted: true }));
      hydratedRef.current = true;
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

  const completeOnboarding = useCallback((options?: { loadDemoNotes?: boolean }) => {
    const lang = stateRef.current.preferences.language;
    if (options?.loadDemoNotes) {
      const demoFolders = createSeedFolders();
      const demoNotes = createSeedNotes();
      const demoCanvas = createSeedCanvas();
      setFolders(demoFolders);
      setNotes(demoNotes);
      setCanvasNodes(demoCanvas.nodes);
      setCanvasEdges(demoCanvas.edges);
      setActiveNoteId(demoNotes[0]?.id ?? null);
    } else {
      const now = Date.now();
      const defaultFolder: Folder = {
        id: 'folder-alltag',
        name: translate(lang, 'folder.defaultName'),
        icon: 'folder',
        createdAt: now,
      };
      const firstNote: VaultNote = {
        id: uid('note'),
        title: translate(lang, 'note.untitled'),
        folderId: defaultFolder.id,
        objectType: 'Notiz',
        status: 'Aktiv',
        priority: 'Mittel',
        tags: [],
        pinned: false,
        tint: 'neutral',
        aiBlinded: false,
        blocks: [{ id: uid('blk'), type: 'paragraph', content: '' }],
        versions: [],
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      setFolders([defaultFolder]);
      setNotes([firstNote]);
      setCanvasNodes([]);
      setCanvasEdges([]);
      setActiveNoteId(firstNote.id);
    }
    setViewMode('documents');
    setSmartArea('all');
    setNeedsOnboarding(false);
    setPreferences((prev) => ({ ...prev, onboardingCompleted: true }));
    hasDirtyChangesRef.current = true;
  }, []);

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

  // Browser `window.aetherAPI` intentionally disabled (P0-8 / A5: no browser MCP server or unauthenticated page-script API)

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

  // RAM-only typo-tolerant full-text search index (auto-wiped when vault locks)
  const fuzzySearchIndex = useMemo(
    () => createFuzzySearchIndex(security.locked ? [] : notes),
    [notes, security.locked]
  );

  const fuzzySearchNotes = useCallback(
    (query: string, limit = 50): FuzzySearchHit[] => {
      if (stateRef.current.security.locked) return [];
      return fuzzySearchIndex.search(query, limit);
    },
    [fuzzySearchIndex]
  );

  const filteredNotes = useMemo(() => {
    const today = getTodayIso();
    const q = searchQuery.trim();
    const qLower = q.toLowerCase();

    if (smartArea === 'trash') {
      if (!qLower) return trashedNotes;
      return trashedNotes.filter((n) =>
        `${n.title} ${n.tags.join(' ')} ${n.blocks.map((b) => b.content).join(' ')}`
          .toLowerCase()
          .includes(qLower)
      );
    }

    const fuzzyScoreMap = q
      ? new Map(fuzzySearchIndex.search(q, 500).map((hit) => [hit.noteId, hit.score]))
      : null;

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

        if (fuzzyScoreMap) {
          return fuzzyScoreMap.has(n.id);
        }
        return true;
      });

    if (fuzzyScoreMap) {
      return [...list].sort(
        (a, b) => (fuzzyScoreMap.get(b.id) ?? 0) - (fuzzyScoreMap.get(a.id) ?? 0)
      );
    }
    return sortNotes(list, noteSortMode);
  }, [
    notes,
    trashedNotes,
    smartArea,
    selectedFolderId,
    selectedObjectType,
    selectedTag,
    searchQuery,
    fuzzySearchIndex,
    mcpPolicy.blindedTags,
    noteSortMode,
  ]);

  const backupReminderDue = useMemo(() => {
    const activeNotes = notes.filter((n) => !n.deleted);
    const earliestCreatedAt =
      activeNotes.length > 0 ? Math.min(...activeNotes.map((n) => n.createdAt)) : null;
    return isMonthlyBackupReminderDue({
      reminderEnabled: preferences.monthlyBackupReminder,
      lastBackupAt: preferences.lastBackupAt,
      reminderDismissedAt: preferences.backupReminderDismissedAt,
      activeNotesCount: activeNotes.length,
      earliestNoteCreatedAt: earliestCreatedAt,
    });
  }, [
    notes,
    preferences.monthlyBackupReminder,
    preferences.lastBackupAt,
    preferences.backupReminderDismissedAt,
  ]);

  const value: VaultContextValue = {
    ready,
    theme,
    themePreference: preferences.themePreference,
    setThemePreference,
    toggleTheme,
    locale,
    setLanguage,
    t,
    needsOnboarding,
    completeOnboarding,
    backupReminderDue,
    dismissBackupReminder,
    markBackupCompleted,
    markBackupVerified,
    fuzzySearchNotes,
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
    recoveryAlert,
    migrationRecoveryWords,
    acknowledgeMigrationRecovery,
    lastSaveError,
    enablePassphraseEncryption,
    updateAutoLockMinutes,
    lockVault,
    unlockVault,
    unlockVaultWithPasskey,
    registerVaultPasskey,
    removeVaultPasskey,
    recoverVaultWithPhrase,
    verifyRecoveryPhrase,
    getStorageStats,
    exportMarkdownArchive,
    importMarkdownArchive,
    importExternalNotes,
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
