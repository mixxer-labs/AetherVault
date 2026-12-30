import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarPlus,
  Check,
  Download,
  FileUp,
  FolderSync,
  HardDrive,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { noteToMarkdown, parseMarkdownNote } from '../services/markdownCodec';
import {
  exportVaultAsMarkdownZip,
  importNotesFromZipArchive,
  parseExternalMarkdownNote,
  parseGoogleKeepJsonToNotes,
  parseNotionCsvToNotes,
} from '../services/vaultPortability';
import {
  calendarEventToNoteDraft,
  parseIcsEvents,
  type ParsedCalendarEvent,
} from '../utils/icsParser';
import { useModalFocusTrap } from '../utils/useModalFocusTrap';
import { SPRING_FLUID } from '../utils/motion';
import { GlassSurface } from './GlassSurface';
import { PWAInstallButton } from './PWAInstallButton';

interface LocalIntegrationsHubModalProps {
  open: boolean;
  onClose: () => void;
}

type HubTab = 'folder-sync' | 'calendar-ics' | 'universal-import';

interface DirectoryHandleLike {
  name: string;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
  }>;
  values: () => AsyncIterable<{
    kind: 'file' | 'directory';
    name: string;
    getFile?: () => Promise<File>;
  }>;
}

function sanitizeFilename(title: string): string {
  return (
    title
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'Notiz'
  );
}

export function LocalIntegrationsHubModal({ open, onClose }: LocalIntegrationsHubModalProps) {
  const {
    notes,
    folders,
    createNote,
    openNoteInEditor,
    exportMarkdownArchive,
    importMarkdownArchive,
    importExternalNotes,
    exportCurrentSnapshot,
    markBackupCompleted,
    pushToast,
  } = useVault();

  const dialogRef = useModalFocusTrap(open, onClose);
  const [tab, setTab] = useState<HubTab>('folder-sync');
  const [dirHandle, setDirHandle] = useState<DirectoryHandleLike | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  const [parsedEvents, setParsedEvents] = useState<ParsedCalendarEvent[]>([]);
  const [icsPaste, setIcsPaste] = useState('');
  const [importedUids, setImportedUids] = useState<Set<string>>(new Set());

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const icsInputRef = useRef<HTMLInputElement | null>(null);

  const fsAccessSupported = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
        'function',
    []
  );

  const activeNotes = useMemo(() => notes.filter((n) => !n.deleted), [notes]);

  const handlePickSyncFolder = async () => {
    setSyncStatus(null);
    const picker = (
      window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: string }) => Promise<DirectoryHandleLike>;
      }
    ).showDirectoryPicker;
    if (!picker) {
      setSyncStatus(
        'Direkter Ordner-Zugriff wird in diesem Browser-Kontext nicht unterstützt. Nutze einfach den 1-Klick Markdown-Export darunter.'
      );
      return;
    }
    try {
      const handle = await picker({ mode: 'readwrite' });
      setDirHandle(handle);
      setSyncStatus(`Ordner „${handle.name}“ verbunden – bereit zum Exportieren oder Einlesen.`);
    } catch {
      // User cancelled picker
    }
  };

  const handleExportToFolder = async () => {
    if (!dirHandle) return;
    setSyncBusy(true);
    try {
      let written = 0;
      for (const note of activeNotes) {
        const fileName = `${sanitizeFilename(note.title)} (${note.id.slice(-5)}).md`;
        const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(noteToMarkdown(note));
        await writable.close();
        written += 1;
      }
      setSyncStatus(`${written} Markdown-Dateien erfolgreich in „${dirHandle.name}“ geschrieben.`);
      pushToast('Ordner-Sync abgeschlossen', `${written} Notizen als .md exportiert.`, 'success');
    } catch {
      setSyncStatus('Schreibzugriff auf den Ordner wurde verweigert oder unterbrochen.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleImportFromFolder = async () => {
    if (!dirHandle) return;
    setSyncBusy(true);
    try {
      let imported = 0;
      const defaultFolderId = folders[0]?.id ?? 'f_alltag';
      for await (const entry of dirHandle.values()) {
        if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.md') && entry.getFile) {
          const file = await entry.getFile();
          const text = await file.text();
          const parsed = parseMarkdownNote(text, defaultFolderId);
          createNote({
            title: parsed.title,
            folderId: parsed.folderId,
            objectType: parsed.objectType,
            tags: parsed.tags,
            tint: parsed.tint,
            icon: parsed.icon,
            blocks: parsed.blocks,
          });
          imported += 1;
        }
      }
      setSyncStatus(
        imported > 0
          ? `${imported} Markdown-Notizen aus „${dirHandle.name}“ importiert.`
          : `Keine .md-Dateien im Ordner „${dirHandle.name}“ gefunden.`
      );
      if (imported > 0) {
        pushToast('Ordner importiert', `${imported} Notizen hinzugefügt.`, 'success');
      }
    } catch {
      setSyncStatus('Ordner konnte nicht gelesen werden.');
    } finally {
      setSyncBusy(false);
    }
  };

  const downloadBlob = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleParseIcsText = (raw: string) => {
    const events = parseIcsEvents(raw);
    setParsedEvents(events);
    setImportedUids(new Set());
    if (events.length === 0) {
      pushToast('Keine Termine gefunden', 'Bitte eine gültige .ics-Kalenderdatei wählen.', 'warning');
    }
  };

  const handleIcsFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const text = await files[0].text();
    setIcsPaste(text);
    handleParseIcsText(text);
  };

  const importCalendarEvent = (ev: ParsedCalendarEvent) => {
    const draft = calendarEventToNoteDraft(ev, `cal_${Date.now().toString(36)}`);
    const created = createNote({
      title: draft.title,
      objectType: draft.objectType,
      dueDate: draft.dueDate,
      reminderAt: draft.reminderAt,
      tags: draft.tags,
      icon: draft.icon,
      tint: 'sky',
      blocks: draft.blocks,
    });
    setImportedUids((prev) => new Set(prev).add(ev.uid));
    pushToast('Meeting-Notiz erstellt', `„${created.title}“ im Tresor gespeichert.`, 'success');
    return created.id;
  };

  const handleImportAllEvents = () => {
    let lastId: string | null = null;
    for (const ev of parsedEvents) {
      if (!importedUids.has(ev.uid)) {
        lastId = importCalendarEvent(ev);
      }
    }
    if (lastId) {
      openNoteInEditor(lastId);
      onClose();
    }
  };

  const handleExportMarkdownZip = () => {
    const zipBytes = exportVaultAsMarkdownZip(notes, folders);
    const ab = new ArrayBuffer(zipBytes.byteLength);
    new Uint8Array(ab).set(zipBytes);
    const blob = new Blob([ab], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aether-vault-markdown-${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    markBackupCompleted();
    pushToast(
      'Markdown-ZIP exportiert',
      `${activeNotes.length} Notizen inkl. Ordnerstruktur, Frontmatter & Anhängen gesichert.`,
      'success'
    );
  };

  const handleUniversalFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    let importedCount = 0;
    const defaultFolderId = folders[0]?.id ?? 'folder-alltag';
    const detectedSources = new Set<string>();

    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();

      if (lower.endsWith('.zip')) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const res = importNotesFromZipArchive(bytes, defaultFolderId, 'auto');
        if (res.notes.length > 0) {
          importedCount += importExternalNotes(res.notes, res.sourceDetected);
          detectedSources.add(res.sourceDetected);
        }
        if (res.warnings.length > 0) {
          pushToast('Import-Hinweis', res.warnings[0], 'warning');
        }
        continue;
      }

      const text = await file.text();

      if (lower.endsWith('.ics')) {
        const events = parseIcsEvents(text);
        for (const ev of events) {
          const draft = calendarEventToNoteDraft(ev, `imp_${Date.now().toString(36)}`);
          createNote({
            title: draft.title,
            objectType: draft.objectType,
            dueDate: draft.dueDate,
            reminderAt: draft.reminderAt,
            tags: draft.tags,
            icon: draft.icon,
            tint: 'sky',
            blocks: draft.blocks,
          });
          importedCount += 1;
        }
        detectedSources.add('Kalender (.ics)');
      } else if (lower.endsWith('.csv')) {
        const notionNotes = parseNotionCsvToNotes(text, defaultFolderId);
        if (notionNotes.length > 0) {
          importedCount += importExternalNotes(notionNotes, 'Notion (CSV)');
          detectedSources.add('Notion (CSV)');
        }
      } else if (lower.endsWith('.json')) {
        const keepNotes = parseGoogleKeepJsonToNotes(
          text,
          defaultFolderId,
          file.name.replace(/\.json$/i, '')
        );
        if (keepNotes.length > 0) {
          importedCount += importExternalNotes(keepNotes, 'Google Keep');
          detectedSources.add('Google Keep');
        }
      } else if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
        if (text.includes('============================================================')) {
          const res = importMarkdownArchive(text);
          importedCount += res;
        } else {
          const isNotion = /[\s_-][0-9a-f]{32}\.md$/i.test(file.name);
          const parsed = parseExternalMarkdownNote(
            text,
            file.name,
            defaultFolderId,
            isNotion ? 'notion' : 'obsidian'
          );
          importedCount += importExternalNotes([parsed], isNotion ? 'Notion' : 'Obsidian / Markdown');
        }
        detectedSources.add('Obsidian / Notion');
      } else if (lower.endsWith('.txt')) {
        const lines = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        createNote({
          title: file.name.replace(/\.txt$/i, ''),
          blocks: (lines.length > 0 ? lines : ['']).map((line, i) => ({
            id: `txt_${Date.now()}_${i}`,
            type: 'paragraph',
            content: line,
          })),
        });
        importedCount += 1;
      }
    }

    if (importedCount === 0) {
      pushToast(
        'Keine unterstützten Einträge erkannt',
        'Unterstützt werden Obsidian (.md/.zip), Notion (.md/.csv/.zip), Google Keep (.json/.zip), Text (.txt) und Kalender (.ics).',
        'warning'
      );
    }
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
            aria-label="Ordner-Sync, Kalender und Import"
            tabIndex={-1}
            className="relative z-10 w-full md:max-w-2xl focus:outline-none"
          >
            <GlassSurface
              strong
              className="rounded-t-3xl md:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[88dvh] overflow-y-auto"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                    Ordner-Sync, Kalender &amp; Import
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Arbeite nahtlos mit lokalen Cloud-Ordnern, Kalenderdateien und Markdown – ohne Kontozwang.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Import-Hub schließen"
                  onClick={onClose}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* 3-Tab Segmented Switch */}
              <div
                role="tablist"
                aria-label="Lokale Dienste"
                className="grid grid-cols-3 gap-1 rounded-2xl bg-zinc-200/70 dark:bg-white/[0.05] p-1 text-xs"
              >
                {(
                  [
                    { id: 'folder-sync', label: 'Ordner-Sync', icon: <FolderSync className="h-3.5 w-3.5" /> },
                    { id: 'calendar-ics', label: 'Kalender (.ics)', icon: <CalendarPlus className="h-3.5 w-3.5" /> },
                    { id: 'universal-import', label: 'Import & App', icon: <FileUp className="h-3.5 w-3.5" /> },
                  ] as const
                ).map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(item.id)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 font-medium transition-all ${
                        active
                          ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs ring-1 ring-black/[0.06] dark:ring-white/[0.12] font-semibold'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: LOCAL CLOUD FOLDER SYNC */}
              {tab === 'folder-sync' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/55 p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]">
                        <HardDrive className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                          Eigener Ordner (iCloud, Drive Desktop, Dropbox, Obsidian)
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                          Wähle einen beliebigen Ordner auf deinem Gerät. Alle Notizen werden als offene,
                          zukunftssichere Markdown-Dateien (.md) gespeichert – ganz ohne Cloud-Login oder
                          Drittanbieter-Zugriff.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handlePickSyncFolder}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
                      >
                        <FolderSync className="h-3.5 w-3.5" />
                        {dirHandle ? `Ordner wechseln (${dirHandle.name})` : 'Lokalen Ordner verbinden'}
                      </button>

                      {dirHandle && (
                        <>
                          <button
                            type="button"
                            disabled={syncBusy}
                            onClick={handleExportToFolder}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:border-[var(--aether-accent)]/50 transition-colors"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            Alle {activeNotes.length} Notizen schreiben
                          </button>
                          <button
                            type="button"
                            disabled={syncBusy}
                            onClick={handleImportFromFolder}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:border-[var(--aether-accent)]/50 transition-colors"
                          >
                            <Download className="h-3.5 w-3.5" />
                            .md-Dateien einlesen
                          </button>
                        </>
                      )}
                    </div>

                    {!fsAccessSupported && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Hinweis: Direktes Ordner-Schreiben wird in Chromium-Desktop-Browsern unterstützt.
                        Unten kannst du deinen gesamten Tresor jederzeit sofort in jedem Browser sichern.
                      </p>
                    )}

                    {syncStatus && (
                      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                        {syncStatus}
                      </div>
                    )}
                  </div>

                  {/* Universal Portable Snapshots */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={handleExportMarkdownZip}
                      className="flex items-start gap-3 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] p-3.5 text-left hover:border-[var(--aether-accent)]/50 transition-colors"
                    >
                      <Download className="mt-0.5 h-4 w-4 shrink-0 text-[var(--aether-accent)]" />
                      <div>
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Markdown-ZIP (.zip)
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          Verlustarmer Export inkl. Ordnern, Frontmatter &amp; Anhängen
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const md = exportMarkdownArchive();
                        downloadBlob(
                          md,
                          `aether-vault-markdown-${new Date().toISOString().slice(0, 10)}.md`,
                          'text/markdown;charset=utf-8'
                        );
                        pushToast('Markdown-Paket geladen', 'Bereit für iCloud, Drive oder Archiv.', 'success');
                      }}
                      className="flex items-start gap-3 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] p-3.5 text-left hover:border-zinc-300 dark:hover:border-white/20 transition-colors"
                    >
                      <Download className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                      <div>
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Einzeldatei (.md)
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          Kompaktes Klartext-Archiv
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const snapshot = exportCurrentSnapshot();
                        const sanitizedExport = {
                          ...snapshot,
                          mcpPolicy: snapshot.mcpPolicy
                            ? { ...snapshot.mcpPolicy, bearerToken: '' }
                            : undefined,
                        };
                        const json = JSON.stringify(sanitizedExport, null, 2);
                        downloadBlob(
                          json,
                          `aether-vault-backup-${new Date().toISOString().slice(0, 10)}.json`,
                          'application/json'
                        );
                        pushToast('Tresor-Sicherung geladen', 'Vollständiges Backup (ohne Sitzungs-Tokens) gespeichert.', 'success');
                      }}
                      className="flex items-start gap-3 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] p-3.5 text-left hover:border-zinc-300 dark:hover:border-white/20 transition-colors"
                    >
                      <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      <div>
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Tresor-Backup (.json)
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          Inkl. Ordner, Canvas &amp; Historie
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 2: CALENDAR (.ICS) TO MEETING NOTES */}
              {tab === 'calendar-ics' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-bg)]/55 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                          Kalender-Termine (.ics) in Meeting-Notizen wandeln
                        </h3>
                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                          Funktioniert mit Apple Kalender, Outlook &amp; Google Kalender-Exporten – rein lokal.
                        </p>
                      </div>
                      <input
                        ref={icsInputRef}
                        type="file"
                        accept=".ics,text/calendar"
                        className="hidden"
                        onChange={(e) => void handleIcsFileSelect(e.target.files)}
                      />
                      <button
                        type="button"
                        onClick={() => icsInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90 transition-opacity"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        .ics-Datei wählen
                      </button>
                    </div>

                    <textarea
                      rows={3}
                      value={icsPaste}
                      onChange={(e) => setIcsPaste(e.target.value)}
                      placeholder="Oder .ics-Kalendertext hier einfügen (BEGIN:VCALENDAR …)"
                      aria-label="ICS Kalenderinhalt einfügen"
                      className="w-full resize-none rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3 py-2 font-mono text-[11px] text-zinc-700 dark:text-zinc-200 placeholder:text-zinc-400 focus:border-[var(--aether-accent)]/60 focus:outline-none"
                    />

                    {icsPaste.trim() && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleParseIcsText(icsPaste)}
                          className="rounded-xl border border-[var(--aether-border)] bg-[var(--aether-surface)] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:border-[var(--aether-accent)]/50"
                        >
                          Termine auslesen
                        </button>
                      </div>
                    )}
                  </div>

                  {parsedEvents.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 tabular-nums">
                          {parsedEvents.length} erkannte{' '}
                          {parsedEvents.length === 1 ? 'Termin' : 'Termine'}
                        </span>
                        <button
                          type="button"
                          onClick={handleImportAllEvents}
                          className="inline-flex items-center gap-1 rounded-xl bg-[var(--aether-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90"
                        >
                          Alle als Meeting-Notiz anlegen
                        </button>
                      </div>

                      <div className="divide-y divide-[var(--aether-hairline)] overflow-hidden rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)]">
                        {parsedEvents.map((ev) => {
                          const done = importedUids.has(ev.uid);
                          return (
                            <div
                              key={ev.uid}
                              className="flex items-center justify-between gap-3 px-4 py-3"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                  {ev.summary}
                                </div>
                                <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                                  {ev.dateIso ?? 'Ohne Datum'}
                                  {ev.startIso?.includes('T')
                                    ? ` · ${ev.startIso.slice(11, 16)}`
                                    : ''}
                                  {ev.location ? ` · ${ev.location}` : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={done}
                                onClick={() => importCalendarEvent(ev)}
                                className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                                  done
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                    : 'border border-[var(--aether-border)] hover:border-[var(--aether-accent)]/50 text-zinc-700 dark:text-zinc-200'
                                }`}
                              >
                                {done ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    Übernommen
                                  </>
                                ) : (
                                  'Als Notiz'
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: UNIVERSAL FILE DROP & INSTALLABLE OFFLINE APP */}
              {tab === 'universal-import' && (
                <div className="space-y-4">
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleUniversalFiles(e.dataTransfer.files);
                    }}
                    className="rounded-2xl border border-dashed border-[var(--aether-border)] bg-[var(--aether-bg)]/50 p-6 text-center space-y-2.5"
                  >
                    <FileUp className="mx-auto h-7 w-7 text-[var(--aether-accent)]" />
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Obsidian, Notion &amp; Google Keep importieren
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Unterstützt Obsidian (.md / .zip), Notion (Markdown, CSV-Datenbanken &amp; .zip), Google Keep (Takeout .json / .zip), Text (.txt) und Kalender (.ics) – 100 % lokal.
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".md,.markdown,.csv,.json,.zip,.txt,.ics"
                      className="hidden"
                      onChange={(e) => void handleUniversalFiles(e.target.files)}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-[var(--aether-accent)] px-4 py-2 text-xs font-semibold text-[var(--aether-accent-contrast)] hover:opacity-90"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Dateien oder ZIP auswählen
                    </button>
                  </div>

                  {/* Native Offline PWA Card */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--aether-border)] bg-[var(--aether-surface)] p-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--aether-accent-soft)] text-[var(--aether-accent)]">
                        <Smartphone className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Aether Vault als echte Offline-App nutzen
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          Lädt blitzschnell vom Dock oder Homescreen – selbst im Flugmodus.
                        </div>
                      </div>
                    </div>
                    <PWAInstallButton variant="compact" />
                  </div>
                </div>
              )}
            </GlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
