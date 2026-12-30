/**
 * Lokale, deterministische Bewertung der Passphrase-Stärke (ohne externe Abhängigkeiten).
 * Richtet sich an OWASP-/BSI-Empfehlungen: lange Passphrasen (≥ 12 Zeichen, ideal ≥ 16 Zeichen
 * oder 4+ unzusammenhängende Wörter) statt kurzer, komplexer Passwörter.
 */

export const MIN_VAULT_PASSPHRASE_LENGTH = 12;
export const MIN_EXPORT_PASSPHRASE_LENGTH = 12;

export type PassphraseStrengthScore = 0 | 1 | 2 | 3 | 4;

export interface PassphraseStrengthResult {
  score: PassphraseStrengthScore;
  entropyBits: number;
  label: string;
  meetsMinimum: boolean;
  hints: string[];
}

const COMMON_WEAK_PATTERNS = [
  '123456',
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'passwort',
  'qwertz',
  'qwerty',
  'aethervault',
  'geheim',
  'abcdef',
  'admin123',
  'hallo123',
  '000000',
  '111111',
];

function hasSequentialRun(input: string): boolean {
  const lower = input.toLowerCase();
  let run = 1;
  for (let i = 1; i < lower.length; i++) {
    const diff = lower.charCodeAt(i) - lower.charCodeAt(i - 1);
    if (diff === 1 || diff === -1 || diff === 0) {
      run++;
      if (run >= 5) return true;
    } else {
      run = 1;
    }
  }
  return false;
}

export function evaluatePassphraseStrength(
  passphrase: string,
  minLength = MIN_VAULT_PASSPHRASE_LENGTH
): PassphraseStrengthResult {
  const value = passphrase ?? '';
  const length = value.length;
  const meetsMinimum = length >= minLength;

  if (length === 0) {
    return {
      score: 0,
      entropyBits: 0,
      label: 'Noch keine Eingabe',
      meetsMinimum: false,
      hints: [`Mindestens ${minLength} Zeichen — ideal sind 4 zufällige Wörter.`],
    };
  }

  let pool = 0;
  const hasLower = /[a-zäöüß]/.test(value);
  const hasUpper = /[A-ZÄÖÜ]/.test(value);
  const hasDigit = /\d/.test(value);
  const hasSpace = /\s/.test(value);
  const hasSymbol = /[^a-zA-ZäöüÄÖÜß\d\s]/.test(value);

  if (hasLower) pool += 26;
  if (hasUpper) pool += 26;
  if (hasDigit) pool += 10;
  if (hasSpace) pool += 1;
  if (hasSymbol) pool += 32;
  if (pool === 0) pool = 26;

  // Penalize repeated characters by using effective unique character factor
  const uniqueChars = new Set(value).size;
  const uniquenessRatio = uniqueChars / length;
  const effectiveLength = length * (0.45 + 0.55 * uniquenessRatio);

  let entropyBits = Math.round(effectiveLength * Math.log2(pool));

  // Bonus for multi-word passphrases (e.g., "kaffee wolke brücke 42")
  const words = value.trim().split(/\s+/).filter((w) => w.length >= 2);
  const uniqueWords = new Set(words.map((w) => w.toLowerCase())).size;
  if (uniqueWords >= 4 && length >= 16) {
    entropyBits = Math.max(entropyBits, uniqueWords * 14 + (hasDigit || hasSymbol ? 8 : 0));
  }

  const lower = value.toLowerCase();
  const containsCommonWeak = COMMON_WEAK_PATTERNS.some((p) => lower.includes(p));
  const sequential = hasSequentialRun(value);

  if (containsCommonWeak) {
    entropyBits = Math.min(entropyBits, 32);
  }
  if (sequential && length < 20) {
    entropyBits = Math.max(0, entropyBits - 16);
  }
  if (uniqueChars <= 3) {
    entropyBits = Math.min(entropyBits, 14);
  }

  const hints: string[] = [];
  if (!meetsMinimum) {
    hints.push(`Noch ${minLength - length} Zeichen bis zum Minimum (${minLength}).`);
  }
  if (containsCommonWeak) {
    hints.push('Enthält ein häufig erratenes Muster – bitte ungewöhnlichere Wörter wählen.');
  }
  if (sequential) {
    hints.push('Wiederholungen oder Zeichenfolgen vermeiden.');
  }
  if (meetsMinimum && entropyBits < 65 && uniqueWords < 4) {
    hints.push('Tipp: 4 unzusammenhängende Wörter oder 16+ Zeichen erhöhen den Offline-Schutz deutlich.');
  }

  let score: PassphraseStrengthScore;
  if (!meetsMinimum || entropyBits < 36 || uniqueChars <= 3) {
    score = length < 8 ? 0 : 1;
  } else if (entropyBits < 56) {
    score = 2;
  } else if (entropyBits < 78) {
    score = 3;
  } else {
    score = 4;
  }

  const labels: Record<PassphraseStrengthScore, string> = {
    0: 'Sehr schwach',
    1: 'Schwach',
    2: 'Mittel',
    3: 'Stark',
    4: 'Sehr stark',
  };

  return {
    score,
    entropyBits,
    label: labels[score],
    meetsMinimum,
    hints,
  };
}
