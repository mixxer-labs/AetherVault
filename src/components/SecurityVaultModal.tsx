import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { platformAdapter } from '../services/platformAdapter';
import { SPRING_BOUNCY, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';

function triggerDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SecurityVaultModal() {
  const {
    securityModalOpen,
    setSecurityModalOpen,
    security,
    notes,
    syncState,
    enablePassphraseEncryption,
    updateAutoLockMinutes,
    lockVault,
    exportMarkdownArchive,
    importMarkdownArchive,
    exportEncryptedAetherFile,
    importEncryptedAetherFile,
    resetDemoVault,
    pushToast,
  } = useVault();

  const [passphrase, setPassphrase] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [autoLock, setAutoLock] = useState(security.autoLockMinutes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recoveryWords, setRecoveryWords] = useState<string[] | null>(null);
  const [exportPass, setExportPass] = useState('');
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  const handleEnableEncryption = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (passphrase.length < 6) {
      setError('Bitte mindestens 6 Zeichen für die Master-Passphrase verwenden.');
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
    } finally {
      setBusy(false);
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
    if (exportPass.length < 4) {
      pushToast('Passwort erforderlich', 'Bitte mindestens 4 Zeichen für die .aether-Datei eingeben.', 'warning');
      return;
    }
    const encryptedJson = await exportEncryptedAetherFile(exportPass);
    triggerDownload(
      `aether-vault-${new Date().toISOString().slice(0, 10)}.aether`,
      encryptedJson,
      'application/json'
    );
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

  return (
    <AnimatePresence>
      {securityModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4"
          onClick={() => setSecurityModalOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={SPRING_BOUNCY}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Privatsphäre- und Kryptografie-Zentrum"
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto"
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
                      Signal- &amp; Firefox-Ethos · 100 % lokal · Adapter: {platformAdapter.platformName}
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
                    {notes.filter((n) => !n.deleted).length} Notizen
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-3">
                  <div className="text-slate-500 dark:text-slate-400">Externe Cloud-Calls</div>
                  <div className="mt-1 font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {security.cloudCallsCount} (Zero-Cloud)
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-3">
                  <div className="text-slate-500 dark:text-slate-400">KDF-Schutz</div>
                  <div className="mt-1 font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    PBKDF2 · 300k
                  </div>
                </div>
              </div>

              {/* Signal-Style Cryptographic Safety Number */}
              <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Kryptografischer Geräte-Fingerabdruck (Signal-Sicherheitsnummer)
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

              {/* Master Passphrase & Lock Settings */}
              <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-4 space-y-3">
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
                  <form onSubmit={handleEnableEncryption} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <input
                      type="password"
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder="Master-Passphrase (min. 6 Zeichen)"
                      aria-label="Master-Passphrase"
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 px-3 py-2 text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="password"
                      value={confirmPass}
                      onChange={(e) => setConfirmPass(e.target.value)}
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
                    {error && <p className="sm:col-span-3 text-rose-500">{error}</p>}
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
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
                )}

                {recoveryWords && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        12-Wörter-Recovery-Phrase (einmalig angezeigt — offline sicher notieren)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(recoveryWords.join(' ')).catch(() => {});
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
                      Aus Sicherheitsgründen speichert Aether Vault nur einen gesalzenen SHA-256-Prüfhash — niemals deine Klartext-Wörter.
                    </p>
                  </div>
                )}

                {!recoveryWords && security.recoveryHashHex && (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                    12-Wörter-Recovery aktiv · Nur gesalzener SHA-256-Prüfhash gespeichert (kein Klartext in IndexedDB).
                  </div>
                )}
              </div>

              {/* Zero Lock-In Export & Import */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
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
                    placeholder="Passwort für Export / Import…"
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

              {/* Demo Reset & Clear Vault */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 dark:border-white/10 pt-4 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Tresor-Verwaltung (wirkt nur lokal auf dieses Gerät)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => resetDemoVault(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Demo-Tresor zurücksetzen
                  </button>
                  <button
                    type="button"
                    onClick={() => resetDemoVault(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Demo-Daten leeren
                  </button>
                </div>
              </div>
            </GlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
