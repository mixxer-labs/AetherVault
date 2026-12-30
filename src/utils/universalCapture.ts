import type { CardTint, NoteBlock, ObjectType } from '../types';

/**
 * Lokale, deterministische Universal-Eingabe ohne KI:
 * Erkennt Text automatisch als Notiz, Aufgabe oder Termin (DE & EN)
 * inkl. Datum, Uhrzeit, Checklisten-Punkten und #Tags — jederzeit mit 1 Tap korrigierbar.
 */

export type CaptureKind = 'note' | 'task' | 'event';

export interface ParsedUniversalCapture {
  kind: CaptureKind;
  title: string;
  cleanedText: string;
  dueDate?: string; // YYYY-MM-DD
  reminderAt?: string; // YYYY-MM-DDTHH:mm
  timeLabel?: string; // HH:mm
  todos: string[];
  tags: string[];
  reason: 'explicit-prefix' | 'date-and-time' | 'event-keyword' | 'task-cue' | 'default-note';
}

const WEEKDAY_MAP: Record<string, number> = {
  sonntag: 0,
  so: 0,
  sunday: 0,
  sun: 0,
  montag: 1,
  mo: 1,
  monday: 1,
  mon: 1,
  dienstag: 2,
  di: 2,
  tuesday: 2,
  tue: 2,
  mittwoch: 3,
  mi: 3,
  wednesday: 3,
  wed: 3,
  donnerstag: 4,
  do: 4,
  thursday: 4,
  thu: 4,
  freitag: 5,
  fr: 5,
  friday: 5,
  fri: 5,
  samstag: 6,
  sa: 6,
  saturday: 6,
  sat: 6,
};

const TASK_PREFIX_RE = /^(?:todo|aufgabe|task|erinnerung|remind(?:\s+me)?|\[[ xX]?\]|-\s*\[[ xX]?\])\s*[:\-–]?\s*/i;
const EVENT_PREFIX_RE = /^(?:termin|meeting|event|kalender|appointment|besprechung|call)\s*[:\-–]?\s*/i;
const NOTE_PREFIX_RE = /^(?:notiz|note|idee|idea|gedanke)\s*[:\-–]?\s*/i;

const TASK_ACTION_RE =
  /\b(?:kaufen|einkaufen|besorgen|erledigen|anrufen|schicken|senden|bezahlen|überweisen|buchen|abholen|prüfen|aufräumen|buy|order|call|email|send|pay|book|check|finish|submit|fix|clean)\b/i;

const EVENT_KEYWORD_RE =
  /\b(?:termin|meeting|besprechung|zahnarzt|arzt|friseur|konferenz|workshop|interview|flug|zug|geburtstag|abendessen|lunch|dinner|appointment|dentist|doctor|standup|sync|demo|flight|train|call\s+mit|call\s+with)\b/i;

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, days: number): Date {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 12, 0, 0, 0);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function nextWeekday(base: Date, targetDow: number): Date {
  const current = base.getDay();
  let diff = (targetDow - current + 7) % 7;
  if (diff === 0) diff = 7;
  return addDays(base, diff);
}

function extractDate(text: string, now: Date): { dueDate?: string; matched?: string } {
  // 1. ISO YYYY-MM-DD
  const isoMatch = text.match(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    return { dueDate: isoMatch[0], matched: isoMatch[0] };
  }

  // 2. German DD.MM.YYYY or DD.MM.
  const deDateMatch = text.match(/\b(?:am\s+)?([0-3]?\d)\.(0?[1-9]|1[0-2])\.(20\d{2})?(?!\d)/i);
  if (deDateMatch) {
    const day = Number(deDateMatch[1]);
    const month = Number(deDateMatch[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      let year = deDateMatch[3] ? Number(deDateMatch[3]) : now.getFullYear();
      const candidate = new Date(year, month - 1, day, 12, 0, 0, 0);
      if (!deDateMatch[3] && candidate.getTime() < addDays(now, -1).getTime()) {
        year += 1;
      }
      return {
        dueDate: toLocalIsoDate(new Date(year, month - 1, day, 12, 0, 0, 0)),
        matched: deDateMatch[0],
      };
    }
  }

  // 3. Relative words (DE & EN)
  const lower = text.toLowerCase();
  if (/\b(?:übermorgen|uebermorgen|day after tomorrow)\b/i.test(lower)) {
    return { dueDate: toLocalIsoDate(addDays(now, 2)), matched: 'übermorgen' };
  }
  if (/\b(?:morgen|tomorrow)\b/i.test(lower)) {
    return { dueDate: toLocalIsoDate(addDays(now, 1)), matched: 'morgen' };
  }
  if (/\b(?:heute|today)\b/i.test(lower)) {
    return { dueDate: toLocalIsoDate(now), matched: 'heute' };
  }

  // 4. Weekday names ("am Freitag", "bis Montag", "next Tuesday")
  const weekdayMatch = text.match(
    /\b(?:(?:am|bis|nächsten|naechsten|on|next|by)\s+)?(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i
  );
  if (weekdayMatch) {
    const dow = WEEKDAY_MAP[weekdayMatch[1].toLowerCase()];
    if (dow !== undefined) {
      return {
        dueDate: toLocalIsoDate(nextWeekday(now, dow)),
        matched: weekdayMatch[0],
      };
    }
  }

  return {};
}

function extractTime(text: string): { timeLabel?: string } {
  // 24h HH:MM (e.g. "14:30", "um 09:15", "at 18:00")
  const hmMatch = text.match(/\b(?:(?:um|at)\s+)?([01]?\d|2[0-3]):([0-5]\d)(?:\s*uhr)?\b/i);
  if (hmMatch) {
    const h = String(Number(hmMatch[1])).padStart(2, '0');
    const m = hmMatch[2];
    return { timeLabel: `${h}:${m}` };
  }

  // German "um 14 Uhr" / "14 Uhr"
  const uhrMatch = text.match(/\b(?:um\s+)?([01]?\d|2[0-3])\s*uhr\b/i);
  if (uhrMatch) {
    const h = String(Number(uhrMatch[1])).padStart(2, '0');
    return { timeLabel: `${h}:00` };
  }

  // English "at 3pm" / "9am"
  const ampmMatch = text.match(/\b(?:at\s+)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  if (ampmMatch) {
    let hour = Number(ampmMatch[1]);
    const minute = ampmMatch[2] ?? '00';
    const meridiem = ampmMatch[3].toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    return { timeLabel: `${String(hour).padStart(2, '0')}:${minute}` };
  }

  return {};
}

function extractTags(text: string): string[] {
  const tags = new Set<string>();
  const re = /(?:^|\s)#([a-zA-ZäöüÄÖÜß0-9_-]{2,32})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    tags.add(m[1].toLowerCase());
  }
  return Array.from(tags);
}

/**
 * Analysiert beliebigen Klartext lokal und schlägt Typ (`note`, `task`, `event`),
 * Titel, Datum/Uhrzeit und Aufgabenpunkte vor.
 */
export function parseUniversalCapture(
  rawInput: string,
  referenceDate: Date = new Date()
): ParsedUniversalCapture {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      kind: 'note',
      title: '',
      cleanedText: '',
      todos: [],
      tags: [],
      reason: 'default-note',
    };
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const firstLine = lines[0] ?? trimmed;

  const tags = extractTags(trimmed);
  const { dueDate } = extractDate(trimmed, referenceDate);
  const { timeLabel } = extractTime(trimmed);

  const effectiveDueDate = dueDate ?? (timeLabel ? toLocalIsoDate(referenceDate) : undefined);
  const reminderAt =
    effectiveDueDate && timeLabel
      ? `${effectiveDueDate}T${timeLabel}`
      : effectiveDueDate
        ? `${effectiveDueDate}T09:00`
        : undefined;

  let kind: CaptureKind = 'note';
  let reason: ParsedUniversalCapture['reason'] = 'default-note';
  let cleanedFirstLine = firstLine;

  const hasChecklistLines = lines.some((l) => /^(?:-\s*)?\[[ xX]?\]\s+/.test(l));

  if (EVENT_PREFIX_RE.test(firstLine)) {
    kind = 'event';
    reason = 'explicit-prefix';
    cleanedFirstLine = firstLine.replace(EVENT_PREFIX_RE, '').trim();
  } else if (TASK_PREFIX_RE.test(firstLine) || hasChecklistLines) {
    kind = 'task';
    reason = 'explicit-prefix';
    cleanedFirstLine = firstLine.replace(TASK_PREFIX_RE, '').trim();
  } else if (NOTE_PREFIX_RE.test(firstLine)) {
    kind = 'note';
    reason = 'explicit-prefix';
    cleanedFirstLine = firstLine.replace(NOTE_PREFIX_RE, '').trim();
  } else if (timeLabel || (dueDate && EVENT_KEYWORD_RE.test(trimmed))) {
    kind = 'event';
    reason = timeLabel ? 'date-and-time' : 'event-keyword';
  } else if (EVENT_KEYWORD_RE.test(trimmed) && !TASK_ACTION_RE.test(trimmed)) {
    kind = 'event';
    reason = 'event-keyword';
  } else if (TASK_ACTION_RE.test(trimmed) || (dueDate && lines.length <= 3)) {
    kind = 'task';
    reason = 'task-cue';
  }

  const stripTags = (s: string) => s.replace(/(?:^|\s)#[a-zA-ZäöüÄÖÜß0-9_-]{2,32}/g, '').trim();
  const titleCandidate = stripTags(cleanedFirstLine) || stripTags(firstLine) || trimmed.slice(0, 64);

  const todos: string[] = [];
  if (kind === 'task') {
    if (lines.length > 1) {
      for (const l of lines) {
        const clean = stripTags(l.replace(TASK_PREFIX_RE, '').replace(/^[-*•]\s*/, ''));
        if (clean) todos.push(clean);
      }
    } else if (titleCandidate.includes(',') && titleCandidate.split(',').length >= 3) {
      for (const part of titleCandidate.split(',')) {
        const clean = part.trim();
        if (clean) todos.push(clean);
      }
    } else if (titleCandidate) {
      todos.push(titleCandidate);
    }
  }

  return {
    kind,
    title: titleCandidate.slice(0, 120),
    cleanedText: stripTags(trimmed),
    dueDate: effectiveDueDate,
    reminderAt: kind === 'event' || timeLabel ? reminderAt : dueDate ? `${dueDate}T09:00` : undefined,
    timeLabel,
    todos,
    tags,
    reason,
  };
}

/**
 * Erzeugt aus einem Universal-Capture-Ergebnis (ggf. per 1-Tap vom Nutzer überschrieben)
 * das fertige Notiz-Draft-Objekt für `createNote(...)`.
 */
export function buildNoteDraftFromCapture(
  parsed: ParsedUniversalCapture,
  overrideKind: CaptureKind,
  extraBody = ''
): {
  title: string;
  objectType: ObjectType;
  tint: CardTint;
  dueDate?: string;
  reminderAt?: string;
  tags: string[];
  blocks: NoteBlock[];
} {
  const nowId = Date.now().toString(36);
  const bodyLines = extraBody
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (overrideKind === 'task') {
    const todoTexts =
      bodyLines.length > 0
        ? bodyLines
        : parsed.todos.length > 0
          ? parsed.todos
          : [parsed.title || 'Neue Aufgabe'];
    return {
      title: parsed.title || todoTexts[0].slice(0, 64),
      objectType: 'Aufgabe',
      tint: 'amber',
      dueDate: parsed.dueDate,
      reminderAt: parsed.reminderAt,
      tags: Array.from(new Set([...parsed.tags, 'aufgabe'])),
      blocks: todoTexts.map((txt, idx) => ({
        id: `uc_t_${nowId}_${idx}`,
        type: 'todo',
        checked: false,
        content: txt,
      })),
    };
  }

  if (overrideKind === 'event') {
    const detailLines =
      bodyLines.length > 0
        ? bodyLines
        : parsed.cleanedText && parsed.cleanedText !== parsed.title
          ? [parsed.cleanedText]
          : [];
    const blocks: NoteBlock[] = [];
    if (parsed.dueDate || parsed.timeLabel) {
      blocks.push({
        id: `uc_e_meta_${nowId}`,
        type: 'callout',
        calloutTone: 'info',
        content: [
          parsed.dueDate ? `Datum: ${parsed.dueDate}` : null,
          parsed.timeLabel ? `Uhrzeit: ${parsed.timeLabel}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
      });
    }
    for (let i = 0; i < detailLines.length; i++) {
      blocks.push({
        id: `uc_e_${nowId}_${i}`,
        type: 'paragraph',
        content: detailLines[i],
      });
    }
    if (blocks.length === 0) {
      blocks.push({ id: `uc_e_${nowId}_0`, type: 'paragraph', content: '' });
    }
    return {
      title: parsed.title || 'Neuer Termin',
      objectType: 'Meeting',
      tint: 'sky',
      dueDate: parsed.dueDate,
      reminderAt: parsed.reminderAt,
      tags: Array.from(new Set([...parsed.tags, 'termin'])),
      blocks,
    };
  }

  // Default: Note
  const noteLines =
    bodyLines.length > 0
      ? bodyLines
      : parsed.cleanedText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(1);
  return {
    title: parsed.title || 'Neue Notiz',
    objectType: 'Notiz',
    tint: 'neutral',
    dueDate: parsed.dueDate,
    reminderAt: parsed.timeLabel ? parsed.reminderAt : undefined,
    tags: parsed.tags,
    blocks:
      noteLines.length > 0
        ? noteLines.map((line, i) => ({
            id: `uc_n_${nowId}_${i}`,
            type: 'paragraph',
            content: line,
          }))
        : [{ id: `uc_n_${nowId}_0`, type: 'paragraph', content: '' }],
  };
}
