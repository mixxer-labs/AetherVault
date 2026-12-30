import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarDays,
  FileText,
  FolderSync,
  GitBranch,
  LayoutGrid,
  Lock,
  Mic,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Table2,
  Timer,
  Trash2,
  Waypoints,
  Wifi,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { NOTE_TEMPLATES } from '../utils/noteStats';
import { buildNoteDraftFromCapture, parseUniversalCapture } from '../utils/universalCapture';
import { useModalFocusTrap } from '../utils/useModalFocusTrap';
import { SPRING_BOUNCY } from '../utils/motion';
import { GlassSurface } from './GlassSurface';

interface PaletteItem {
  id: string;
  label: string;
  subtitle: string;
  group: 'Aktionen' | 'Vorlagen' | 'Notizen';
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  onOpenVoice?: () => void;
  onOpenImportHub?: () => void;
}

export function CommandPalette({ onOpenVoice, onOpenImportHub }: CommandPaletteProps) {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    notes,
    theme,
    toggleTheme,
    setViewMode,
    setSmartArea,
    createNote,
    createNoteFromTemplate,
    openNoteInEditor,
    lockVault,
    openSettings,
    setSecurityModalOpen,
    setP2pModalOpen,
    fuzzySearchNotes,
  } = useVault();
  const { toggleRunning, running, setPanelOpen } = useFocusTimer();
  const dialogRef = useModalFocusTrap(commandPaletteOpen, () => setCommandPaletteOpen(false));

  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery('');
      setSelectedIdx(0);
    }
  }, [commandPaletteOpen]);

  const items = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: 'act-new',
        label: 'Neue Notiz erstellen',
        subtitle: 'Öffnet direkt im Block-Editor',
        group: 'Aktionen',
        icon: <Plus className="h-4 w-4 text-[var(--aether-accent)]" />,
        run: () => {
          const n = createNote({ title: 'Neue Notiz' });
          openNoteInEditor(n.id);
        },
      },
      {
        id: 'act-voice',
        label: 'Sprachnotiz & Brain-Dump starten',
        subtitle: 'Sprechen oder frei schreiben – wird lokal strukturiert',
        group: 'Aktionen',
        icon: <Mic className="h-4 w-4 text-rose-500" />,
        run: () => onOpenVoice?.(),
      },
      {
        id: 'act-focus',
        label: running ? 'Deep-Focus Timer pausieren' : 'Deep-Focus Timer starten',
        subtitle: 'Pomodoro-Sprint mit offline Klangwelt',
        group: 'Aktionen',
        icon: <Timer className="h-4 w-4 text-[var(--aether-accent)]" />,
        run: () => {
          toggleRunning();
          setPanelOpen(true);
        },
      },
      {
        id: 'act-import-hub',
        label: 'Ordner-Sync, Kalender (.ics) & Offline-App',
        subtitle: 'Lokale Ordner verbinden, Termine importieren & PWA installieren',
        group: 'Aktionen',
        icon: <FolderSync className="h-4 w-4 text-emerald-500" />,
        run: () => onOpenImportHub?.(),
      },
      {
        id: 'act-cards',
        label: 'Ansicht: Karten (Alt + 1)',
        subtitle: 'Schnelleingabe & Masonry-Grid',
        group: 'Aktionen',
        icon: <LayoutGrid className="h-4 w-4" />,
        run: () => setViewMode('cards'),
      },
      {
        id: 'act-docs',
        label: 'Ansicht: Dokumente (Alt + 2)',
        subtitle: 'WYSIWYG-Block-Editor & Gliederung',
        group: 'Aktionen',
        icon: <FileText className="h-4 w-4" />,
        run: () => setViewMode('documents'),
      },
      {
        id: 'act-daily',
        label: 'Ansicht: Heute / Journal (Alt + 3)',
        subtitle: 'Tagesnotiz, Kalender & Erinnerungen',
        group: 'Aktionen',
        icon: <CalendarDays className="h-4 w-4" />,
        run: () => setViewMode('daily'),
      },
      {
        id: 'act-db',
        label: 'Ansicht: Datenbank (Alt + 4)',
        subtitle: 'Kanban, Tabelle & Galerie',
        group: 'Aktionen',
        icon: <Table2 className="h-4 w-4" />,
        run: () => setViewMode('database'),
      },
      {
        id: 'act-graph',
        label: 'Ansicht: Wissensgraph (Alt + 5)',
        subtitle: 'Interaktive Verbindungen & Tags',
        group: 'Aktionen',
        icon: <GitBranch className="h-4 w-4" />,
        run: () => setViewMode('graph'),
      },
      {
        id: 'act-canvas',
        label: 'Ansicht: Endlos-Canvas (Alt + 6)',
        subtitle: 'Freies Whiteboard für Ideen & Skizzen',
        group: 'Aktionen',
        icon: <Waypoints className="h-4 w-4" />,
        run: () => setViewMode('canvas'),
      },
      {
        id: 'act-p2p',
        label: 'Geräte verbinden (P2P-Sync)',
        subtitle: 'Direkter Abgleich per QR-Code ohne Cloud',
        group: 'Aktionen',
        icon: <Wifi className="h-4 w-4 text-[var(--aether-accent)]" />,
        run: () => setP2pModalOpen(true),
      },
      {
        id: 'act-settings',
        label: 'Einstellungen & Datenschutz (⌘,)',
        subtitle: 'Darstellung, Editor, Sicherheit, Sync & Daten',
        group: 'Aktionen',
        icon: <Settings className="h-4 w-4 text-zinc-500 dark:text-zinc-300" />,
        run: () => openSettings('general'),
      },
      {
        id: 'act-sec',
        label: 'Privatsphäre-Zentrum öffnen',
        subtitle: 'AES-256-GCM, Sicherheitsnummer & Export',
        group: 'Aktionen',
        icon: <ShieldCheck className="h-4 w-4 text-emerald-500" />,
        run: () => setSecurityModalOpen(true),
      },
      {
        id: 'act-trash',
        label: 'Papierkorb öffnen',
        subtitle: 'Gelöschte Notizen wiederherstellen oder entfernen',
        group: 'Aktionen',
        icon: <Trash2 className="h-4 w-4 text-zinc-400" />,
        run: () => {
          setSmartArea('trash');
          setViewMode('documents');
        },
      },
      {
        id: 'act-theme',
        label:
          theme === 'dark'
            ? 'Zum hellen Design wechseln'
            : 'Zum dunklen Design wechseln',
        subtitle: 'Erscheinungsbild umschalten',
        group: 'Aktionen',
        icon: theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />,
        run: () => toggleTheme(),
      },
      {
        id: 'act-lock',
        label: 'Tresor sperren (Cmd/Ctrl + L)',
        subtitle: 'Sofortige lokale Sperre aktivieren',
        group: 'Aktionen',
        icon: <Lock className="h-4 w-4 text-amber-500" />,
        run: () => lockVault(),
      },
    ];

    const templateItems: PaletteItem[] = NOTE_TEMPLATES.map((tpl) => ({
      id: `tpl-${tpl.id}`,
      label: `Vorlage: ${tpl.name}`,
      subtitle: tpl.description,
      group: 'Vorlagen',
      icon: tpl.icon ? (
        <span className="text-sm leading-none">{tpl.icon}</span>
      ) : (
        <Sparkles className="h-4 w-4 text-[var(--aether-accent)]" />
      ),
      run: () => createNoteFromTemplate(tpl.id),
    }));

    const q = query.trim().toLowerCase();
    const rawQuery = query.trim();
    const noteById = new Map(notes.map((n) => [n.id, n]));
    const noteItems: PaletteItem[] = q
      ? fuzzySearchNotes(rawQuery, 8)
          .map<PaletteItem | null>((hit) => {
            const n = noteById.get(hit.noteId);
            if (!n || n.deleted) return null;
            return {
              id: n.id,
              label: n.title,
              subtitle: hit.snippet
                ? `${hit.matchedFuzzy ? 'Ähnlich · ' : ''}${hit.snippet}`
                : `${n.objectType} · ${n.status}${n.aiBlinded ? ' · Privat' : ''}`,
              group: 'Notizen',
              icon: n.icon ? (
                <span className="text-sm leading-none">{n.icon}</span>
              ) : (
                <FileText className="h-4 w-4 text-zinc-400" />
              ),
              run: () => openNoteInEditor(n.id),
            };
          })
          .filter((item): item is PaletteItem => item !== null)
      : notes
          .filter((n) => !n.deleted)
          .slice(0, 6)
          .map((n) => ({
            id: n.id,
            label: n.title,
            subtitle: `${n.objectType} · ${n.status}${n.aiBlinded ? ' · Privat' : ''}`,
            group: 'Notizen' as const,
            icon: n.icon ? (
              <span className="text-sm leading-none">{n.icon}</span>
            ) : (
              <FileText className="h-4 w-4 text-zinc-400" />
            ),
            run: () => openNoteInEditor(n.id),
          }));

    const filteredTemplates = q
      ? templateItems.filter(
          (t) => t.label.toLowerCase().includes(q) || t.subtitle.toLowerCase().includes(q)
        )
      : templateItems;

    const filteredActions = q
      ? actions.filter(
          (a) => a.label.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)
        )
      : actions;

    const exactMatchExists =
      rawQuery.length > 0 &&
      notes.some((n) => !n.deleted && n.title.toLowerCase() === q);

    const parsedQuick = rawQuery.length >= 2 ? parseUniversalCapture(rawQuery) : null;
    const quickKindLabel =
      parsedQuick?.kind === 'task'
        ? 'Aufgabe'
        : parsedQuick?.kind === 'event'
          ? 'Termin'
          : 'Notiz';

    const quickCreateItem: PaletteItem[] =
      rawQuery.length >= 2 && !exactMatchExists && parsedQuick
        ? [
            {
              id: 'quick-create-query',
              label: `Neue ${quickKindLabel} „${parsedQuick.title || rawQuery}“ anlegen`,
              subtitle: [
                'Lokal erkannt',
                parsedQuick.dueDate,
                parsedQuick.timeLabel,
              ]
                .filter(Boolean)
                .join(' · '),
              group: 'Aktionen',
              icon: <Plus className="h-4 w-4 text-[var(--aether-accent)]" />,
              run: () => {
                const draft = buildNoteDraftFromCapture(parsedQuick, parsedQuick.kind);
                const created = createNote(draft);
                openNoteInEditor(created.id);
              },
            },
          ]
        : [];

    return [...noteItems.slice(0, 8), ...quickCreateItem, ...filteredTemplates, ...filteredActions];
  }, [
    notes,
    query,
    theme,
    fuzzySearchNotes,
    createNote,
    createNoteFromTemplate,
    openNoteInEditor,
    setViewMode,
    setSmartArea,
    toggleTheme,
    lockVault,
    openSettings,
    setP2pModalOpen,
    setSecurityModalOpen,
  ]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => (i + 1) % Math.max(1, items.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => (i - 1 + Math.max(1, items.length)) % Math.max(1, items.length));
    } else if (e.key === 'Enter' && items[selectedIdx]) {
      e.preventDefault();
      items[selectedIdx].run();
      setCommandPaletteOpen(false);
    } else if (e.key === 'Escape') {
      setCommandPaletteOpen(false);
    }
  };

  return (
    <AnimatePresence>
      {commandPaletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-zinc-950/55 px-4 pt-20"
          onClick={() => setCommandPaletteOpen(false)}
        >
          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={SPRING_BOUNCY}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Globale Command Palette"
            tabIndex={-1}
            className="w-full max-w-xl focus:outline-none"
          >
            <GlassSurface strong className="rounded-2xl overflow-hidden shadow-2xl">
              <div className="flex items-center gap-2.5 border-b border-zinc-200/70 dark:border-white/10 px-4 py-3.5">
                <Search className="h-4 w-4 text-zinc-400" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setSelectedIdx(0);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Notizen durchsuchen oder Aktion starten…"
                  aria-label="Command Palette Suche"
                  className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none"
                />
                <kbd className="rounded-md border border-zinc-200 dark:border-white/15 px-1.5 py-0.5 text-[10px] text-zinc-400">
                  ESC
                </kbd>
              </div>

              <div className="max-h-80 overflow-y-auto p-2 space-y-1">
                {items.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => {
                      item.run();
                      setCommandPaletteOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      idx === selectedIdx
                        ? 'bg-[var(--aether-accent-soft)] text-zinc-900 dark:text-white'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/50 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="shrink-0 text-zinc-500 dark:text-zinc-400">{item.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold">{item.label}</span>
                      <span className="block truncate text-[11px] text-zinc-400">
                        {item.subtitle}
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] text-zinc-400">{item.group}</span>
                  </button>
                ))}
                {items.length === 0 && (
                  <div className="p-6 text-center text-xs text-zinc-400">
                    Keine passenden Notizen oder Befehle gefunden.
                  </div>
                )}
              </div>
            </GlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
