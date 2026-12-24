import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  BellRing,
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { getTodayIso } from '../data/seedVault';
import { platformAdapter } from '../services/platformAdapter';
import { SPRING_SNAPPY } from '../utils/motion';
import { BlockEditor } from './BlockEditor';
import { GlassSurface } from './GlassSurface';

export function DailyView() {
  const {
    notes,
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
    pushToast('Lokale Erinnerung angelegt', `Fällig am ${new Date(remTime).toLocaleString('de-DE')}.`, 'success');
  };

  const handleEnableBrowserNotifications = async () => {
    const res = await platformAdapter.notifications.requestPermission();
    if (res === 'granted') {
      pushToast('Browser-Benachrichtigungen aktiv', 'Lokale Erinnerungen erscheinen auch im System.', 'success');
    } else {
      pushToast('Hinweis', 'In-App-Erinnerungen bleiben vollständig lokal aktiv.', 'info');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pb-8">
      {/* Left Rail: Mini Calendar & Local Reminders */}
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
                  className="rounded-lg border border-[var(--aether-border)] px-2 py-0.5 text-[11px] font-medium text-[var(--aether-accent)] hover:bg-[var(--aether-accent-soft)] transition-colors"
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

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-400 mb-1">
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
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold'
                      : isToday
                        ? 'bg-zinc-900/10 dark:bg-white/10 text-zinc-900 dark:text-zinc-100 font-semibold'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                  }`}
                >
                  <span>{cell.day}</span>
                  {hasDot && (
                    <span
                      className={`h-1 w-1 rounded-full ${
                        isSelected ? 'bg-white dark:bg-zinc-900' : 'bg-[var(--aether-accent)]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* 1-Click Task Rollover */}
          <div className="mt-4 border-t border-zinc-200/70 dark:border-white/[0.08] pt-3">
            <motion.button
              whileTap={{ scale: 0.97 }}
              transition={SPRING_SNAPPY}
              type="button"
              onClick={() => rolloverOpenTasksToDaily(selectedDate)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900/[0.06] dark:bg-white/[0.07] px-3 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-900/[0.11] dark:hover:bg-white/[0.12] transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Offene Aufgaben in Tagesnotiz übernehmen
            </motion.button>
          </div>
        </GlassSurface>

        {/* Interactive Open Tasks Card */}
        <GlassSurface className="rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              <CheckSquare className="h-4 w-4 text-[var(--aether-accent)]" />
              <span>Offene Aufgaben</span>
            </div>
            <span className="text-xs text-zinc-400 tabular-nums">{openTasks.length}</span>
          </div>

          <form onSubmit={handleAddQuickTask} className="flex items-center gap-1.5">
            <input
              type="text"
              value={quickTask}
              onChange={(e) => setQuickTask(e.target.value)}
              placeholder="Schnelle Aufgabe hinzufügen…"
              aria-label="Schnelle Aufgabe für Tagesnotiz"
              className="flex-1 rounded-lg border border-zinc-200 dark:border-white/10 bg-white/70 dark:bg-zinc-900/70 px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[var(--aether-accent)]/35"
            />
            <button
              type="submit"
              aria-label="Aufgabe hinzufügen"
              className="inline-flex items-center justify-center rounded-lg bg-[var(--aether-accent)] px-2.5 py-1.5 text-xs font-medium text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </form>

          {openTasks.length === 0 ? (
            <p className="text-xs text-zinc-400">Alle Aufgaben im Tresor sind erledigt.</p>
          ) : (
            <div className="divide-y divide-zinc-200/60 dark:divide-white/[0.05]">
              {openTasks.slice(0, 6).map((task) => (
                <div
                  key={`${task.noteId}-${task.blockId}`}
                  className="flex items-start gap-2.5 py-2 first:pt-0.5 last:pb-0"
                >
                  <button
                    type="button"
                    aria-label={`Aufgabe erledigen: ${task.content}`}
                    onClick={() => toggleVaultTask(task.noteId, task.blockId)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border border-zinc-400 dark:border-zinc-600 hover:border-emerald-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => openNoteInEditor(task.noteId)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:underline">
                      {task.content}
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
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Bell className="h-4 w-4 text-amber-500" />
              <span>Lokale Erinnerungen</span>
            </div>
            <button
              type="button"
              onClick={handleEnableBrowserNotifications}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10"
              title="Optionale lokale Browser-Benachrichtigung aktivieren"
            >
              <BellRing className="h-3.5 w-3.5" />
              System-Hinweis
            </button>
          </div>

          <form onSubmit={handleAddReminder} className="space-y-2">
            <input
              type="text"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="Neue lokale Erinnerung…"
              aria-label="Erinnerung Titel"
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
            <div className="flex items-center gap-2">
              <input
                type="datetime-local"
                value={remTime}
                onChange={(e) => setRemTime(e.target.value)}
                aria-label="Erinnerungsdatum und Uhrzeit"
                className="flex-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/70 px-2 py-1.5 text-xs text-slate-800 dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 dark:bg-zinc-100 px-3 py-1.5 text-xs font-medium text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
              >
                <Plus className="h-3.5 w-3.5" />
                Setzen
              </button>
            </div>
          </form>

          <div className="space-y-2 pt-1">
            {reminders.length === 0 ? (
              <p className="text-xs text-slate-400">Keine aktiven Erinnerungen gesetzt.</p>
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
                        : 'border-zinc-200/70 dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.03] hover:border-amber-500/40'
                    }`}
                  >
                    <span className="truncate font-medium text-zinc-800 dark:text-zinc-100">
                      {rem.title}
                    </span>
                    <span
                      className={`shrink-0 text-[11px] tabular-nums ${
                        isOverdue
                          ? 'font-medium text-rose-600 dark:text-rose-400'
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
        </GlassSurface>
      </div>

      {/* Right Main Area: Daily Note Editor */}
      <div className="lg:col-span-8 min-h-[540px]">
        {dailyNote ? (
          <BlockEditor note={dailyNote} />
        ) : (
          <GlassSurface className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl p-8 text-center">
            <CalendarDays className="h-9 w-9 text-zinc-400" />
            <h3 className="mt-3 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              Tagesnotiz für{' '}
              {new Date(`${selectedDate}T12:00:00`).toLocaleDateString('de-DE', {
                weekday: 'long',
                day: '2-digit',
                month: 'long',
              })}
            </h3>
            <p className="mt-1 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
              Erstelle die lokale Tagesnotiz für dieses Datum oder übernimm offene Aufgaben direkt.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <motion.button
                whileTap={{ scale: 0.96 }}
                transition={SPRING_SNAPPY}
                type="button"
                onClick={() => getOrCreateDailyNote(selectedDate)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-4 py-2 text-xs font-medium text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
              >
                <Plus className="h-4 w-4" />
                Tagesnotiz öffnen
              </motion.button>
              <button
                type="button"
                onClick={() => rolloverOpenTasksToDaily(selectedDate)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-white/15 px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Mit offenen Aufgaben starten
              </button>
            </div>
          </GlassSurface>
        )}
      </div>
    </div>
  );
}
