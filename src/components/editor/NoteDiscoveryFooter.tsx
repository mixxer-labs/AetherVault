import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronRight, Lightbulb, Link2, Plus } from 'lucide-react';
import type { VaultNote } from '../../types';
import type { RelatedNoteMatch } from '../../utils/knowledgePulse';
import { SPRING_SNAPPY } from '../../utils/motion';

interface NoteDiscoveryFooterProps {
  note: VaultNote;
  notes: VaultNote[];
  outgoingLinks: string[];
  relatedMatches: RelatedNoteMatch[];
  smartTagSuggestions: string[];
  backlinks: VaultNote[];
  unlinkedMentions: VaultNote[];
  backlinksOpen: boolean;
  readMode: boolean;
  onToggleBacklinks: () => void;
  onOpenNote: (id: string) => void;
  onFindOrCreateNoteByTitle: (title: string) => VaultNote;
  onAppendWikilink: (title: string) => void;
  onAddTag: (tag: string) => void;
}

export function NoteDiscoveryFooter({
  notes,
  outgoingLinks,
  relatedMatches,
  smartTagSuggestions,
  backlinks,
  unlinkedMentions,
  backlinksOpen,
  readMode,
  onToggleBacklinks,
  onOpenNote,
  onFindOrCreateNoteByTitle,
  onAppendWikilink,
  onAddTag,
}: NoteDiscoveryFooterProps) {
  return (
    <>
      {/* Outgoing Clickable Wikilinks */}
      {outgoingLinks.length > 0 && (
        <div className="mt-4 border-t border-slate-200/70 dark:border-white/[0.08] pt-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Link2 className="h-3.5 w-3.5" />
            Verlinkte Notizen in diesem Dokument
          </div>
          <div className="flex flex-wrap gap-2">
            {outgoingLinks.map((title) => {
              const target = notes.find(
                (n) => !n.deleted && n.title.toLowerCase() === title.toLowerCase()
              );
              return (
                <button
                  key={title}
                  type="button"
                  onClick={() => {
                    const resolved = target ?? onFindOrCreateNoteByTitle(title);
                    onOpenNote(resolved.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/25 bg-sky-500/[0.08] px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/15 transition-colors"
                >
                  <Link2 className="h-3 w-3" />
                  {title}
                  {!target && <span className="text-[10px] opacity-70">(erstellen)</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 100% Local Semantic Discovery: Related Notes & Smart Tag Suggestions */}
      {(relatedMatches.length > 0 || smartTagSuggestions.length > 0) && (
        <div
          data-no-print="true"
          className="mt-6 border-t border-slate-200/70 dark:border-white/[0.08] pt-4 space-y-3"
        >
          {relatedMatches.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                  Verwandte Gedanken (lokal erkannt)
                </span>
                <span className="text-[11px] text-zinc-400 tabular-nums">
                  {relatedMatches.length}
                </span>
              </div>
              <div className="space-y-1.5">
                {relatedMatches.map((match) => (
                  <div
                    key={match.note.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)]/70 px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenNote(match.note.id)}
                      className="min-w-0 flex-1 text-left group"
                    >
                      <div className="truncate font-medium text-zinc-800 dark:text-zinc-100 group-hover:text-[var(--aether-accent)] transition-colors">
                        {match.note.title}
                      </div>
                      {match.sharedTopics.length > 0 && (
                        <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                          Gemeinsam: {match.sharedTopics.join(' · ')}
                        </div>
                      )}
                    </button>

                    {!match.alreadyLinked && !readMode && (
                      <button
                        type="button"
                        onClick={() => onAppendWikilink(match.note.title)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--aether-border)] bg-[var(--aether-bg)]/60 px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:border-[var(--aether-accent)]/50 hover:text-[var(--aether-accent)] transition-colors"
                      >
                        <Link2 className="h-3 w-3" />
                        Verknüpfen
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {smartTagSuggestions.length > 0 && !readMode && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-zinc-400">Passende Tags:</span>
              {smartTagSuggestions.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onAddTag(tag)}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--aether-border)] px-2 py-0.5 font-medium text-zinc-600 dark:text-zinc-300 hover:border-[var(--aether-accent)]/50 hover:text-[var(--aether-accent)] transition-colors"
                >
                  <Plus className="h-2.5 w-2.5" />
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Backlinks & Unlinked Mentions */}
      <div className="mt-6 border-t border-slate-200/70 dark:border-white/[0.08] pt-4 pb-6">
        <button
          type="button"
          onClick={onToggleBacklinks}
          aria-expanded={backlinksOpen}
          className="flex w-full items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300"
        >
          <span>
            Backlinks ({backlinks.length}) · Unverlinkte Erwähnungen ({unlinkedMentions.length})
          </span>
          {backlinksOpen ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        <AnimatePresence initial={false}>
          {backlinksOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={SPRING_SNAPPY}
              className="overflow-hidden"
            >
              <div className="mt-3 space-y-2">
                {backlinks.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Noch keine eingehenden [[Wikilinks]] auf diese Notiz.
                  </p>
                ) : (
                  backlinks.map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => onOpenNote(src.id)}
                      className="flex w-full items-center justify-between rounded-xl border border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] px-3 py-2 text-left text-xs hover:border-sky-500/40 transition-colors"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-100">
                        {src.title}
                      </span>
                      <span className="text-slate-400">{src.objectType}</span>
                    </button>
                  ))
                )}

                {unlinkedMentions.length > 0 && (
                  <div className="pt-2">
                    <div className="mb-1.5 text-[11px] font-medium text-slate-400">
                      Unverlinkte Erwähnungen
                    </div>
                    {unlinkedMentions.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onOpenNote(m.id)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                      >
                        <span>{m.title}</span>
                        <span className="text-sky-500">Öffnen</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
