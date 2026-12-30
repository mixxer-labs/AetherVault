import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { NoteBlock } from '../../types';
import { SPRING_FLUID } from '../../utils/motion';
import { GlassSurface } from '../GlassSurface';

interface NoteOutlineSidebarProps {
  open: boolean;
  headings: NoteBlock[];
  onClose: () => void;
  onFocusBlock: (blockId: string) => void;
}

export function NoteOutlineSidebar({
  open,
  headings,
  onClose,
  onFocusBlock,
}: NoteOutlineSidebarProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, width: 0 }}
          animate={{ opacity: 1, width: 224 }}
          exit={{ opacity: 0, width: 0 }}
          transition={SPRING_FLUID}
          className="hidden lg:block shrink-0 overflow-hidden"
        >
          <GlassSurface className="h-full rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Gliederung</span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Gliederung schließen"
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {headings.length === 0 ? (
              <p className="text-xs text-slate-400">
                Füge Überschriften (#, ##, ###) hinzu, um eine Gliederung zu sehen.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {headings.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => onFocusBlock(h.id)}
                      className={`block w-full truncate text-left text-slate-600 dark:text-slate-300 hover:text-sky-500 transition-colors ${
                        h.type === 'h2' ? 'pl-2.5' : h.type === 'h3' ? 'pl-5 text-[11px]' : 'font-medium'
                      }`}
                    >
                      {h.content || 'Unbenannte Überschrift'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </GlassSurface>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
