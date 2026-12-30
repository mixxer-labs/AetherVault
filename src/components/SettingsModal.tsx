import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Copy,
  Database,
  Download,
  Globe,
  KeyRound,
  Lock,
  Monitor,
  Moon,
  PenLine,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import type {
  AccentTheme,
  EditorFontSize,
  EditorWidth,
  SupportedLocale,
  ThemePreference,
  ViewMode,
} from '../types';
import { SUPPORTED_LOCALES } from '../i18n';
import { useVault, type SettingsTab } from '../context/VaultContext';
import { LEGACY_PBKDF2_ITERATIONS_V1, PBKDF2_ITERATIONS } from '../services/cryptoVault';
import { platformAdapter, type StorageStats } from '../services/platformAdapter';
import type { NoteSortMode } from '../utils/noteStats';
import {
  MIN_EXPORT_PASSPHRASE_LENGTH,
  MIN_VAULT_PASSPHRASE_LENGTH,
} from '../utils/passphraseStrength';
import { useModalFocusTrap } from '../utils/useModalFocusTrap';
import { SPRING_BOUNCY, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';
import { AetherLogo } from './AetherLogo';
import { PassphraseStrengthMeter } from './PassphraseStrengthMeter';

const ACCENT_OPTIONS: { id: AccentTheme; label: string; swatch: string }[] = [
  { id: 'blue', label: 'Aether Blau', swatch: '#2563EB' },
  { id: 'graphite', label: 'Graphit', swatch: '#3F3F46' },
  { id: 'emerald', label: 'Smaragd', swatch: '#047857' },
  { id: 'amber', label: 'Bernstein', swatch: '#B45309' },
];

const SHORTCUTS = [
  { keys: '⌘ K', label: 'Befehls- & Suchpalette' },
  { keys: '⌘ ,', label: 'Einstellungen öffnen' },
  { keys: '⌘ N', label: 'Neue Notiz erstellen' },
  { keys: '⌘ S', label: 'Manueller Snapshot' },
  { keys: '⌘ L', label: 'Tresor sofort sperren' },
  { keys: '⌘ .', label: 'Fokus-Modus umschalten' },
  { keys: 'Alt 1–6', label: 'Ansichten wechseln' },
];

function triggerDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-[var(--aether-accent)]' : 'bg-zinc-300 dark:bg-zinc-700'
      }`}
    >
      <span
        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-5.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100">{title}</div>
        {description && (
          <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{description}</div>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsModal() {
  const {
    settingsModalOpen,
    setSettingsModalOpen,
    settingsTab,
    setSettingsTab,
    themePreference,
    setThemePreference,
    locale,
    setLanguage,
    t,
    preferences,
    updatePreferences,
    noteSortMode,
    setNoteSortMode,
    security,
    enablePassphraseEncryption,
    updateAutoLockMinutes,
    lockVault,
    verifyRecoveryPhrase,
    getStorageStats,
    syncState,
    setDeviceName,
    toggleBroadcastMesh,
    setP2pModalOpen,
    setSecurityModalOpen,
    notes,
    trashCount,
    emptyTrash,
    exportMarkdownArchive,
    importMarkdownArchive,
    exportEncryptedAetherFile,
    importEncryptedAetherFile,
    resetDemoVault,
    pushToast,
  } = useVault();

  const settingsTabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'general', label: t('settings.tabGeneral'), icon: <SlidersHorizontal className="h-4 w-4" /> },
    { id: 'editor', label: t('settings.tabEditor'), icon: <PenLine className="h-4 w-4" /> },
    { id: 'security', label: t('settings.tabSecurity'), icon: <ShieldCheck className="h-4 w-4" /> },
    { id: 'sync', label: t('settings.tabSync'), icon: <Wifi className="h-4 w-4" /> },
    { id: 'data', label: t('settings.tabData'), icon: <Database className="h-4 w-4" /> },
  ];

  // Security local state
  const [passphrase, setPassphrase] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [secBusy, setSecBusy] = useState(false);
  const [secError, setSecError] = useState('');
  const [oneTimeRecovery, setOneTimeRecovery] = useState<string[] | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [recoveryVerifyInput, setRecoveryVerifyInput] = useState('');
  const [recoveryVerifyStatus, setRecoveryVerifyStatus] = useState<'idle' | 'ok' | 'fail'>('idle');

  // Sync local state
  const [deviceNameDraft, setDeviceNameDraft] = useState(syncState.deviceName);

  // Data local state
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [aetherPass, setAetherPass] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    setDeviceNameDraft(syncState.deviceName);
  }, [syncState.deviceName]);

  useEffect(() => {
    if (settingsModalOpen && settingsTab === 'data') {
      getStorageStats()
        .then(setStorageStats)
        .catch(() => setStorageStats(null));
    }
  }, [settingsModalOpen, settingsTab, getStorageStats, notes.length]);

  const vaultMetrics = useMemo(() => {
    const activeNotes = notes.filter((n) => !n.deleted);
    const totalBlocks = activeNotes.reduce((sum, n) => sum + n.blocks.length, 0);
    const totalSnapshots = activeNotes.reduce((sum, n) => sum + n.versions.length, 0);
    return {
      activeNotes: activeNotes.length,
      totalBlocks,
      totalSnapshots,
    };
  }, [notes]);

  const [pendingDangerAction, setPendingDangerAction] = useState<null | 'reset' | 'clear'>(null);
  const [dangerConfirmText, setDangerConfirmText] = useState('');
  const [persistingBusy, setPersistingBusy] = useState(false);

  const effectiveKdf =
    security.kdfIterations ??
    (security.encryptionEnabled && security.keyFormatVersion !== 2
      ? LEGACY_PBKDF2_ITERATIONS_V1
      : PBKDF2_ITERATIONS);
  const kdfShortLabel = `PBKDF2 · ${Math.round(effectiveKdf / 1000)}k`;

  const handleRequestPersistence = async () => {
    setPersistingBusy(true);
    try {
      const granted = await platformAdapter.storage.requestPersistentStorage?.();
      const updated = await getStorageStats();
      setStorageStats(updated);
      if (granted === true) {
        pushToast(
          'Dauerhafter Speicher aktiv',
          'Der Browser schützt deinen lokalen Tresor nun bevorzugt vor automatischer Bereinigung.',
          'success'
        );
      } else if (granted === false) {
        pushToast(
          'Browser-Entscheidung ausstehend',
          'Manche Browser gewähren dauerhaften Speicher erst nach PWA-Installation oder Lesezeichen. Regelmäßige Backups bleiben wichtig.',
          'info'
        );
      }
    } finally {
      setPersistingBusy(false);
    }
  };

  const handleEnableEncryption = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecError('');
    if (passphrase.length < MIN_VAULT_PASSPHRASE_LENGTH) {
      setSecError(`Bitte mindestens ${MIN_VAULT_PASSPHRASE_LENGTH} Zeichen für die Master-Passphrase wählen.`);
      return;
    }
    if (passphrase !== confirmPass) {
      setSecError('Passphrasen stimmen nicht überein.');
      return;
    }
    setSecBusy(true);
    try {
      const words = await enablePassphraseEncryption(passphrase, security.autoLockMinutes);
      setOneTimeRecovery(words);
      setPassphrase('');
      setConfirmPass('');
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Verschlüsselung konnte nicht aktiviert werden.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleVerifyRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await verifyRecoveryPhrase(recoveryVerifyInput);
    setRecoveryVerifyStatus(ok ? 'ok' : 'fail');
  };

  const handleMarkdownExport = () => {
    const md = exportMarkdownArchive();
    triggerDownload(
      `aether-vault-${new Date().toISOString().slice(0, 10)}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
    pushToast('Markdown exportiert', 'Obsidian-kompatibel inkl. YAML-Frontmatter.', 'success');
  };

  const handleMarkdownImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    importMarkdownArchive(text);
    e.target.value = '';
  };

  const handleAetherExport = async () => {
    if (aetherPass.length < MIN_EXPORT_PASSPHRASE_LENGTH) {
      pushToast(
        'Starkes Backup-Passwort nötig',
        `Mindestens ${MIN_EXPORT_PASSPHRASE_LENGTH} Zeichen für das verschlüsselte Backup.`,
        'warning'
      );
      return;
    }
    const encryptedJson = await exportEncryptedAetherFile(aetherPass);
    triggerDownload(
      `aether-vault-${new Date().toISOString().slice(0, 10)}.aether`,
      encryptedJson,
      'application/json'
    );
    pushToast('.aether-Backup gesichert', 'AES-256-GCM verschlüsselt.', 'success');
  };

  const handleAetherImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!aetherPass) {
      pushToast('Passwort fehlt', 'Gib zuerst das Entschlüsselungs-Passwort ein.', 'warning');
      e.target.value = '';
      return;
    }
    const text = await file.text();
    const res = await importEncryptedAetherFile(text, aetherPass);
    if (!res.ok) {
      pushToast('Import fehlgeschlagen', res.error, 'warning');
    }
    e.target.value = '';
  };

  const dialogRef = useModalFocusTrap(settingsModalOpen, () => setSettingsModalOpen(false));

  return (
    <AnimatePresence>
      {settingsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-3 sm:p-5"
          onClick={() => setSettingsModalOpen(false)}
        >
          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SPRING_BOUNCY}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={t('settings.title')}
            tabIndex={-1}
            className="w-full max-w-4xl max-h-[88vh] flex flex-col focus:outline-none"
          >
            <GlassSurface
              strong
              className="flex flex-col md:flex-row h-[min(86vh,680px)] rounded-3xl overflow-hidden shadow-2xl"
            >
              {/* Left Category Rail (Desktop) */}
              <aside className="hidden md:flex w-56 shrink-0 flex-col justify-between border-r border-[var(--aether-border)] bg-[var(--aether-sidebar)]/80 p-4">
                <div className="space-y-5">
                  <div className="flex items-center gap-2.5 px-2">
                    <AetherLogo size={24} />
                    <div>
                      <div className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                        {t('settings.title')}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {t('settings.versionOffline')}
                      </div>
                    </div>
                  </div>

                  <nav aria-label={t('settings.title')} className="space-y-1">
                    {settingsTabs.map((tab) => {
                      const active = settingsTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSettingsTab(tab.id)}
                          aria-current={active ? 'page' : undefined}
                          className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors ${
                            active
                              ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.05] hover:text-zinc-900 dark:hover:text-zinc-100'
                          }`}
                        >
                          {tab.icon}
                          <span className="truncate">{tab.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>

                <div className="rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/70 px-3 py-2.5 text-[11px] text-zinc-500 dark:text-zinc-400 space-y-0.5">
                  <div className="font-medium text-zinc-800 dark:text-zinc-200">
                    {t('app.privacyFooterTitle')}
                  </div>
                  <div>{t('app.privacyFooterSub')}</div>
                </div>
              </aside>

              {/* Right Content Area */}
              <div className="flex min-w-0 flex-1 flex-col h-full">
                {/* Header + Mobile Horizontal Tabs */}
                <div className="shrink-0 border-b border-[var(--aether-border)] px-5 py-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AetherLogo size={22} className="md:hidden shrink-0" />
                      <h2 className="truncate text-base font-semibold text-zinc-900 dark:text-zinc-50">
                        {settingsTabs.find((tab) => tab.id === settingsTab)?.label ?? t('settings.title')}
                      </h2>
                    </div>
                    <button
                      type="button"
                      aria-label={t('common.close')}
                      onClick={() => setSettingsModalOpen(false)}
                      className="rounded-xl p-1.5 text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10 hover:text-zinc-700 dark:hover:text-zinc-100 transition-colors"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Mobile Category Bar */}
                  <div
                    role="tablist"
                    aria-label={t('settings.title')}
                    className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-0.5"
                  >
                    {settingsTabs.map((tab) => {
                      const active = settingsTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSettingsTab(tab.id)}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)]'
                              : 'border border-[var(--aether-border)] bg-[var(--aether-surface)] text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {tab.icon}
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Scrollable Tab Panel */}
                <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
                  {/* 1. ALLGEMEIN & DARSTELLUNG */}
                  {settingsTab === 'general' && (
                    <>
                      <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 px-4 py-2 divide-y divide-[var(--aether-hairline)]">
                        <SettingRow
                          title={t('settings.language')}
                          description={t('settings.languageDesc')}
                        >
                          <div className="inline-flex items-center gap-2">
                            <Globe className="h-3.5 w-3.5 text-zinc-400" />
                            <select
                              aria-label={t('settings.language')}
                              value={locale}
                              onChange={(e) => setLanguage(e.target.value as SupportedLocale)}
                              className="rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                            >
                              {SUPPORTED_LOCALES.map((loc) => (
                                <option key={loc.code} value={loc.code}>
                                  {loc.nativeName}
                                </option>
                              ))}
                            </select>
                          </div>
                        </SettingRow>

                        <SettingRow
                          title={t('settings.appearance')}
                          description={t('settings.appearanceDesc')}
                        >
                          <div className="inline-flex rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] p-0.5 text-xs">
                            {(
                              [
                                {
                                  id: 'system' as ThemePreference,
                                  label: t('nav.themeSystem'),
                                  icon: <Monitor className="h-3.5 w-3.5" />,
                                },
                                {
                                  id: 'light' as ThemePreference,
                                  label: t('nav.themeLightShort'),
                                  icon: <Sun className="h-3.5 w-3.5" />,
                                },
                                {
                                  id: 'dark' as ThemePreference,
                                  label: t('nav.themeDarkShort'),
                                  icon: <Moon className="h-3.5 w-3.5" />,
                                },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setThemePreference(opt.id)}
                                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors ${
                                  themePreference === opt.id
                                    ? 'bg-[var(--aether-surface)] text-zinc-900 dark:text-zinc-100 shadow-xs'
                                    : 'text-zinc-500'
                                }`}
                              >
                                {opt.icon}
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </SettingRow>

                        <SettingRow
                          title={t('settings.accent')}
                          description={t('settings.accentDesc')}
                        >
                          <div className="flex items-center gap-2">
                            {ACCENT_OPTIONS.map((opt) => {
                              const active = preferences.accent === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  aria-label={`${t('settings.accent')} ${opt.label}`}
                                  title={opt.label}
                                  onClick={() => updatePreferences({ accent: opt.id })}
                                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all ${
                                    active
                                      ? 'border-[var(--aether-accent)] bg-[var(--aether-accent-soft)] text-zinc-900 dark:text-zinc-100'
                                      : 'border-[var(--aether-border)] text-zinc-600 dark:text-zinc-400 hover:border-zinc-400/50'
                                  }`}
                                >
                                  <span
                                    className="h-3 w-3 rounded-full shrink-0"
                                    style={{ backgroundColor: opt.swatch }}
                                  />
                                  <span className="hidden sm:inline">{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </SettingRow>

                        <SettingRow
                          title={t('settings.defaultView')}
                          description={t('settings.defaultViewDesc')}
                        >
                          <select
                            aria-label={t('settings.defaultView')}
                            value={preferences.defaultView}
                            onChange={(e) =>
                              updatePreferences({ defaultView: e.target.value as ViewMode })
                            }
                            className="rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                          >
                            <option value="documents">{t('nav.notes')}</option>
                            <option value="cards">{t('nav.cards')}</option>
                            <option value="daily">{t('nav.today')}</option>
                            <option value="database">{t('nav.database')}</option>
                            <option value="graph">{t('nav.graph')}</option>
                            <option value="canvas">{t('nav.canvas')}</option>
                          </select>
                        </SettingRow>

                        <SettingRow
                          title={t('settings.reducedMotion')}
                          description={t('settings.reducedMotionDesc')}
                        >
                          <ToggleSwitch
                            checked={preferences.reducedMotion}
                            onChange={(v) => updatePreferences({ reducedMotion: v })}
                            label={t('settings.reducedMotion')}
                          />
                        </SettingRow>
                      </div>

                      {/* Keyboard Shortcuts Reference */}
                      <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-4 space-y-2.5">
                        <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          {t('settings.shortcuts')}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {SHORTCUTS.map((sc) => (
                            <div
                              key={sc.keys}
                              className="flex items-center justify-between rounded-xl bg-[var(--aether-bg)]/80 px-3 py-2"
                            >
                              <span className="text-zinc-600 dark:text-zinc-300">{sc.label}</span>
                              <kbd className="rounded-md border border-[var(--aether-border)] bg-[var(--aether-surface)] px-1.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200">
                                {sc.keys}
                              </kbd>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* 2. EDITOR & SCHREIBEN */}
                  {settingsTab === 'editor' && (
                    <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 px-4 py-2 divide-y divide-[var(--aether-hairline)]">
                      <SettingRow
                        title="Schriftgröße im Editor"
                        description="Wirkt sich direkt auf alle Text- und Listenblöcke aus."
                      >
                        <div className="inline-flex rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] p-0.5 text-xs">
                          {(
                            [
                              { id: 'compact', label: 'Kompakt' },
                              { id: 'normal', label: 'Standard' },
                              { id: 'large', label: 'Groß' },
                            ] as { id: EditorFontSize; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updatePreferences({ editorFontSize: opt.id })}
                              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                                preferences.editorFontSize === opt.id
                                  ? 'bg-[var(--aether-surface)] text-zinc-900 dark:text-zinc-50 shadow-xs'
                                  : 'text-zinc-500'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </SettingRow>

                      <SettingRow
                        title="Lesebreite"
                        description="Kompakte Buch-Spalte oder maximale Breite für Tabellen & 2-Spalten-Blöcke."
                      >
                        <div className="inline-flex rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] p-0.5 text-xs">
                          {(
                            [
                              { id: 'focused', label: 'Fokussiert' },
                              { id: 'wide', label: 'Breit' },
                            ] as { id: EditorWidth; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updatePreferences({ editorWidth: opt.id })}
                              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                                preferences.editorWidth === opt.id
                                  ? 'bg-[var(--aether-surface)] text-zinc-900 dark:text-zinc-50 shadow-xs'
                                  : 'text-zinc-500'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </SettingRow>

                      <SettingRow
                        title="Rechtschreibprüfung"
                        description="Browser-integrierte lokale Rechtschreibprüfung beim Schreiben."
                      >
                        <ToggleSwitch
                          checked={preferences.spellCheck}
                          onChange={(v) => updatePreferences({ spellCheck: v })}
                          label="Rechtschreibprüfung umschalten"
                        />
                      </SettingRow>

                      <SettingRow
                        title="Wortanzahl & Lesezeit anzeigen"
                        description="Dezente Schreib-Statistik im Editor-Kopf ein- oder ausblenden."
                      >
                        <ToggleSwitch
                          checked={preferences.showWordCount}
                          onChange={(v) => updatePreferences({ showWordCount: v })}
                          label="Wortanzahl und Lesezeit umschalten"
                        />
                      </SettingRow>

                      <SettingRow
                        title="Auto-Snapshot-Intervall (Zeitmaschine)"
                        description="Mindestabstand zwischen automatischen lokalen Versionen."
                      >
                        <select
                          aria-label="Auto-Snapshot-Intervall"
                          value={preferences.autoSnapshotMinutes}
                          onChange={(e) =>
                            updatePreferences({ autoSnapshotMinutes: Number(e.target.value) })
                          }
                          className="rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                        >
                          <option value={1}>Alle 1 Min.</option>
                          <option value={2}>Alle 2 Min.</option>
                          <option value={5}>Alle 5 Min.</option>
                          <option value={10}>Alle 10 Min.</option>
                        </select>
                      </SettingRow>

                      <SettingRow
                        title="Standard-Sortierung der Notizliste"
                        description="Reihenfolge von Notizen (angepinnte Einträge bleiben stets oben)."
                      >
                        <select
                          aria-label="Standard-Sortierung"
                          value={noteSortMode}
                          onChange={(e) => setNoteSortMode(e.target.value as NoteSortMode)}
                          className="rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                        >
                          <option value="updated">Zuletzt bearbeitet</option>
                          <option value="created">Erstellungsdatum</option>
                          <option value="title">Titel (A–Z)</option>
                        </select>
                      </SettingRow>
                    </div>
                  )}

                  {/* 3. SICHERHEIT & TRESOR */}
                  {settingsTab === 'security' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-3">
                          <div className="text-zinc-500">Verschlüsselung</div>
                          <div className="mt-1 font-semibold text-zinc-900 dark:text-zinc-50">
                            {security.encryptionEnabled ? 'AES-256-GCM Aktiv' : 'Bereit'}
                          </div>
                        </div>
                        <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-3">
                          <div className="text-zinc-500">KDF-Schutz</div>
                          <div className="mt-1 font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
                            {kdfShortLabel}
                          </div>
                        </div>
                        <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-3">
                          <div className="text-zinc-500">Netzwerk-Schutz</div>
                          <div className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400">
                            Lokal · CSP aktiv
                          </div>
                        </div>
                        <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-3">
                          <div className="text-zinc-500">Recovery-Schutz</div>
                          <div className="mt-1 font-semibold text-zinc-900 dark:text-zinc-50">
                            {security.wrappedByRecovery
                              ? 'Key-Wrapping v2'
                              : security.recoveryHashHex
                                ? 'Format v1'
                                : 'Nicht aktiv'}
                          </div>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-4 space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <KeyRound className="h-4 w-4 text-[var(--aether-accent)]" />
                            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                              Master-Passphrase &amp; Auto-Lock
                            </h3>
                          </div>
                          {security.encryptionEnabled && (
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              transition={SPRING_SNAPPY}
                              type="button"
                              onClick={() => {
                                setSettingsModalOpen(false);
                                lockVault();
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-3 py-1.5 text-xs font-medium text-[var(--aether-accent-contrast)]"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              Jetzt sperren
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
                                  if (secError) setSecError('');
                                }}
                                placeholder={`Passphrase (min. ${MIN_VAULT_PASSPHRASE_LENGTH} Zeichen)`}
                                aria-label="Neue Master-Passphrase"
                                className="rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-2 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                              />
                              <input
                                type="password"
                                value={confirmPass}
                                onChange={(e) => {
                                  setConfirmPass(e.target.value);
                                  if (secError) setSecError('');
                                }}
                                placeholder="Passphrase bestätigen"
                                aria-label="Master-Passphrase bestätigen"
                                className="rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-2 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                              />
                              <button
                                type="submit"
                                disabled={secBusy}
                                className="rounded-xl bg-[var(--aether-accent)] px-4 py-2 font-medium text-[var(--aether-accent-contrast)] hover:opacity-90 disabled:opacity-50 transition-opacity"
                              >
                                {secBusy ? 'Leite Schlüssel ab…' : 'Tresor verschlüsseln'}
                              </button>
                            </div>
                            <PassphraseStrengthMeter passphrase={passphrase} />
                            {secError && <p className="text-rose-500">{secError}</p>}
                          </form>
                        ) : (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                Aktiv · Verzögerung nach 5 Fehlversuchen im Browser.
                              </span>
                              <label className="inline-flex items-center gap-2 text-zinc-600 dark:text-zinc-300">
                                Auto-Lock:
                                <select
                                  value={security.autoLockMinutes}
                                  onChange={(e) => updateAutoLockMinutes(Number(e.target.value))}
                                  className="rounded-lg border border-[var(--aether-border)] bg-[var(--aether-bg)] px-2.5 py-1"
                                >
                                  <option value={5}>Nach 5 Min.</option>
                                  <option value={15}>Nach 15 Min.</option>
                                  <option value={30}>Nach 30 Min.</option>
                                  <option value={0}>Deaktiviert</option>
                                </select>
                              </label>
                            </div>
                            <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                              Sicherheitshinweis: Die Wartezeit nach Fehlversuchen schützt nur in dieser Browser-Oberfläche – nicht gegen Offline-Angriffe auf eine kopierte Datenbank. Den echten Schutz liefern PBKDF2-SHA256 ({effectiveKdf.toLocaleString('de-DE')} Iterationen) und eine starke Passphrase mit mindestens 12 Zeichen.
                            </p>

                            {security.recoveryHashHex && (
                              <form onSubmit={handleVerifyRecovery} className="pt-2 border-t border-[var(--aether-hairline)] space-y-2 text-xs">
                                <div className="font-medium text-zinc-700 dark:text-zinc-300">
                                  Recovery-Backup prüfen (lokaler SHA-256-Abgleich)
                                </div>
                                <div className="flex gap-2">
                                  <input
                                    type="text"
                                    value={recoveryVerifyInput}
                                    onChange={(e) => {
                                      setRecoveryVerifyInput(e.target.value);
                                      setRecoveryVerifyStatus('idle');
                                    }}
                                    placeholder="Deine 12 Wörter mit Leerzeichen eingeben…"
                                    className="flex-1 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-1.5 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                                  />
                                  <button
                                    type="submit"
                                    className="rounded-xl border border-[var(--aether-border)] px-3 py-1.5 font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/50 dark:hover:bg-white/10"
                                  >
                                    Prüfen
                                  </button>
                                </div>
                                {recoveryVerifyStatus === 'ok' && (
                                  <p className="text-emerald-600 dark:text-emerald-400">
                                    Prüfung erfolgreich: Deine 12 Wörter stimmen mit dem Tresor-Hash überein.
                                  </p>
                                )}
                                {recoveryVerifyStatus === 'fail' && (
                                  <p className="text-rose-500">
                                    Keine Übereinstimmung. Bitte Schreibweise und Reihenfolge der 12 Wörter prüfen.
                                  </p>
                                )}
                              </form>
                            )}
                          </div>
                        )}

                        {oneTimeRecovery && (
                          <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 text-xs space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-amber-700 dark:text-amber-300">
                                12-Wörter-Recovery-Phrase (wird nur einmal angezeigt)
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(oneTimeRecovery.join(' ')).catch(() => {});
                                  setCopiedRecovery(true);
                                  setTimeout(() => setCopiedRecovery(false), 2000);
                                }}
                                className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 hover:underline"
                              >
                                {copiedRecovery ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                                {copiedRecovery ? 'Kopiert' : 'Kopieren'}
                              </button>
                            </div>
                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 font-mono text-[11px]">
                              {oneTimeRecovery.map((w, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-lg bg-white/75 dark:bg-zinc-950/60 px-2 py-1 text-zinc-800 dark:text-zinc-100 tabular-nums"
                                >
                                  <span className="mr-1.5 text-zinc-400">{idx + 1}.</span>
                                  {w}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSettingsModalOpen(false);
                          setSecurityModalOpen(true);
                        }}
                        className="text-xs font-medium text-[var(--aether-accent)] hover:underline"
                      >
                        Erweitertes Privatsphäre- &amp; Kryptografie-Zentrum öffnen →
                      </button>
                    </div>
                  )}

                  {/* 4. SYNCHRONISATION */}
                  {settingsTab === 'sync' && (
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 px-4 py-2 divide-y divide-[var(--aether-hairline)]">
                        <SettingRow
                          title="Gerätename"
                          description="Wird beim P2P-Koppeln und im Konflikt-Schutz angezeigt."
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={deviceNameDraft}
                              onChange={(e) => setDeviceNameDraft(e.target.value)}
                              onBlur={() => setDeviceName(deviceNameDraft)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') setDeviceName(deviceNameDraft);
                              }}
                              aria-label="Gerätename"
                              className="w-44 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setDeviceName(deviceNameDraft);
                                pushToast('Gerätename gespeichert', deviceNameDraft.trim() || 'Dieses Gerät', 'success');
                              }}
                              className="rounded-xl bg-[var(--aether-accent)] px-3 py-1.5 text-xs font-medium text-[var(--aether-accent-contrast)]"
                            >
                              Sichern
                            </button>
                          </div>
                        </SettingRow>

                        <SettingRow
                          title="Lokales Tab-Mesh (BroadcastChannel)"
                          description={`Echtzeit-Abgleich zwischen offenen Browser-Tabs (${syncState.connectedPeers.length} verbunden).`}
                        >
                          <ToggleSwitch
                            checked={syncState.meshEnabled}
                            onChange={(v) => toggleBroadcastMesh(v)}
                            label="Lokales Tab-Mesh umschalten"
                          />
                        </SettingRow>
                      </div>

                      <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-4 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                            Geräte-Sicherheitsnummer (Signal-Standard)
                          </span>
                          <span className="text-base tracking-widest">
                            {syncState.emojiFingerprint.join(' ')}
                          </span>
                        </div>
                        <div className="rounded-xl bg-zinc-900 px-3.5 py-2 font-mono text-xs tracking-wider text-zinc-100 tabular-nums">
                          {syncState.safetyNumber}
                        </div>
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSettingsModalOpen(false);
                              setP2pModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-3.5 py-2 text-xs font-medium text-[var(--aether-accent-contrast)] hover:opacity-90"
                          >
                            <Wifi className="h-3.5 w-3.5" />
                            P2P-Geräte-Sync öffnen (QR &amp; Direktverbindung)
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 5. DATEN & SICHERUNG */}
                  {settingsTab === 'data' && (
                    <div className="space-y-4">
                      {/* Live Storage Breakdown */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-3">
                          <div className="text-zinc-500">Speicher-Backend</div>
                          <div className="mt-1 font-semibold text-zinc-900 dark:text-zinc-50">
                            {storageStats?.backend ?? 'IndexedDB'}
                          </div>
                        </div>
                        <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-3">
                          <div className="text-zinc-500">Notizen / Blöcke</div>
                          <div className="mt-1 font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
                            {vaultMetrics.activeNotes} / {vaultMetrics.totalBlocks}
                          </div>
                        </div>
                        <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-3">
                          <div className="text-zinc-500">Snapshots</div>
                          <div className="mt-1 font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
                            {vaultMetrics.totalSnapshots}
                          </div>
                        </div>
                        <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-3">
                          <div className="text-zinc-500">Lokale Größe</div>
                          <div className="mt-1 font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
                            {storageStats
                              ? `${Math.max(1, Math.round(storageStats.estimatedBytes / 1024))} KB`
                              : '…'}
                          </div>
                        </div>
                      </div>

                      {/* Export / Import Cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-4 space-y-3">
                          <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                            Offenes Markdown (Obsidian-kompatibel)
                          </div>
                          <p className="text-zinc-500">
                            Kein Lock-in: Exportiere alle Notizen inkl. YAML-Frontmatter &amp; [[Wikilinks]].
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={handleMarkdownExport}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-3 py-1.5 font-medium text-white dark:text-zinc-900"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Export (.md)
                            </button>
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--aether-border)] px-3 py-1.5 font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/50 dark:hover:bg-white/10">
                              <Upload className="h-3.5 w-3.5" />
                              Import (.md)
                              <input
                                type="file"
                                accept=".md,.txt"
                                onChange={handleMarkdownImport}
                                className="sr-only"
                              />
                            </label>
                          </div>
                        </div>

                        <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-4 space-y-2.5">
                          <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                            Verschlüsseltes .aether-Backup
                          </div>
                          <input
                            type="password"
                            value={aetherPass}
                            onChange={(e) => setAetherPass(e.target.value)}
                            placeholder="Backup-Passwort eingeben…"
                            aria-label="Passwort für .aether Backup"
                            className="w-full rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-1.5 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={handleAetherExport}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-3 py-1.5 font-medium text-[var(--aether-accent-contrast)]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Sichern
                            </button>
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--aether-border)] px-3 py-1.5 font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/50 dark:hover:bg-white/10">
                              <Upload className="h-3.5 w-3.5" />
                              Zusammenführen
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

                      {/* Google Play Store Privacy & Data Safety Transparency */}
                      <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4 space-y-2 text-xs">
                        <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                          <ShieldCheck className="h-4 w-4 shrink-0" />
                          <span>Datenschutz-Garantie (Datensicherheit)</span>
                        </div>
                        <p className="leading-relaxed text-zinc-600 dark:text-zinc-300">
                          Aether Vault erhebt, teilt oder verkauft keinerlei persönliche Daten. Alle
                          Notizen, Aufgaben, Fokus-Zeiten und Backups verbleiben ausschließlich auf
                          deinem Gerät – ohne Konto, ohne Analyse-Tracker und ohne Werbung.
                        </p>
                      </div>

                      {/* Storage Persistence Status & Backup Advice (P1-6, P1-8) */}
                      <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-4 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                              Speicher-Persistenz (Schutz vor Browser-Bereinigung)
                            </div>
                            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                              {storageStats?.persisted === true
                                ? 'Aktiv: Dieser Browser behandelt den lokalen Tresor als dauerhaften Speicher.'
                                : storageStats?.persisted === false
                                  ? 'Standard-Modus: Bei starkem Speicherplatzmangel kann der Browser Daten räumen. Regelmäßige .aether- oder Markdown-Backups werden empfohlen.'
                                  : 'Persistenz-Status konnte in diesem Browser nicht abgefragt werden. Bitte regelmäßig lokale Backups exportieren.'}
                            </p>
                          </div>
                          {storageStats?.persisted !== true && (
                            <button
                              type="button"
                              disabled={persistingBusy}
                              onClick={() => void handleRequestPersistence()}
                              className="rounded-xl border border-[var(--aether-border)] px-3 py-1.5 font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/50 dark:hover:bg-white/10 disabled:opacity-50"
                            >
                              {persistingBusy ? 'Prüfe…' : 'Speicherschutz anfordern'}
                            </button>
                          )}
                        </div>
                        {storageStats?.isFallback && (
                          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-200">
                            Hinweis: Aktives Speicher-Backend ist <strong>{storageStats.backend}</strong> statt IndexedDB (z. B. privates Fenster). Exportiere wichtige Notizen regelmäßig als Datei.
                          </div>
                        )}
                      </div>

                      {/* Sane Vault Hygiene: Monthly Backup Reminder & 30-Day Trash Retention */}
                      <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 px-4 py-2 divide-y divide-[var(--aether-hairline)]">
                        <SettingRow
                          title={t('settings.backupReminderTitle')}
                          description={t('settings.backupReminderDesc')}
                        >
                          <ToggleSwitch
                            checked={preferences.monthlyBackupReminder}
                            onChange={(v) => updatePreferences({ monthlyBackupReminder: v })}
                            label={t('settings.backupReminderTitle')}
                          />
                        </SettingRow>
                        <SettingRow
                          title={t('settings.trashRetention')}
                          description={t('settings.trashRetentionDesc')}
                        >
                          <span className="rounded-lg bg-zinc-100 dark:bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                            30 Tage
                          </span>
                        </SettingRow>
                      </div>

                      {/* Maintenance & Safe Data Deletion Controls (P1-7) */}
                      <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/80 p-4 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-zinc-500">
                            Lokale Datenverwaltung (wirkt ausschließlich auf dieses Gerät)
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={trashCount === 0}
                              onClick={() => emptyTrash()}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--aether-border)] px-3 py-1.5 font-medium text-zinc-700 dark:text-zinc-200 disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Papierkorb leeren ({trashCount})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmClearAll(false);
                                setPendingDangerAction('reset');
                                setDangerConfirmText('');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--aether-border)] px-3 py-1.5 font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/50 dark:hover:bg-white/10"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Beispiel-Notizen laden
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmClearAll(true);
                                setPendingDangerAction('clear');
                                setDangerConfirmText('');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Alle lokalen Daten löschen
                            </button>
                          </div>
                        </div>

                        {(pendingDangerAction || confirmClearAll) && (
                          <div className="rounded-xl border border-rose-500/35 bg-rose-500/[0.08] p-3.5 space-y-2.5">
                            <div className="font-semibold text-rose-700 dark:text-rose-200">
                              {pendingDangerAction === 'reset'
                                ? 'Aktuellen Tresor durch Beispiel-Notizen überschreiben?'
                                : 'Alle lokalen Notizen, Fokus-Daten und Schlüssel dauerhaft löschen?'}
                            </div>
                            <p className="text-[11px] leading-relaxed text-rose-700/90 dark:text-rose-200/90">
                              Dieser Schritt entfernt alle lokalen Daten unwiderruflich. Lade dir bei Bedarf vorher ein Backup herunter und tippe anschließend <strong>LÖSCHEN</strong> ein.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={handleMarkdownExport}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-1.5 font-medium text-zinc-800 dark:text-zinc-100"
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
                                className="w-40 rounded-xl border border-rose-500/35 bg-[var(--aether-bg)] px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                              />
                              <button
                                type="button"
                                disabled={dangerConfirmText.trim().toUpperCase() !== 'LÖSCHEN'}
                                onClick={() => {
                                  const clearOnly = pendingDangerAction !== 'reset';
                                  setPendingDangerAction(null);
                                  setConfirmClearAll(false);
                                  setDangerConfirmText('');
                                  void resetDemoVault(clearOnly);
                                }}
                                className="rounded-xl bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500 disabled:opacity-40"
                              >
                                Endgültig bestätigen
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingDangerAction(null);
                                  setConfirmClearAll(false);
                                  setDangerConfirmText('');
                                }}
                                className="rounded-xl border border-[var(--aether-border)] px-2.5 py-1.5 font-medium text-zinc-500"
                              >
                                Abbrechen
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </GlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
