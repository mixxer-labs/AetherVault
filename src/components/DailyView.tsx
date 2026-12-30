import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  BellRing,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  Lightbulb,
  Plus,
  RotateCcw,
  Timer,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { getTodayIso } from '../data/seedVault';
import { platformAdapter } from '../services/platformAdapter';
import {
  computeDailyProgress,
  getTintVisualTokens,
  stripWikilinkBrackets,
} from '../utils/consumerFormat';
import { getIntlLocale, getTimeOfDayGreetingLocalized } from '../i18n';
import {
  computeSerendipitySpotlight,
  findNotesFromOneYearAgo,
} from '../utils/knowledgePulse';
import { SPRING_SNAPPY } from '../utils/motion';
import { BlockEditor } from './BlockEditor';
import { GlassSurface } from './GlassSurface';
import { ProgressRing } from './ProgressRing';

export function DailyView() {
  const {
    notes,
    locale,
    getOrCreateDailyNote,
    rolloverOpenTasksToDaily,
    createNote,
    updateNote,
    openNoteInEditor,
    pushToast,
  } = useVault();

  const todayIso = getTodayIso();
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Quick local reminder form & quick task capture
  const [remTitle, setRemTitle] = useState('');
  const [remTime, setRemTime] = useState(`${todayIso}T18:00`);
  const [quickTask, setQuickTask] = useState('');

  const greeting = getTimeOfDayGreetingLocalized(locale, new Date().getHours());
  const intlLocale = getIntlLocale(locale);
  const dailyProgress = useMemo(() => computeDailyProgress(notes), [notes]);
  const spotlight = useMemo(() => computeSerendipitySpotlight(notes), [notes]);
  const oneYearAgoNotes = useMemo(
    () => findNotesFromOneYearAgo(notes, new Date(`${selectedDate}T12:00:00`)),
    [notes, selectedDate]
  );
  const { todayFocusMinutes, running: focusRunning, toggleRunning: toggleFocus, setPanelOpen: setFocusPanelOpen } =
    useFocusTimer();

  const handleAddQuickTask = (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickTask.trim();
    if (!text) return;
    const targetDaily = getOrCreateDailyNote(selectedDate);
    updateNote(targetDaily.id, {
      blocks: [
        ...targetDaily.blocks,
        {
          id: `qt_${Date.now().toString(36)}`,
          type: 'todo',
          checked: false,
          content: text,
        },
      ],
    });
    setQuickTask('');
    pushToast('Aufgabe ergänzt', `In Tagesnotiz (${selectedDate}) gespeichert.`, 'success');
  };

  const dailyNote = useMemo(
    () => notes.find((n) => n.dailyDate === selectedDate && !n.deleted) ?? null,
    [notes, selectedDate]
  );

  // Local reminders across all notes
  const reminders = useMemo(
    () =>
      notes
        .filter((n) => !n.deleted && n.reminderAt)
        .sort((a, b) => (a.reminderAt ?? '').localeCompare(b.reminderAt ?? '')),
    [notes]
  );

  // Interactive open tasks across all vault notes
  const openTasks = useMemo(() => {
    const items: { noteId: string; noteTitle: string; blockId: string; content: string }[] = [];
    for (const n of notes) {
      if (n.deleted) continue;
      for (const b of n.blocks) {
        if (b.type === 'todo' && !b.checked && b.content.trim()) {
          items.push({
            noteId: n.id,
            noteTitle: n.title,
            blockId: b.id,
            content: b.content,
          });
        }
      }
    }
    return items;
  }, [notes]);

  const toggleVaultTask = (noteId: string, blockId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    updateNote(noteId, {
      blocks: target.blocks.map((b) =>
        b.id === blockId ? { ...b, checked: !b.checked } : b
      ),
    });
  };

  // Calendar grid dates
  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: { iso: string; day: number }[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ iso: '', day: 0 });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [calendarMonth]);

  const datesWithActivity = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) {
      if (n.deleted) continue;
      if (n.dailyDate) set.add(n.dailyDate);
      if (n.dueDate) set.add(n.dueDate);
      if (n.reminderAt) set.add(n.reminderAt.slice(0, 10));
    }
    return set;
  }, [notes]);

  const handleAddReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remTime) return;
    createNote({
      title: remTitle.trim(),
      objectType: 'Aufgabe',
      tint: 'amber',
      reminderAt: remTime,
      dueDate: remTime.slice(0, 10),
      blocks: [
        {
          id: `rem_${Date.now()}`,
          type: 'todo',
          checked: false,
          content: remTitle.trim(),
        },
      ],
    });
    setRemTitle('');
    pushToast(
      'Lokale Erinnerung angelegt',
      `Fällig am ${new Date(remTime).toLocaleString('de-DE')}.`,
      'success'
    );
  };

  const handleEnableBrowserNotifications = async () => {
    const res = await platformAdapter.notifications.requestPermission();
    if (res === 'granted') {
      pushToast(
        'Browser-Benachrichtigungen aktiv',
        'Lokale Erinnerungen erscheinen auch im System.',
        'success'
      );
    } else {
      pushToast('Hinweis', 'In-App-Erinnerungen bleiben vollständig lokal aktiv.', 'info');
    }
  };

  const formattedSelectedDate = new Date(`${selectedDate}T12:00:00`).toLocaleDateString(intlLocale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Warm Consumer Daily Briefing Header */}
      <GlassSurface className="rounded-2xl px-5 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {formattedSelectedDate}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.015em] text-zinc-900 dark:text-zinc-50">
              {selectedDate === todayIso ? greeting : 'Tagesfokus'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {dailyProgress.openTodos === 0
                ? 'Alle offenen Aufgaben sind erledigt.'
                : `${dailyProgress.openTodos} offene ${
                    dailyProgress.openTodos === 1 ? 'Aufgabe' : 'Aufgaben'
                  } · ${reminders.length} ${
                    reminders.length === 1 ? 'Erinnerung' : 'Erinnerungen'
                  }`}
              {todayFocusMinutes > 0 ? ` · ${todayFocusMinutes} Min. Fokus heute` : ''}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-3 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/60 px-3.5 py-2.5">
              <ProgressRing
                percent={dailyProgress.percent}
                size={48}
                strokeWidth={4.5}
                label={`${dailyProgress.completedTodos} von ${dailyProgress.totalTodos} Aufgaben erledigt`}
              />
              <div className="text-xs tabular-nums">
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {dailyProgress.completedTodos} / {dailyProgress.totalTodos}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Erledigt</div>
              </div>
            </div>

            <motion.button
              whileTap={{ scale: 0.97 }}
              transition={SPRING_SNAPPY}
              type="button"
              onClick={() => {
                if (!focusRunning) toggleFocus();
                setFocusPanelOpen(true);
              }}
              className="hidden md:inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--aether-accent)] hover:opacity-90 transition-opacity"
            >
              <Timer className="h-3.5 w-3.5" />
              {focusRunning ? 'Fokus läuft' : '25m Fokus'}
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.97 }}
              transition={SPRING_SNAPPY}
              type="button"
              onClick={() => rolloverOpenTasksToDaily(selectedDate)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3.5 py-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-white/20 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[var(--aether-accent)]" />
              Offene übernehmen
            </motion.button>
          </div>
        </div>
      </GlassSurface>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Rail: Mini Calendar, Open Tasks & Local Reminders */}
        <div className="lg:col-span-4 space-y-4">
          {/* Mini Month Calendar */}
          <GlassSurface className="rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <CalendarDays className="h-4 w-4 text-[var(--aether-accent)]" />
                <span>
                  {calendarMonth.toLocaleDateString('de-DE', {
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {selectedDate !== todayIso && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(todayIso);
                      const now = new Date();
                      setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                    }}
                    className="rounded-lg bg-[var(--aether-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--aether-accent)] hover:opacity-85 transition-opacity"
                  >
                    Heute
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Vorheriger Monat"
                  onClick={() =>
                    setCalendarMonth(
                      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1)
                    )
                  }
                  className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/10"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Nächster Monat"
                  onClick={() =>
                    setCalendarMonth(
                      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1)
                    )
                  }
                  className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/10"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-zinc-400 mb-1">
              {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 text-xs tabular-nums">
              {calendarDays.map((cell, i) => {
                if (!cell.iso) return <div key={`empty-${i}`} />;
                const isSelected = cell.iso === selectedDate;
                const isToday = cell.iso === todayIso;
                const hasDot = datesWithActivity.has(cell.iso);
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(cell.iso)}
                    className={`relative flex h-8 flex-col items-center justify-center rounded-lg transition-colors ${
                      isSelected
                        ? 'bg-[var(--aether-accent)] text-[var(--aether-accent-contrast)] font-semibold'
                        : isToday
                          ? 'bg-[var(--aether-accent-soft)] text-[var(--aether-accent)] font-semibold'
                          : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                    }`}
                  >
                    <span>{cell.day}</span>
                    {hasDot && (
                      <span
                        className={`h-1 w-1 rounded-full ${
                          isSelected ? 'bg-[var(--aether-accent-contrast)]' : 'bg-[var(--aether-accent)]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </GlassSurface>

          {/* Interactive Open Tasks Card */}
          <GlassSurface className="rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <CheckSquare className="h-4 w-4 text-[var(--aether-accent)]" />
                <span>Offene Aufgaben</span>
              </div>
              <span className="text-xs font-medium text-zinc-400 tabular-nums">
                {openTasks.length}
              </span>
            </div>

            <form onSubmit={handleAddQuickTask} className="flex items-center gap-1.5">
              <input
                type="text"
                value={quickTask}
                onChange={(e) => setQuickTask(e.target.value)}
                placeholder="Aufgabe für heute…"
                aria-label="Schnelle Aufgabe für Tagesnotiz"
                className="flex-1 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/70 px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-[var(--aether-accent)]/60 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Aufgabe hinzufügen"
                className="inline-flex items-center justify-center rounded-xl bg-[var(--aether-accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </form>

            {openTasks.length === 0 ? (
              <p className="py-2 text-center text-xs text-zinc-400">
                Alle Aufgaben im Tresor sind erledigt.
              </p>
            ) : (
              <div className="divide-y divide-[var(--aether-hairline)]">
                {openTasks.slice(0, 6).map((task) => (
                  <div
                    key={`${task.noteId}-${task.blockId}`}
                    className="group flex items-start gap-2.5 py-2.5 first:pt-1 last:pb-0"
                  >
                    <button
                      type="button"
                      aria-label={`Aufgabe erledigen: ${task.content}`}
                      onClick={() => toggleVaultTask(task.noteId, task.blockId)}
                      className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-md border border-zinc-300 dark:border-zinc-600 text-transparent hover:border-[var(--aether-accent)] hover:text-[var(--aether-accent)] transition-colors"
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openNoteInEditor(task.noteId)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-100 group-hover:text-[var(--aether-accent)] transition-colors">
                        {stripWikilinkBrackets(task.content)}
                      </div>
                      <div className="truncate text-[11px] text-zinc-400">{task.noteTitle}</div>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </GlassSurface>

          {/* Independent Local Reminders */}
          <GlassSurface className="rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <Bell className="h-4 w-4 text-amber-500" />
                <span>Erinnerungen</span>
              </div>
              <button
                type="button"
                onClick={handleEnableBrowserNotifications}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
                title="Optionale lokale Browser-Benachrichtigung aktivieren"
              >
                <BellRing className="h-3.5 w-3.5" />
                Hinweis
              </button>
            </div>

            <form onSubmit={handleAddReminder} className="space-y-2">
              <input
                type="text"
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="Woran möchtest du erinnert werden?"
                aria-label="Erinnerung Titel"
                className="w-full rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/70 px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-[var(--aether-accent)]/60 focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <input
                  type="datetime-local"
                  value={remTime}
                  onChange={(e) => setRemTime(e.target.value)}
                  aria-label="Erinnerungsdatum und Uhrzeit"
                  className="flex-1 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/70 px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-100"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Setzen
                </button>
              </div>
            </form>

            <div className="space-y-1.5 pt-1">
              {reminders.length === 0 ? (
                <p className="text-xs text-zinc-400">Keine aktiven Erinnerungen gesetzt.</p>
              ) : (
                reminders.map((rem) => {
                  const isOverdue =
                    Boolean(rem.reminderAt) && new Date(rem.reminderAt!).getTime() < Date.now();
                  return (
                    <button
                      key={rem.id}
                      type="button"
                      onClick={() => openNoteInEditor(rem.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                        isOverdue
                          ? 'border-rose-500/35 bg-rose-500/[0.06] hover:border-rose-500/55'
                          : 'border-[var(--aether-border)] bg-[var(--aether-bg)]/40 hover:border-amber-500/40'
                      }`}
                    >
                      <span className="truncate font-medium text-zinc-800 dark:text-zinc-100">
                        {rem.title}
                      </span>
                      <span
                        className={`shrink-0 text-[11px] tabular-nums ${
                          isOverdue
                            ? 'font-semibold text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {isOverdue ? 'Fällig · ' : ''}
                        {rem.reminderAt
                          ? new Date(rem.reminderAt).toLocaleString('de-DE', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <p className="border-t border-[var(--aether-hairline)] pt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              {locale === 'en'
                ? 'Honest note: Browser/PWA reminders are not guaranteed when the app is completely closed.'
                : 'Ehrlicher Hinweis: Erinnerungen einer PWA sind bei geschlossener App nicht garantiert.'}
            </p>
          </GlassSurface>

          {/* On This Day — Notes from 1+ Year Ago */}
          <GlassSurface className="rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5 text-[var(--aether-accent)]" />
                <span>{locale === 'en' ? 'One year ago' : 'Vor einem Jahr'}</span>
              </span>
              {oneYearAgoNotes.length > 0 && (
                <span className="tabular-nums text-[11px] text-zinc-400">
                  {oneYearAgoNotes.length}
                </span>
              )}
            </div>
            {oneYearAgoNotes.length === 0 ? (
              <p className="text-[11px] leading-relaxed text-zinc-400">
                {locale === 'en'
                  ? 'No notes from this time last year yet. Older entries appear here automatically.'
                  : 'Noch keine Notiz von vor einem Jahr an diesem Datum. Ältere Einträge erscheinen hier automatisch.'}
              </p>
            ) : (
              <div className="space-y-2">
                {oneYearAgoNotes.slice(0, 3).map((item) => (
                  <button
                    key={item.note.id}
                    type="button"
                    onClick={() => openNoteInEditor(item.note.id)}
                    className="group flex w-full items-start gap-3 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/50 p-3 text-left hover:border-[var(--aether-accent)]/40 transition-colors"
                  >
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm leading-none ${
                        getTintVisualTokens(item.note.tint).iconTile
                      }`}
                      aria-hidden="true"
                    >
                      {item.note.icon ? item.note.icon : <FileText className="h-3.5 w-3.5" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[var(--aether-accent)] transition-colors">
                        {item.note.title}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {item.yearsAgo === 1
                          ? locale === 'en'
                            ? `1 year ago · ${item.matchedDateIso}`
                            : `Vor 1 Jahr · ${item.matchedDateIso}`
                          : locale === 'en'
                            ? `${item.yearsAgo} years ago · ${item.matchedDateIso}`
                            : `Vor ${item.yearsAgo} Jahren · ${item.matchedDateIso}`}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </GlassSurface>

          {/* Local Serendipity Knowledge Pulse ("Aus deinem Archiv") */}
          {spotlight && (
            <GlassSurface className="rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                <span>Aus deinem Archiv</span>
              </div>
              <button
                type="button"
                onClick={() => openNoteInEditor(spotlight.note.id)}
                className="group flex w-full items-start gap-3 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/50 p-3 text-left hover:border-[var(--aether-accent)]/40 transition-colors"
              >
                <span
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm leading-none ${
                    getTintVisualTokens(spotlight.note.tint).iconTile
                  }`}
                  aria-hidden="true"
                >
                  {spotlight.note.icon ? spotlight.note.icon : <FileText className="h-3.5 w-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[var(--aether-accent)] transition-colors">
                    {spotlight.note.title}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                    {spotlight.reason}
                  </span>
                </span>
              </button>
            </GlassSurface>
          )}
        </div>

        {/* Right Main Area: Daily Note Editor */}
        <div className="lg:col-span-8 min-h-[560px]">
          {dailyNote ? (
            <BlockEditor note={dailyNote} />
          ) : (
            <GlassSurface className="flex h-full min-h-[460px] flex-col items-center justify-center rounded-2xl p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]">
                <CalendarDays className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                Tagesnotiz für {formattedSelectedDate}
              </h3>
              <p className="mt-1.5 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
                Ein ruhiges Blatt für deine wichtigsten Gedanken, Termine und Aufgaben des Tages.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_SNAPPY}
                  type="button"
                  onClick={() => getOrCreateDailyNote(selectedDate)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-4 py-2.5 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
                >
                  <Plus className="h-4 w-4" />
                  Tagesnotiz öffnen
                </motion.button>
                <button
                  type="button"
                  onClick={() => rolloverOpenTasksToDaily(selectedDate)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-4 py-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-white/20 transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Mit offenen Aufgaben starten
                </button>
              </div>
            </GlassSurface>
          )}
        </div>
      </div>
    </div>
  );
}
