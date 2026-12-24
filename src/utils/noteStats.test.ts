import test from 'node:test';
import assert from 'node:assert/strict';
import { computeNoteMetrics, NOTE_TEMPLATES, sortNotes } from './noteStats';
import type { NoteBlock, VaultNote } from '../types';

test('computeNoteMetrics calculates words, reading time, and todo progress accurately', () => {
  const blocks: NoteBlock[] = [
    { id: '1', type: 'h1', content: 'Projekt Fokus' },
    { id: '2', type: 'paragraph', content: 'Dies ist ein kurzer Testabsatz mit zehn echten Wörtern hier.' },
    { id: '3', type: 'todo', checked: true, content: 'Aufgabe eins' },
    { id: '4', type: 'todo', checked: false, content: 'Aufgabe zwei' },
    { id: '5', type: 'columns', content: '', leftColumn: 'Links eins', rightColumn: 'Rechts zwei' },
  ];

  const metrics = computeNoteMetrics(blocks);
  assert.equal(metrics.todoTotal, 2);
  assert.equal(metrics.todoCompleted, 1);
  assert.equal(metrics.todoPercent, 50);
  assert.equal(metrics.wordCount, 20);
  assert.equal(metrics.readingMinutes, 1);
});

test('sortNotes keeps pinned notes first and respects title/created/updated sort modes', () => {
  const base: Omit<VaultNote, 'id' | 'title' | 'pinned' | 'createdAt' | 'updatedAt'> = {
    folderId: 'f1',
    objectType: 'Notiz',
    status: 'Aktiv',
    priority: 'Mittel',
    tags: [],
    tint: 'neutral',
    aiBlinded: false,
    blocks: [],
    versions: [],
    version: 1,
  };
  const notes: VaultNote[] = [
    { ...base, id: 'a', title: 'Zebra', pinned: false, createdAt: 100, updatedAt: 300 },
    { ...base, id: 'b', title: 'Apfel', pinned: false, createdAt: 200, updatedAt: 100 },
    { ...base, id: 'c', title: 'Mango', pinned: true, createdAt: 50, updatedAt: 50 },
  ];

  assert.deepEqual(
    sortNotes(notes, 'updated').map((n) => n.id),
    ['c', 'a', 'b']
  );
  assert.deepEqual(
    sortNotes(notes, 'title').map((n) => n.id),
    ['c', 'b', 'a']
  );
  assert.deepEqual(
    sortNotes(notes, 'created').map((n) => n.id),
    ['c', 'b', 'a']
  );
});

test('all consumer templates generate valid blocks with unique IDs', () => {
  assert.ok(NOTE_TEMPLATES.length >= 5);
  for (const tpl of NOTE_TEMPLATES) {
    const blocks = tpl.createBlocks();
    assert.ok(blocks.length >= 3, `Template ${tpl.id} should have at least 3 blocks`);
    const ids = new Set(blocks.map((b) => b.id));
    assert.equal(ids.size, blocks.length);
  }
});
