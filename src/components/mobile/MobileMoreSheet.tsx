import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronRight,
  FolderSync,
  GitBranch,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Table2,
  Waypoints,
  Wifi,
} from 'lucide-react';
import type { ThemeMode } from '../../types';
import { useVault } from '../../context/VaultContext';
import { useModalFocusTrap } from '../../utils/useModalFocusTrap';
import { SPRING_BOUNCY } from '../../utils/motion';
import { AetherLogo } from '../AetherLogo';
import { PWAInstallButton } from '../PWAInstallButton';

interface MobileMoreSheetProps {
  open: boolean;
  theme: ThemeMode;
  onClose: () => void;
  onToggleTheme: () => void;
  onSelectExtraView: (view: 'database' | 'graph' | 'canvas') => void;
  onOpenSettings: () => void;
  onOpenSecurity: () => void;
  onOpenP2p: () => void;
  onOpenImportHub?: () => void;
}

export function MobileMoreSheet({
  open,
  theme,
  onClose,
  onToggleTheme,
  onSelectExtraView,
  onOpenSettings,
  onOpenSecurity,
  onOpenP2p,
  onOpenImportHub,
}: MobileMoreSheetProps) {
  const { t } = useVault();
  const dialogRef = useModalFocusTrap(open, onClose);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-zinc-950/55 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SPRING_BOUNCY}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={t('nav.more')}
            tabIndex={-1}
            className="w-full max-h-[85dvh] overflow-y-auto rounded-t-3xl border-t border-[var(--aether-border)] bg-[var(--aether-surface)] p-5 pb-8 space-y-5 focus:outline-none"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <AetherLogo size={30} />
                <div>
                  <h2 className="text-[15px] font-bold text-zinc-900 dark:text-zinc-50">
                    {t('app.name')}
                  </h2>
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    {t('app.localSubtitle')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/60 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {theme === 'dark' ? t('nav.themeLightShort') : t('nav.themeDarkShort')}
              </button>
            </div>

            {/* More Views */}
            <div className="space-y-2">
              <div className="px-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                {t('nav.studio')}
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {(
                  [
                    { id: 'database', label: t('nav.database'), icon: <Table2 className="h-4 w-4 text-sky-500" /> },
                    { id: 'graph', label: t('nav.graph'), icon: <GitBranch className="h-4 w-4 text-violet-500" /> },
                    { id: 'canvas', label: t('nav.canvas'), icon: <Waypoints className="h-4 w-4 text-emerald-500" /> },
                  ] as const
                ).map((ext) => (
                  <button
                    key={ext.id}
                    type="button"
                    onClick={() => onSelectExtraView(ext.id)}
                    className="flex min-h-[60px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/60 font-medium text-zinc-800 dark:text-zinc-100 active:scale-[0.97] transition-transform"
                  >
                    {ext.icon}
                    <span>{ext.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Consumer-Friendly Settings & Protection Group */}
            <div className="space-y-2">
              <div className="px-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                {t('nav.settings')}
              </div>
              <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] divide-y divide-[var(--aether-hairline)] text-sm">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left active:bg-zinc-100 dark:active:bg-white/[0.05]"
                >
                  <span className="flex items-center gap-3">
                    <Settings className="h-4 w-4 text-[var(--aether-accent)]" />
                    <span>
                      <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                        {t('nav.settings')}
                      </span>
                      <span className="block text-[11px] text-zinc-500">
                        {t('settings.language')} · {t('settings.appearance')}
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={onOpenSecurity}
                  className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left active:bg-zinc-100 dark:active:bg-white/[0.05]"
                >
                  <span className="flex items-center gap-3">
                    <ShieldCheck className="h-4 w-4 text-emerald-500" />
                    <span>
                      <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                        {t('nav.securityVault')}
                      </span>
                      <span className="block text-[11px] text-zinc-500">
                        AES-256-GCM · Recovery · Backup
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={onOpenP2p}
                  className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left active:bg-zinc-100 dark:active:bg-white/[0.05]"
                >
                  <span className="flex items-center gap-3">
                    <Wifi className="h-4 w-4 text-sky-500" />
                    <span>
                      <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                        {t('nav.p2pSync')}
                      </span>
                      <span className="block text-[11px] text-zinc-500">
                        QR &amp; WebRTC
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenImportHub?.();
                  }}
                  className="flex w-full min-h-[54px] items-center justify-between px-4 py-3 text-left active:bg-zinc-100 dark:active:bg-white/[0.05]"
                >
                  <span className="flex items-center gap-3">
                    <FolderSync className="h-4 w-4 text-emerald-500" />
                    <span>
                      <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                        {t('nav.importHub')}
                      </span>
                      <span className="block text-[11px] text-zinc-500">
                        Markdown · .ics
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <PWAInstallButton variant="row" />
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
