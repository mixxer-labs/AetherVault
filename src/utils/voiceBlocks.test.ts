import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveTitleFromTranscript, parseSpokenTextToBlocks } from './voiceBlocks';

test('parseSpokenTextToBlocks detects German list cues and creates checklist todos', () => {
  const res = parseSpokenTextToBlocks(
    'Erstens Milch kaufen, zweitens Steuer prüfen, drittens Zahnarzt anrufen',
    'auto',
    'v'
  );
  assert.equal(res.resolvedMode, 'checklist');
  assert.equal(res.blocks.length, 3);
  assert.equal(res.blocks[0].type, 'todo');
  assert.equal(res.blocks[0].content, 'Milch kaufen');
  assert.equal(res.blocks[2].content, 'Zahnarzt anrufen');
});

test('parseSpokenTextToBlocks preserves natural paragraphs in note mode', () => {
  const res = parseSpokenTextToBlocks(
    'Idee für den Sommerurlaub in den Bergen.\nRoute über Tirol planen.',
    'note',
    'v'
  );
  assert.equal(res.resolvedMode, 'note');
  assert.equal(res.blocks.length, 2);
  assert.equal(res.blocks[0].type, 'paragraph');
  assert.equal(deriveTitleFromTranscript('Idee für den Sommerurlaub. Mehr Text hier.'), 'Idee für den Sommerurlaub');
});
