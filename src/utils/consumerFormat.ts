import type { CardTint, VaultNote } from '../types';

export interface DailyProgressMetrics {
  completedTodos: number;
  openTodos: number;
  totalTodos: number;
  percent: number;
}

/**
 * Warm, natural German time-of-day greeting for consumer daily hubs.
 */
export function getTimeOfDayGreetingDe(hour: number): string {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 11) return 'Guten Morgen';
  if (h >= 11 && h < 17) return 'Guten Tag';
  if (h >= 17 && h < 22) return 'Guten Abend';
  return 'Ruhige Nacht';
}

/**
 * Human-friendly German relative timestamp for note rows and cards.
 */
export function formatRelativeTimeDe(timestamp: number, now: number = Date.now()): string {
  const diffMs = now - timestamp;
  if (diffMs < 60_000) return 'Gerade eben';

  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 60) return `vor ${diffMinutes} Min.`;

  const targetDate = new Date(timestamp);
  const nowDate = new Date(now);

  const isSameDay =
    targetDate.getFullYear() === nowDate.getFullYear() &&
    targetDate.getMonth() === nowDate.getMonth() &&
    targetDate.getDate() === nowDate.getDate();

  if (isSameDay) {
    return `Heute, ${targetDate.toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }

  const yesterday = new Date(nowDate);
  yesterday.setDate(nowDate.getDate() - 1);
  const isYesterday =
    targetDate.getFullYear() === yesterday.getFullYear() &&
    targetDate.getMonth() === yesterday.getMonth() &&
    targetDate.getDate() === yesterday.getDate();

  if (isYesterday) return 'Gestern';

  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays > 0 && diffDays < 7) {
    return `vor ${diffDays} Tagen`;
  }

  return targetDate.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: 'short',
  });
}

/**
 * Computes global checklist completion progress across all active (non-deleted) notes.
 */
export function computeDailyProgress(notes: VaultNote[]): DailyProgressMetrics {
  let completedTodos = 0;
  let openTodos = 0;

  for (const note of notes) {
    if (note.deleted) continue;
    for (const block of note.blocks) {
      if (block.type === 'todo') {
        if (block.checked) completedTodos += 1;
        else openTodos += 1;
      }
    }
  }

  const totalTodos = completedTodos + openTodos;
  const percent = totalTodos === 0 ? 100 : Math.round((completedTodos / totalTodos) * 100);

  return {
    completedTodos,
    openTodos,
    totalTodos,
    percent,
  };
}

export interface TintVisualTokens {
  iconTile: string;
  dot: string;
  topStrip: string;
  cardWash: string;
}

const TINT_TOKENS: Record<CardTint, TintVisualTokens> = {
  neutral: {
    iconTile: 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300',
    dot: 'bg-zinc-400',
    topStrip: 'bg-transparent',
    cardWash: 'bg-[var(--aether-surface)] border-[var(--aether-border)]',
  },
  sky: {
    iconTile: 'bg-sky-500/12 dark:bg-sky-400/15 text-sky-600 dark:text-sky-300',
    dot: 'bg-sky-500',
    topStrip: 'bg-gradient-to-r from-sky-500/60 via-sky-400/30 to-transparent',
    cardWash: 'bg-sky-50/75 dark:bg-sky-950/30 border-sky-200/75 dark:border-sky-400/18',
  },
  indigo: {
    iconTile: 'bg-indigo-500/12 dark:bg-indigo-400/15 text-indigo-600 dark:text-indigo-300',
    dot: 'bg-indigo-500',
    topStrip: 'bg-gradient-to-r from-indigo-500/60 via-indigo-400/30 to-transparent',
    cardWash: 'bg-indigo-50/75 dark:bg-indigo-950/30 border-indigo-200/75 dark:border-indigo-400/18',
  },
  emerald: {
    iconTile: 'bg-emerald-500/12 dark:bg-emerald-400/15 text-emerald-600 dark:text-emerald-300',
    dot: 'bg-emerald-500',
    topStrip: 'bg-gradient-to-r from-emerald-500/60 via-emerald-400/30 to-transparent',
    cardWash: 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200/75 dark:border-emerald-400/18',
  },
  amber: {
    iconTile: 'bg-amber-500/14 dark:bg-amber-400/15 text-amber-600 dark:text-amber-300',
    dot: 'bg-amber-500',
    topStrip: 'bg-gradient-to-r from-amber-500/60 via-amber-400/30 to-transparent',
    cardWash: 'bg-amber-50/75 dark:bg-amber-950/28 border-amber-200/75 dark:border-amber-400/18',
  },
  rose: {
    iconTile: 'bg-rose-500/12 dark:bg-rose-400/15 text-rose-600 dark:text-rose-300',
    dot: 'bg-rose-500',
    topStrip: 'bg-gradient-to-r from-rose-500/60 via-rose-400/30 to-transparent',
    cardWash: 'bg-rose-50/75 dark:bg-rose-950/28 border-rose-200/75 dark:border-rose-400/18',
  },
  violet: {
    iconTile: 'bg-violet-500/12 dark:bg-violet-400/15 text-violet-600 dark:text-violet-300',
    dot: 'bg-violet-500',
    topStrip: 'bg-gradient-to-r from-violet-500/60 via-violet-400/30 to-transparent',
    cardWash: 'bg-violet-50/75 dark:bg-violet-950/28 border-violet-200/75 dark:border-violet-400/18',
  },
};

export function getTintVisualTokens(tint: CardTint): TintVisualTokens {
  return TINT_TOKENS[tint] ?? TINT_TOKENS.neutral;
}

/**
 * Strips raw wiki-link syntax (`[[Title]]` or `[[Title|Alias]]`) for clean consumer display
 * in note snippets, cards, and task lists while preserving editable markdown in BlockEditor.
 */
export function stripWikilinkBrackets(text: string): string {
  return text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target: string, alias?: string) =>
    (alias ?? target).trim()
  );
}

