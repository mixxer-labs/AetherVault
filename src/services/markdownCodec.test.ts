import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blocksToMarkdown,
  extractWikilinksFromBlocks,
  markdownToBlocks,
  noteToMarkdown,
  parseMarkdownNote,
} from './markdownCodec';
import { createSeedNotes } from '../data/seedVault';

test('extractWikilinksFromBlocks finds unique wikilinks across block types', () => {
  const links = extractWikilinksFromBlocks([
    { id: '1', type: 'paragraph', content: 'Siehe [[Architektur: Datenschutz & P2P]] und [[MCP]].' },
    { id: '2', type: 'columns', content: '', leftColumn: '[[MCP]]', rightColumn: '[[Roadmap|Plan]]' },
  ]);
  assert.deepEqual(links.sort(), ['Architektur: Datenschutz & P2P', 'MCP', 'Roadmap'].sort());
});

test('noteToMarkdown -> parseMarkdownNote roundtrips metadata and structured blocks losslessly', () => {
  const fixture = {
    ...createSeedNotes()[0],
    id: 'note-fixture-roundtrip',
    title: 'Architektur: Datenschutz & P2P',
    objectType: 'Wissen' as const,
    tags: ['kryptografie', 'p2p'],
    blocks: [
      { id: 'c1', type: 'columns' as const, content: '', leftColumn: 'Links', rightColumn: 'Rechts' },
      { id: 'c2', type: 'code' as const, language: 'typescript', content: 'export const ok = true;' },
    ],
  };
  const md = noteToMarkdown(fixture, 'Wissen');

  assert.match(md, /title: "Architektur: Datenschutz & P2P"/);
  assert.match(md, /:::columns/);
  assert.match(md, /```typescript/);

  const reparsed = parseMarkdownNote(md, 'folder-wissen');
  assert.equal(reparsed.title, fixture.title);
  assert.equal(reparsed.objectType, 'Wissen');
  assert.deepEqual(reparsed.tags, fixture.tags);
  assert.equal(reparsed.blocks.some((b) => b.type === 'columns'), true);
  assert.equal(reparsed.blocks.some((b) => b.type === 'code'), true);
});

test('blocksToMarkdown and markdownToBlocks preserve todos, callouts, and tables', () => {
  const md = blocksToMarkdown([
    { id: 't1', type: 'todo', checked: true, content: 'Verschlüsselung testen' },
    { id: 'c1', type: 'callout', calloutTone: 'warning', content: 'AI-Blinded aktiv' },
    {
      id: 'tb1',
      type: 'table',
      content: '',
      tableData: [
        ['Name', 'Wert'],
        ['AES', '256-GCM'],
      ],
    },
  ]);

  const parsed = markdownToBlocks(md);
  assert.equal(parsed[0].type, 'todo');
  assert.equal(parsed[0].checked, true);
  assert.equal(parsed[1].type, 'callout');
  assert.equal(parsed[1].calloutTone, 'warning');
  assert.equal(parsed[2].type, 'table');
  assert.equal(parsed[2].tableData?.[1]?.[1], '256-GCM');
});
