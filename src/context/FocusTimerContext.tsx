import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getTodayIso } from '../data/seedVault';
import {
  FOCUS_PRESETS,
  recordFocusSession,
  type AmbientSoundscape,
  type FocusDailyLog,
  type FocusPreset,
} from '../utils/focusTimer';

const STORAGE_FOCUS_LOG_KEY = 'aether:focus_daily_log_v1';
const LEGACY_STORAGE_FOCUS_LOG_KEY = 'aether_focus_daily_log_v1';

interface FocusTimerContextValue {
  preset: FocusPreset;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  soundscape: AmbientSoundscape;
  linkedNoteId: string | null;
  linkedNoteTitle: string | null;
  todayFocusMinutes: number;
  todayFocusSessions: number;
  panelOpen: boolean;
  setPanelOpen: (v: boolean) => void;
  selectPreset: (presetId: string) => void;
  toggleRunning: () => void;
  resetTimer: () => void;
  setSoundscape: (s: AmbientSoundscape) => void;
  linkNote: (noteId: string | null, noteTitle: string | null) => void;
}

const FocusTimerContext = createContext<FocusTimerContextValue | null>(null);

/**
 * Pure Web Audio API offline ambient soundscape synthesizer (zero external network assets).
 */
class LocalSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  start(mode: AmbientSoundscape) {
    this.stop();
    if (mode === 'off') return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (mode === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 2.4;
      }
    } else {
      // Soft Rain (pink-filtered noise)
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
        b6 = white * 0.115926;
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = mode === 'brown' ? 320 : 1200;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(mode === 'brown' ? 0.12 : 0.09, ctx.currentTime + 0.6);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.source = src;
    this.gain = gain;
  }

  stop() {
    try {
      if (this.source) {
        this.source.stop();
        this.source.disconnect();
      }
      if (this.gain) {
        this.gain.disconnect();
      }
    } catch {
      // ignore already stopped nodes
    }
    this.source = null;
    this.gain = null;
  }

  playCompletionChime() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      g.gain.setValueAtTime(0.001, now + idx * 0.14);
      g.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.9);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.95);
    });
  }
}

export function FocusTimerProvider({
  children,
  onSessionComplete,
}: {
  children: React.ReactNode;
  onSessionComplete?: (preset: FocusPreset, linkedTitle: string | null) => void;
}) {
  const [preset, setPreset] = useState<FocusPreset>(FOCUS_PRESETS[0]);
  const [remainingSeconds, setRemainingSeconds] = useState(FOCUS_PRESETS[0].minutes * 60);
  const [running, setRunning] = useState(false);
  const [soundscape, setSoundscapeState] = useState<AmbientSoundscape>('off');
  const [linkedNoteId, setLinkedNoteId] = useState<string | null>(null);
  const [linkedNoteTitle, setLinkedNoteTitle] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  const [dailyLog, setDailyLog] = useState<FocusDailyLog>(() => {
    try {
      const current = localStorage.getItem(STORAGE_FOCUS_LOG_KEY);
      if (current) return JSON.parse(current) as FocusDailyLog;
      const legacy = localStorage.getItem(LEGACY_STORAGE_FOCUS_LOG_KEY);
      if (legacy) {
        localStorage.setItem(STORAGE_FOCUS_LOG_KEY, legacy);
        localStorage.removeItem(LEGACY_STORAGE_FOCUS_LOG_KEY);
        return JSON.parse(legacy) as FocusDailyLog;
      }
      return {};
    } catch {
      return {};
    }
  });

  const audioRef = useRef<LocalSoundscapeEngine | null>(null);
  if (!audioRef.current) {
    audioRef.current = new LocalSoundscapeEngine();
  }

  const onCompleteRef = useRef(onSessionComplete);
  onCompleteRef.current = onSessionComplete;

  // Persist focus log locally only when entries exist
  useEffect(() => {
    try {
      if (Object.keys(dailyLog).length > 0) {
        localStorage.setItem(STORAGE_FOCUS_LOG_KEY, JSON.stringify(dailyLog));
      }
    } catch {
      // ignore storage quota
    }
  }, [dailyLog]);

  // Manage ambient soundscape lifecycle tied to running state
  useEffect(() => {
    if (running && soundscape !== 'off') {
      audioRef.current?.start(soundscape);
    } else {
      audioRef.current?.stop();
    }
    return () => {
      audioRef.current?.stop();
    };
  }, [running, soundscape]);

  // Countdown tick
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setRunning(false);
          audioRef.current?.stop();
          audioRef.current?.playCompletionChime();
          if (preset.kind === 'focus') {
            setDailyLog((curr) => recordFocusSession(curr, preset.minutes, getTodayIso()));
          }
          onCompleteRef.current?.(preset, linkedNoteTitle);
          return preset.minutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, preset, linkedNoteTitle]);

  const selectPreset = useCallback((presetId: string) => {
    const found = FOCUS_PRESETS.find((p) => p.id === presetId) ?? FOCUS_PRESETS[0];
    setPreset(found);
    setRemainingSeconds(found.minutes * 60);
    setRunning(false);
  }, []);

  const toggleRunning = useCallback(() => {
    setRunning((r) => !r);
  }, []);

  const resetTimer = useCallback(() => {
    setRunning(false);
    setRemainingSeconds(preset.minutes * 60);
  }, [preset]);

  const linkNote = useCallback((noteId: string | null, noteTitle: string | null) => {
    setLinkedNoteId(noteId);
    setLinkedNoteTitle(noteTitle);
  }, []);

  const todayStats = dailyLog[getTodayIso()] ?? { minutes: 0, sessions: 0 };

  return (
    <FocusTimerContext.Provider
      value={{
        preset,
        totalSeconds: preset.minutes * 60,
        remainingSeconds,
        running,
        soundscape,
        linkedNoteId,
        linkedNoteTitle,
        todayFocusMinutes: todayStats.minutes,
        todayFocusSessions: todayStats.sessions,
        panelOpen,
        setPanelOpen,
        selectPreset,
        toggleRunning,
        resetTimer,
        setSoundscape: setSoundscapeState,
        linkNote,
      }}
    >
      {children}
    </FocusTimerContext.Provider>
  );
}

export function useFocusTimer(): FocusTimerContextValue {
  const ctx = useContext(FocusTimerContext);
  if (!ctx) throw new Error('useFocusTimer must be used within FocusTimerProvider');
  return ctx;
}
