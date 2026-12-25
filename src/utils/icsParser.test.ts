import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarEventToNoteDraft, parseIcsEvents } from './icsParser';

test('parseIcsEvents parses folded RFC 5545 VEVENT entries accurately', () => {
  const sampleIcs = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:evt-101@aether.local',
    'SUMMARY:Produkt-Review Q1\\, Team',
    'DTSTART:20261226T100000Z',
    'DTEND:20261226T113000Z',
    'LOCATION:Raum Nord',
    'DESCRIPTION:Roadmap prüfen\\nNächste Schritte',
    '  und offene Fragen klären.',
    'ATTENDEE;CN="Anna Berg":mailto:anna@example.com',
    'ATTENDEE:mailto:max@example.com',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const events = parseIcsEvents(sampleIcs);
  assert.equal(events.length, 1);
  assert.equal(events[0].summary, 'Produkt-Review Q1, Team');
  assert.equal(events[0].dateIso, '2026-12-26');
  assert.equal(events[0].location, 'Raum Nord');
  assert.equal(events[0].attendees.length, 2);
  assert.equal(events[0].attendees[0], 'Anna Berg');
  assert.ok(events[0].description?.includes('offene Fragen klären.'));

  const draft = calendarEventToNoteDraft(events[0], 'test');
  assert.equal(draft.objectType, 'Meeting');
  assert.equal(draft.dueDate, '2026-12-26');
  assert.equal(draft.reminderAt, '2026-12-26T10:00');
  assert.ok(draft.blocks.some((b) => b.type === 'callout' && b.content.includes('10:00–11:30')));
  assert.ok(draft.blocks.some((b) => b.type === 'todo'));
});
