/**
 * Selbstzerstörende Zwischenablage für sensible Blöcke & Recovery-Wörter:
 * - Kopiert Text und überschreibt die Zwischenablage nach `ttlSeconds` (Standard: 30 s) mit Leertext
 * - Kommuniziert ehrlich Browser-Grenzen (erfordert aktiven Tab-Fokus; löscht keine OS-Zwischenablage-Historie)
 */

export interface EphemeralClipboardState {
  active: boolean;
  label: string;
  remainingSeconds: number;
  cleared: boolean;
  clearFailedReason?: string;
}

export const DEFAULT_CLIPBOARD_TTL_SECONDS = 30;

export type ClipboardWriter = (text: string) => Promise<void>;

const defaultWriter: ClipboardWriter = async (text: string) => {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  throw new Error('Clipboard API in diesem Browser nicht verfügbar.');
};

export class EphemeralClipboardController {
  private timerId: ReturnType<typeof setInterval> | null = null;
  private remaining = 0;
  private currentLabel = '';
  private writer: ClipboardWriter;
  private listeners = new Set<(state: EphemeralClipboardState) => void>();

  constructor(writer: ClipboardWriter = defaultWriter) {
    this.writer = writer;
  }

  subscribe(listener: (state: EphemeralClipboardState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(state: EphemeralClipboardState) {
    for (const fn of this.listeners) {
      fn(state);
    }
  }

  async copySensitive(
    text: string,
    label = 'Sensibler Inhalt',
    ttlSeconds = DEFAULT_CLIPBOARD_TTL_SECONDS
  ): Promise<{ ok: boolean; error?: string }> {
    this.stopTimer();
    try {
      await this.writer(text);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kopieren fehlgeschlagen.',
      };
    }

    this.remaining = Math.max(5, Math.floor(ttlSeconds));
    this.currentLabel = label;
    this.emit({
      active: true,
      label,
      remainingSeconds: this.remaining,
      cleared: false,
    });

    this.timerId = setInterval(() => {
      this.remaining -= 1;
      if (this.remaining <= 0) {
        void this.clearNow();
      } else {
        this.emit({
          active: true,
          label: this.currentLabel,
          remainingSeconds: this.remaining,
          cleared: false,
        });
      }
    }, 1000);

    return { ok: true };
  }

  async clearNow(): Promise<{ cleared: boolean; reason?: string }> {
    this.stopTimer();
    try {
      await this.writer('');
      this.emit({
        active: false,
        label: this.currentLabel,
        remainingSeconds: 0,
        cleared: true,
      });
      return { cleared: true };
    } catch {
      const reason =
        'Automatisches Leeren wurde vom Browser blockiert (Tab im Hintergrund oder keine Berechtigung). Bitte Zwischenablage manuell überschreiben.';
      this.emit({
        active: false,
        label: this.currentLabel,
        remainingSeconds: 0,
        cleared: false,
        clearFailedReason: reason,
      });
      return { cleared: false, reason };
    }
  }

  stopTimer(): void {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }
}

export const sharedEphemeralClipboard = new EphemeralClipboardController();
