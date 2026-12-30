import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CopyPlus, EyeOff, FileText, Pin, Share2, Trash2 } from 'lucide-react';
import type { VaultNote } from '../../types';
import { formatRelativeTimeDe, getTintVisualTokens } from '../../utils/consumerFormat';
import { useModalFocusTrap } from '../../utils/useModalFocusTrap';
import { SPRING_BOUNCY } from '../../utils/motion';

interface MobileNoteActionSheetProps {
  note: VaultNote | null;
  folderName: string;
  onClose: () => void;
  onTogglePin: (note: VaultNote) => void;
  onShare: (note: VaultNote) => void;
  onDuplicate: (note: VaultNote) => void;
  onTogglePrivate: (note: VaultNote) => void;
  onDelete: (note: VaultNote) => void;
}

export function MobileNoteActionSheet({
  note,
  folderName,
  onClose,
  onTogglePin,
  onShare,
  onDuplicate,
  onTogglePrivate,
  onDelete,
}: MobileNoteActionSheetProps) {
  const dialogRef = useModalFocusTrap(Boolean(note), onClose);

  return (
    <AnimatePresence>
      {note && (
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
            aria-label={`Aktionen für ${note.title}`}
            tabIndex={-1}
            className="w-full rounded-t-3xl border-t border-[var(--aether-border)] bg-[var(--aether-surface)] p-5 pb-8 space-y-4 focus:outline-none"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            <div className="flex items-center gap-3">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base ${
                  getTintVisualTokens(note.tint).iconTile
                }`}
              >
                {note.icon || <FileText className="h-4 w-4" />}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                  {note.title}
                </div>
                <div className="text-xs text-zinc-500">
                  {folderName} · {formatRelativeTimeDe(note.updatedAt)}
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[var(--aether-border)] divide-y divide-[var(--aether-hairline)] text-sm">
              <button
                type="button"
                onClick={() => onTogglePin(note)}
                className="flex w-full min-h-[52px] items-center gap-3 px-4 py-3 text-left font-medium text-zinc-800 dark:text-zinc-100 active:bg-zinc-100 dark:active:bg-white/[0.05]"
              >
                <Pin className="h-4 w-4 text-amber-500" />
                {note.pinned ? 'Von Angepinnt lösen' : 'Oben anpinnen'}
              </button>
              <button
                type="button"
                onClick={() => onShare(note)}
                className="flex w-full min-h-[52px] items-center gap-3 px-4 py-3 text-left font-medium text-zinc-800 dark:text-zinc-100 active:bg-zinc-100 dark:active:bg-white/[0.05]"
              >
                <Share2 className="h-4 w-4 text-[var(--aether-accent)]" />
                Notiz teilen
              </button>
              <button
                type="button"
                onClick={() => onDuplicate(note)}
                className="flex w-full min-h-[52px] items-center gap-3 px-4 py-3 text-left font-medium text-zinc-800 dark:text-zinc-100 active:bg-zinc-100 dark:active:bg-white/[0.05]"
              >
                <CopyPlus className="h-4 w-4 text-zinc-400" />
                Notiz duplizieren
              </button>
              <button
                type="button"
                onClick={() => onTogglePrivate(note)}
                className="flex w-full min-h-[52px] items-center gap-3 px-4 py-3 text-left font-medium text-zinc-800 dark:text-zinc-100 active:bg-zinc-100 dark:active:bg-white/[0.05]"
              >
                <EyeOff className="h-4 w-4 text-rose-500" />
                {note.aiBlinded ? 'Privat-Schutz aufheben' : 'Als Privat schützen'}
              </button>
              <button
                type="button"
                onClick={() => onDelete(note)}
                className="flex w-full min-h-[52px] items-center gap-3 px-4 py-3 text-left font-medium text-rose-500 active:bg-rose-500/10"
              >
                <Trash2 className="h-4 w-4" />
                In den Papierkorb
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
