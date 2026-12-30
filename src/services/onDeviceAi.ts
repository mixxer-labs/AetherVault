/**
 * Optionale On-Device-KI ausschließlich über native Browser-APIs (z. B. Chrome Built-in Summarizer / Prompt API):
 * - KEINE Cloud-Aufrufe, KEINE API-Keys, KEINE simulierten/gefälschten Antworten.
 * - Ist keine native On-Device-KI im Browser vorhanden, liefert `detectOnDeviceAiCapability()`
 *   ehrlich `available: false` und die UI bleibt sauber ohne Ballast.
 * - Respektiert `aiBlinded`-Notizen strikt (selbst lokale Browser-KI bleibt für private Notizen gesperrt).
 */

export interface OnDeviceAiCapability {
  available: boolean;
  providerLabel: string;
  reason: string;
}

interface BuiltInSummarizerApi {
  availability?: () => Promise<string>;
  capabilities?: () => Promise<{ available?: string }>;
  create: (opts?: { type?: string; format?: string; length?: string }) => Promise<{
    summarize: (input: string) => Promise<string>;
    destroy?: () => void;
  }>;
}

function getNativeSummarizer(): BuiltInSummarizerApi | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as {
    Summarizer?: BuiltInSummarizerApi;
    ai?: { summarizer?: BuiltInSummarizerApi };
  };
  if (g.Summarizer && typeof g.Summarizer.create === 'function') {
    return g.Summarizer;
  }
  if (g.ai?.summarizer && typeof g.ai.summarizer.create === 'function') {
    return g.ai.summarizer;
  }
  return null;
}

export async function detectOnDeviceAiCapability(): Promise<OnDeviceAiCapability> {
  const api = getNativeSummarizer();
  if (!api) {
    return {
      available: false,
      providerLabel: 'Nicht verfügbar',
      reason: 'Dieser Browser stellt keine eingebaute On-Device-KI-API bereit. Alle Funktionen von Aether Vault arbeiten vollständig ohne KI.',
    };
  }

  try {
    if (typeof api.availability === 'function') {
      const status = await api.availability();
      if (status === 'available' || status === 'readily') {
        return {
          available: true,
          providerLabel: 'Browser On-Device Summarizer',
          reason: 'Lokales Browser-Modell bereit (keine Cloud-Übertragung).',
        };
      }
      return {
        available: false,
        providerLabel: 'Nicht bereit',
        reason: `Browser-KI-Status: ${status}. Ohne sie fehlt nichts Wichtiges.`,
      };
    }

    if (typeof api.capabilities === 'function') {
      const caps = await api.capabilities();
      if (caps?.available === 'readily') {
        return {
          available: true,
          providerLabel: 'Browser On-Device Summarizer',
          reason: 'Lokales Browser-Modell bereit (keine Cloud-Übertragung).',
        };
      }
    }
  } catch {
    // Fall through to unavailable
  }

  return {
    available: false,
    providerLabel: 'Nicht verfügbar',
    reason: 'Kein bereites On-Device-Modell im Browser erkannt.',
  };
}

export async function summarizeTextOnDevice(
  text: string,
  options: { aiBlinded?: boolean } = {}
): Promise<{ ok: true; summary: string } | { ok: false; error: string }> {
  if (options.aiBlinded) {
    return {
      ok: false,
      error: 'Diese Notiz ist als „Privat (KI-geschützt)“ markiert und wird nie an KI-Funktionen übergeben.',
    };
  }

  const trimmed = text.trim();
  if (trimmed.length < 40) {
    return { ok: false, error: 'Text ist zu kurz für eine Zusammenfassung.' };
  }

  const api = getNativeSummarizer();
  if (!api) {
    return { ok: false, error: 'Keine lokale Browser-KI verfügbar.' };
  }

  try {
    const session = await api.create({
      type: 'key-points',
      format: 'plain-text',
      length: 'short',
    });
    try {
      const result = await session.summarize(trimmed.slice(0, 12_000));
      return { ok: true, summary: result.trim() };
    } finally {
      session.destroy?.();
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Lokale Zusammenfassung fehlgeschlagen.',
    };
  }
}
