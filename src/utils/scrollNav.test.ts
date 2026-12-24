import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveScrollNavVisibility } from './scrollNav';

test('nav stays visible near top and during iOS rubber-band negative scroll', () => {
  assert.equal(
    resolveScrollNavVisibility({ prevVisible: false, prevScrollY: 40, currentScrollY: 10 }),
    true
  );
  assert.equal(
    resolveScrollNavVisibility({ prevVisible: false, prevScrollY: 10, currentScrollY: -15 }),
    true
  );
});

test('nav hides when scrolling down past threshold below top zone', () => {
  assert.equal(
    resolveScrollNavVisibility({ prevVisible: true, prevScrollY: 40, currentScrollY: 56 }),
    false
  );
});

test('nav reappears when scrolling up past threshold', () => {
  assert.equal(
    resolveScrollNavVisibility({ prevVisible: false, prevScrollY: 180, currentScrollY: 165 }),
    true
  );
});

test('small scroll jitter below threshold preserves current visibility', () => {
  assert.equal(
    resolveScrollNavVisibility({ prevVisible: true, prevScrollY: 100, currentScrollY: 104 }),
    true
  );
  assert.equal(
    resolveScrollNavVisibility({ prevVisible: false, prevScrollY: 100, currentScrollY: 97 }),
    false
  );
});
