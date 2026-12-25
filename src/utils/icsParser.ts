import type { NoteBlock, ObjectType } from '../types';

export interface ParsedCalendarEvent {
  uid: string;
  summary: string;
  startIso?: string;
  endIso?: string;
  dateIso?: string;
  location?: string;
  description?: string;
  attendees: string[];
}

export interface MeetingNoteDraft {
  title: string;
  objectType: ObjectType;
  dueDate?: string;
  reminderAt?: string;
  tags: string[];
  icon: string;
  blocks: NoteBlock[];
}

function unescapeIcsText(raw: string): string {
  return raw
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function parseIcsDateTime(rawValue: string): { iso?: string; dateIso?: string } {
  const clean = rawValue.trim();
  // Format: YYYYMMDDTHHMMSSZ or YYYYMMDDTHHMMSS
  const dtMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (dtMatch) {
    const [, y, m, d, hh, mm, ss, isUtc] = dtMatch;
    const dateIso = `${y}-${m}-${d}`;
    const iso = `${dateIso}T${hh}:${mm}:${ss}${isUtc ? 'Z' : ''}`;
    return { iso, dateIso };
  }
  // All-day format: YYYYMMDD
  const dMatch = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dMatch) {
    const [, y, m, d] = dMatch;
    const dateIso = `${y}-${m}-${d}`;
    return { iso: `${dateIso}T09:00:00`, dateIso };
  }
  return {};
}

/**
 * Parses standard RFC 5545 .ics calendar files (Apple Calendar, Google Calendar export, Outlook)
 * into clean structured events with full line-unfolding support.
 */
export function parseIcsEvents(icsText: string): ParsedCalendarEvent[] {
  // RFC 5545 line unfolding: CRLF or LF followed by single space or tab
  const unfolded = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const events: ParsedCalendarEvent[] = [];
  let current: ParsedCalendarEvent | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT') {
      current = {
        uid: `ev_${events.length + 1}`,
        summary: 'Termin',
        attendees: [],
      };
      continue;
    }

    if (trimmed === 'END:VEVENT') {
      if (current) {
        events.push(current);
      }
      current = null;
      continue;
    }

    if (!current) continue;

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) continue;

    const rawKey = trimmed.slice(0, colonIdx);
    const value = trimmed.slice(colonIdx + 1);
    const keyName = rawKey.split(';')[0].toUpperCase();

    switch (keyName) {
      case 'UID':
        current.uid = value.trim() || current.uid;
        break;
      case 'SUMMARY':
        current.summary = unescapeIcsText(value) || 'Termin';
        break;
      case 'LOCATION':
        current.location = unescapeIcsText(value);
        break;
      case 'DESCRIPTION':
        current.description = unescapeIcsText(value);
        break;
      case 'DTSTART': {
        const parsed = parseIcsDateTime(value);
        current.startIso = parsed.iso;
        current.dateIso = parsed.dateIso;
        break;
      }
      case 'DTEND': {
        const parsed = parseIcsDateTime(value);
        current.endIso = parsed.iso;
        break;
      }
      case 'ATTENDEE': {
        const cnMatch = rawKey.match(/CN=([^;]+)/i);
        const label = cnMatch
          ? cnMatch[1].replace(/^"|"$/g, '').trim()
          : value.replace(/^mailto:/i, '').trim();
        if (label) current.attendees.push(label);
        break;
      }
      default:
        break;
    }
  }

  return events;
}

/**
 * Transforms a parsed calendar event into a structured Aether Vault Meeting Note draft.
 */
export function calendarEventToNoteDraft(
  event: ParsedCalendarEvent,
  idPrefix: string = 'ics'
): MeetingNoteDraft {
  const timeBits: string[] = [];
  if (event.dateIso) {
    timeBits.push(`Datum: ${event.dateIso}`);
  }
  if (event.startIso && event.startIso.includes('T')) {
    const startHm = event.startIso.slice(11, 16);
    const endHm = event.endIso && event.endIso.includes('T') ? event.endIso.slice(11, 16) : '';
    timeBits.push(endHm ? `Zeit: ${startHm}–${endHm}` : `Zeit: ${startHm}`);
  }
  if (event.location) {
    timeBits.push(`Ort: ${event.location}`);
  }

  const blocks: NoteBlock[] = [
    {
      id: `${idPrefix}_meta`,
      type: 'callout',
      calloutTone: 'info',
      content: timeBits.length > 0 ? timeBits.join(' · ') : 'Importierter Kalendertermin',
    },
  ];

  if (event.attendees.length > 0) {
    blocks.push({
      id: `${idPrefix}_att_h`,
      type: 'h2',
      content: 'Teilnehmende',
    });
    blocks.push({
      id: `${idPrefix}_att`,
      type: 'paragraph',
      content: event.attendees.join(', '),
    });
  }

  if (event.description) {
    blocks.push({
      id: `${idPrefix}_desc_h`,
      type: 'h2',
      content: 'Agenda & Details',
    });
    blocks.push({
      id: `${idPrefix}_desc`,
      type: 'paragraph',
      content: event.description,
    });
  }

  blocks.push(
    {
      id: `${idPrefix}_notes_h`,
      type: 'h2',
      content: 'Gesprächsnotizen',
    },
    {
      id: `${idPrefix}_notes_p`,
      type: 'paragraph',
      content: '',
    },
    {
      id: `${idPrefix}_todo_h`,
      type: 'h2',
      content: 'Nächste Schritte',
    },
    {
      id: `${idPrefix}_todo_1`,
      type: 'todo',
      checked: false,
      content: 'Ergebnisse zusammenfassen & Follow-up prüfen',
    }
  );

  const reminderAt =
    event.startIso && event.startIso.length >= 16 ? event.startIso.slice(0, 16) : undefined;

  return {
    title: event.summary,
    objectType: 'Meeting',
    dueDate: event.dateIso,
    reminderAt,
    tags: ['kalender', 'meeting'],
    icon: '📅',
    blocks,
  };
}
