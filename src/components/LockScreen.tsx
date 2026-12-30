import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Fingerprint, KeyRound, LifeBuoy, ShieldCheck } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { getIntlLocale } from '../i18n';
import { LEGACY_PBKDF2_ITERATIONS_V1, PBKDF2_ITERATIONS } from '../services/cryptoVault';
import { isWebAuthnAvailable } from '../services/webAuthnPrf';
import { MIN_VAULT_PASSPHRASE_LENGTH } from '../utils/passphraseStrength';
import { SPRING_BOUNCY, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';
import { AetherLogo } from './AetherLogo';
import { PassphraseStrengthMeter } from './PassphraseStrengthMeter';

export function LockScreen() {
  const {
    unlockVault,
    unlockVaultWithPasskey,
    recoverVaultWithPhrase,
    syncState,
    security,
    locale,
    t,
  } = useVault();
  const [mode, setMode] = useState<'passphrase' | 'recovery'>('passphrase');
  const canUsePasskey = Boolean(security.wrappedByPasskey) && isWebAuthnAvailable();
  const [passphrase, setPassphrase] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');
  const [confirmNewPassphrase, setConfirmNewPassphrase] = useState('');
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

  const handlePassphraseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase || lockoutRemainingSec > 0) return;
    setBusy(true);
    setError('');
    const ok = await unlockVault(passphrase);
    setBusy(false);
    if (!ok) {
      setNowMs(Date.now());
      setError(t('lock.wrongPassphrase'));
    } else {
      setPassphrase('');
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutRemainingSec > 0) return;
    setError('');
    const words = recoveryInput.trim().split(/\s+/).filter(Boolean);
    if (words.length !== 12) {
      setError(t('lock.recoveryWordsLabel'));
      return;
    }
    if (newPassphrase.length < MIN_VAULT_PASSPHRASE_LENGTH) {
      setError(t('onboarding.s2.tooShort'));
      return;
    }
    if (newPassphrase !== confirmNewPassphrase) {
      setError(t('onboarding.s2.mismatch'));
      return;
    }

    setBusy(true);
    const res = await recoverVaultWithPhrase(recoveryInput, newPassphrase);
    setBusy(false);
    if (!res.ok) {
      setNowMs(Date.now());
      setError(res.error ?? t('lock.wrongPassphrase'));
    } else {
      setRecoveryInput('');
      setNewPassphrase('');
      setConfirmNewPassphrase('');
    }
  };

  const effectiveIterations =
    security.kdfIterations ??
    (security.keyFormatVersion === 2 ? PBKDF2_ITERATIONS : LEGACY_PBKDF2_ITERATIONS_V1);
  const iterationsLabel = effectiveIterations.toLocaleString(getIntlLocale(locale));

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
              {mode === 'recovery' ? t('lock.recoveryTitle') : t('lock.title')}
            </h1>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {mode === 'recovery'
                ? t('lock.recoverySubtitle')
                : `${t('lock.subtitle')} · PBKDF2 (${iterationsLabel})`}
            </p>
          </div>

          {mode === 'passphrase' ? (
            <form onSubmit={handlePassphraseSubmit} className="space-y-3 text-left">
              <label className="block text-xs text-zinc-500 dark:text-zinc-400">
                {t('lock.passphraseLabel')}
                <div className="relative mt-1.5">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="password"
                    autoFocus
                    disabled={lockoutRemainingSec > 0}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder={t('lock.passphrasePlaceholder')}
                    className="w-full rounded-xl border border-zinc-200 dark:border-white/15 bg-white/80 dark:bg-zinc-900/80 pl-9 pr-3 py-2.5 text-sm text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-[var(--aether-accent)]/40 disabled:opacity-50"
                  />
                </div>
              </label>

              {lockoutRemainingSec > 0 && (
                <p className="text-xs text-amber-600 dark:text-amber-400 tabular-nums">
                  {t('lock.lockoutMessage', { seconds: lockoutRemainingSec })}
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
                  ? t('lock.unlocking')
                  : lockoutRemainingSec > 0
                    ? `${lockoutRemainingSec}s`
                    : t('lock.unlockBtn')}
              </motion.button>

              {canUsePasskey && (
                <button
                  type="button"
                  disabled={busy || lockoutRemainingSec > 0}
                  onClick={async () => {
                    setBusy(true);
                    setError('');
                    const res = await unlockVaultWithPasskey();
                    setBusy(false);
                    if (!res.ok) {
                      setError(res.error ?? t('lock.wrongPassphrase'));
                    }
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 dark:border-white/15 bg-white/70 dark:bg-white/[0.05] py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-50 transition-colors"
                >
                  <Fingerprint className="h-4 w-4 text-[var(--aether-accent)]" />
                  {locale === 'en' ? 'Unlock with Passkey' : 'Mit Passkey entsperren'}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('recovery');
                }}
                className="flex w-full items-center justify-center gap-1.5 pt-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
              >
                <LifeBuoy className="h-3.5 w-3.5" />
                {t('lock.forgotBtn')}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRecoverySubmit} className="space-y-3 text-left">
              {!security.wrappedByRecovery && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                  Dieser Tresor nutzt noch das ältere Format v1 (ohne verpackten Recovery-Schlüssel). Entsperre einmalig mit deiner bisherigen Passphrase, um automatisch auf Format v2 mit echtem Recovery-Schlüssel zu aktualisieren.
                </div>
              )}

              <label className="block text-xs text-zinc-500 dark:text-zinc-400">
                {t('lock.recoveryWordsLabel')}
                <textarea
                  rows={3}
                  disabled={lockoutRemainingSec > 0 || !security.wrappedByRecovery}
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value)}
                  placeholder="word1 word2 word3 …"
                  className="mt-1.5 w-full resize-none rounded-xl border border-zinc-200 dark:border-white/15 bg-white/80 dark:bg-zinc-900/80 px-3 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-[var(--aether-accent)]/40 disabled:opacity-50"
                />
              </label>

              <label className="block text-xs text-zinc-500 dark:text-zinc-400">
                {t('lock.recoveryNewPassLabel')}
                <input
                  type="password"
                  disabled={lockoutRemainingSec > 0 || !security.wrappedByRecovery}
                  value={newPassphrase}
                  onChange={(e) => setNewPassphrase(e.target.value)}
                  placeholder={t('onboarding.s2.passphrasePlaceholder')}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 dark:border-white/15 bg-white/80 dark:bg-zinc-900/80 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-[var(--aether-accent)]/40 disabled:opacity-50"
                />
              </label>
              <PassphraseStrengthMeter passphrase={newPassphrase} />

              <label className="block text-xs text-zinc-500 dark:text-zinc-400">
                {t('lock.recoveryConfirmLabel')}
                <input
                  type="password"
                  disabled={lockoutRemainingSec > 0 || !security.wrappedByRecovery}
                  value={confirmNewPassphrase}
                  onChange={(e) => setConfirmNewPassphrase(e.target.value)}
                  placeholder={t('onboarding.s2.confirmPlaceholder')}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 dark:border-white/15 bg-white/80 dark:bg-zinc-900/80 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-[var(--aether-accent)]/40 disabled:opacity-50"
                />
              </label>

              {lockoutRemainingSec > 0 && (
                <p className="text-xs text-amber-600 dark:text-amber-400 tabular-nums">
                  {t('lock.lockoutMessage', { seconds: lockoutRemainingSec })}
                </p>
              )}
              {error && lockoutRemainingSec === 0 && (
                <p className="text-xs text-rose-500">{error}</p>
              )}

              <motion.button
                whileTap={{ scale: 0.98 }}
                transition={SPRING_SNAPPY}
                type="submit"
                disabled={busy || lockoutRemainingSec > 0 || !security.wrappedByRecovery}
                className="w-full rounded-xl bg-[var(--aether-accent)] py-2.5 text-sm font-medium text-[var(--aether-accent-contrast)] shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {busy ? t('lock.unlocking') : t('lock.recoverySubmit')}
              </motion.button>

              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('passphrase');
                }}
                className="flex w-full items-center justify-center gap-1.5 pt-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t('lock.backToUnlock')}
              </button>
            </form>
          )}

          <div className="flex items-center justify-center gap-2 pt-2 text-[11px] text-zinc-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>{syncState.emojiFingerprint.join(' ')}</span>
          </div>
        </GlassSurface>
      </motion.div>
    </div>
  );
}
