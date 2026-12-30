import React, { useMemo } from 'react';
import {
  evaluatePassphraseStrength,
  MIN_VAULT_PASSPHRASE_LENGTH,
  type PassphraseStrengthScore,
} from '../utils/passphraseStrength';

interface PassphraseStrengthMeterProps {
  passphrase: string;
  minLength?: number;
}

const SCORE_COLORS: Record<PassphraseStrengthScore, string> = {
  0: 'bg-rose-500',
  1: 'bg-orange-500',
  2: 'bg-amber-500',
  3: 'bg-emerald-500',
  4: 'bg-cyan-500',
};

const SCORE_TEXT: Record<PassphraseStrengthScore, string> = {
  0: 'text-rose-500',
  1: 'text-orange-500',
  2: 'text-amber-600 dark:text-amber-400',
  3: 'text-emerald-600 dark:text-emerald-400',
  4: 'text-cyan-600 dark:text-cyan-400',
};

export function PassphraseStrengthMeter({
  passphrase,
  minLength = MIN_VAULT_PASSPHRASE_LENGTH,
}: PassphraseStrengthMeterProps) {
  const result = useMemo(
    () => evaluatePassphraseStrength(passphrase, minLength),
    [passphrase, minLength]
  );

  if (!passphrase) {
    return (
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
        Mindestens {minLength} Zeichen — empfohlen: 4 unzusammenhängende Wörter (z. B. mit Leerzeichen).
      </p>
    );
  }

  const filledSegments = Math.max(1, result.score + (result.score === 0 ? 0 : 0));
  const barSegments = result.score === 0 ? 1 : result.score;

  return (
    <div className="space-y-1.5" aria-live="polite">
      <div className="flex items-center justify-between text-[11px]">
        <span className={`font-medium ${SCORE_TEXT[result.score]}`}>
          Stärke: {result.label}
        </span>
        <span className="text-zinc-500 dark:text-zinc-400 tabular-nums">
          {passphrase.length}/{minLength}+ Zeichen · ~{result.entropyBits} Bit
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1.5 rounded-full transition-colors ${
              step <= (filledSegments === 0 ? 1 : barSegments)
                ? SCORE_COLORS[result.score]
                : 'bg-zinc-200 dark:bg-white/10'
            }`}
          />
        ))}
      </div>
      {result.hints.length > 0 && (
        <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
          {result.hints[0]}
        </p>
      )}
    </div>
  );
}
