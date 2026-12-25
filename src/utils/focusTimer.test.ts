import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFocusProgress,
  formatFocusCountdown,
  recordFocusSession,
} from './focusTimer';

test('formatFocusCountdown and computeFocusProgress calculate cleanly', () => {
  assert.equal(formatFocusCountdown(1500), '25:00');
  assert.equal(formatFocusCountdown(65), '01:05');
  assert.equal(formatFocusCountdown(-5), '00:00');
  assert.equal(computeFocusProgress(1500, 750), 50);
  assert.equal(computeFocusProgress(1500, 0), 100);
});

test('recordFocusSession accumulates daily minutes and session count immutably', () => {
  const log1 = recordFocusSession({}, 25, '2026-12-25');
  const log2 = recordFocusSession(log1, 50, '2026-12-25');
  assert.equal(log1['2026-12-25'].minutes, 25);
  assert.equal(log2['2026-12-25'].minutes, 75);
  assert.equal(log2['2026-12-25'].sessions, 2);
});
