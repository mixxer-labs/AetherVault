import type { ThemeMode, VaultNote } from '../types';

export const TRASH_RETENTION_DAYS = 30;
export const BACKUP_REMINDER_INTERVAL_DAYS = 30;
export const DEFAULT_AUTO_LOCK_MINUTES = 5;

const MS_PER_DAY = 86_400_000;

/**
 * Automatically removes soft-deleted notes whose `deletedAt` timestamp is older than `retentionDays`.
 * Non-deleted notes and trashed notes without a valid timestamp are never removed.
 */
export function purgeExpiredTrashedNotes(
  notes: VaultNote[],
  now = Date.now(),
  retentionDays = TRASH_RETENTION_DAYS
): { notes: VaultNote[]; purgedCount: number } {
  const cutoff = now - Math.max(1, retentionDays) * MS_PER_DAY;
  let purgedCount = 0;
  const remaining = notes.filter((note) => {
    if (!note.deleted) return true;
    const deletedTs = typeof note.deletedAt === 'number' && Number.isFinite(note.deletedAt)
      ? note.deletedAt
      : note.updatedAt;
    if (deletedTs < cutoff) {
      purgedCount += 1;
      return false;
    }
    return true;
  });
  return { notes: remaining, purgedCount };
}

/**
 * Determines whether the calm monthly backup reminder should be surfaced.
 */
export function isMonthlyBackupReminderDue(params: {
  reminderEnabled: boolean;
  lastBackupAt?: number | null;
  reminderDismissedAt?: number | null;
  activeNotesCount: number;
  earliestNoteCreatedAt?: number | null;
  now?: number;
  intervalDays?: number;
}): boolean {
  if (!params.reminderEnabled) return false;
  if (params.activeNotesCount <= 0) return false;

  const now = params.now ?? Date.now();
  const intervalMs = (params.intervalDays ?? BACKUP_REMINDER_INTERVAL_DAYS) * MS_PER_DAY;

  // Respect recent dismissal (snooze for 7 days)
  if (params.reminderDismissedAt && now - params.reminderDismissedAt < 7 * MS_PER_DAY) {
    return false;
  }

  if (typeof params.lastBackupAt === 'number' && params.lastBackupAt > 0) {
    return now - params.lastBackupAt >= intervalMs;
  }

  // Never backed up yet: remind once the oldest active note is >= 30 days old
  if (typeof params.earliestNoteCreatedAt === 'number' && params.earliestNoteCreatedAt > 0) {
    return now - params.earliestNoteCreatedAt >= intervalMs;
  }

  return false;
}

export function detectSystemTheme(): ThemeMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function detectReducedMotionPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function pickRecoveryQuizIndices(wordCount = 12): [number, number] {
  const safeCount = Math.max(2, wordCount);
  const first = Math.floor(Math.random() * Math.floor(safeCount / 2));
  const second = Math.floor(safeCount / 2) + Math.floor(Math.random() * Math.ceil(safeCount / 2));
  return [first, Math.min(safeCount - 1, Math.max(first + 1, second))];
}
