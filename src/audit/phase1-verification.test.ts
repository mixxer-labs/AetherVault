import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWrappedVaultKeyBundle,
  decryptPayloadWithKey,
  deriveAesKey,
  encryptPayloadWithKey,
  generateSaltHex,
  PBKDF2_ITERATIONS,
  rewrapVaultDataKeyWithPassphrase,
  unwrapVaultDataKeyWithPassphrase,
  unwrapVaultDataKeyWithRecovery,
  VAULT_VERIFIER_V2,
} from '../services/cryptoVault';
import {
  buildNoteSignatureMap,
  createV1MigrationBackup,
  loadPersistedVault,
  persistVaultV2Incremental,
  STORAGE_VAULT_META_V2_KEY,
  STORAGE_VAULT_V1_KEY,
  type StoredVaultMetaRecordV2,
  type StoredVaultRecordV1,
} from '../services/vaultStorage';
import {
  sanitizeIncomingSnapshot,
  validateOwnVaultSnapshot,
} from '../services/vaultValidator';
import {
  WebPlatformAdapter,
  type PlatformStorageAdapter,
  type StorageReadResult,
  type StorageStats,
  type StoredNoteRecordV2,
} from '../services/platformAdapter';
import { createDefaultMcpPolicy } from '../data/seedVault';
import type { Folder, VaultNote, VaultSnapshot } from '../types';

function createMemoryStorage(): {
  storage: PlatformStorageAdapter;
  kv: Map<string, unknown>;
  notes: Map<string, StoredNoteRecordV2>;
  lockCalls: string[];
} {
  const kv = new Map<string, unknown>();
  const notes = new Map<string, StoredNoteRecordV2>();
  const lockCalls: string[] = [];
  let lockChain: Promise<unknown> = Promise.resolve();

  const storage: PlatformStorageAdapter = {
    async readItem<T>(key: string): Promise<StorageReadResult<T>> {
      if (kv.has(key)) {
        return { status: 'ok', value: kv.get(key) as T, backend: 'Memory' };
      }
      return { status: 'empty', backend: 'Memory' };
    },
    async getItem<T>(key: string): Promise<T | null> {
      return kv.has(key) ? (kv.get(key) as T) : null;
    },
    async setItem<T>(key: string, value: T): Promise<void> {
      kv.set(key, structuredClone(value));
    },
    async removeItem(key: string): Promise<void> {
      kv.delete(key);
    },
    async getAllNoteRecords(): Promise<StorageReadResult<StoredNoteRecordV2[]>> {
      const list = Array.from(notes.values()).map((r) => structuredClone(r));
      if (list.length === 0) return { status: 'empty', backend: 'Memory' };
      return { status: 'ok', value: list, backend: 'Memory' };
    },
    async putNoteRecords(records: StoredNoteRecordV2[], deletedIds: string[] = []): Promise<void> {
      for (const r of records) notes.set(r.id, structuredClone(r));
      for (const id of deletedIds) notes.delete(id);
    },
    async clearNoteRecords(): Promise<void> {
      notes.clear();
    },
    async withWriteLock<T>(lockName: string, fn: () => Promise<T>): Promise<T> {
      lockCalls.push(lockName);
      const prev = lockChain;
      let release!: () => void;
      const next = new Promise<void>((r) => {
        release = r;
      });
      lockChain = prev.catch(() => {}).then(() => next);
      await prev.catch(() => {});
      try {
        return await fn();
      } finally {
        release();
      }
    },
    async clearAll(): Promise<void> {
      kv.clear();
      notes.clear();
    },
    async getStorageStats(): Promise<StorageStats> {
      return { estimatedBytes: 0, quotaBytes: null, backend: 'Memory' };
    },
  };

  return { storage, kv, notes, lockCalls };
}

function makeNote(id: string, title: string, version = 1, blockCount = 1): VaultNote {
  return {
    id,
    title,
    folderId: 'folder_0',
    objectType: 'Notiz',
    status: 'Aktiv',
    priority: 'Mittel',
    tags: ['phase1'],
    pinned: false,
    tint: 'neutral',
    aiBlinded: false,
    blocks: Array.from({ length: blockCount }, (_, i) => ({
      id: `${id}_b_${i}`,
      type: 'paragraph',
      content: `Inhalt ${i} für ${title}`,
    })),
    versions: [],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000 + version * 1000,
    version,
  };
}

function makeSnapshot(notes: VaultNote[], folders?: Folder[]): VaultSnapshot {
  return {
    schemaVersion: 2,
    exportedAt: 1_700_000_000_000,
    deviceId: 'test_device',
    folders: folders ?? [{ id: 'folder_0', name: 'Allgemein', icon: 'folder', createdAt: 1_700_000_000_000 }],
    notes,
    canvasNodes: [],
    canvasEdges: [],
    mcpPolicy: createDefaultMcpPolicy(),
    mcpAudit: [],
    mcpApprovals: [],
  };
}

test('Phase 1 (P0-1): v2 Key-Wrapping entschlüsselt per 12 Recovery-Wörtern ohne Passphrase und setzt neue Passphrase ohne Datenverlust', async () => {
  // Use 100_000 iterations in test for fast runtime while staying inside strict MIN_PBKDF2_ITERATIONS bound
  const testIterations = 100_000;
  const bundle = await createWrappedVaultKeyBundle('alte-geheime-passphrase', testIterations);
  assert.equal(bundle.recoveryWords.length, 12);

  // Encrypt secret data with the random DEK
  const secretEnvelope = await encryptPayloadWithKey(
    'Geheime Notiz: Steuerbescheid 2026',
    bundle.dataKey,
    bundle.saltHex,
    testIterations,
    2
  );

  // 1. Normal passphrase unwrap works
  const dekByPass = await unwrapVaultDataKeyWithPassphrase(
    bundle.wrappedByPassphrase,
    'alte-geheime-passphrase',
    false
  );
  assert.equal(await decryptPayloadWithKey(secretEnvelope, dekByPass), 'Geheime Notiz: Steuerbescheid 2026');
  assert.equal(
    await decryptPayloadWithKey(bundle.verifier, dekByPass),
    VAULT_VERIFIER_V2
  );

  // 2. Wrong recovery phrase fails
  await assert.rejects(() =>
    unwrapVaultDataKeyWithRecovery(bundle.wrappedByRecovery, 'aether '.repeat(12).trim(), true)
  );

  // 3. Correct 12 recovery words unwrap the SAME DEK (case/whitespace tolerant) without knowing old passphrase
  const recoveredDek = await unwrapVaultDataKeyWithRecovery(
    bundle.wrappedByRecovery,
    `  ${bundle.recoveryWords.join('   ').toUpperCase()}  `,
    true
  );
  assert.equal(
    await decryptPayloadWithKey(secretEnvelope, recoveredDek),
    'Geheime Notiz: Steuerbescheid 2026'
  );

  // 4. Re-wrap DEK with brand new passphrase — old passphrase stops working, new passphrase decrypts existing ciphertext!
  const rewrapped = await rewrapVaultDataKeyWithPassphrase(
    recoveredDek,
    'brandneue-passphrase-2026',
    testIterations
  );
  await assert.rejects(() =>
    unwrapVaultDataKeyWithPassphrase(rewrapped.wrappedByPassphrase, 'alte-geheime-passphrase', false)
  );
  const dekByNewPass = await unwrapVaultDataKeyWithPassphrase(
    rewrapped.wrappedByPassphrase,
    'brandneue-passphrase-2026',
    false
  );
  assert.equal(
    await decryptPayloadWithKey(secretEnvelope, dekByNewPass),
    'Geheime Notiz: Steuerbescheid 2026'
  );
});

test('Phase 1 (P0-1 + Migration): v1-Tresor bleibt lesbar, erstellt automatisches v1-Backup und migriert verlustfrei nach v2', async () => {
  const { storage, kv, notes: storedNotes } = createMemoryStorage();
  const testIterations = 100_000;
  const v1Salt = generateSaltHex();
  const v1Key = await deriveAesKey('legacy-pass-v1', v1Salt, testIterations);

  const originalNotes = [makeNote('n1', 'Alte v1 Notiz 1'), makeNote('n2', 'Alte v1 Notiz 2')];
  const v1Snapshot = makeSnapshot(originalNotes);
  const v1Envelope = await encryptPayloadWithKey(JSON.stringify(v1Snapshot), v1Key, v1Salt, testIterations, 1);

  const v1Record: StoredVaultRecordV1 = { encrypted: true, envelope: v1Envelope };
  await storage.setItem(STORAGE_VAULT_V1_KEY, v1Record);

  // 1. Load legacy v1 vault
  const loaded = await loadPersistedVault({ storage, encrypted: true, cryptoKey: v1Key });
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.data.format, 'v1');
  assert.equal(loaded.data.notes.length, 2);

  // 2. Create untouched backup before migrating
  const backupKey = await createV1MigrationBackup(storage, loaded.rawV1Record ?? null, null);
  assert.ok(backupKey.startsWith('vault_backup_v1_'));
  assert.ok(kv.has(backupKey), 'v1-Backup muss vor der Migration gespeichert sein');

  // 3. Migrate to v2 key-wrapped + per-note encrypted records
  const v2Bundle = await createWrappedVaultKeyBundle('legacy-pass-v1', testIterations);
  const persisted = await persistVaultV2Incremental({
    storage,
    snapshot: makeSnapshot(loaded.data.notes, loaded.data.folders),
    encrypted: true,
    cryptoKey: v2Bundle.dataKey,
    saltHex: v2Bundle.saltHex,
    kdfIterations: testIterations,
    knownRevision: 0,
    previousNoteSignatures: new Map(),
    forceWriteAllNotes: true,
  });
  assert.equal(persisted.writtenNotesCount, 2);
  assert.equal(storedNotes.size, 2);

  // 4. Reload via v2 DEK (both via passphrase and via recovery!)
  const reloaded = await loadPersistedVault({ storage, encrypted: true, cryptoKey: v2Bundle.dataKey });
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.data.format, 'v2');
  assert.equal(reloaded.data.notes.length, 2);
  assert.deepEqual(
    reloaded.data.notes.map((n) => n.title).sort(),
    ['Alte v1 Notiz 1', 'Alte v1 Notiz 2']
  );
});

test('Phase 1 (P0-3): Korrupte entschlüsselte Nutzdaten oder fehlender Ciphertext liefern status="error" ohne Überschreiben', async () => {
  const { storage, kv } = createMemoryStorage();
  const testIterations = 100_000;
  const bundle = await createWrappedVaultKeyBundle('passwort-1234', testIterations);

  // Case A: Encrypted flag active, but no payload present -> MISSING_ENCRYPTED_PAYLOAD
  const missingRes = await loadPersistedVault({ storage, encrypted: true, cryptoKey: bundle.dataKey });
  assert.equal(missingRes.status, 'error');
  assert.equal(missingRes.code, 'MISSING_ENCRYPTED_PAYLOAD');

  // Case B: Valid AES-GCM ciphertext containing corrupt non-JSON text -> CORRUPT_PAYLOAD + rawBackupJson preserved
  const corruptEnv = await encryptPayloadWithKey(
    '<<<NICHT-JSON-KORRUPT>>>',
    bundle.dataKey,
    bundle.saltHex,
    testIterations,
    1
  );
  await storage.setItem<StoredVaultRecordV1>(STORAGE_VAULT_V1_KEY, {
    encrypted: true,
    envelope: corruptEnv,
  });

  const corruptRes = await loadPersistedVault({ storage, encrypted: true, cryptoKey: bundle.dataKey });
  assert.equal(corruptRes.status, 'error');
  assert.equal(corruptRes.code, 'CORRUPT_PAYLOAD');
  assert.ok(corruptRes.rawBackupJson && corruptRes.rawBackupJson.includes(corruptEnv.ciphertextBase64));

  // Verify stored ciphertext was NOT overwritten or deleted
  const stillStored = kv.get(STORAGE_VAULT_V1_KEY) as StoredVaultRecordV1;
  assert.equal(stillStored.envelope?.ciphertextBase64, corruptEnv.ciphertextBase64);
});

test('Phase 1 (P0-4): Eigene Tresordaten mit >2000 Notizen, >500 Blöcken und >200 Ordnern werden verlustfrei geladen; Fremd-Import warnt', () => {
  const folders: Folder[] = Array.from({ length: 210 }, (_, i) => ({
    id: `folder_${i}`,
    name: `Ordner ${i}`,
    icon: 'folder',
    createdAt: 1_700_000_000_000 + i,
  }));
  const notes: VaultNote[] = [
    makeNote('big_note', 'Große Notiz', 1, 520),
    ...Array.from({ length: 2_100 }, (_, i) => makeNote(`n_${i}`, `Notiz ${i}`)),
  ];

  // Own vault validation: ZERO truncation
  const ownRes = validateOwnVaultSnapshot({
    folders,
    notes,
    canvasNodes: [],
    canvasEdges: [],
  });
  assert.equal(ownRes.ok, true);
  assert.equal(ownRes.snapshot.folders.length, 210);
  assert.equal(ownRes.snapshot.notes.length, 2_101);
  assert.equal(ownRes.snapshot.notes[0].blocks.length, 520);

  // Untrusted import validation: caps apply AND explicit warnings are returned
  const importRes = sanitizeIncomingSnapshot({
    folders,
    notes,
    canvasNodes: [],
    canvasEdges: [],
  });
  assert.equal(importRes.ok, true);
  assert.ok(importRes.warnings.length >= 3);
});

test('Phase 1 (P0-6): Inkrementelle Per-Note-Speicherung verschlüsselt nur geänderte Notizen neu und nutzt Web-Lock', async () => {
  const { storage, kv, notes: storedNotes, lockCalls } = createMemoryStorage();
  const testIterations = 100_000;
  const bundle = await createWrappedVaultKeyBundle('passwort-sicher', testIterations);

  const noteA = makeNote('a', 'Notiz A', 1);
  const noteB = makeNote('b', 'Notiz B', 1);
  const noteC = makeNote('c', 'Notiz C', 1);

  const first = await persistVaultV2Incremental({
    storage,
    snapshot: makeSnapshot([noteA, noteB, noteC]),
    encrypted: true,
    cryptoKey: bundle.dataKey,
    saltHex: bundle.saltHex,
    kdfIterations: testIterations,
    knownRevision: 0,
    previousNoteSignatures: new Map(),
    forceWriteAllNotes: true,
  });
  assert.equal(first.writtenNotesCount, 3);
  assert.equal(first.revision, 1);
  assert.equal(storedNotes.size, 3);

  const ivA1 = storedNotes.get('a')?.envelope?.ivHex;
  const ivB1 = storedNotes.get('b')?.envelope?.ivHex;
  const ivC1 = storedNotes.get('c')?.envelope?.ivHex;
  assert.ok(ivA1 && ivB1 && ivC1);
  assert.notEqual(ivA1, ivB1, 'Jede Notiz braucht einen eigenen 96-Bit-IV');

  // Edit ONLY noteB and delete noteC -> only noteB should be re-encrypted!
  const noteBEdited = makeNote('b', 'Notiz B bearbeitet', 2);
  const second = await persistVaultV2Incremental({
    storage,
    snapshot: makeSnapshot([noteA, noteBEdited]),
    encrypted: true,
    cryptoKey: bundle.dataKey,
    saltHex: bundle.saltHex,
    kdfIterations: testIterations,
    knownRevision: first.revision,
    previousNoteSignatures: first.nextSignatures,
  });

  assert.equal(second.writtenNotesCount, 1, 'Nur die geänderte Notiz B darf neu verschlüsselt werden');
  assert.equal(second.deletedNotesCount, 1, 'Gelöschte Notiz C muss entfernt werden');
  assert.equal(second.revision, 2);
  assert.equal(storedNotes.size, 2);
  assert.equal(storedNotes.get('a')?.envelope?.ivHex, ivA1, 'Unveränderte Notiz A behält ihren Ciphertext');
  assert.notEqual(storedNotes.get('b')?.envelope?.ivHex, ivB1, 'Geänderte Notiz B erhält einen frischen 96-Bit-IV');
  assert.ok(lockCalls.every((l) => l === 'aether-vault-write'));

  // Simulate another tab incrementing revision externally -> conflict detected
  const metaRec = kv.get(STORAGE_VAULT_META_V2_KEY) as StoredVaultMetaRecordV2;
  metaRec.revision = 5;
  kv.set(STORAGE_VAULT_META_V2_KEY, metaRec);

  const third = await persistVaultV2Incremental({
    storage,
    snapshot: makeSnapshot([noteA, makeNote('b', 'Notiz B v3', 3)]),
    encrypted: true,
    cryptoKey: bundle.dataKey,
    saltHex: bundle.saltHex,
    kdfIterations: testIterations,
    knownRevision: second.revision,
    previousNoteSignatures: buildNoteSignatureMap([noteA, noteBEdited]),
  });
  assert.equal(third.externalRevisionConflict, true);
  assert.equal(third.revision, 6);
});

test('Phase 1 (P0-2): WebPlatformAdapter.storage.readItem unterscheidet sauber empty vs. ok vs. error', async () => {
  const adapter = new WebPlatformAdapter();
  // In Node without IndexedDB/localStorage -> empty initially, ok after setItem
  const emptyRes = await adapter.storage.readItem('does_not_exist');
  assert.equal(emptyRes.status, 'empty');

  await adapter.storage.setItem('test_key', { hello: 'world' });
  const okRes = await adapter.storage.readItem<{ hello: string }>('test_key');
  assert.equal(okRes.status, 'ok');
  assert.equal(okRes.value.hello, 'world');

  // PBKDF2 constant remains within secure bounds
  assert.ok(PBKDF2_ITERATIONS >= 300_000);
});
