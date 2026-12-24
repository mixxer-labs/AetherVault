import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { SPRING_BOUNCY, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';
import { AetherLogo } from './AetherLogo';

export function LockScreen() {
  const { unlockVault, syncState, security } = useVault();
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lockoutRemainingSec =
    security.lockoutUntil && security.lockoutUntil > nowMs
      ? Math.ceil((security.lockoutUntil - nowMs) / 1000)
      : 0;

  useEffect(() => {
    if (!security.lockoutUntil || security.lockoutUntil <= Date.now()) return;
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, [security.lockoutUntil]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase || lockoutRemainingSec > 0) return;
    setBusy(true);
    setError('');
    const ok = await unlockVault(passphrase);
    setBusy(false);
    if (!ok) {
      setNowMs(Date.now());
      setError('Falsche Master-Passphrase. Lokaler AES-256-GCM-Schlüssel konnte nicht entsperrt werden.');
    } else {
      setPassphrase('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/85 p-4 backdrop-blur-xl">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING_BOUNCY}
        className="w-full max-w-md"
      >
        <GlassSurface strong className="rounded-3xl p-7 text-center space-y-5">
          <div className="mx-auto flex items-center justify-center">
            <AetherLogo size={48} />
          </div>

          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Aether Vault ist gesperrt
            </h1>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              AES-256-GCM · PBKDF2-SHA256 (300.000 Iterationen) · 100 % lokal
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 text-left">
            <label className="block text-xs text-zinc-500 dark:text-zinc-400">
              Master-Passphrase eingeben
              <div className="relative mt-1.5">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="password"
                  autoFocus
                  disabled={lockoutRemainingSec > 0}
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Passphrase…"
                  className="w-full rounded-xl border border-zinc-200 dark:border-white/15 bg-white/80 dark:bg-zinc-900/80 pl-9 pr-3 py-2.5 text-sm text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-[var(--aether-accent)]/40 disabled:opacity-50"
                />
              </div>
            </label>

            {lockoutRemainingSec > 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400 tabular-nums">
                Zu viele Fehlversuche. Bitte warte {lockoutRemainingSec} Sek. vor dem nächsten Versuch.
              </p>
            )}
            {error && lockoutRemainingSec === 0 && (
              <p className="text-xs text-rose-500">{error}</p>
            )}

            <motion.button
              whileTap={{ scale: 0.98 }}
              transition={SPRING_SNAPPY}
              type="submit"
              disabled={busy || lockoutRemainingSec > 0}
              className="w-full rounded-xl bg-[var(--aether-accent)] py-2.5 text-sm font-medium text-[var(--aether-accent-contrast)] shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {busy
                ? 'Entschlüssele Tresor…'
                : lockoutRemainingSec > 0
                  ? `Gesperrt (${lockoutRemainingSec}s)`
                  : 'Tresor entsperren'}
            </motion.button>
          </form>

          <div className="flex items-center justify-center gap-2 pt-2 text-[11px] text-zinc-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>{syncState.emojiFingerprint.join(' ')}</span>
          </div>
        </GlassSurface>
      </motion.div>
    </div>
  );
}
