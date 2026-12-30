import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FilePlus2,
  Globe,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { SUPPORTED_LOCALES } from '../i18n';
import {
  evaluatePassphraseStrength,
  MIN_VAULT_PASSPHRASE_LENGTH,
} from '../utils/passphraseStrength';
import { DEFAULT_AUTO_LOCK_MINUTES, pickRecoveryQuizIndices } from '../utils/vaultMaintenance';
import { AetherLogo } from './AetherLogo';
import { GlassSurface } from './GlassSurface';
import { PassphraseStrengthMeter } from './PassphraseStrengthMeter';

type OnboardingStep = 1 | 2 | 3;

export function OnboardingFlow() {
  const {
    locale,
    setLanguage,
    t,
    security,
    enablePassphraseEncryption,
    completeOnboarding,
  } = useVault();

  const [step, setStep] = useState<OnboardingStep>(1);
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Recovery words + mandatory 2-word verification quiz after encryption setup
  const [recoveryWords, setRecoveryWords] = useState<string[] | null>(null);
  const [copiedWords, setCopiedWords] = useState(false);
  const [quizIndices, setQuizIndices] = useState<[number, number]>([2, 8]);
  const [quizAnswerA, setQuizAnswerA] = useState('');
  const [quizAnswerB, setQuizAnswerB] = useState('');
  const [quizError, setQuizError] = useState<string | null>(null);

  const strength = useMemo(() => evaluatePassphraseStrength(passphrase), [passphrase]);

  const handleSetupEncryption = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (passphrase.length < MIN_VAULT_PASSPHRASE_LENGTH) {
      setError(t('onboarding.s2.tooShort'));
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setError(t('onboarding.s2.mismatch'));
      return;
    }
    setBusy(true);
    try {
      const words = await enablePassphraseEncryption(passphrase, DEFAULT_AUTO_LOCK_MINUTES);
      setRecoveryWords(words);
      setQuizIndices(pickRecoveryQuizIndices(words.length));
      setQuizAnswerA('');
      setQuizAnswerB('');
      setQuizError(null);
      setPassphrase('');
      setConfirmPassphrase('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('onboarding.s2.tooShort'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyQuiz = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryWords) return;
    const expectedA = recoveryWords[quizIndices[0]]?.trim().toLowerCase() ?? '';
    const expectedB = recoveryWords[quizIndices[1]]?.trim().toLowerCase() ?? '';
    const actualA = quizAnswerA.trim().toLowerCase();
    const actualB = quizAnswerB.trim().toLowerCase();

    if (actualA !== expectedA || actualB !== expectedB) {
      setQuizError(t('onboarding.s2.quizError'));
      return;
    }
    setQuizError(null);
    setRecoveryWords(null);
    setStep(3);
  };

  return (
    <div
      data-testid="onboarding-flow"
      className="flex min-h-screen items-center justify-center bg-[var(--aether-bg)] px-4 py-8 text-[var(--aether-text)]"
    >
      <div className="w-full max-w-lg">
        <GlassSurface strong className="rounded-3xl p-6 sm:p-8 space-y-6">
          {/* Calm Header & Step Progress */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AetherLogo size={28} />
              <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                {t('app.name')}
              </span>
            </div>
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
              {t('onboarding.stepIndicator', { current: step, total: 3 })}
            </span>
          </div>

          {/* Hairline 3-segment progress bar */}
          <div className="grid grid-cols-3 gap-2" aria-hidden="true">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={`h-1 rounded-full transition-colors ${
                  idx <= step
                    ? 'bg-[var(--aether-accent)]'
                    : 'bg-zinc-200 dark:bg-white/10'
                }`}
              />
            ))}
          </div>

          {/* SCREEN 1: Welcome & Language */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {t('onboarding.s1.title')}
                </h1>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {t('onboarding.s1.subtitle')}
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="onboarding-language-grid"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200"
                  >
                    <Globe className="h-3.5 w-3.5 text-[var(--aether-accent)]" />
                    {t('onboarding.s1.languageLabel')}
                  </label>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t('onboarding.s1.languageHint')}
                  </span>
                </div>

                <div
                  id="onboarding-language-grid"
                  role="radiogroup"
                  aria-label={t('onboarding.s1.languageLabel')}
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                >
                  {SUPPORTED_LOCALES.map((item) => {
                    const selected = locale === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setLanguage(item.code)}
                        className={`flex min-h-[44px] items-center justify-center rounded-xl border px-2 py-2 text-[11.5px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--aether-accent)] ${
                          selected
                            ? 'border-[var(--aether-accent)] bg-[var(--aether-accent-soft)] text-[var(--aether-accent)] font-semibold'
                            : 'border-[var(--aether-border)] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <span className="whitespace-nowrap">{item.nativeName}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="border-t border-[var(--aether-border)] pt-4 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {t('onboarding.s1.defaultsSummary')}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => completeOnboarding({ loadDemoNotes: false })}
                  className="min-h-[44px] rounded-xl px-3 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
                >
                  {t('onboarding.s1.skipToWrite')}
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--aether-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--aether-accent-contrast)] hover:opacity-92 transition-opacity"
                >
                  {t('common.continue')}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* SCREEN 2: Protect Vault (Recommended, optional Later) */}
          {step === 2 && !recoveryWords && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <Lock className="h-3.5 w-3.5" />
                  <span>AES-256-GCM · PBKDF2-SHA256</span>
                </div>
                <h1 className="text-xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {t('onboarding.s2.title')}
                </h1>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {t('onboarding.s2.subtitle')}
                </p>
              </div>

              <form onSubmit={handleSetupEncryption} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="onboarding-passphrase"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    {t('onboarding.s2.passphraseLabel')}
                  </label>
                  <input
                    id="onboarding-passphrase"
                    type="password"
                    autoComplete="new-password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder={t('onboarding.s2.passphrasePlaceholder')}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3.5 py-2.5 text-sm focus:border-[var(--aether-accent)] focus:outline-none"
                  />
                  {passphrase.length > 0 && (
                    <PassphraseStrengthMeter passphrase={passphrase} />
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="onboarding-confirm-passphrase"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    {t('onboarding.s2.confirmLabel')}
                  </label>
                  <input
                    id="onboarding-confirm-passphrase"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassphrase}
                    onChange={(e) => setConfirmPassphrase(e.target.value)}
                    placeholder={t('onboarding.s2.confirmPlaceholder')}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3.5 py-2.5 text-sm focus:border-[var(--aether-accent)] focus:outline-none"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-xs font-medium text-rose-500">
                    {error}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    {t('common.back')}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="min-h-[44px] rounded-xl border border-[var(--aether-border)] px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                    >
                      {t('common.later')}
                    </button>
                    <button
                      type="submit"
                      disabled={busy || !strength.meetsMinimum}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--aether-accent)] px-4 py-2 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-92 disabled:opacity-45 transition-opacity"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {busy ? t('onboarding.s2.encrypting') : t('onboarding.s2.encryptCta')}
                    </button>
                  </div>
                </div>
              </form>

              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t('onboarding.s2.laterHint')}
              </p>
            </div>
          )}

          {/* SCREEN 2B: Recovery Words + 2-Word Verification Quiz */}
          {step === 2 && recoveryWords && (
            <form onSubmit={handleVerifyQuiz} className="space-y-5">
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {t('onboarding.s2.recoveryTitle')}
                </h1>
                <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {t('onboarding.s2.recoveryHint')}
                </p>
              </div>

              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] p-4 space-y-3">
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(recoveryWords.join(' ')).catch(() => {});
                      setCopiedWords(true);
                      setTimeout(() => setCopiedWords(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300 hover:underline"
                  >
                    {copiedWords ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedWords ? t('common.copied') : t('common.copy')}
                  </button>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 font-mono text-xs">
                  {recoveryWords.map((word, idx) => (
                    <div
                      key={idx}
                      data-testid={`onboarding-recovery-word-${idx + 1}`}
                      className="rounded-lg bg-white/85 dark:bg-zinc-950/75 px-2.5 py-1.5 text-zinc-900 dark:text-zinc-100 tabular-nums"
                    >
                      <span className="mr-1 text-zinc-400">{idx + 1}.</span>
                      {word}
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3 border-t border-[var(--aether-border)] pt-4">
                <div>
                  <h2 className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                    {t('onboarding.s2.quizTitle')}
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {t('onboarding.s2.quizHint')}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="quiz-word-a"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      {t('onboarding.s2.quizWordLabel', { index: quizIndices[0] + 1 })}
                    </label>
                    <input
                      id="quiz-word-a"
                      type="text"
                      autoComplete="off"
                      value={quizAnswerA}
                      onChange={(e) => setQuizAnswerA(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-2 font-mono text-sm focus:border-[var(--aether-accent)] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="quiz-word-b"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      {t('onboarding.s2.quizWordLabel', { index: quizIndices[1] + 1 })}
                    </label>
                    <input
                      id="quiz-word-b"
                      type="text"
                      autoComplete="off"
                      value={quizAnswerB}
                      onChange={(e) => setQuizAnswerB(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)] px-3 py-2 font-mono text-sm focus:border-[var(--aether-accent)] focus:outline-none"
                    />
                  </div>
                </div>

                {quizError && (
                  <p role="alert" className="text-xs font-medium text-rose-500">
                    {quizError}
                  </p>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--aether-accent)] px-5 py-2.5 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-92"
                  >
                    <Check className="h-4 w-4" />
                    {t('onboarding.s2.quizConfirm')}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* SCREEN 3: Ready to Write (Blank First Note or Optional Demo) */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    {security.encryptionEnabled
                      ? t('onboarding.s3.encryptedBadge')
                      : t('onboarding.s3.localOnlyBadge')}
                  </span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {t('onboarding.s3.title')}
                </h1>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {t('onboarding.s3.subtitle')}
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => completeOnboarding({ loadDemoNotes: false })}
                  className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--aether-accent)] px-5 py-3 text-sm font-semibold text-[var(--aether-accent-contrast)] hover:opacity-92 transition-opacity"
                >
                  <FilePlus2 className="h-4 w-4" />
                  {t('onboarding.s3.startBlank')}
                </button>

                <button
                  type="button"
                  onClick={() => completeOnboarding({ loadDemoNotes: true })}
                  className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--aether-border)] px-4 py-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.05] transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5 text-zinc-400" />
                  {t('onboarding.s3.loadDemo')}
                </button>
              </div>
            </div>
          )}
        </GlassSurface>
      </div>
    </div>
  );
}
