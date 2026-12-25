import test from 'node:test';
import assert from 'node:assert/strict';
import type { VaultNote } from '../types';
import {
  computeSerendipitySpotlight,
  findRelatedNotes,
  suggestSmartTags,
  tokenizeGermanText,
} from './knowledgePulse';

function mkNote(overrides: Partial<VaultNote> & { id: string; title: string }): VaultNote {
  return {
    folderId: 'f1',
    objectType: 'Notiz',
    status: 'Aktiv',
    priority: 'Mittel',
    tags: [],
    pinned: false,
    tint: 'neutral',
    aiBlinded: false,
    deleted: false,
    blocks: [],
    versions: [],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    version: 1,
    ...overrides,
  };
}

test('tokenizeGermanText removes German stop words and strips wikilink syntax', () => {
  const tokens = tokenizeGermanText('Die neue [[Verschlüsselung|Kryptografie]] und das sichere Backup');
  assert.ok(tokens.includes('neue'));
  assert.ok(tokens.includes('kryptografie'));
  assert.ok(tokens.includes('sichere'));
  assert.ok(tokens.includes('backup'));
  assert.ok(!tokens.includes('die'));
  assert.ok(!tokens.includes('und'));
});

test('findRelatedNotes ranks semantically overlapping notes above unrelated ones', () => {
  const target = mkNote({
    id: 'n1',
    title: 'Datenschutz Architektur',
    tags: ['privacy', 'lokal'],
    blocks: [
      { id: 'b1', type: 'paragraph', content: 'Ende-zu-Ende Verschlüsselung mit WebCrypto und lokalem Tresor.' },
    ],
  });
  const close = mkNote({
    id: 'n2',
    title: 'Lokales Backup Konzept',
    tags: ['lokal'],
    blocks: [
      { id: 'b2', type: 'paragraph', content: 'Verschlüsselung des Tresor Backups ohne Cloud.' },
    ],
  });
  const unrelated = mkNote({
    id: 'n3',
    title: 'Pasta Rezept',
    tags: ['kochen'],
    blocks: [
      { id: 'b3', type: 'paragraph', content: 'Tomaten, Basilikum, Olivenöl und Knoblauch.' },
    ],
  });

  const matches = findRelatedNotes(target, [target, close, unrelated], 3);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].note.id, 'n2');
  assert.equal(matches[0].alreadyLinked, false);
  assert.ok(matches[0].score > 0.2);
});

test('computeSerendipitySpotlight surfaces an older non-daily note', () => {
  const now = 1_750_000_000_000;
  const oldNote = mkNote({
    id: 'old',
    title: 'Digitaler Minimalismus',
    objectType: 'Buch',
    updatedAt: now - 14 * 86_400_000,
    blocks: [{ id: 'b1', type: 'paragraph', content: 'Weniger Ablenkung im Alltag.' }],
  });
  const daily = mkNote({
    id: 'daily',
    title: 'Tagesnotiz',
    dailyDate: '2026-12-25',
    updatedAt: now,
    blocks: [{ id: 'b2', type: 'paragraph', content: 'Heute' }],
  });

  const spotlight = computeSerendipitySpotlight([daily, oldNote], now);
  assert.ok(spotlight);
  assert.equal(spotlight.note.id, 'old');
  assert.equal(spotlight.ageDays, 14);
  assert.match(spotlight.reason, /14 Tagen/);
});

test('suggestSmartTags proposes matching existing vault tags and recurring terms', () => {
  const n1 = mkNote({
    id: 'n1',
    title: 'Roadmap für Fokus und Produktivität',
    tags: [],
    blocks: [
      { id: 'b1', type: 'paragraph', content: 'Deep Work Fokus Sprint für bessere Produktivität und Fokus.' },
    ],
  });
  const n2 = mkNote({
    id: 'n2',
    title: 'Notiz',
    tags: ['produktivität', 'kochen'],
    blocks: [],
  });

  const tags = suggestSmartTags(n1, [n1, n2], 3);
  assert.ok(tags.includes('produktivität'));
  assert.ok(tags.includes('fokus'));
  assert.ok(!tags.includes('kochen'));
});
