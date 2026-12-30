import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { useModalFocusTrap } from '../utils/useModalFocusTrap';
import { GlassSurface } from './GlassSurface';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'row';
}

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const dialogRef = useModalFocusTrap(showGuide, () => setShowGuide(false));

  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'row' ? (
        <button
          type="button"
          onClick={handleAction}
          className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left text-sm active:bg-zinc-100 dark:active:bg-white/[0.05] transition-colors"
        >
          <span className="flex items-center gap-3">
            <Smartphone className="h-4 w-4 text-[var(--aether-accent)]" />
            <span>
              <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                Als Offline-App installieren
              </span>
              <span className="block text-[11px] text-zinc-400">
                Direkt vom Homescreen nutzen – ohne Browserleiste
              </span>
            </span>
          </span>
          <Download className="h-4 w-4 shrink-0 text-zinc-400" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleAction}
          title="Aether Vault als Offline-App installieren"
          aria-label="Als Offline-App installieren"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-[var(--aether-accent)]/50 hover:text-[var(--aether-accent)] transition-colors whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          <span>App installieren</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={isIOS ? 'Auf iPhone / iPad installieren' : 'Aether Vault als App installieren'}
            tabIndex={-1}
            className="w-full max-w-sm focus:outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <GlassSurface
              strong
              className="w-full rounded-2xl p-5 shadow-2xl space-y-4"
            >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                  {isIOS ? 'Auf iPhone / iPad installieren' : 'Aether Vault als App installieren'}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  100 % offline nutzbar – direkt wie eine native App.
                </p>
              </div>
              <button
                type="button"
                aria-label="Anleitung schließen"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300 list-decimal pl-4">
                <li>
                  Tippe unten in Safari auf das <strong>Teilen</strong>-Symbol.
                </li>
                <li>
                  Scrolle kurz nach unten und wähle <strong>Zum Home-Bildschirm</strong>.
                </li>
                <li>
                  Tippe auf <strong>Hinzufügen</strong> – fertig!
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300 list-decimal pl-4">
                <li>
                  Öffne das Browser-Menü (oder das <strong>Installieren</strong>-Symbol in der
                  Adressleiste).
                </li>
                <li>
                  Wähle <strong>App installieren</strong> bzw. <strong>Zum Startbildschirm hinzufügen</strong>.
                </li>
                <li>
                  Aether Vault startet danach im eigenen Fenster – auch komplett ohne Internet.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-xl bg-[var(--aether-accent)] py-2 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
            >
              Verstanden
            </button>
          </GlassSurface>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 md:bottom-5 left-4 z-40 inline-flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/15 backdrop-blur-md px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline-Modus – alle Änderungen bleiben lokal sicher</span>
    </div>
  );
}
