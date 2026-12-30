import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SUPPORTED_LOCALES,
  detectBrowserLocale,
  formatRelativeTimeLocalized,
  getSpeechLocale,
  getTimeOfDayGreetingLocalized,
  normalizeLocale,
  translate,
} from '../i18n';
import { de } from '../i18n/locales/de';
import { en } from '../i18n/locales/en';
import {
  BACKUP_REMINDER_INTERVAL_DAYS,
  DEFAULT_AUTO_LOCK_MINUTES,
  TRASH_RETENTION_DAYS,
  isMonthlyBackupReminderDue,
  pickRecoveryQuizIndices,
  purgeExpiredTrashedNotes,
} from '../utils/vaultMaintenance';
import { DEFAULT_PREFERENCES } from '../context/vaultTypes';
import type { VaultNote } from '../types';

const ROOT = path.resolve(process.cwd());

function readSrc(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function makeNote(id: string, overrides: Partial<VaultNote> = {}): VaultNote {
  const now = Date.now();
  return {
    id,
    title: `Note ${id}`,
    folderId: 'f_default',
    objectType: 'Notiz',
    status: 'Entwurf',
    priority: 'Mittel',
    tags: [],
    pinned: false,
    tint: 'neutral',
    aiBlinded: false,
    blocks: [{ id: `b_${id}`, type: 'paragraph', content: 'text' }],
    createdAt: now,
    updatedAt: now,
    version: 1,
    versions: [],
    ...overrides,
  };
}

describe('Phase 4 — i18n Engine & Locale Coverage', () => {
  it('supports DE, EN, ES, FR, IT, PT-BR, TR, PL and normalizes regional tags', () => {
    assert.equal(SUPPORTED_LOCALES.length, 8);
    assert.equal(normalizeLocale('de-AT'), 'de');
    assert.equal(normalizeLocale('en-GB'), 'en');
    assert.equal(normalizeLocale('es-MX'), 'es');
    assert.equal(normalizeLocale('fr-CA'), 'fr');
    assert.equal(normalizeLocale('it-CH'), 'it');
    assert.equal(normalizeLocale('pt'), 'pt-BR');
    assert.equal(normalizeLocale('pt-BR'), 'pt-BR');
    assert.equal(normalizeLocale('tr-TR'), 'tr');
    assert.equal(normalizeLocale('pl-PL'), 'pl');
    assert.equal(normalizeLocale('ja-JP'), null);
  });

  it('detects browser locale from navigator languages list', () => {
    assert.equal(detectBrowserLocale(['de-DE', 'en-US']), 'de');
    assert.equal(detectBrowserLocale(['en-US', 'de-DE']), 'en');
    assert.equal(detectBrowserLocale(['pt-BR']), 'pt-BR');
    assert.equal(detectBrowserLocale(['ja-JP']), 'en');
  });

  it('has 100% key parity between DE and EN with non-empty values', () => {
    const deKeys = Object.keys(de).sort();
    const enKeys = Object.keys(en).sort();
    assert.deepEqual(deKeys, enKeys);
    for (const k of deKeys) {
      const key = k as keyof typeof de;
      assert.ok(de[key].trim().length > 0, `Empty DE key: ${key}`);
      assert.ok(en[key].trim().length > 0, `Empty EN key: ${key}`);
    }
  });

  it('interpolates parameters and falls back cleanly for extra locales', () => {
    assert.equal(
      translate('de', 'onboarding.stepIndicator', { current: 2, total: 3 }),
      'Schritt 2 von 3'
    );
    assert.equal(
      translate('en', 'onboarding.stepIndicator', { current: 2, total: 3 }),
      'Step 2 of 3'
    );
    // Native translation in extra locale
    assert.equal(translate('fr', 'nav.notes'), 'Notes');
    assert.equal(translate('es', 'nav.settings'), 'Ajustes');
    assert.equal(translate('tr', 'nav.today'), 'Bugün');
    // Fallback to English for keys not overridden in extra locale
    assert.equal(
      translate('pl', 'onboarding.s2.quizConfirm'),
      en['onboarding.s2.quizConfirm']
    );
  });

  it('maps speech recognition locales and localized relative times/greetings', () => {
    assert.equal(getSpeechLocale('de'), 'de-DE');
    assert.equal(getSpeechLocale('en'), 'en-US');
    assert.equal(getSpeechLocale('pt-BR'), 'pt-BR');
    assert.equal(getSpeechLocale('tr'), 'tr-TR');

    const now = 1_750_000_000_000;
    assert.equal(formatRelativeTimeLocalized(now - 20_000, 'de', now), 'gerade eben');
    assert.equal(formatRelativeTimeLocalized(now - 20_000, 'en', now), 'just now');
    assert.equal(formatRelativeTimeLocalized(now - 5 * 60_000, 'en', now), '5 min ago');
    assert.equal(getTimeOfDayGreetingLocalized('de', 8), 'Guten Morgen');
    assert.equal(getTimeOfDayGreetingLocalized('en', 8), 'Good morning');
  });
});

describe('Phase 4 — Sane Defaults, 30-Day Trash Purge & Monthly Backup Reminder', () => {
  it('sets sane defaults without pre-activated invasive features', () => {
    assert.equal(DEFAULT_PREFERENCES.themePreference, 'system');
    assert.equal(DEFAULT_PREFERENCES.monthlyBackupReminder, true);
    assert.equal(DEFAULT_PREFERENCES.onboardingCompleted, false);
    assert.equal(DEFAULT_AUTO_LOCK_MINUTES, 5);
    assert.equal(TRASH_RETENTION_DAYS, 30);
    assert.equal(BACKUP_REMINDER_INTERVAL_DAYS, 30);
  });

  it('purges only trashed notes older than 30 days while keeping active & recent trash', () => {
    const now = 1_750_000_000_000;
    const dayMs = 24 * 60 * 60 * 1000;
    const notes: VaultNote[] = [
      makeNote('active'),
      makeNote('trash_recent', { deleted: true, deletedAt: now - 10 * dayMs }),
      makeNote('trash_expired', { deleted: true, deletedAt: now - 31 * dayMs }),
    ];

    const res = purgeExpiredTrashedNotes(notes, now, 30);
    assert.equal(res.purgedCount, 1);
    assert.deepEqual(
      res.notes.map((n) => n.id),
      ['active', 'trash_recent']
    );
  });

  it('computes monthly backup reminder accurately', () => {
    const now = 1_750_000_000_000;
    const dayMs = 24 * 60 * 60 * 1000;

    // Empty vault -> no reminder
    assert.equal(
      isMonthlyBackupReminderDue({ reminderEnabled: true, activeNotesCount: 0, now }),
      false
    );
    // Disabled -> no reminder
    assert.equal(
      isMonthlyBackupReminderDue({
        reminderEnabled: false,
        activeNotesCount: 5,
        earliestNoteCreatedAt: now - 60 * dayMs,
        now,
      }),
      false
    );
    // Recent backup -> no reminder
    assert.equal(
      isMonthlyBackupReminderDue({
        reminderEnabled: true,
        activeNotesCount: 5,
        lastBackupAt: now - 5 * dayMs,
        earliestNoteCreatedAt: now - 90 * dayMs,
        now,
      }),
      false
    );
    // 35 days since last backup -> reminder due
    assert.equal(
      isMonthlyBackupReminderDue({
        reminderEnabled: true,
        activeNotesCount: 5,
        lastBackupAt: now - 35 * dayMs,
        now,
      }),
      true
    );
    // Recently dismissed -> snoozed
    assert.equal(
      isMonthlyBackupReminderDue({
        reminderEnabled: true,
        activeNotesCount: 5,
        lastBackupAt: now - 35 * dayMs,
        reminderDismissedAt: now - 2 * dayMs,
        now,
      }),
      false
    );
  });

  it('picks two distinct valid recovery word quiz indices', () => {
    const [a, b] = pickRecoveryQuizIndices(12);
    assert.ok(a >= 0 && a < 12);
    assert.ok(b >= 0 && b < 12);
    assert.notEqual(a, b);
    assert.ok(a < b);
  });
});

describe('Phase 4 — Onboarding, Calm Start View & Locale Wiring', () => {
  it('implements <= 3-screen onboarding with recovery quiz and opt-in demo notes', () => {
    const src = readSrc('src/components/OnboardingFlow.tsx');
    assert.match(src, /type OnboardingStep = 1 \| 2 \| 3/);
    assert.match(src, /useState<OnboardingStep>\(1\)/);
    assert.match(src, /pickRecoveryQuizIndices/);
    assert.match(src, /completeOnboarding\(\{ loadDemoNotes: false \}\)/);
    assert.match(src, /completeOnboarding\(\{ loadDemoNotes: true \}\)/);
  });

  it('isolates LockScreen before OnboardingFlow and collapses Mehr by default in App.tsx', () => {
    const src = readSrc('src/App.tsx');
    const lockIdx = src.indexOf('if (security.locked)');
    const onboardIdx = src.indexOf('if (needsOnboarding)');
    const shellIdx = src.indexOf('<DesktopShell');
    assert.ok(lockIdx > 0 && onboardIdx > lockIdx && shellIdx > onboardIdx);
    assert.match(src, /const \[moreOpen, setMoreOpen\] = useState\(false\)/);
  });

  it('uses active i18n locale for SpeechRecognition in VoiceCaptureModal', () => {
    const src = readSrc('src/components/VoiceCaptureModal.tsx');
    assert.match(src, /getSpeechLocale\(locale\)/);
    assert.doesNotMatch(src, /rec\.lang\s*=\s*['"]de-DE['"]/);
  });

  it('initializes fresh vaults without forced seed notes and runs 30-day trash purge', () => {
    const src = readSrc('src/context/VaultContext.tsx');
    assert.match(src, /setNeedsOnboarding\(true\)/);
    assert.match(src, /purgeExpiredTrashedNotes/);
  });
});
