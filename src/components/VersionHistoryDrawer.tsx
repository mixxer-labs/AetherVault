import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, Plus, RotateCcw, X } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { blocksToMarkdown } from '../services/markdownCodec';
import { useModalFocusTrap } from '../utils/useModalFocusTrap';
import { SPRING_BOUNCY, SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';

interface DiffLine {
  kind: 'same' | 'added' | 'removed';
  text: string;
}

function computeLineDiff(oldText: string, currentText: string): DiffLine[] {
  const oldLines = oldText.split('\n');
  const curLines = currentText.split('\n');
  const curSet = new Set(curLines);
  const oldSet = new Set(oldLines);
  const out: DiffLine[] = [];

  for (const line of oldLines) {
    if (!curSet.has(line)) {
      out.push({ kind: 'removed', text: line });
    }
  }
  for (const line of curLines) {
    if (!oldSet.has(line)) {
      out.push({ kind: 'added', text: line });
    } else {
      out.push({ kind: 'same', text: line });
    }
  }
  return out;
}

export function VersionHistoryDrawer() {
  const {
    notes,
    versionDrawerNoteId,
    setVersionDrawerNoteId,
    createManualSnapshot,
    restoreNoteVersion,
  } = useVault();

  const note = notes.find((n) => n.id === versionDrawerNoteId) ?? null;
  const dialogRef = useModalFocusTrap(Boolean(note), () => setVersionDrawerNoteId(null));
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);

  const activeVersion = useMemo(() => {
    if (!note || note.versions.length === 0) return null;
    return note.versions.find((v) => v.id === selectedVersionId) ?? note.versions[0];
  }, [note, selectedVersionId]);

  const diffLines = useMemo(() => {
    if (!note || !activeVersion) return [];
    const oldMd = blocksToMarkdown(activeVersion.blocks);
    const curMd = blocksToMarkdown(note.blocks);
    return computeLineDiff(oldMd, curMd);
  }, [note, activeVersion]);

  return (
    <AnimatePresence>
      {note && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-zinc-950/55"
          onClick={() => setVersionDrawerNoteId(null)}
        >
          <motion.div
            ref={dialogRef}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={SPRING_BOUNCY}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Lokale Zeitmaschine"
            tabIndex={-1}
            className="h-full w-full max-w-2xl p-3 focus:outline-none"
          >
            <GlassSurface strong className="flex h-full flex-col rounded-2xl overflow-hidden">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-white/10 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <Clock className="h-5 w-5 text-sky-500" />
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                      Lokale Zeitmaschine · {note.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Kompakte lokale Snapshots &amp; visueller Diff gegenüber der aktuellen Version
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    transition={SPRING_SNAPPY}
                    type="button"
                    onClick={() => createManualSnapshot(note.id, 'Manueller Snapshot')}
                    className="inline-flex items-center gap-1 rounded-xl bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-600 dark:text-sky-300 hover:bg-sky-500/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Snapshot erstellen
                  </motion.button>
                  <button
                    type="button"
                    aria-label="Zeitmaschine schließen"
                    onClick={() => setVersionDrawerNoteId(null)}
                    className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Body: Timeline Left + Visual Diff Right */}
              <div className="grid flex-1 min-h-0 grid-cols-1 md:grid-cols-12">
                <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-slate-200/70 dark:border-white/10 overflow-y-auto p-3 space-y-2">
                  {note.versions.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      Noch keine Snapshots gespeichert. Erstelle oben deinen ersten Snapshot oder
                      bearbeite die Notiz.
                    </div>
                  ) : (
                    note.versions.map((ver) => {
                      const isSel = activeVersion?.id === ver.id;
                      return (
                        <button
                          key={ver.id}
                          type="button"
                          onClick={() => setSelectedVersionId(ver.id)}
                          className={`w-full rounded-xl p-3 text-left text-xs transition-colors ${
                            isSel
                              ? 'bg-sky-500/15 text-slate-900 dark:text-white ring-1 ring-sky-500/35'
                              : 'hover:bg-slate-200/60 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold truncate">{ver.label}</span>
                            <span className="text-[10px] text-slate-400 shrink-0">{ver.author}</span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                            {new Date(ver.timestamp).toLocaleString('de-DE', {
                              dateStyle: 'short',
                              timeStyle: 'medium',
                            })}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {ver.blocks.length} Blöcke · Status: {ver.status}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="md:col-span-7 flex flex-col min-h-0 p-4">
                  {activeVersion ? (
                    <>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="text-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            Diff: Snapshot vs. Aktuell
                          </span>
                          <div className="text-[11px] text-slate-400">
                            Rot = im Snapshot enthalten · Grün = seitdem hinzugefügt
                          </div>
                        </div>
                        <motion.button
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          type="button"
                          onClick={() => {
                            restoreNoteVersion(note.id, activeVersion.id);
                            setVersionDrawerNoteId(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-600 transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Wiederherstellen
                        </motion.button>
                      </div>

                      <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-950/90 p-3 font-mono text-xs leading-relaxed">
                        {diffLines.map((line, i) => (
                          <div
                            key={i}
                            className={`px-2 py-0.5 rounded ${
                              line.kind === 'removed'
                                ? 'bg-rose-500/20 text-rose-200'
                                : line.kind === 'added'
                                  ? 'bg-emerald-500/20 text-emerald-200'
                                  : 'text-slate-400'
                            }`}
                          >
                            <span className="mr-2 select-none opacity-70">
                              {line.kind === 'removed' ? '−' : line.kind === 'added' ? '+' : ' '}
                            </span>
                            {line.text || ' '}
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
                      Wähle links eine Version für die Diff-Vorschau.
                    </div>
                  )}
                </div>
              </div>
            </GlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
