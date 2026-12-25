import test from 'node:test';
import assert from 'node:assert/strict';
import type { VaultNote } from '../types';
import {
  computeDailyProgress,
  formatRelativeTimeDe,
  getTimeOfDayGreetingDe,
  getTintVisualTokens,
  stripWikilinkBrackets,
} from './consumerFormat';

test('getTimeOfDayGreetingDe returns warm German greeting across day windows', () => {
  assert.equal(getTimeOfDayGreetingDe(8), 'Guten Morgen');
  assert.equal(getTimeOfDayGreetingDe(13), 'Guten Tag');
  assert.equal(getTimeOfDayGreetingDe(19), 'Guten Abend');
  assert.equal(getTimeOfDayGreetingDe(23), 'Ruhige Nacht');
  assert.equal(getTimeOfDayGreetingDe(2), 'Ruhige Nacht');
});

test('formatRelativeTimeDe formats recent, same-day, yesterday, and older timestamps naturally', () => {
  const now = new Date(2026, 11, 25, 15, 30, 0).getTime();

  assert.equal(formatRelativeTimeDe(now - 20_000, now), 'Gerade eben');
  assert.equal(formatRelativeTimeDe(now - 15 * 60_000, now), 'vor 15 Min.');

  const earlierToday = new Date(2026, 11, 25, 9, 15, 0).getTime();
  assert.match(formatRelativeTimeDe(earlierToday, now), /^Heute, 09:15$/);

  const yesterday = new Date(2026, 11, 24, 18, 0, 0).getTime();
  assert.equal(formatRelativeTimeDe(yesterday, now), 'Gestern');

  const threeDaysAgo = new Date(2026, 11, 22, 10, 0, 0).getTime();
  assert.equal(formatRelativeTimeDe(threeDaysAgo, now), 'vor 3 Tagen');
});

test('computeDailyProgress aggregates active todos and ignores deleted notes', () => {
  const mkNote = (id: string, deleted: boolean, checkedFlags: boolean[]): VaultNote => ({
    id,
    title: id,
    folderId: 'f1',
    objectType: 'Notiz',
    status: 'Aktiv',
    priority: 'Mittel',
    tags: [],
    pinned: false,
    tint: 'neutral',
    aiBlinded: false,
    deleted,
    blocks: checkedFlags.map((checked, idx) => ({
      id: `${id}_${idx}`,
      type: 'todo',
      content: `Task ${idx}`,
      checked,
    })),
    versions: [],
    createdAt: 1,
    updatedAt: 1,
    version: 1,
  });

  const progress = computeDailyProgress([
    mkNote('n1', false, [true, true, false]),
    mkNote('n2', false, [false]),
    mkNote('n3', true, [false, false]),
  ]);

  assert.equal(progress.completedTodos, 2);
  assert.equal(progress.openTodos, 2);
  assert.equal(progress.totalTodos, 4);
  assert.equal(progress.percent, 50);
});

test('getTintVisualTokens returns complete token set for known and fallback tints', () => {
  const sky = getTintVisualTokens('sky');
  assert.ok(sky.iconTile.includes('sky'));
  assert.ok(sky.cardWash.includes('sky'));

  const neutral = getTintVisualTokens('neutral');
  assert.ok(neutral.iconTile.includes('zinc'));
});

test('stripWikilinkBrackets renders readable plain text without raw brackets', () => {
  assert.equal(
    stripWikilinkBrackets('Kapitel 3 aus [[Buchnotizen: Digitaler Minimalismus]] zusammenfassen'),
    'Kapitel 3 aus Buchnotizen: Digitaler Minimalismus zusammenfassen'
  );
  assert.equal(
    stripWikilinkBrackets('Siehe [[Architektur-Notiz|Architektur]] und [[Roadmap]]'),
    'Siehe Architektur und Roadmap'
  );
  assert.equal(stripWikilinkBrackets('Ohne Links bleibt alles unverändert.'), 'Ohne Links bleibt alles unverändert.');
});
