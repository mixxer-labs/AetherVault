import test from 'node:test';
import assert from 'node:assert/strict';
import { formatNoteForShare, parsePlayStoreLaunchIntent } from './playStoreLaunch';

test('parsePlayStoreLaunchIntent resolves Android app shortcut actions cleanly', () => {
  assert.deepEqual(parsePlayStoreLaunchIntent(''), { kind: 'none' });
  assert.deepEqual(parsePlayStoreLaunchIntent('?action=new-note'), { kind: 'new-note' });
  assert.deepEqual(parsePlayStoreLaunchIntent('?action=voice'), { kind: 'voice' });
  assert.deepEqual(parsePlayStoreLaunchIntent('?action=today'), { kind: 'today' });
  assert.deepEqual(parsePlayStoreLaunchIntent('?action=unknown'), { kind: 'none' });
});

test('parsePlayStoreLaunchIntent builds structured note draft from Android Web Share Target', () => {
  const intent = parsePlayStoreLaunchIntent(
    '?share_title=Reise+Italien&share_text=Erster+Stopp+Florenz%0AZweiter+Stopp+Amalfi&share_url=https://example.org/route',
    't'
  );
  assert.equal(intent.kind, 'share');
  if (intent.kind === 'share') {
    assert.equal(intent.title, 'Reise Italien');
    assert.equal(intent.sourceUrl, 'https://example.org/route');
    assert.equal(intent.blocks.length, 3);
    assert.equal(intent.blocks[0].content, 'Erster Stopp Florenz');
    assert.equal(intent.blocks[1].content, 'Zweiter Stopp Amalfi');
    assert.equal(intent.blocks[2].type, 'callout');
    assert.ok(intent.blocks[2].content.includes('https://example.org/route'));
  }
});

test('parsePlayStoreLaunchIntent rejects unsafe javascript URLs in share_url', () => {
  const intent = parsePlayStoreLaunchIntent('?share_title=Test&share_url=javascript:alert(1)');
  assert.equal(intent.kind, 'share');
  if (intent.kind === 'share') {
    assert.equal(intent.sourceUrl, undefined);
    assert.equal(intent.blocks.some((b) => b.content.includes('javascript:')), false);
  }
});

test('formatNoteForShare outputs clean consumer text with checkmarks and stripped wikilinks', () => {
  const formatted = formatNoteForShare({
    title: 'Wochenplan',
    tags: ['alltag', 'fokus'],
    blocks: [
      { id: '1', type: 'paragraph', content: 'Siehe [[Buchnotizen]] für Details.' },
      { id: '2', type: 'todo', checked: true, content: 'Brot kaufen' },
      { id: '3', type: 'todo', checked: false, content: 'Steuer prüfen' },
    ],
  });
  assert.equal(formatted.title, 'Wochenplan');
  assert.ok(formatted.text.includes('Siehe Buchnotizen für Details.'));
  assert.ok(formatted.text.includes('✓ Brot kaufen'));
  assert.ok(formatted.text.includes('○ Steuer prüfen'));
  assert.ok(formatted.text.includes('#alltag #fokus'));
});
