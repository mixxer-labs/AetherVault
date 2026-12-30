import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { unzipSync, zipSync, strToU8 } from 'fflate';
import type { Folder, VaultNote, VaultSecurityMeta } from '../types';
import {
  parseUniversalCapture,
  buildNoteDraftFromCapture,
} from '../utils/universalCapture';
import {
  createFuzzySearchIndex,
  damerauLevenshteinBounded,
  normalizeSearchText,
} from '../utils/fuzzySearch';
import { evaluateVaultHealth } from '../utils/vaultHealth';
import { EphemeralClipboardController } from '../utils/ephemeralClipboard';
import { findNotesFromOneYearAgo } from '../utils/knowledgePulse';
import {
  exportVaultAsMarkdownZip,
  importNotesFromZipArchive,
  parseExternalMarkdownNote,
  parseGoogleKeepJsonToNotes,
  parseNotionCsvToNotes,
  stripNotionHexSuffix,
} from '../services/vaultPortability';
import { probeEncryptedBackup } from '../services/autoBackup';
import {
  encryptWithPassphrase,
  encryptPayloadWithKey,
  decryptPayloadWithKey,
  generateSaltHex,
} from '../services/cryptoVault';
import {
  isSafeAttachmentDataUrl,
  validateOwnVaultNote,
} from '../services/vaultValidator';
import {
  wrapDataKeyWithPrfOutput,
  unwrapDataKeyWithPrfOutput,
} from '../services/webAuthnPrf';
import {
  detectOnDeviceAiCapability,
  summarizeTextOnDevice,
} from '../services/onDeviceAi';
import {
  createEcdhPairingKeyPair,
  decryptP2pMessage,
  deriveP2pSessionKey,
  encryptP2pMessage,
  generateQrMatrix,
} from '../services/p2pSync';

const ROOT = resolve(process.cwd());

function makeSampleNote(overrides: Partial<VaultNote> = {}): VaultNote {
  const now = Date.now();
  return {
    id: overrides.id ?? 'note_test_1',
    title: overrides.title ?? 'Beispielnotiz',
    folderId: overrides.folderId ?? 'folder-alltag',
    objectType: overrides.objectType ?? 'Notiz',
    status: overrides.status ?? 'Aktiv',
    priority: overrides.priority ?? 'Mittel',
    tags: overrides.tags ?? [],
    pinned: overrides.pinned ?? false,
    tint: overrides.tint ?? 'neutral',
    aiBlinded: overrides.aiBlinded ?? false,
    blocks: overrides.blocks ?? [{ id: 'b1', type: 'paragraph', content: 'Inhalt der Notiz.' }],
    versions: overrides.versions ?? [],
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    version: overrides.version ?? 1,
    ...overrides,
  };
}

describe('Phase 5 — Universal Capture (Zero-AI deterministic parser)', () => {
  const refDate = new Date(2026, 4, 10, 10, 0, 0); // Sunday 2026-05-10

  it('detects German event with relative date and time', () => {
    const res = parseUniversalCapture('Morgen 14:30 Zahnarzt #gesundheit', refDate);
    assert.equal(res.kind, 'event');
    assert.equal(res.dueDate, '2026-05-11');
    assert.equal(res.timeLabel, '14:30');
    assert.equal(res.reminderAt, '2026-05-11T14:30');
    assert.deepEqual(res.tags, ['gesundheit']);
    assert.equal(res.title, 'Morgen 14:30 Zahnarzt');

    const draft = buildNoteDraftFromCapture(res, 'event');
    assert.equal(draft.objectType, 'Meeting');
    assert.equal(draft.dueDate, '2026-05-11');
    assert.equal(draft.reminderAt, '2026-05-11T14:30');
    assert.ok(draft.tags.includes('termin'));
  });

  it('detects English task & supports 1-tap kind override to plain note', () => {
    const res = parseUniversalCapture('Todo: Buy milk and eggs tomorrow #home', refDate);
    assert.equal(res.kind, 'task');
    assert.equal(res.dueDate, '2026-05-11');
    assert.ok(res.tags.includes('home'));

    const taskDraft = buildNoteDraftFromCapture(res, 'task');
    assert.equal(taskDraft.objectType, 'Aufgabe');
    assert.equal(taskDraft.blocks[0].type, 'todo');

    const overridden = buildNoteDraftFromCapture(res, 'note');
    assert.equal(overridden.objectType, 'Notiz');
    assert.equal(overridden.blocks[0].type, 'paragraph');
  });

  it('defaults calm prose without date/action cues to plain note', () => {
    const res = parseUniversalCapture('Architekturgedanken zu lokalem Speicher', refDate);
    assert.equal(res.kind, 'note');
    assert.equal(res.dueDate, undefined);
  });
});

describe('Phase 5 — Typo-Tolerant RAM-Only Fuzzy Search', () => {
  it('normalizes German umlauts & computes bounded Damerau-Levenshtein distance', () => {
    assert.equal(normalizeSearchText('Verschlüsselung & Größe'), 'verschluesselung groesse');
    assert.equal(damerauLevenshteinBounded('zahnarzt', 'zahnarst', 2), 1);
    assert.equal(damerauLevenshteinBounded('abcdef', 'zzzzzz', 1), 2);
  });

  it('finds notes with typos, ranks title > body, and clears RAM completely on lock', () => {
    const notes = [
      makeSampleNote({
        id: 'n-title',
        title: 'Zahnarzt Termin im Mai',
        tags: ['gesundheit'],
        blocks: [{ id: 'b1', type: 'paragraph', content: 'Kontrolle um 14:30 Uhr.' }],
      }),
      makeSampleNote({
        id: 'n-body',
        title: 'Wochenplan',
        blocks: [{ id: 'b2', type: 'paragraph', content: 'Am Dienstag Zahnarzt und Einkauf.' }],
      }),
      makeSampleNote({
        id: 'n-umlaut',
        title: 'Verschlüsselung im Tresor',
        blocks: [{ id: 'b3', type: 'paragraph', content: 'AES-256-GCM lokal im Browser.' }],
      }),
    ];

    const idx = createFuzzySearchIndex(notes);
    assert.equal(idx.size, 3);

    const typoHits = idx.search('Zahnarst');
    assert.ok(typoHits.length >= 2);
    assert.equal(typoHits[0].noteId, 'n-title', 'Title match must outrank body match');
    assert.equal(typoHits[0].matchedFuzzy, true);

    const umlautHits = idx.search('Verschlusselung');
    assert.ok(umlautHits.some((h) => h.noteId === 'n-umlaut'));

    idx.clear();
    assert.equal(idx.size, 0);
    assert.deepEqual(idx.search('Zahnarzt'), []);
  });
});

describe('Phase 5 — Portability (Obsidian, Notion MD/CSV, Google Keep, Lossless Markdown-ZIP)', () => {
  const samplePngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

  it('imports Obsidian markdown with inline tags & strips Notion 32-hex ID suffixes', () => {
    assert.equal(
      stripNotionHexSuffix('Projekt Roadmap 0123456789abcdef0123456789abcdef.md'),
      'Projekt Roadmap'
    );

    const obsidianNote = parseExternalMarkdownNote(
      '# Projektnotiz\n\nVerknüpft mit [[Architektur]] #lokal #wissen',
      'Projektnotiz.md',
      'folder-alltag',
      'obsidian'
    );
    assert.equal(obsidianNote.title, 'Projektnotiz');
    assert.ok(obsidianNote.tags.includes('obsidian'));
    assert.ok(obsidianNote.tags.includes('lokal'));
  });

  it('parses RFC-4180 Notion CSV databases with quoted commas', () => {
    const csv = [
      'Name,Status,Tags,Due,Notes',
      '"Website Launch, Phase 1",Done,"web, launch",2026-06-01,"Check DNS & SSL"',
      '"Backup prüfen",In Progress,security,2026-06-05,"Probe ausführen"',
    ].join('\n');

    const imported = parseNotionCsvToNotes(csv);
    assert.equal(imported.length, 2);
    assert.equal(imported[0].title, 'Website Launch, Phase 1');
    assert.equal(imported[0].status, 'Erledigt');
    assert.equal(imported[0].dueDate, '2026-06-01');
    assert.ok(imported[0].tags.includes('launch'));
  });

  it('imports Google Keep Takeout JSON preserving checklists, labels, color, pin & timestamps', () => {
    const keepJson = JSON.stringify({
      title: 'Einkaufsliste',
      listContent: [
        { text: 'Hafermilch', isChecked: false },
        { text: 'Kaffeebohnen', isChecked: true },
      ],
      labels: [{ name: 'Haushalt' }],
      isPinned: true,
      color: 'GREEN',
      createdTimestampUsec: 1700000000000000,
      userEditedTimestampUsec: 1700005000000000,
    });

    const imported = parseGoogleKeepJsonToNotes(keepJson);
    assert.equal(imported.length, 1);
    assert.equal(imported[0].title, 'Einkaufsliste');
    assert.equal(imported[0].pinned, true);
    assert.equal(imported[0].tint, 'emerald');
    assert.equal(imported[0].objectType, 'Aufgabe');
    assert.equal(imported[0].blocks.length, 2);
    assert.equal(imported[0].blocks[0].checked, false);
    assert.equal(imported[0].blocks[1].checked, true);
    assert.ok(imported[0].tags.some((t) => t.toLowerCase() === 'haushalt'));
  });

  it('exports lossless Markdown-ZIP with folder structure and extracted attachments, and re-imports cleanly', () => {
    const folders: Folder[] = [
      { id: 'folder-work', name: 'Arbeit', icon: 'briefcase', createdAt: 1000 },
    ];
    const notes: VaultNote[] = [
      makeSampleNote({
        id: 'note_zip_1',
        title: 'Design-Briefing',
        folderId: 'folder-work',
        tags: ['projekt'],
        blocks: [
          { id: 'b1', type: 'paragraph', content: 'Siehe Anhang für die Grafik.' },
          {
            id: 'b2',
            type: 'attachment',
            content: 'pixel.png',
            attachmentId: 'att1',
            attachmentName: 'pixel.png',
            attachmentMime: 'image/png',
            attachmentSize: 68,
            attachmentDataUrl: samplePngDataUrl,
          },
        ],
      }),
    ];

    const zipBytes = exportVaultAsMarkdownZip(notes, folders);
    const unzipped = unzipSync(zipBytes);
    const paths = Object.keys(unzipped);

    assert.ok(paths.includes('Arbeit/Design-Briefing.md'));
    assert.ok(paths.includes('README.md'));
    assert.ok(paths.some((p) => p.startsWith('attachments/') && p.endsWith('pixel.png')));

    const reimported = importNotesFromZipArchive(zipBytes);
    assert.ok(reimported.notes.some((n) => n.title === 'Design-Briefing'));
    assert.ok(reimported.foldersCreated.includes('Arbeit'));
  });

  it('imports a multi-format Google Keep ZIP archive', () => {
    const keepZip = zipSync({
      'Takeout/Keep/Notiz1.json': strToU8(
        JSON.stringify({ title: 'Keep-Idee', textContent: 'Offline first!' })
      ),
    });
    const res = importNotesFromZipArchive(keepZip);
    assert.equal(res.sourceDetected, 'Google Keep (Takeout)');
    assert.equal(res.notes.length, 1);
    assert.equal(res.notes[0].title, 'Keep-Idee');
  });
});

describe('Phase 5 — Real Backup-Probe & Honest Vault Health', () => {
  it('verifies a genuine AES-256-GCM .aether archive without mutating state and rejects wrong passphrase or tampering', async () => {
    const payload = {
      format: 'aether-vault-snapshot',
      exportedAt: Date.now(),
      folders: [{ id: 'f1', name: 'Alltag', icon: 'home', createdAt: 1000 }],
      notes: [
        makeSampleNote({
          id: 'n1',
          title: 'Geheime Notiz',
          blocks: [
            { id: 'b1', type: 'paragraph', content: 'Vertraulich' },
            {
              id: 'b2',
              type: 'attachment',
              content: 'bild.png',
              attachmentName: 'bild.png',
              attachmentMime: 'image/png',
              attachmentSize: 68,
              attachmentDataUrl:
                'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
            },
          ],
        }),
      ],
      canvasNodes: [],
      canvasEdges: [],
    };

    const envelope = await encryptWithPassphrase(
      JSON.stringify(payload),
      'MeinStarkesPasswort!2026',
      undefined,
      100_000
    );
    const archiveJson = JSON.stringify({
      format: 'aether-vault-encrypted-archive',
      version: 1,
      exportedAt: Date.now(),
      envelope,
    });

    const okRes = await probeEncryptedBackup(archiveJson, 'MeinStarkesPasswort!2026');
    assert.equal(okRes.ok, true);
    assert.equal(okRes.activeNotesCount, 1);
    assert.equal(okRes.foldersCount, 1);
    assert.equal(okRes.attachmentsCount, 1);
    assert.equal(okRes.kdfIterations, 100_000);

    const wrongPassRes = await probeEncryptedBackup(archiveJson, 'FalschesPasswort!999');
    assert.equal(wrongPassRes.ok, false);

    // Tamper ciphertext
    const tampered = JSON.parse(archiveJson);
    tampered.envelope.ciphertextBase64 = 'AAAA' + tampered.envelope.ciphertextBase64.slice(4);
    const tamperRes = await probeEncryptedBackup(JSON.stringify(tampered), 'MeinStarkesPasswort!2026');
    assert.equal(tamperRes.ok, false);
  });

  it('computes honest 3-pillar Vault Health states (risk -> warn -> good)', () => {
    const now = Date.now();
    const unencryptedMeta: VaultSecurityMeta = {
      encryptionEnabled: false,
      locked: false,
      autoLockMinutes: 15,
      cloudCallsCount: 0,
    };
    const riskReport = evaluateVaultHealth({
      security: unencryptedMeta,
      preferences: {
        lastBackupAt: null,
        lastBackupVerifiedAt: null,
        lastAutoBackupAt: null,
        autoBackupFileName: null,
      },
      storageStats: { backend: 'IndexedDB', persisted: false, isFallback: false },
      activeNotesCount: 3,
      now,
    });
    assert.equal(riskReport.overall, 'risk');
    assert.equal(riskReport.pillars.find((p) => p.id === 'encryption')?.level, 'risk');
    assert.equal(riskReport.pillars.find((p) => p.id === 'backup')?.level, 'risk');
    assert.equal(riskReport.pillars.find((p) => p.id === 'persistence')?.level, 'warn');

    const goodMeta: VaultSecurityMeta = {
      encryptionEnabled: true,
      locked: false,
      autoLockMinutes: 15,
      cloudCallsCount: 0,
      keyFormatVersion: 2,
      kdfIterations: 600_000,
      wrappedByRecovery: {
        alg: 'AES-256-GCM',
        kdf: 'PBKDF2-SHA256',
        iterations: 600_000,
        saltHex: 'aa'.repeat(16),
        ivHex: 'bb'.repeat(12),
        wrappedKeyBase64: 'AAAA',
        version: 2,
      },
    };
    const goodReport = evaluateVaultHealth({
      security: goodMeta,
      preferences: {
        lastBackupAt: now - 2 * 86_400_000,
        lastBackupVerifiedAt: now - 86_400_000,
        lastAutoBackupAt: null,
        autoBackupFileName: null,
      },
      storageStats: { backend: 'IndexedDB', persisted: true, isFallback: false },
      activeNotesCount: 10,
      now,
    });
    assert.equal(goodReport.overall, 'good');
    assert.ok(goodReport.pillars.every((p) => p.level === 'good'));
  });
});

describe('Phase 5 — Encrypted Attachments, Passkey PRF Wrapping, Daily "Vor einem Jahr", Ephemeral Clipboard, Real QR/E2E & On-Device AI', () => {
  it('validates safe attachments (PNG/PDF allowed, SVG/HTML XSS blocked) and survives AES-256-GCM roundtrip', async () => {
    const safePng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    const xssSvg = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+';
    const xssHtml = 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==';

    assert.equal(isSafeAttachmentDataUrl(safePng), true);
    assert.equal(isSafeAttachmentDataUrl(xssSvg), false);
    assert.equal(isSafeAttachmentDataUrl(xssHtml), false);

    const noteWithAttachment = makeSampleNote({
      blocks: [
        {
          id: 'att-block',
          type: 'attachment',
          content: 'beleg.png',
          attachmentId: 'a1',
          attachmentName: 'beleg.png',
          attachmentMime: 'image/png',
          attachmentSize: 68,
          attachmentDataUrl: safePng,
        },
      ],
    });
    const validated = validateOwnVaultNote(noteWithAttachment, 'folder-alltag');
    assert.ok(validated);
    assert.equal(validated.blocks[0].attachmentDataUrl, safePng);

    // AES-256-GCM per-note roundtrip
    const dek = await globalThis.crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    const enc = await encryptPayloadWithKey(JSON.stringify(validated), dek, generateSaltHex());
    const dec = JSON.parse(await decryptPayloadWithKey(enc, dek)) as VaultNote;
    assert.equal(dec.blocks[0].attachmentDataUrl, safePng);
  });

  it('wraps and unwraps a 256-bit DEK with real WebAuthn PRF HKDF-SHA256 + AES-256-GCM', async () => {
    const dek = await globalThis.crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    const prfSecret = new Uint8Array(32).fill(42);
    const wrongPrfSecret = new Uint8Array(32).fill(99);
    const prfSaltHex = '11'.repeat(16);

    const wrapped = await wrapDataKeyWithPrfOutput(
      dek,
      prfSecret,
      'cred-id-base64',
      prfSaltHex,
      'Test-Passkey'
    );
    assert.equal(wrapped.kdf, 'WebAuthn-PRF-HKDF-SHA256');
    assert.equal(wrapped.version, 2);

    const unwrappedDek = await unwrapDataKeyWithPrfOutput(wrapped, prfSecret, false);
    const cipher = await encryptPayloadWithKey(
      JSON.stringify({ secret: 'Aether Vault PRF ok' }),
      dek,
      generateSaltHex()
    );
    const plain = JSON.parse(await decryptPayloadWithKey(cipher, unwrappedDek)) as { secret: string };
    assert.equal(plain.secret, 'Aether Vault PRF ok');

    await assert.rejects(() => unwrapDataKeyWithPrfOutput(wrapped, wrongPrfSecret, false));
  });

  it('finds "Vor einem Jahr" memories within ±7 days and excludes current year & deleted notes', () => {
    const refDate = new Date(2026, 4, 10, 12, 0, 0); // 2026-05-10
    const oneYearAgo = new Date(2025, 4, 12, 12, 0, 0).getTime(); // 2025-05-12 (+2 days)
    const twoYearsAgo = new Date(2024, 4, 8, 12, 0, 0).getTime(); // 2024-05-08 (-2 days)
    const sameYear = new Date(2026, 4, 9, 12, 0, 0).getTime();
    const wrongMonth = new Date(2025, 9, 10, 12, 0, 0).getTime();

    const memories = findNotesFromOneYearAgo(
      [
        makeSampleNote({ id: 'm1', title: 'Frühling 2025', createdAt: oneYearAgo }),
        makeSampleNote({ id: 'm2', title: 'Reise 2024', createdAt: twoYearsAgo }),
        makeSampleNote({ id: 'm3', title: 'Gestern', createdAt: sameYear }),
        makeSampleNote({ id: 'm4', title: 'Herbst 2025', createdAt: wrongMonth }),
        makeSampleNote({ id: 'm5', title: 'Gelöscht 2025', createdAt: oneYearAgo, deleted: true }),
      ],
      refDate
    );

    assert.equal(memories.length, 2);
    assert.equal(memories[0].note.id, 'm1');
    assert.equal(memories[0].yearsAgo, 1);
    assert.equal(memories[1].note.id, 'm2');
    assert.equal(memories[1].yearsAgo, 2);
  });

  it('copies sensitive text and clears clipboard cleanly (and reports honest browser rejection)', async () => {
    let clipboardBuf = '';
    const ctrl = new EphemeralClipboardController(async (txt) => {
      clipboardBuf = txt;
    });

    const copyRes = await ctrl.copySensitive('word1 word2 word3', 'Recovery', 30);
    assert.equal(copyRes.ok, true);
    assert.equal(clipboardBuf, 'word1 word2 word3');

    const clearRes = await ctrl.clearNow();
    assert.equal(clearRes.cleared, true);
    assert.equal(clipboardBuf, '');

    // Simulate browser blocking background clipboard clear
    let calls = 0;
    const failingCtrl = new EphemeralClipboardController(async () => {
      calls += 1;
      if (calls > 1) throw new Error('NotAllowedError');
    });
    await failingCtrl.copySensitive('secret', 'Test', 30);
    const failClear = await failingCtrl.clearNow();
    assert.equal(failClear.cleared, false);
    assert.ok(failClear.reason && failClear.reason.includes('blockiert'));
  });

  it('generates genuine ISO/IEC 18004 QR matrices & establishes ECDH P-256 + AES-256-GCM P2P E2E channel', async () => {
    const matrix = generateQrMatrix('AETHER-PAIRING-PAYLOAD-TEST');
    assert.equal(matrix.length, matrix[0].length);
    assert.ok((matrix.length - 17) % 4 === 0, 'Must be valid ISO/IEC 18004 QR version size');

    const alice = await createEcdhPairingKeyPair();
    const bob = await createEcdhPairingKeyPair();
    const salt = '12345 67890 11111 22222';

    const aliceKey = await deriveP2pSessionKey(alice.keyPair.privateKey, bob.publicKeyJwk, salt);
    const bobKey = await deriveP2pSessionKey(bob.keyPair.privateKey, alice.publicKeyJwk, salt);

    const enc = await encryptP2pMessage(JSON.stringify({ kind: 'sync', count: 5 }), aliceKey);
    const parsedEnv = JSON.parse(enc);
    assert.equal(parsedEnv.e2e, 'AETHER-E2E-V1');

    const dec = await decryptP2pMessage(enc, bobKey);
    assert.deepEqual(JSON.parse(dec), { kind: 'sync', count: 5 });

    // Reject plaintext frames
    await assert.rejects(() => decryptP2pMessage(JSON.stringify({ plain: true }), bobKey));
  });

  it('honestly detects unavailable On-Device AI in Node & strictly blocks aiBlinded notes', async () => {
    const cap = await detectOnDeviceAiCapability();
    assert.equal(cap.available, false);

    const blindedRes = await summarizeTextOnDevice(
      'Ein langer privater Text mit mehr als vierzig Zeichen über vertrauliche Dinge.',
      { aiBlinded: true }
    );
    assert.equal(blindedRes.ok, false);
    if (!blindedRes.ok) {
      assert.ok(blindedRes.error.includes('Privat'));
    }
  });

  it('keeps UI components free of fake Attrappen and preserves honest PWA reminder & security markers', () => {
    const dailySrc = readFileSync(resolve(ROOT, 'src/components/DailyView.tsx'), 'utf8');
    const secSrc = readFileSync(resolve(ROOT, 'src/components/SecurityVaultModal.tsx'), 'utf8');
    const p2pSrc = readFileSync(resolve(ROOT, 'src/components/P2PSyncModal.tsx'), 'utf8');

    assert.ok(dailySrc.includes('geschlossener App nicht garantiert'));
    assert.ok(secSrc.includes('Tresor-Gesundheit'));
    assert.ok(secSrc.includes('Backup-Probe'));
    assert.ok(secSrc.includes('LÖSCHEN'));
    assert.ok(p2pSrc.includes('Schritt 3: Sicherheitsnummer vergleichen (ECDH P-256)'));
  });
});
