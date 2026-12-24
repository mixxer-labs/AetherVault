import assert from 'node:assert/strict';
import test from 'node:test';
import { computePillScrubState } from './pillScrub';

test('resolves exact tab index across 4 equal pill slots', () => {
  const base = { trackLeft: 100, trackWidth: 280, tabCount: 4 }; // 70px per slot

  assert.equal(computePillScrubState({ ...base, clientX: 110 }).tabIndex, 0);
  assert.equal(computePillScrubState({ ...base, clientX: 190 }).tabIndex, 1);
  assert.equal(computePillScrubState({ ...base, clientX: 260 }).tabIndex, 2);
  assert.equal(computePillScrubState({ ...base, clientX: 360 }).tabIndex, 3);
});

test('clamps lens cleanly within pill edges when finger overshoots', () => {
  const base = { trackLeft: 50, trackWidth: 280, tabCount: 4 }; // slotWidth = 70

  const leftOvershoot = computePillScrubState({ ...base, clientX: -20 });
  assert.equal(leftOvershoot.tabIndex, 0);
  assert.equal(leftOvershoot.lensLeftPx, 0);

  const rightOvershoot = computePillScrubState({ ...base, clientX: 500 });
  assert.equal(rightOvershoot.tabIndex, 3);
  assert.equal(rightOvershoot.lensLeftPx, 210); // 280 - 70
});

test('increases horizontal jelly stretch and softens vertical lift during fast swipes', () => {
  const base = { trackLeft: 0, trackWidth: 280, tabCount: 4, clientX: 140 };

  const restingHold = computePillScrubState({ ...base, velocityPx: 0 });
  const fastSwipe = computePillScrubState({ ...base, velocityPx: 36 });

  assert.ok(fastSwipe.stretchX > restingHold.stretchX);
  assert.ok(fastSwipe.stretchY < restingHold.stretchY);
  assert.ok(fastSwipe.stretchX <= 1.16);
});
