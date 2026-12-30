import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as cryptoVault from '../services/cryptoVault';
import { WebPlatformAdapter } from '../services/platformAdapter';
import { sanitizeIncomingSnapshot } from '../services/vaultValidator';
import type { Folder, NoteBlock, VaultNote } from '../types';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(ROOT, relPath), 'utf8');
}

function makeTestNote(index: number, blockCount = 1): VaultNote {
  const blocks: NoteBlock[] = Array.from({ length: blockCount }, (_, b) => ({
    id: `blk_${index}_${b}`,
    type: 'paragraph',
    content: `Absatz ${b} in Notiz ${index}`,
  }));
  return {
    id: `note_${index}`,
    title: `Notiz ${index}`,
    folderId: 'folder_0',
    objectType: 'Notiz',
    status: 'Aktiv',
    priority: 'Mittel',
    tags: ['test'],
    pinned: false,
    tint: 'neutral',
    aiBlinded: false,
    blocks,
    versions: [],
    createdAt: 1_700_000_000_000 + index,
    updatedAt: 1_700_000_000_000 + index,
    version: 1,
  };
}

/**
 * Phase 0 — Reproduktions-Tests für alle 8 P0-Befunde.
 * Erwartung in Phase 0: Alle 8 Tests MÜSSEN fehlschlagen und damit jeden P0-Bug belegen.
 * Ziel in Phase 1: Alle 8 Tests werden durch echte Fixes grün.
 */

test('P0-1: Recovery-Phrase kann Tresor per Key-Wrapping ohne Passphrase entschlüsseln und LockScreen bietet Recovery-Flow', async () => {
  // 1. Krypto-Schicht muss echtes Key-Wrapping (zufälliger Data Key, je mit Passphrase & Recovery-Key verpackt) anbieten.
  const cv = cryptoVault as Record<string, unknown>;
  assert.equal(
    typeof cv.createWrappedVaultKeyBundle,
    'function',
    'cryptoVault fehlt Key-Wrapping (createWrappedVaultKeyBundle): Recovery-Wörter sind aktuell nur ein SHA-256-Hash und können den Tresor nicht entschlüsseln.'
  );
  assert.equal(
    typeof cv.unwrapVaultDataKeyWithRecovery,
    'function',
    'cryptoVault fehlt unwrapVaultDataKeyWithRecovery: Bei vergessener Passphrase sind alle Daten unwiederbringlich verloren.'
  );

  // 2. LockScreen muss einen „Passphrase vergessen“ / Recovery-Pfad anbieten.
  const lockScreenSrc = readProjectFile('src/components/LockScreen.tsx');
  assert.match(
    lockScreenSrc,
    /Passphrase vergessen|Recovery|Wiederherstellung/i,
    'LockScreen bietet keinen Weg zum Entsperren/Zurücksetzen per 12-Wörter-Recovery-Phrase.'
  );
});

test('P0-2: Storage-Lesefehler werden nicht still als null („leerer Tresor“) verschluckt', async () => {
  // Simuliere einen IndexedDB-Lesefehler (z. B. korrupte DB, Storage-Quota/Permission-Fehler)
  const originalIndexedDb = globalThis.indexedDB;
  const originalLocalStorage = globalThis.localStorage;

  const failingIndexedDb = {
    open() {
      const req: {
        result: unknown;
        error: Error;
        onsuccess: (() => void) | null;
        onerror: (() => void) | null;
        onupgradeneeded: (() => void) | null;
      } = {
        result: null,
        error: new Error('Simulated IndexedDB corruption / I/O failure'),
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
      };
      queueMicrotask(() => req.onerror?.());
      return req;
    },
  };

  Object.defineProperty(globalThis, 'indexedDB', {
    value: failingIndexedDb,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: () => null,
      setItem: () => {
        throw new Error('localStorage unavailable');
      },
      removeItem: () => {},
      key: () => null,
      length: 0,
    },
    configurable: true,
    writable: true,
  });

  try {
    const adapter = new WebPlatformAdapter();
    const storageAny = adapter.storage as unknown as Record<string, unknown>;

    // Entweder gibt es eine explizite readItem-API mit Unterscheidung empty vs. error,
    // oder getItem wirft bei einem harten IndexedDB-Lesefehler statt still null zu liefern.
    if (typeof storageAny.readItem === 'function') {
      const res = await (
        storageAny.readItem as (key: string) => Promise<{ status: string; error?: string }>
      )('vault_payload_v1');
      assert.equal(
        res.status,
        'error',
        'readItem muss bei einem IndexedDB-Fehler explizit status="error" melden.'
      );
    } else {
      await assert.rejects(
        () => adapter.storage.getItem('vault_payload_v1'),
        /IndexedDB|Lesefehler|Fehler/i,
        'platformAdapter.storage.getItem verschluckt IndexedDB-Lesefehler und liefert still null (nicht unterscheidbar von einem leeren Tresor).'
      );
    }
  } finally {
    Object.defineProperty(globalThis, 'indexedDB', {
      value: originalIndexedDb,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocalStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('P0-3: unlockVault bricht ab und belässt Ciphertext unverändert, wenn entschlüsselte Nutzdaten korrupt/ungültig sind', () => {
  const vaultContextSrc = readProjectFile('src/context/VaultContext.tsx');

  // Prüfe die unlockVault-Implementierung auf den dokumentierten Bug:
  // Nach decrypt(record.envelope, key) wird bei !parsed.ok oder !validated.ok aktuell NICHT abgebrochen,
  // sondern trotzdem locked: false gesetzt und true zurückgegeben (Auto-Save überschreibt danach den Ciphertext).
  const unlockIdx = vaultContextSrc.indexOf('const unlockVault = useCallback');
  assert.notEqual(unlockIdx, -1, 'unlockVault in VaultContext.tsx nicht gefunden');
  const unlockBody = vaultContextSrc.slice(unlockIdx, unlockIdx + 3500);

  const hasCorruptAbort =
    /if\s*\(\s*!parsed\.ok/.test(unlockBody) &&
    /cryptoKeyRef\.current\s*=\s*null/.test(unlockBody) &&
    /return\s+false/.test(unlockBody);

  assert.equal(
    hasCorruptAbort,
    true,
    'unlockVault bricht bei ungültigem/korruptem entschlüsseltem Snapshot nicht ab: entsperrt trotzdem und lässt Auto-Save den Ciphertext mit RAM-Daten überschreiben.'
  );
});

test('P0-4: Eigene Tresordaten werden beim Laden nicht still auf 2000 Notizen, 500 Blöcke oder 200 Ordner gekürzt', () => {
  const folders: Folder[] = Array.from({ length: 205 }, (_, i) => ({
    id: `folder_${i}`,
    name: `Ordner ${i}`,
    icon: 'folder',
    createdAt: 1_700_000_000_000 + i,
  }));
  const notes: VaultNote[] = [
    makeTestNote(0, 505),
    ...Array.from({ length: 2004 }, (_, i) => makeTestNote(i + 1, 1)),
  ];

  // Prüfe, ob VaultContext überhaupt noch den Import-Filter sanitizeIncomingSnapshot auf den eigenen Tresor anwendet
  const vaultContextSrc = readProjectFile('src/context/VaultContext.tsx');
  const unlockIdx = vaultContextSrc.indexOf('const unlockVault = useCallback');
  const unlockBody = vaultContextSrc.slice(unlockIdx, unlockIdx + 3500);
  assert.equal(
    unlockBody.includes('sanitizeIncomingSnapshot('),
    false,
    'unlockVault wendet sanitizeIncomingSnapshot auf den eigenen Tresor an und kürzt still Notizen (>2000), Blöcke (>500) und Ordner (>200).'
  );

  // Und selbst sanitizeIncomingSnapshot darf bei fremden Importen nicht lautlos verwerfen, sondern muss Warnungen liefern
  const res = sanitizeIncomingSnapshot({
    folders,
    notes,
    canvasNodes: [],
    canvasEdges: [],
  }) as {
    ok: boolean;
    warnings?: string[];
    snapshot?: { folders: Folder[]; notes: VaultNote[] };
  };
  assert.equal(res.ok, true);
  assert.ok(
    Array.isArray(res.warnings) && res.warnings.length > 0,
    'sanitizeIncomingSnapshot kürzt still ohne Warnung an den Nutzer.'
  );
});

test('P0-5: Auto-Save flusht vor dem Sperren, bei visibilitychange/pagehide und meldet Speicherfehler sichtbar', () => {
  const vaultContextSrc = readProjectFile('src/context/VaultContext.tsx');

  const hasVisibilityFlush =
    vaultContextSrc.includes('visibilitychange') && vaultContextSrc.includes('pagehide');
  assert.equal(
    hasVisibilityFlush,
    true,
    'VaultContext registriert keine visibilitychange/pagehide-Handler zum Flushen ausstehender Auto-Save-Änderungen.'
  );

  // Speicherfehler dürfen nicht in einem leeren catch {} verschluckt werden
  assert.equal(
    /catch\s*\{\s*\/\/\s*Ignore transient storage errors\s*\}/.test(vaultContextSrc),
    false,
    'Auto-Save verschluckt Speicherfehler still im catch-Block statt sie sichtbar zu melden.'
  );
});

test('P0-6: Speichermodell speichert Notizen als einzelne verschlüsselte Records mit Revision und Web Locks', () => {
  const vaultContextSrc = readProjectFile('src/context/VaultContext.tsx');
  const adapterSrc = readProjectFile('src/services/platformAdapter.ts');
  const combined = `${vaultContextSrc}\n${adapterSrc}`;

  const usesWebLocks = combined.includes('navigator.locks');
  const usesPerNoteRecords =
    /note_records|vault_notes|vault_record_v2|putNoteRecord|saveNoteRecord/.test(combined);

  assert.equal(
    usesWebLocks,
    true,
    'Speicherschicht nutzt keine Web Locks (navigator.locks) gegen gegenseitiges Überschreiben zwischen Tabs.'
  );
  assert.equal(
    usesPerNoteRecords,
    true,
    'Speicherschicht schreibt noch immer den gesamten Tresor als einzigen monolithischen Snapshot-Key (vault_payload_v1).'
  );
});

test('P0-7: VoiceCaptureModal setzt processLocally wo verfügbar und behauptet nicht falsch „100 % lokal“ für Browser-Cloud-Spracherkennung', () => {
  const voiceSrc = readProjectFile('src/components/VoiceCaptureModal.tsx');

  assert.equal(
    voiceSrc.includes('100 % lokal verarbeitet – keine Cloud-Speicherung'),
    false,
    'VoiceCaptureModal behauptet pauschal „100 % lokal verarbeitet – keine Cloud-Speicherung“, obwohl die Web Speech API Audio an Cloud-Server senden kann.'
  );
  assert.equal(
    voiceSrc.includes('processLocally'),
    true,
    'VoiceCaptureModal prüft/setzt processLocally nicht für lokale Spracherkennung.'
  );
});

test('P0-8: Nicht funktionierender Browser-MCP-Hub (127.0.0.1 / aether-vault-mcp) ist ausgeblendet und wird nicht beworben', () => {
  const appSrc = readProjectFile('src/App.tsx');
  const settingsSrc = readProjectFile('src/components/SettingsModal.tsx');
  const metadataSrc = readProjectFile('metadata.json');

  assert.equal(
    appSrc.includes('<McpAgentHubModal'),
    false,
    'App.tsx bindet McpAgentHubModal ein, obwohl ein Browser keinen lokalen MCP-Server auf 127.0.0.1 betreiben kann.'
  );
  assert.equal(
    settingsSrc.includes("settingsTab === 'mcp'"),
    false,
    'SettingsModal.tsx enthält noch den MCP-Agenten-Bereich mit irreführendem Verweis auf lokalen MCP-Server.'
  );
  assert.equal(
    /MCP/i.test(metadataSrc),
    false,
    'metadata.json wirbt noch mit „Zero-Trust-MCP-Tresor“, obwohl kein Companion-Server existiert.'
  );
});
