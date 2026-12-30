import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodePairingBundle,
  encodePairingBundle,
  generateQrMatrix,
  mergeVaultSnapshots,
} from './p2pSync';
import { createSeedFolders, createSeedNotes } from '../data/seedVault';

test('mergeVaultSnapshots merges additions, newer versions, and preserves concurrent conflicts', () => {
  const localNotes = createSeedNotes();
  const folders = createSeedFolders();

  // Create remote divergent edit at the SAME version -> must preserve conflict copy!
  const remoteNotes = JSON.parse(JSON.stringify(localNotes));
  remoteNotes[0].blocks[0].content = 'Geänderter Text auf Gerät B';
  remoteNotes[0].updatedAt = localNotes[0].updatedAt + 5000;

  // Add brand-new remote note
  remoteNotes.push({
    ...localNotes[0],
    id: 'note-remote-new',
    title: 'Vom Handy synchronisiert',
  });

  const merged = mergeVaultSnapshots(
    { folders, notes: localNotes, canvasNodes: [], canvasEdges: [] },
    { folders, notes: remoteNotes, canvasNodes: [], canvasEdges: [] },
    'Handy'
  );

  assert.equal(merged.summary.added, 1);
  assert.equal(merged.summary.conflictsPreserved, 1);
  assert.equal(
    merged.notes.some((n) => n.title.includes('(Sync-Konflikt Handy)')),
    true
  );
  assert.equal(
    merged.notes.some((n) => n.id === 'note-remote-new'),
    true
  );
});

test('generateQrMatrix produces deterministic ISO/IEC 18004 QR matrix with 3 finder patterns', () => {
  const m1 = generateQrMatrix('AETHER-P2P:test-payload');
  const m2 = generateQrMatrix('AETHER-P2P:test-payload');
  const size = m1.length;
  assert.equal(size >= 21 && (size - 17) % 4 === 0, true, 'QR size must match 17 + 4*version');
  assert.equal(m1[0].length, size);
  assert.deepEqual(m1, m2);
  // All three 7x7 finder corners (top-left, top-right, bottom-left) must have dark outer & center modules
  assert.equal(m1[0][0], true);
  assert.equal(m1[3][3], true);
  assert.equal(m1[0][size - 1], true);
  assert.equal(m1[3][size - 4], true);
  assert.equal(m1[size - 1][0], true);
  assert.equal(m1[size - 4][3], true);
});

test('encodePairingBundle and decodePairingBundle roundtrip cleanly', () => {
  const bundle = {
    type: 'offer' as const,
    sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1',
    deviceId: 'dev_1',
    deviceName: 'MacBook',
    safetyNumber: '12345 67890',
    createdAt: 1700000000000,
  };
  const encoded = encodePairingBundle(bundle);
  assert.equal(encoded.startsWith('AETHER-P2P:'), true);
  const decoded = decodePairingBundle(encoded);
  assert.deepEqual(decoded, bundle);
});

