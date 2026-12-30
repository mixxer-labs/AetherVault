import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckSquare,
  FileText,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { getSpeechLocale } from '../i18n';
import { SPRING_FLUID, SPRING_SNAPPY } from '../utils/motion';
import {
  deriveTitleFromTranscript,
  parseSpokenTextToBlocks,
  type VoiceStructureMode,
} from '../utils/voiceBlocks';
import { useModalFocusTrap } from '../utils/useModalFocusTrap';
import { GlassSurface } from './GlassSurface';

interface VoiceCaptureModalProps {
  open: boolean;
  onClose: () => void;
  targetNoteId?: string | null;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const VOICE_CLOUD_CONSENT_KEY = 'aether:voice_browser_speech_consent_v1';

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function supportsProcessLocally(Ctor: (new () => SpeechRecognitionLike) | null): boolean {
  if (!Ctor) return false;
  try {
    return 'processLocally' in Ctor.prototype;
  } catch {
    return false;
  }
}

export function VoiceCaptureModal({ open, onClose, targetNoteId = null }: VoiceCaptureModalProps) {
  const { notes, folders, selectedFolderId, createNote, updateNote, openNoteInEditor, pushToast, locale, t } =
    useVault();
  const dialogRef = useModalFocusTrap(open, onClose);
  const speechLang = getSpeechLocale(locale);

  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [mode, setMode] = useState<VoiceStructureMode>('auto');
  const [folderId, setFolderId] = useState<string>('');
  const [listening, setListening] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [cloudSpeechConsented, setCloudSpeechConsented] = useState<boolean>(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(VOICE_CLOUD_CONSENT_KEY) === 'granted';
    } catch {
      return false;
    }
  });
  const [showConsentPrompt, setShowConsentPrompt] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechCtor = useMemo(() => getSpeechRecognitionCtor(), []);
  const speechSupported = Boolean(speechCtor);
  const localSpeechSupported = useMemo(() => supportsProcessLocally(speechCtor), [speechCtor]);

  const targetNote = useMemo(
    () => (targetNoteId ? notes.find((n) => n.id === targetNoteId && !n.deleted) ?? null : null),
    [notes, targetNoteId]
  );

  useEffect(() => {
    if (!open) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      setInterimText('');
      setShowConsentPrompt(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const combinedText = `${transcript}${interimText ? ` ${interimText}` : ''}`.trim();

  const preview = useMemo(
    () => parseSpokenTextToBlocks(combinedText, mode, 'preview'),
    [combinedText, mode]
  );

  const startRecognitionNow = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechNotice(
        'Dieser Browser bietet keine direkte Spracherkennung. Tippe deine Gedanken direkt ein – oder nutze die Systemtastatur (Hinweis: Tastatur-Diktat kann je nach Gerät ebenfalls Cloud-Dienste nutzen).'
      );
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = speechLang;
      rec.continuous = true;
      rec.interimResults = true;
      if ('processLocally' in rec || localSpeechSupported) {
        rec.processLocally = true;
      }
      rec.onresult = (ev) => {
        let finalChunk = '';
        let interim = '';
        for (let i = 0; i < ev.results.length; i++) {
          const res = ev.results[i];
          const text = res[0]?.transcript ?? '';
          if (res.isFinal) finalChunk += `${text} `;
          else interim += text;
        }
        if (finalChunk.trim()) {
          setTranscript((prev) => `${prev ? `${prev.trim()} ` : ''}${finalChunk.trim()}`);
        }
        setInterimText(interim.trim());
      };
      rec.onerror = (ev) => {
        setListening(false);
        if (ev.error === 'not-allowed') {
          setSpeechNotice('Mikrofonzugriff wurde abgelehnt. Du kannst stattdessen direkt eintippen.');
        } else if (ev.error === 'language-not-supported' || ev.error === 'service-not-allowed') {
          setSpeechNotice(
            'Lokale Spracherkennung steht in diesem Browser für Deutsch nicht bereit. Tippe deinen Text direkt ein.'
          );
        } else {
          setSpeechNotice('Spracherkennung pausiert – du kannst direkt weiter bearbeiten oder tippen.');
        }
      };
      rec.onend = () => {
        setListening(false);
        setInterimText('');
      };
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setSpeechNotice('Mikrofon konnte nicht gestartet werden. Tippe deine Gedanken einfach direkt ein.');
    }
  };

  const toggleListening = () => {
    setSpeechNotice(null);
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    if (!speechSupported) {
      setSpeechNotice(
        'Dieser Browser bietet keine direkte Spracherkennung. Tippe deine Notiz direkt ein – das Textfeld arbeitet vollständig offline.'
      );
      return;
    }

    // Require explicit one-time consent before invoking browser SpeechRecognition
    if (!cloudSpeechConsented) {
      setShowConsentPrompt(true);
      return;
    }

    startRecognitionNow();
  };

  const grantConsentAndStart = () => {
    setCloudSpeechConsented(true);
    setShowConsentPrompt(false);
    try {
      localStorage.setItem(VOICE_CLOUD_CONSENT_KEY, 'granted');
    } catch {
      // ignore storage restrictions
    }
    startRecognitionNow();
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!combinedText) return;

    const { blocks, resolvedMode } = parseSpokenTextToBlocks(
      combinedText,
      mode,
      `vc_${Date.now().toString(36)}`
    );

    if (targetNote) {
      updateNote(targetNote.id, {
        blocks: [...targetNote.blocks, ...blocks],
      });
      pushToast(
        'Eingefügt',
        `${blocks.length} ${blocks.length === 1 ? 'Block' : 'Blöcke'} in „${targetNote.title}“ ergänzt.`,
        'success'
      );
    } else {
      const title = customTitle.trim() || deriveTitleFromTranscript(combinedText);
      const created = createNote({
        title,
        folderId: folderId || selectedFolderId || folders[0]?.id,
        objectType: resolvedMode === 'checklist' ? 'Aufgabe' : 'Notiz',
        icon: resolvedMode === 'checklist' ? '✅' : '🎙️',
        tags: ['sprachnotiz'],
        blocks,
      });
      openNoteInEditor(created.id);
      pushToast(
        resolvedMode === 'checklist' ? 'Checkliste erstellt' : 'Sprachnotiz gespeichert',
        `${blocks.length} ${blocks.length === 1 ? 'Eintrag' : 'Einträge'} lokal im Tresor.`,
        'success'
      );
    }

    setTranscript('');
    setInterimText('');
    setCustomTitle('');
    setMode('auto');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50"
          />

          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={SPRING_FLUID}
            role="dialog"
            aria-modal="true"
            aria-label={t('voice.title')}
            tabIndex={-1}
            className="relative z-10 w-full md:max-w-lg focus:outline-none"
          >
            <GlassSurface
              strong
              className="rounded-t-3xl md:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[88dvh] overflow-y-auto"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                    {targetNote ? `„${targetNote.title}“` : t('voice.title')}
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Sprich oder tippe frei – die Strukturierung in Absätze &amp; Checklisten erfolgt lokal im Browser.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={t('common.close')}
                  onClick={onClose}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Live Mic Control Strip */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/60 p-3">
                <div className="flex items-center gap-3 min-w-0">
                  <motion.button
                    whileTap={{ scale: 0.93 }}
                    transition={SPRING_SNAPPY}
                    type="button"
                    onClick={toggleListening}
                    aria-label={listening ? 'Aufnahme stoppen' : 'Sprachdiktat starten'}
                    className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-colors shadow-xs ${
                      listening
                        ? 'bg-rose-500 text-white'
                        : 'bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] hover:opacity-90'
                    }`}
                  >
                    {listening ? (
                      <Square className="h-4 w-4 fill-current" />
                    ) : speechSupported ? (
                      <Mic className="h-5 w-5" />
                    ) : (
                      <MicOff className="h-5 w-5" />
                    )}
                  </motion.button>

                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {listening
                        ? `Listening (${speechLang})…`
                        : speechSupported
                          ? 'Tippen zum Diktieren'
                          : 'Direkt-Eingabe bereit'}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {listening
                        ? 'Sprich z. B. „Erstens Milch, zweitens Steuer…“'
                        : localSpeechSupported
                          ? 'Browser-Spracherkennung mit lokalem Modus (processLocally) angefordert; Notiz wird lokal gespeichert.'
                          : speechSupported
                            ? 'Hinweis: Browser-Spracherkennung kann Audio an Dienste des Browser-Anbieters senden. Notizen bleiben lokal.'
                            : 'Textfeld arbeitet vollständig offline. Hinweis: Systemtastatur-Diktat kann Cloud-Dienste nutzen.'}
                    </div>
                  </div>
                </div>

                {listening && (
                  <div className="flex items-end gap-1 pr-1" aria-hidden="true">
                    {[12, 20, 14, 22, 10].map((h, i) => (
                      <motion.span
                        key={i}
                        animate={{ scaleY: [0.4, 1, 0.5] }}
                        transition={{
                          repeat: Infinity,
                          duration: 0.7 + i * 0.1,
                          ease: 'easeInOut',
                        }}
                        style={{ height: h }}
                        className="w-1 rounded-full bg-rose-500 origin-bottom"
                      />
                    ))}
                  </div>
                )}
              </div>

              {showConsentPrompt && (
                <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs space-y-2.5">
                  <div className="font-semibold text-amber-800 dark:text-amber-200">
                    {t('voice.consentTitle')}
                  </div>
                  <p className="text-amber-800/90 dark:text-amber-200/90 leading-relaxed">
                    {localSpeechSupported
                      ? 'Aether Vault fordert den lokalen Modus (processLocally) deines Browsers an. Je nach Browser-Version und installiertem Sprachpaket kann der Browser dennoch auf Dienste des Browser- oder Betriebssystem-Anbieters zurückgreifen. Die fertige Notiz speichert Aether Vault ausschließlich lokal.'
                      : 'Dieser Browser bietet keine garantierte Offline-Spracherkennung (processLocally). Beim Diktieren kann der Browser dein Audio zur Transkription an Server des Browser- oder Betriebssystem-Anbieters senden. Die fertige Notiz speichert Aether Vault ausschließlich lokal.'}
                  </p>
                  <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80">
                    Für vollständig offline erfasste Inhalte tippe einfach direkt in das Textfeld unten. (Auch Tastatur-Diktat kann je nach Geräteeinstellung Cloud-Dienste verwenden.)
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={grantConsentAndStart}
                      className="rounded-xl bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 transition-colors"
                    >
                      {t('voice.consentAgree')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowConsentPrompt(false)}
                      className="rounded-xl border border-amber-500/30 px-3 py-1.5 font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-500/10"
                    >
                      Lieber offline tippen
                    </button>
                  </div>
                </div>
              )}

              {speechNotice && (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                  {speechNotice}
                </div>
              )}

              <form onSubmit={handleSave} className="space-y-3">
                {/* Structure Mode Switch */}
                <div className="flex items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label="Strukturierungs-Modus"
                    className="inline-flex rounded-xl bg-zinc-200/70 dark:bg-white/[0.05] p-1 text-xs"
                  >
                    {(
                      [
                        { id: 'auto', label: 'Automatisch', icon: <Sparkles className="h-3 w-3" /> },
                        { id: 'note', label: 'Notiz', icon: <FileText className="h-3 w-3" /> },
                        { id: 'checklist', label: 'Checkliste', icon: <CheckSquare className="h-3 w-3" /> },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="tab"
                        aria-selected={mode === m.id}
                        onClick={() => setMode(m.id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition-all ${
                          mode === m.id
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs ring-1 ring-black/[0.06] dark:ring-white/[0.12]'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {m.icon}
                        <span>{m.label}</span>
                      </button>
                    ))}
                  </div>

                  {combinedText && (
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {preview.blocks.length}{' '}
                      {preview.resolvedMode === 'checklist' ? 'Aufgaben' : 'Absätze'}
                    </span>
                  )}
                </div>

                {!targetNote && (
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Titel (optional – wird sonst automatisch gewählt)"
                    aria-label="Titel der Sprachnotiz"
                    className="w-full rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3.5 py-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-[var(--aether-accent)]/60 focus:outline-none"
                  />
                )}

                <textarea
                  rows={5}
                  value={combinedText}
                  onChange={(e) => {
                    setTranscript(e.target.value);
                    setInterimText('');
                  }}
                  placeholder="z. B. Erstens Einkaufen gehen, zweitens Steuerbelege sortieren, drittens Zahnarzt anrufen…"
                  aria-label="Gesprochener oder getippter Text"
                  className="w-full resize-none rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3.5 py-3 text-sm leading-relaxed text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-[var(--aether-accent)]/60 focus:outline-none"
                />

                {!targetNote && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {folders.map((folder) => {
                      const active = (folderId || selectedFolderId || folders[0]?.id) === folder.id;
                      return (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => setFolderId(folder.id)}
                          className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)] font-semibold'
                              : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          {folder.name}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 border-t border-[var(--aether-hairline)] pt-3">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl px-3.5 py-2 text-xs font-medium text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/[0.06]"
                  >
                    Abbrechen
                  </button>
                  <button
                    type="submit"
                    disabled={!combinedText}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-4 py-2 text-xs font-semibold text-[var(--aether-accent-contrast)] disabled:opacity-40 hover:opacity-90 transition-opacity"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {targetNote
                      ? 'In Notiz einfügen'
                      : preview.resolvedMode === 'checklist'
                        ? 'Als Checkliste speichern'
                        : 'Als Notiz speichern'}
                  </button>
                </div>
              </form>
            </GlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
