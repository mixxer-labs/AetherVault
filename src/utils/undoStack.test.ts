import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canRedo,
  canUndo,
  createHistoryStack,
  pushHistory,
  redoHistory,
  toggleInlineDelimiter,
  undoHistory,
} from './undoStack';

describe('Editor Undo/Redo Stack & Inline Keyboard Formatting', () => {
  it('supports bounded undo/redo and clears redo branch on new edit', () => {
    let stack = createHistoryStack(['a']);
    assert.equal(canUndo(stack), false);
    assert.equal(canRedo(stack), false);

    stack = pushHistory(stack, ['a', 'b'], 3);
    stack = pushHistory(stack, ['a', 'b', 'c'], 3);
    stack = pushHistory(stack, ['a', 'b', 'c', 'd'], 3);
    stack = pushHistory(stack, ['a', 'b', 'c', 'd', 'e'], 3);

    // Bounded to maxDepth = 3
    assert.equal(stack.past.length, 3);
    assert.deepEqual(stack.present, ['a', 'b', 'c', 'd', 'e']);

    stack = undoHistory(stack);
    assert.deepEqual(stack.present, ['a', 'b', 'c', 'd']);
    assert.equal(canRedo(stack), true);

    stack = redoHistory(stack);
    assert.deepEqual(stack.present, ['a', 'b', 'c', 'd', 'e']);

    stack = undoHistory(stack);
    stack = pushHistory(stack, ['a', 'b', 'c', 'x'], 3);
    assert.equal(canRedo(stack), false);
    assert.deepEqual(stack.present, ['a', 'b', 'c', 'x']);
  });

  it('toggles bold, italic, and code delimiters cleanly on selected ranges', () => {
    const wrapped = toggleInlineDelimiter('Hallo Welt hier', 6, 10, '**', '**');
    assert.ok(wrapped);
    assert.equal(wrapped.content, 'Hallo **Welt** hier');
    assert.equal(wrapped.selectionStart, 6);
    assert.equal(wrapped.selectionEnd, 14);

    const unwrapped = toggleInlineDelimiter(
      wrapped.content,
      wrapped.selectionStart,
      wrapped.selectionEnd,
      '**',
      '**'
    );
    assert.ok(unwrapped);
    assert.equal(unwrapped.content, 'Hallo Welt hier');
    assert.equal(unwrapped.selectionStart, 6);
    assert.equal(unwrapped.selectionEnd, 10);

    assert.equal(toggleInlineDelimiter('Hallo', 2, 2, '*', '*'), null);
  });
});
