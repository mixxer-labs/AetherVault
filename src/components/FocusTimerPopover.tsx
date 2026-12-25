import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CloudRain,
  Link2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import { useFocusTimer } from '../context/FocusTimerContext';
import { useVault } from '../context/VaultContext';
import {
  computeFocusProgress,
  FOCUS_PRESETS,
  formatFocusCountdown,
  type AmbientSoundscape,
} from '../utils/focusTimer';
import { SPRING_SNAPPY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';
import { ProgressRing } from './ProgressRing';

const SOUNDSCAPES: { id: AmbientSoundscape; label: string; icon: React.ReactNode }[] = [
  { id: 'off', label: 'Stille', icon: <VolumeX className="h-3.5 w-3.5" /> },
  { id: 'rain', label: 'Regen', icon: <CloudRain className="h-3.5 w-3.5" /> },
  { id: 'brown', label: 'Rauschen', icon: <Waves className="h-3.5 w-3.5" /> },
];

export function FocusTimerPopover() {
  const {
    preset,
    totalSeconds,
    remainingSeconds,
    running,
    soundscape,
    linkedNoteTitle,
    todayFocusMinutes,
    panelOpen,
    setPanelOpen,
    selectPreset,
    toggleRunning,
    resetTimer,
    setSoundscape,
    linkNote,
  } = useFocusTimer();

  const { notes, activeNoteId } = useVault();
  const activeNote = notes.find((n) => n.id === activeNoteId && !n.deleted) ?? null;

  const formatted = formatFocusCountdown(remainingSeconds);
  const progress = computeFocusProgress(totalSeconds, remainingSeconds);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setPanelOpen(!panelOpen)}
        aria-expanded={panelOpen}
        aria-label={running ? `Fokus-Timer läuft: ${formatted}` : 'Fokus-Timer öffnen'}
        title="Deep-Focus Timer & Klangwelt"
        className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
          running
            ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)] ring-1 ring-[var(--aether-accent)]/30'
            : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100'
        }`}
      >
        <Timer className="h-3.5 w-3.5 shrink-0" />
        <span className="tabular-nums font-mono">{running ? formatted : 'Fokus'}</span>
      </button>

      <AnimatePresence>
        {panelOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setPanelOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.98 }}
              transition={SPRING_SNAPPY}
              className="absolute right-0 top-10 z-40 w-[336px]"
            >
              <GlassSurface strong className="rounded-2xl p-4 shadow-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                      Deep-Focus Timer
                    </h3>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                      Heute fokussiert: {todayFocusMinutes} Min.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Fokus-Timer schließen"
                    onClick={() => setPanelOpen(false)}
                    className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Countdown Dial */}
                <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/60 px-4 py-3.5">
                  <div className="flex items-center gap-3.5">
                    <ProgressRing
                      percent={progress}
                      size={56}
                      strokeWidth={4.5}
                      label={`${preset.label}: ${formatted} verbleibend`}
                    />
                    <div>
                      <div
                        data-testid="focus-countdown-value"
                        className="font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white tabular-nums"
                      >
                        {formatted}
                      </div>
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                        {preset.label} · {preset.minutes} Min.
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleRunning}
                      aria-label={running ? 'Timer pausieren' : 'Timer starten'}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] hover:opacity-90 active:scale-95 transition-all shadow-xs"
                    >
                      {running ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4 translate-x-[1px]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={resetTimer}
                      aria-label="Timer zurücksetzen"
                      title="Zurücksetzen"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Preset Switcher */}
                <div className="grid grid-cols-4 gap-1 rounded-xl bg-zinc-200/60 dark:bg-white/[0.04] p-1">
                  {FOCUS_PRESETS.map((p) => {
                    const active = preset.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => selectPreset(p.id)}
                        className={`rounded-lg py-1.5 text-[11px] font-medium transition-all tabular-nums ${
                          active
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs ring-1 ring-black/[0.06] dark:ring-white/[0.12] font-semibold'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                        }`}
                      >
                        {p.minutes}m
                      </button>
                    );
                  })}
                </div>

                {/* Offline Ambient Soundscape */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    Klangwelt (100 % offline erzeugt)
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {SOUNDSCAPES.map((s) => {
                      const active = soundscape === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSoundscape(s.id)}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-[var(--aether-accent)]/40 bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]'
                              : 'border-[var(--aether-border)] bg-[var(--aether-surface)] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                          }`}
                        >
                          {s.icon}
                          <span className="truncate">{s.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Link Current Note */}
                <div className="flex items-center justify-between gap-2 border-t border-[var(--aether-hairline)] pt-2.5 text-xs">
                  {linkedNoteTitle ? (
                    <>
                      <span className="flex min-w-0 items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                        <Link2 className="h-3.5 w-3.5 shrink-0 text-[var(--aether-accent)]" />
                        <span className="truncate">{linkedNoteTitle}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => linkNote(null, null)}
                        className="shrink-0 text-[11px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                      >
                        Lösen
                      </button>
                    </>
                  ) : activeNote ? (
                    <button
                      type="button"
                      onClick={() => linkNote(activeNote.id, activeNote.title)}
                      className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--aether-accent)] hover:underline truncate"
                    >
                      <Link2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Mit „{activeNote.title}“ verknüpfen</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-zinc-400">
                      Sanfter Klang ertönt nach Ablauf.
                    </span>
                  )}
                </div>
              </GlassSurface>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
