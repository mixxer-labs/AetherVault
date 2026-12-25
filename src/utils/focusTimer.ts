export interface FocusPreset {
  id: string;
  label: string;
  minutes: number;
  kind: 'focus' | 'break';
}

export type AmbientSoundscape = 'off' | 'rain' | 'brown';

export const FOCUS_PRESETS: FocusPreset[] = [
  { id: 'sprint', label: 'Sprint', minutes: 25, kind: 'focus' },
  { id: 'deep', label: 'Deep Work', minutes: 50, kind: 'focus' },
  { id: 'quick', label: 'Kurz-Fokus', minutes: 15, kind: 'focus' },
  { id: 'break', label: 'Pause', minutes: 5, kind: 'break' },
];

export interface FocusDailyLog {
  [dateIso: string]: {
    minutes: number;
    sessions: number;
  };
}

/**
 * Formats remaining timer seconds as MM:SS with zero padding.
 */
export function formatFocusCountdown(remainingSeconds: number): string {
  const clamped = Math.max(0, Math.floor(remainingSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Computes completion percentage (0..100) for a focus session.
 */
export function computeFocusProgress(totalSeconds: number, remainingSeconds: number): number {
  if (totalSeconds <= 0) return 100;
  const elapsed = Math.max(0, totalSeconds - Math.max(0, remainingSeconds));
  return Math.min(100, Math.round((elapsed / totalSeconds) * 100));
}

/**
 * Immutably adds a completed focus session to the daily log.
 */
export function recordFocusSession(
  log: FocusDailyLog,
  minutes: number,
  dateIso: string
): FocusDailyLog {
  const safeMinutes = Math.max(0, Math.round(minutes));
  if (safeMinutes === 0) return log;
  const existing = log[dateIso] ?? { minutes: 0, sessions: 0 };
  return {
    ...log,
    [dateIso]: {
      minutes: existing.minutes + safeMinutes,
      sessions: existing.sessions + 1,
    },
  };
}
