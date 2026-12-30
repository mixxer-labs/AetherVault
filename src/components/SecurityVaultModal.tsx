import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  Fingerprint,
  FolderSync,
  HardDrive,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { LEGACY_PBKDF2_ITERATIONS_V1, PBKDF2_ITERATIONS } from '../services/cryptoVault';
import { platformAdapter, type StorageStats } from '../services/platformAdapter';
import {
  clearAutoBackupFileHandle,
  isFileSystemBackupSupported,
  loadAutoBackupFileHandle,
  pickAutoBackupFile,
  probeEncryptedBackup,
  writeEncryptedAutoBackup,
  type BackupProbeResult,
  type SaveFileHandleLike,
} from '../services/autoBackup';
import { isWebAuthnAvailable } from '../services/webAuthnPrf';
import { evaluateVaultHealth, type HealthLevel } from '../utils/vaultHealth';
import {
  sharedEphemeralClipboard,
  type EphemeralClipboardState,
} from '../utils/ephemeralClipboard';
import {
  MIN_EXPORT_PASSPHRASE_LENGTH,
  MIN_VAULT_PASSPHRASE_LENGTH,
} from '../utils/passphraseStrength';
import { DEFAULT_AUTO_LOCK_MINUTES } from '../utils/vaultMaintenance';
import { useModalFocusTrap } from '../utils/useModalFocusTrap';
import { SPRING_BOUNCY, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';
import { PassphraseStrengthMeter } from './PassphraseStrengthMeter';

function triggerDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function healthLevelClasses(level: HealthLevel): string {
  if (level === 'good') {
    return 'border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-700 dark:text-emerald-300';
  }
  if (level === 'warn') {
    return 'border-amber-500/35 bg-amber-500/[0.08] text-amber-700 dark:text-amber-300';
  }
  return 'border-rose-500/35 bg-rose-500/[0.08] text-rose-700 dark:text-rose-300';
}

function healthDotClass(level: HealthLevel): string {
  if (level === 'good') return 'bg-emerald-500';
  if (level === 'warn') return 'bg-amber-500';
  return 'bg-rose-500';
}

export function SecurityVaultModal() {
  const {
    securityModalOpen,
    setSecurityModalOpen,
    security,
    preferences,
    updatePreferences,
    locale,
    notes,
    syncState,
    enablePassphraseEncryption,
    updateAutoLockMinutes,
    lockVault,
    registerVaultPasskey,
    removeVaultPasskey,
    getStorageStats,
    markBackupCompleted,
    markBackupVerified,
    exportMarkdownArchive,
    importMarkdownArchive,
    exportEncryptedAetherFile,
    importEncryptedAetherFile,
    resetDemoVault,
    pushToast,
  } = useVault();

  const dialogRef = useModalFocusTrap(securityModalOpen, () => setSecurityModalOpen(false));

  const [passphrase, setPassphrase] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [autoLock, setAutoLock] = useState(security.autoLockMinutes || DEFAULT_AUTO_LOCK_MINUTES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recoveryWords, setRecoveryWords] = useState<string[] | null>(null);
  const [exportPass, setExportPass] = useState('');
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [pendingDangerAction, setPendingDangerAction] = useState<null | 'reset' | 'clear'>(null);
  const [dangerConfirmText, setDangerConfirmText] = useState('');

  // Phase 5: Vault Health, Storage Persistence, Auto-Backup, Backup-Probe, Passkey PRF, Ephemeral Clipboard
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [autoBackupHandle, setAutoBackupHandle] = useState<SaveFileHandleLike | null>(null);
  const [autoBackupBusy, setAutoBackupBusy] = useState(false);
  const [autoBackupStatus, setAutoBackupStatus] = useState<string | null>(null);

  const [probePass, setProbePass] = useState('');
  const [probeBusy, setProbeBusy] = useState(false);
  const [probeResult, setProbeResult] = useState<BackupProbeResult | null>(null);

  const [passkeyPass, setPasskeyPass] = useState('');
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);

  const [clipboardState, setClipboardState] = useState<EphemeralClipboardState | null>(null);

  const encryptionSectionRef = useRef<HTMLDivElement | null>(null);
  const backupSectionRef = useRef<HTMLDivElement | null>(null);
  const probeSectionRef = useRef<HTMLDivElement | null>(null);

  const fsBackupSupported = isFileSystemBackupSupported();
  const webAuthnAvailable = isWebAuthnAvailable();

  const refreshStorageStats = useCallback(async () => {
    try {
      const stats = await getStorageStats();
      setStorageStats(stats);
    } catch {
      setStorageStats(null);
    }
  }, [getStorageStats]);

  useEffect(() => {
    if (!securityModalOpen) return;
    void refreshStorageStats();
    if (fsBackupSupported) {
      void loadAutoBackupFileHandle().then((h) => setAutoBackupHandle(h));
    }
  }, [securityModalOpen, refreshStorageStats, fsBackupSupported]);

  useEffect(() => {
    return sharedEphemeralClipboard.subscribe((st) => {
      setClipboardState(st);
    });
  }, []);

  const activeNotesCount = useMemo(
    () => notes.filter((n) => !n.deleted).length,
    [notes]
  );

  const healthReport = useMemo(
    () =>
      evaluateVaultHealth({
        security,
        preferences,
        storageStats,
        activeNotesCount,
        locale,
      }),
    [security, preferences, storageStats, activeNotesCount, locale]
  );

  const effectiveKdf =
    security.kdfIterations ??
    (security.encryptionEnabled && security.keyFormatVersion !== 2
      ? LEGACY_PBKDF2_ITERATIONS_V1
      : PBKDF2_ITERATIONS);
  const kdfShortLabel = `PBKDF2 · ${Math.round(effectiveKdf / 1000)}k`;

  const handleRequestPersistence = async () => {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
      pushToast(
        'Nicht unterstützt',
        'Dieser Browser bietet keine Persistent-Storage-Anfrage an. Erstelle regelmäßig ein .aether-Backup.',
        'warning'
      );
      return;
    }
    try {
      const granted = await navigator.storage.persist();
      await refreshStorageStats();
      if (granted) {
        pushToast(
          'Dauerhafter Speicher aktiv',
          'Der Browser schützt deinen lokalen Tresor nun vor automatischer Bereinigung.',
          'success'
        );
      } else {
        pushToast(
          'Vom Browser noch nicht bestätigt',
          'Installiere Aether Vault als PWA oder setze ein Lesezeichen — viele Browser gewähren Persistenz dann automatisch.',
          'info'
        );
      }
    } catch {
      pushToast('Anfrage fehlgeschlagen', 'Browser hat die Persistenz-Anfrage abgelehnt.', 'warning');
    }
  };

  const handleHealthAction = (
    actionId?: 'setup-encryption' | 'run-backup' | 'run-probe' | 'request-persistence'
  ) => {
    if (actionId === 'request-persistence') {
      void handleRequestPersistence();
    } else if (actionId === 'setup-encryption') {
      encryptionSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (actionId === 'run-backup') {
      backupSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (actionId === 'run-probe') {
      probeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleEnableEncryption = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (passphrase.length < MIN_VAULT_PASSPHRASE_LENGTH) {
      setError(`Bitte mindestens ${MIN_VAULT_PASSPHRASE_LENGTH} Zeichen für die Master-Passphrase verwenden.`);
      return;
    }
    if (passphrase !== confirmPass) {
      setError('Passphrasen stimmen nicht überein.');
      return;
    }
    setBusy(true);
    try {
      const words = await enablePassphraseEncryption(passphrase, autoLock);
      setRecoveryWords(words);
      setPassphrase('');
      setConfirmPass('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verschlüsselung konnte nicht aktiviert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterPasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasskeyError(null);
    if (!passkeyPass) {
      setPasskeyError('Bitte zuerst deine aktuelle Master-Passphrase zur Bestätigung eingeben.');
      return;
    }
    setPasskeyBusy(true);
    try {
      const res = await registerVaultPasskey(passkeyPass);
      if (res.ok) {
        setPasskeyPass('');
      } else {
        setPasskeyError(res.error ?? 'Passkey konnte nicht verknüpft werden.');
      }
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleCopyRecoveryEphemeral = async () => {
    if (!recoveryWords) return;
    const res = await sharedEphemeralClipboard.copySensitive(
      recoveryWords.join(' '),
      '12 Recovery-Wörter',
      30
    );
    if (res.ok) {
      setCopiedRecovery(true);
      setTimeout(() => setCopiedRecovery(false), 2500);
      pushToast(
        'Recovery-Wörter kopiert (30 s)',
        'Zwischenablage wird bei aktivem Tab nach 30 Sekunden automatisch geleert.',
        'info'
      );
    } else {
      pushToast('Kopieren fehlgeschlagen', res.error ?? 'Kein Zugriff auf Zwischenablage.', 'warning');
    }
  };

  const handleMarkdownExport = () => {
    const md = exportMarkdownArchive();
    triggerDownload(
      `aether-vault-markdown-${new Date().toISOString().slice(0, 10)}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
    pushToast('Markdown-Archiv exportiert', 'Obsidian-kompatibel inkl. Frontmatter & [[Wikilinks]].', 'success');
  };

  const handleMarkdownImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    importMarkdownArchive(text);
    e.target.value = '';
  };

  const handleAetherExport = async () => {
    if (exportPass.length < MIN_EXPORT_PASSPHRASE_LENGTH) {
      pushToast(
        'Starkes Backup-Passwort nötig',
        `Bitte mindestens ${MIN_EXPORT_PASSPHRASE_LENGTH} Zeichen für den verschlüsselten .aether-Export eingeben.`,
        'warning'
      );
      return;
    }
    const encryptedJson = await exportEncryptedAetherFile(exportPass);
    triggerDownload(
      `aether-vault-${new Date().toISOString().slice(0, 10)}.aether`,
      encryptedJson,
      'application/json'
    );
    markBackupCompleted();
    pushToast('.aether-Tresor exportiert', 'Mit AES-256-GCM & PBKDF2 verschlüsselt.', 'success');
  };

  const handleAetherImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!exportPass) {
      pushToast('Passwort fehlt', 'Gib zuerst das Entschlüsselungs-Passwort im Feld links ein.', 'warning');
      e.target.value = '';
      return;
    }
    const text = await file.text();
    const res = await importEncryptedAetherFile(text, exportPass);
    if (!res.ok) {
      pushToast('Import fehlgeschlagen', res.error, 'warning');
    }
    e.target.value = '';
  };

  const handlePickAutoBackupFile = async () => {
    setAutoBackupStatus(null);
    try {
      const handle = await pickAutoBackupFile();
      if (!handle) return;
      setAutoBackupHandle(handle);
      updatePreferences({ autoBackupFileName: handle.name });
      setAutoBackupStatus(`Backup-Datei „${handle.name}“ verknüpft.`);
      if (exportPass.length >= MIN_EXPORT_PASSPHRASE_LENGTH) {
        await runWriteToAutoBackup(handle);
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setAutoBackupStatus(
          err instanceof Error ? err.message : 'Dateiauswahl fehlgeschlagen.'
        );
      }
    }
  };

  const runWriteToAutoBackup = async (targetHandle?: SaveFileHandleLike | null) => {
    const handle = targetHandle ?? autoBackupHandle;
    if (!handle) return;
    if (exportPass.length < MIN_EXPORT_PASSPHRASE_LENGTH) {
      setAutoBackupStatus(
        `Bitte zuerst ein Backup-Passwort (min. ${MIN_EXPORT_PASSPHRASE_LENGTH} Zeichen) im .aether-Feld oben eingeben.`
      );
      return;
    }
    setAutoBackupBusy(true);
    setAutoBackupStatus(null);
    try {
      const encryptedJson = await exportEncryptedAetherFile(exportPass);
      const res = await writeEncryptedAutoBackup(handle, encryptedJson, true);
      if (res.ok) {
        const now = Date.now();
        updatePreferences({
          autoBackupFileName: handle.name,
          lastAutoBackupAt: now,
          lastBackupAt: now,
        });
        setAutoBackupStatus(
          `Verschlüsseltes Backup erfolgreich in „${handle.name}“ geschrieben.`
        );
        pushToast('Auto-Backup aktualisiert', handle.name, 'success');
      } else {
        setAutoBackupStatus(res.error ?? 'Schreiben fehlgeschlagen.');
      }
    } finally {
      setAutoBackupBusy(false);
    }
  };

  const handleDisconnectAutoBackup = async () => {
    await clearAutoBackupFileHandle();
    setAutoBackupHandle(null);
    updatePreferences({ autoBackupFileName: null });
    setAutoBackupStatus('Verknüpfung zur Auto-Backup-Datei getrennt.');
  };

  const handleProbeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!probePass) {
      setProbeResult({
        ok: false,
        error: 'Bitte zuerst das Entschlüsselungs-Passwort für die Backup-Probe eingeben.',
      });
      return;
    }
    setProbeBusy(true);
    setProbeResult(null);
    try {
      const text = await file.text();
      const result = await probeEncryptedBackup(text, probePass);
      setProbeResult(result);
      if (result.ok) {
        markBackupVerified();
        pushToast(
          'Backup-Probe bestanden',
          `${result.activeNotesCount ?? 0} aktive Notizen erfolgreich verifiziert (Tresor unverändert).`,
          'success'
        );
      }
    } finally {
      setProbeBusy(false);
    }
  };

  const handleProbeConnectedAutoBackup = async () => {
    if (!autoBackupHandle) return;
    const effectivePass = probePass || exportPass;
    if (!effectivePass) {
      setProbeResult({
        ok: false,
        error: 'Bitte gib das Passwort der Backup-Datei für die Probe ein.',
      });
      return;
    }
    setProbeBusy(true);
    setProbeResult(null);
    try {
      if (autoBackupHandle.queryPermission) {
        let perm = await autoBackupHandle.queryPermission({ mode: 'read' });
        if (perm !== 'granted' && autoBackupHandle.requestPermission) {
          perm = await autoBackupHandle.requestPermission({ mode: 'read' });
        }
        if (perm !== 'granted') {
          setProbeResult({
            ok: false,
            error: 'Lesezugriff auf die verknüpfte Datei wurde vom Browser nicht erteilt.',
          });
          return;
        }
      }
      const file = await autoBackupHandle.getFile();
      const text = await file.text();
      const result = await probeEncryptedBackup(text, effectivePass);
      setProbeResult(result);
      if (result.ok) {
        markBackupVerified();
        pushToast(
          'Backup-Probe bestanden',
          `Auto-Backup „${autoBackupHandle.name}“ erfolgreich entschlüsselt & geprüft.`,
          'success'
        );
      }
    } catch (err) {
      setProbeResult({
        ok: false,
        error: err instanceof Error ? err.message : 'Auto-Backup-Datei konnte nicht gelesen werden.',
      });
    } finally {
      setProbeBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {securityModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4"
          onClick={() => setSecurityModalOpen(false)}
        >
          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={SPRING_BOUNCY}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Privatsphäre- und Kryptografie-Zentrum"
            tabIndex={-1}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto focus:outline-none"
          >
            <GlassSurface strong className="rounded-3xl p-6 space-y-6">
              {/* Header */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                      Privatsphäre- &amp; Tresor-Zentrum
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      100 % lokal · Keine Cloud, keine Telemetrie · Adapter: {platformAdapter.platformName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Schließen"
                  onClick={() => setSecurityModalOpen(false)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Ephemeral Clipboard Countdown Banner (if active) */}
              {clipboardState && (clipboardState.active || clipboardState.clearFailedReason) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200">
                    <Timer className="h-4 w-4 shrink-0" />
                    {clipboardState.active ? (
                      <span>
                        <strong>{clipboardState.label}</strong> in Zwischenablage — wird in{' '}
                        <strong className="tabular-nums">{clipboardState.remainingSeconds} s</strong>{' '}
                        geleert (bei aktivem Tab; OS-Verlauf nicht löschbar).
                      </span>
                    ) : (
                      <span>{clipboardState.clearFailedReason}</span>
                    )}
                  </div>
                  {clipboardState.active && (
                    <button
                      type="button"
                      onClick={() => void sharedEphemeralClipboard.clearNow()}
                      className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
                    >
                      Jetzt leeren
                    </button>
                  )}
                </div>
              )}

              {/* Phase 5: Honest 3-Pillar Vault Health Traffic Light */}
              <div
                data-testid="vault-health-panel"
                className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${healthDotClass(healthReport.overall)}`}
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Tresor-Gesundheit
                    </h3>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-semibold ${healthLevelClasses(
                      healthReport.overall
                    )}`}
                  >
                    {healthReport.overall === 'good' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : healthReport.overall === 'warn' ? (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5" />
                    )}
                    {healthReport.overallLabel}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  {healthReport.pillars.map((pillar) => (
                    <div
                      key={pillar.id}
                      className={`flex flex-col justify-between gap-2 rounded-xl border p-3 ${healthLevelClasses(
                        pillar.level
                      )}`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-semibold">{pillar.title}</span>
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${healthDotClass(pillar.level)}`}
                            aria-hidden="true"
                          />
                        </div>
                        <div className="text-[11px] font-medium opacity-95">{pillar.statusLabel}</div>
                        <p className="text-[11px] leading-snug opacity-80">{pillar.detail}</p>
                      </div>
                      {pillar.actionId && pillar.actionLabel && (
                        <button
                          type="button"
                          onClick={() => handleHealthAction(pillar.actionId)}
                          className="self-start rounded-lg bg-white/80 dark:bg-zinc-900/70 px-2.5 py-1 text-[11px] font-semibold text-slate-900 dark:text-slate-100 hover:opacity-90 transition-opacity"
                        >
                          {pillar.actionLabel}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Live Transparency Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-3">
                  <div className="text-slate-500 dark:text-slate-400">Verschlüsselung</div>
                  <div className="mt-1 font-semibold text-slate-900 dark:text-slate-50">
                    {security.encryptionEnabled ? 'AES-256-GCM Aktiv' : 'AES-256-GCM Bereit'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-3">
                  <div className="text-slate-500 dark:text-slate-400">Lokale Objekte</div>
                  <div className="mt-1 font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    {activeNotesCount} Notizen
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-3">
                  <div className="text-slate-500 dark:text-slate-400">Netzwerk-Schutz</div>
                  <div className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400">
                    Lokal · CSP aktiv
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-3">
                  <div className="text-slate-500 dark:text-slate-400">KDF-Schutz</div>
                  <div className="mt-1 font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    {kdfShortLabel}
                  </div>
                </div>
              </div>

              {/* Signal-Style Cryptographic Safety Number */}
              <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Kryptografischer Geräte-Fingerabdruck (Sicherheitsnummer)
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Abgeleitet aus lokalem ECDH P-256 Schlüssel (SHA-256) für serverlosen P2P-Abgleich.
                    </p>
                  </div>
                  <div className="text-lg tracking-widest" aria-label="Visuelle 6-Emoji Prüfsumme">
                    {syncState.emojiFingerprint.join(' ')}
                  </div>
                </div>
                <div className="mt-2.5 rounded-xl bg-slate-900/90 px-3.5 py-2.5 font-mono text-xs sm:text-sm tracking-wider text-sky-300 tabular-nums">
                  {syncState.safetyNumber}
                </div>
              </div>

              {/* Master Passphrase, Auto-Lock & Optional Passkey PRF */}
              <div
                ref={encryptionSectionRef}
                className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-sky-500" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Master-Passphrase &amp; Auto-Lock
                    </h3>
                  </div>
                  {security.encryptionEnabled && (
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      type="button"
                      onClick={() => {
                        setSecurityModalOpen(false);
                        lockVault();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3 py-1.5 text-xs font-medium"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Tresor jetzt sperren (Cmd/Ctrl + L)
                    </motion.button>
                  )}
                </div>

                {!security.encryptionEnabled ? (
                  <form onSubmit={handleEnableEncryption} className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="password"
                        value={passphrase}
                        onChange={(e) => {
                          setPassphrase(e.target.value);
                          if (error) setError('');
                        }}
                        placeholder={`Master-Passphrase (min. ${MIN_VAULT_PASSPHRASE_LENGTH} Zeichen)`}
                        aria-label="Master-Passphrase"
                        className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 px-3 py-2 text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="password"
                        value={confirmPass}
                        onChange={(e) => {
                          setConfirmPass(e.target.value);
                          if (error) setError('');
                        }}
                        placeholder="Passphrase bestätigen"
                        aria-label="Passphrase bestätigen"
                        className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 px-3 py-2 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-xl bg-sky-500 px-4 py-2 font-medium text-white hover:bg-sky-600 disabled:opacity-50 transition-colors"
                      >
                        {busy ? 'Leite AES-256-Schlüssel ab…' : 'Tresor verschlüsseln'}
                      </button>
                    </div>
                    <PassphraseStrengthMeter passphrase={passphrase} />
                    {error && <p className="text-rose-500">{error}</p>}
                  </form>
                ) : (
                  <div className="space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        IndexedDB-Payload wird bei jeder Änderung mit frischem 96-Bit-IV verschlüsselt.
                      </span>
                      <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        Auto-Lock:
                        <select
                          value={security.autoLockMinutes}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setAutoLock(v);
                            updateAutoLockMinutes(v);
                          }}
                          className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 px-2 py-1"
                        >
                          <option value={5}>Nach 5 Min.</option>
                          <option value={15}>Nach 15 Min.</option>
                          <option value={30}>Nach 30 Min.</option>
                          <option value={0}>Deaktiviert</option>
                        </select>
                      </label>
                    </div>

                    {/* Optional Passkey / WebAuthn PRF Unlock (v2 only) */}
                    {security.keyFormatVersion === 2 && (
                      <div className="rounded-xl border border-slate-200/70 dark:border-white/10 bg-white/60 dark:bg-zinc-950/40 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Fingerprint className="h-4 w-4 text-sky-500" />
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              Passkey-Entsperren (WebAuthn PRF)
                            </span>
                          </div>
                          {security.wrappedByPasskey && (
                            <button
                              type="button"
                              onClick={() => void removeVaultPasskey()}
                              className="rounded-lg border border-rose-500/30 px-2.5 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/10"
                            >
                              Passkey entfernen
                            </button>
                          )}
                        </div>

                        {security.wrappedByPasskey ? (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                            Aktiv ({security.wrappedByPasskey.label}) · Deine Master-Passphrase und die 12 Recovery-Wörter bleiben jederzeit als Rückfallweg nutzbar.
                          </p>
                        ) : webAuthnAvailable ? (
                          <form onSubmit={handleRegisterPasskey} className="space-y-2">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Verpackt deinen 256-Bit-Datenschlüssel zusätzlich per WebAuthn-PRF (falls von Browser &amp; Gerät unterstützt). Master-Passphrase bleibt immer Rückfallweg.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="password"
                                value={passkeyPass}
                                onChange={(e) => {
                                  setPasskeyPass(e.target.value);
                                  if (passkeyError) setPasskeyError(null);
                                }}
                                placeholder="Aktuelle Master-Passphrase bestätigen…"
                                aria-label="Master-Passphrase für Passkey-Verknüpfung"
                                className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="submit"
                                disabled={passkeyBusy}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-3 py-1.5 text-xs font-medium text-white dark:text-slate-900 disabled:opacity-50"
                              >
                                <Fingerprint className="h-3.5 w-3.5" />
                                {passkeyBusy ? 'Prüfe Passkey…' : 'Passkey verknüpfen'}
                              </button>
                            </div>
                            {passkeyError && (
                              <p className="text-[11px] text-rose-500">{passkeyError}</p>
                            )}
                          </form>
                        ) : (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            WebAuthn / Passkeys sind in diesem Browser-Kontext nicht verfügbar. Deine Master-Passphrase schützt den Tresor vollständig.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {recoveryWords && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        12-Wörter-Recovery-Phrase (einmalig angezeigt — offline sicher notieren)
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyRecoveryEphemeral()}
                        className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 hover:underline"
                      >
                        {copiedRecovery ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedRecovery ? 'Kopiert (30 s)' : 'Sicher kopieren (30 s)'}
                      </button>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 font-mono text-[11px]">
                      {recoveryWords.map((w, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg bg-white/70 dark:bg-zinc-950/60 px-2 py-1 text-zinc-800 dark:text-zinc-100 tabular-nums"
                        >
                          <span className="mr-1.5 text-zinc-400">{idx + 1}.</span>
                          {w}
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80">
                      Format v2 (Key-Wrapping): Die 12 Wörter verpacken deinen zufälligen 256-Bit-Datenschlüssel und können den Tresor bei vergessener Passphrase wiederherstellen. Im Speicher liegen niemals Klartext-Wörter.
                    </p>
                  </div>
                )}

                {!recoveryWords && security.recoveryHashHex && (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                    {security.wrappedByRecovery
                      ? '12-Wörter-Recovery aktiv (Format v2 Key-Wrapping) · Kann den Tresor auf dem Sperrbildschirm wiederherstellen (kein Klartext gespeichert).'
                      : 'Format v1 erkannt · Wird beim nächsten Entsperren mit automatischem Backup auf Format v2 aktualisiert.'}
                  </div>
                )}
              </div>

              {/* Zero Lock-In Export & Import */}
              <div ref={backupSectionRef} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] p-4 space-y-3">
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                    Offenes Markdown-Archiv (Kein Lock-in)
                  </h3>
                  <p className="text-slate-500 dark:text-slate-400">
                    Obsidian-kompatibel inkl. YAML-Frontmatter und bidirektionalen [[Wikilinks]].
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleMarkdownExport}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3 py-1.5 font-medium"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Markdown exportieren
                    </button>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10">
                      <Upload className="h-3.5 w-3.5" />
                      Markdown importieren
                      <input
                        type="file"
                        accept=".md,.txt"
                        onChange={handleMarkdownImport}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] p-4 space-y-3">
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                    Verschlüsselte .aether-Tresordatei
                  </h3>
                  <input
                    type="password"
                    value={exportPass}
                    onChange={(e) => setExportPass(e.target.value)}
                    placeholder={`Passwort für Export / Import (min. ${MIN_EXPORT_PASSPHRASE_LENGTH} Zeichen)…`}
                    aria-label="Passwort für .aether Datei"
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 px-3 py-1.5"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleAetherExport}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-1.5 font-medium text-white hover:bg-sky-600"
                    >
                      <Download className="h-3.5 w-3.5" />
                      .aether sichern
                    </button>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10">
                      <Upload className="h-3.5 w-3.5" />
                      .aether zusammenführen
                      <input
                        type="file"
                        accept=".aether,.json"
                        onChange={handleAetherImport}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Phase 5: Auto-Backup (File System Access API) + Real Backup-Probe */}
              <div ref={probeSectionRef} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {/* Auto-Backup File Handle */}
                <div
                  data-testid="auto-backup-panel"
                  className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/50 dark:bg-white/[0.02] p-4 space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <FolderSync className="h-4 w-4 text-sky-500" />
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                      Lokale Auto-Backup-Datei (.aether)
                    </h3>
                  </div>

                  {fsBackupSupported ? (
                    <>
                      <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        Wähle einmal eine lokale Ziel-Datei (z. B. in deinem Syncthing-/iCloud-/Nextcloud-Ordner). Mit 1 Klick schreibst du jederzeit einen frisch mit AES-256-GCM verschlüsselten Stand direkt hinein.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handlePickAutoBackupFile()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-zinc-900 px-3 py-1.5 font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10"
                        >
                          <HardDrive className="h-3.5 w-3.5" />
                          {autoBackupHandle ? 'Datei wechseln' : 'Ziel-Datei wählen'}
                        </button>
                        {autoBackupHandle && (
                          <>
                            <button
                              type="button"
                              disabled={autoBackupBusy}
                              onClick={() => void runWriteToAutoBackup()}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-1.5 font-medium text-white hover:bg-sky-600 disabled:opacity-50"
                            >
                              {autoBackupBusy ? 'Schreibe…' : 'Jetzt schreiben'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDisconnectAutoBackup()}
                              className="rounded-xl px-2 py-1.5 text-[11px] text-slate-500 hover:text-rose-500"
                            >
                              Trennen
                            </button>
                          </>
                        )}
                      </div>
                      {(autoBackupHandle || preferences.autoBackupFileName) && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          Datei: <span className="font-mono">{autoBackupHandle?.name ?? preferences.autoBackupFileName}</span>
                          {preferences.lastAutoBackupAt && (
                            <span className="text-slate-400">
                              {' '}· Zuletzt: {new Date(preferences.lastAutoBackupAt).toLocaleString('de-DE')}
                            </span>
                          )}
                        </div>
                      )}
                      {autoBackupStatus && (
                        <p className="text-[11px] text-sky-600 dark:text-sky-300">{autoBackupStatus}</p>
                      )}
                    </>
                  ) : (
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      Dein Browser unterstützt die File System Access API aktuell nicht (typisch für Firefox/Safari). Nutze stattdessen oben <strong>„.aether sichern“</strong> — die Verschlüsselung ist identisch.
                    </p>
                  )}
                </div>

                {/* Real Backup-Probe */}
                <div
                  data-testid="backup-probe-panel"
                  className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/50 dark:bg-white/[0.02] p-4 space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="h-4 w-4 text-emerald-500" />
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                      Backup-Probe (Echte Prüfung)
                    </h3>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    Entschlüsselt eine <code className="font-mono">.aether</code>-Datei lokal per AES-256-GCM und prüft ihre Integrität — ohne deinen aktiven Tresor zu verändern.
                  </p>
                  <input
                    type="password"
                    value={probePass}
                    onChange={(e) => setProbePass(e.target.value)}
                    placeholder="Passwort der Backup-Datei für Probe…"
                    aria-label="Passwort für Backup-Probe"
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 px-3 py-1.5"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500">
                      <FileCheck2 className="h-3.5 w-3.5" />
                      {probeBusy ? 'Prüfe…' : '.aether prüfen'}
                      <input
                        type="file"
                        accept=".aether,.json"
                        onChange={handleProbeFile}
                        disabled={probeBusy}
                        className="sr-only"
                      />
                    </label>
                    {autoBackupHandle && (
                      <button
                        type="button"
                        disabled={probeBusy}
                        onClick={() => void handleProbeConnectedAutoBackup()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 px-3 py-1.5 font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50"
                      >
                        Auto-Backup prüfen
                      </button>
                    )}
                  </div>

                  {probeResult && (
                    <div
                      className={`rounded-xl border p-2.5 text-[11px] ${
                        probeResult.ok
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                          : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                      }`}
                    >
                      {probeResult.ok ? (
                        <div className="space-y-0.5">
                          <div className="font-semibold">
                            ✓ Backup gültig &amp; vollständig entschlüsselbar
                          </div>
                          <div className="tabular-nums opacity-90">
                            {probeResult.activeNotesCount} aktive Notizen ({probeResult.notesCount} gesamt) ·{' '}
                            {probeResult.foldersCount} Ordner · {probeResult.attachmentsCount} Anhänge · PBKDF2{' '}
                            {Math.round((probeResult.kdfIterations ?? 0) / 1000)}k
                          </div>
                        </div>
                      ) : (
                        <div>{probeResult.error}</div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Demo Reset & Clear Vault (with explicit typed confirmation + backup offer, P1-7) */}
              <div className="space-y-3 border-t border-slate-200/70 dark:border-white/10 pt-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    Tresor-Verwaltung (wirkt nur lokal auf dieses Gerät)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDangerAction('reset');
                        setDangerConfirmText('');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Demo-Tresor zurücksetzen
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDangerAction('clear');
                        setDangerConfirmText('');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Alle Daten löschen
                    </button>
                  </div>
                </div>

                {pendingDangerAction && (
                  <div className="rounded-2xl border border-rose-500/35 bg-rose-500/[0.08] p-3.5 space-y-2.5">
                    <div className="font-semibold text-rose-700 dark:text-rose-200">
                      {pendingDangerAction === 'clear'
                        ? 'Alle lokalen Notizen, Ordner und Schlüssel unwiderruflich löschen?'
                        : 'Aktuellen Tresor durch Beispiel-Notizen ersetzen?'}
                    </div>
                    <p className="text-[11px] leading-relaxed text-rose-700/90 dark:text-rose-200/90">
                      Dieser Schritt kann lokal nicht rückgängig gemacht werden. Erstelle bei Bedarf zuerst eine Sicherung deiner Notizen und tippe anschließend <strong>LÖSCHEN</strong> zur Bestätigung ein.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleMarkdownExport}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-zinc-900/70 px-3 py-1.5 font-medium text-slate-800 dark:text-slate-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Vorher Backup (.md) sichern
                      </button>
                      <input
                        type="text"
                        value={dangerConfirmText}
                        onChange={(e) => setDangerConfirmText(e.target.value)}
                        placeholder="LÖSCHEN eintippen…"
                        aria-label="Bestätigungstext LÖSCHEN"
                        className="w-40 rounded-xl border border-rose-500/35 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        disabled={dangerConfirmText.trim().toUpperCase() !== 'LÖSCHEN'}
                        onClick={() => {
                          const clearOnly = pendingDangerAction === 'clear';
                          setPendingDangerAction(null);
                          setDangerConfirmText('');
                          void resetDemoVault(clearOnly);
                        }}
                        className="rounded-xl bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500 disabled:opacity-40"
                      >
                        Endgültig ausführen
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingDangerAction(null);
                          setDangerConfirmText('');
                        }}
                        className="rounded-xl border border-slate-300 dark:border-white/15 px-2.5 py-1.5 text-slate-600 dark:text-slate-300"
                      >
                        Abbrechen
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </GlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
