import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { SPRING_BOUNCY, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';

export function LockScreen() {
  const { unlockVault, syncState } = useVault();
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase) return;
    setBusy(true);
    setError('');
    const ok = await unlockVault(passphrase);
    setBusy(false);
    if (!ok) {
      setError('Falsche Master-Passphrase. Lokaler AES-256-GCM-Schlüssel konnte nicht entsperrt werden.');
    } else {
      setPassphrase('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06080E]/90 p-4 backdrop-blur-xl">
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING_BOUNCY}
        className="w-full max-w-md"
      >
        <GlassSurface strong className="rounded-3xl p-7 text-center space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
            <Lock className="h-7 w-7" />
          </div>

          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Aether Vault ist gesperrt
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              AES-256-GCM · PBKDF2-SHA256 (300.000 Iterationen) · 100 % lokal
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 text-left">
            <label className="block text-xs text-slate-500 dark:text-slate-400">
              Master-Passphrase eingeben
              <div className="relative mt-1.5">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  autoFocus
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Passphrase…"
                  className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 pl-9 pr-3 py-2.5 text-sm text-slate-900 dark:text-slate-50 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                />
              </div>
            </label>

            {error && <p className="text-xs text-rose-500">{error}</p>}

            <motion.button
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.97 }}
              transition={SPRING_SNAPPY}
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-sky-600 disabled:opacity-50 transition-colors"
            >
              {busy ? 'Entschlüssele Tresor…' : 'Tresor entsperren'}
            </motion.button>
          </form>

          <div className="flex items-center justify-center gap-2 pt-2 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>{syncState.emojiFingerprint.join(' ')}</span>
          </div>
        </GlassSurface>
      </motion.div>
    </div>
  );
}
