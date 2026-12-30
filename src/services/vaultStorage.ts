import type {
  CanvasEdge,
  CanvasNode,
  Folder,
  McpApprovalItem,
  McpAuditEntry,
  McpPolicy,
  VaultNote,
  VaultSecurityMeta,
  VaultSnapshot,
} from '../types';
import {
  decryptPayloadWithKey,
  encryptPayloadWithKey,
  PBKDF2_ITERATIONS,
  type EncryptedEnvelope,
} from './cryptoVault';
import type {
  PlatformStorageAdapter,
  StoredNoteRecordV2,
} from './platformAdapter';
import {
  isPlainObject,
  MAX_OWN_VAULT_BYTES,
  safeJsonParse,
  validateOwnVaultMeta,
  validateOwnVaultNote,
  validateOwnVaultSnapshot,
} from './vaultValidator';

/**
 * Versioniertes Tresor-Speichermodell (v2) mit voller v1-Abwärtskompatibilität:
 * - Jede Notiz wird einzeln als eigener (verschlüsselter) Record mit eigenem 96-Bit-IV
 *   und Revision in `vault_notes_v2` gespeichert (nur geänderte Notizen werden neu verschlüsselt).
 * - Metadaten (Ordner, Canvas, Revision) liegen in `vault_meta_v2`.
 * - Alle Schreibzugriffe sind über Web Locks (`aether-vault-write`) serialisiert.
 * - Vor jeder Migration von v1 -> v2 wird automatisch ein unverändertes Backup unter
 *   `vault_backup_v1_<timestamp>` angelegt.
 */

export const STORAGE_VAULT_V1_KEY = 'vault_payload_v1';
export const STORAGE_VAULT_META_V2_KEY = 'vault_meta_v2';
export const STORAGE_SECURITY_KEY = 'vault_security_meta_v1';
export const STORAGE_BACKUP_PREFIX = 'vault_backup_v1_';
export const VAULT_WRITE_LOCK_NAME = 'aether-vault-write';

export interface StoredVaultRecordV1 {
  encrypted: boolean;
  envelope?: EncryptedEnvelope;
  snapshot?: VaultSnapshot;
}

export interface VaultMetaPayloadV2 {
  schemaVersion: 2;
  exportedAt: number;
  deviceId: string;
  folders: Folder[];
  canvasNodes: CanvasNode[];
  canvasEdges: CanvasEdge[];
  mcpPolicy?: McpPolicy;
  mcpAudit?: McpAuditEntry[];
  mcpApprovals?: McpApprovalItem[];
}

export interface StoredVaultMetaRecordV2 {
  schemaVersion: 2;
  revision: number;
  encrypted: boolean;
  envelope?: EncryptedEnvelope;
  meta?: VaultMetaPayloadV2;
  updatedAt: number;
}

export interface PersistedVaultData {
  format: 'v1' | 'v2';
  revision: number;
  folders: Folder[];
  notes: VaultNote[];
  canvasNodes: CanvasNode[];
  canvasEdges: CanvasEdge[];
  mcpPolicy?: McpPolicy;
  mcpAudit?: McpAuditEntry[];
  mcpApprovals?: McpApprovalItem[];
}

export type LoadVaultOutcome =
  | { status: 'ok'; data: PersistedVaultData; rawV1Record?: StoredVaultRecordV1 }
  | { status: 'empty' }
  | {
      status: 'error';
      code: 'STORAGE_READ_ERROR' | 'CORRUPT_PAYLOAD' | 'MISSING_ENCRYPTED_PAYLOAD';
      error: string;
      rawBackupJson?: string;
    };

export function computeNoteSignature(note: VaultNote): string {
  return `${note.version}:${note.updatedAt}:${note.deleted ? 1 : 0}:${note.blocks.length}`;
}

export function buildNoteSignatureMap(notes: VaultNote[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const note of notes) {
    map.set(note.id, computeNoteSignature(note));
  }
  return map;
}

/**
 * Erstellt ein unverändertes Backup eines v1-Tresors vor einer Migration nach v2.
 */
export async function createV1MigrationBackup(
  storage: PlatformStorageAdapter,
  v1Record: StoredVaultRecordV1 | null,
  securityMeta: VaultSecurityMeta | null
): Promise<string> {
  const backupKey = `${STORAGE_BACKUP_PREFIX}${Date.now()}`;
  await storage.setItem(backupKey, {
    backedUpAt: Date.now(),
    reason: 'pre-v1-to-v2-migration',
    securityMeta,
    record: v1Record,
  });
  return backupKey;
}

/**
 * Schreibt Änderungen inkrementell als v2-Metadaten + Per-Note-Records unter Web-Lock.
 * Verschlüsselt nur tatsächlich geänderte/neue Notizen neu (eigenes 96-Bit-IV pro Notiz).
 */
export async function persistVaultV2Incremental(params: {
  storage: PlatformStorageAdapter;
  snapshot: VaultSnapshot;
  encrypted: boolean;
  cryptoKey: CryptoKey | null;
  saltHex?: string;
  kdfIterations?: number;
  knownRevision: number;
  previousNoteSignatures: Map<string, string>;
  forceWriteAllNotes?: boolean;
}): Promise<{
  revision: number;
  writtenNotesCount: number;
  deletedNotesCount: number;
  externalRevisionConflict: boolean;
  nextSignatures: Map<string, string>;
}> {
  const {
    storage,
    snapshot,
    encrypted,
    cryptoKey,
    saltHex,
    kdfIterations = PBKDF2_ITERATIONS,
    knownRevision,
    previousNoteSignatures,
    forceWriteAllNotes = false,
  } = params;

  if (encrypted && (!cryptoKey || !saltHex)) {
    throw new Error('Verschlüsselter Schreibvorgang abgebrochen: Kein aktiver Schlüssel vorhanden.');
  }

  return storage.withWriteLock(VAULT_WRITE_LOCK_NAME, async () => {
    const existingMetaRes = await storage.readItem<StoredVaultMetaRecordV2>(STORAGE_VAULT_META_V2_KEY);
    if (existingMetaRes.status === 'error') {
      throw new Error(existingMetaRes.error);
    }

    const storedRevision = existingMetaRes.status === 'ok' ? existingMetaRes.value.revision : 0;
    const externalRevisionConflict = storedRevision > knownRevision && knownRevision > 0;
    const nextRevision = Math.max(storedRevision, knownRevision) + 1;

    const currentIds = new Set<string>();
    const dirtyNotes: VaultNote[] = [];

    for (const note of snapshot.notes) {
      currentIds.add(note.id);
      const sig = computeNoteSignature(note);
      if (forceWriteAllNotes || previousNoteSignatures.get(note.id) !== sig) {
        dirtyNotes.push(note);
      }
    }

    const deletedIds: string[] = [];
    for (const prevId of previousNoteSignatures.keys()) {
      if (!currentIds.has(prevId)) {
        deletedIds.push(prevId);
      }
    }

    const noteRecordsToWrite: StoredNoteRecordV2[] = [];
    for (const note of dirtyNotes) {
      if (encrypted && cryptoKey && saltHex) {
        const envelope = await encryptPayloadWithKey(
          JSON.stringify(note),
          cryptoKey,
          saltHex,
          kdfIterations,
          2
        );
        noteRecordsToWrite.push({
          id: note.id,
          rev: note.version,
          updatedAt: note.updatedAt,
          encrypted: true,
          envelope,
        });
      } else {
        noteRecordsToWrite.push({
          id: note.id,
          rev: note.version,
          updatedAt: note.updatedAt,
          encrypted: false,
          note,
        });
      }
    }

    if (noteRecordsToWrite.length > 0 || deletedIds.length > 0) {
      await storage.putNoteRecords(noteRecordsToWrite, deletedIds);
    }

    const metaPayload: VaultMetaPayloadV2 = {
      schemaVersion: 2,
      exportedAt: snapshot.exportedAt,
      deviceId: snapshot.deviceId,
      folders: snapshot.folders,
      canvasNodes: snapshot.canvasNodes,
      canvasEdges: snapshot.canvasEdges,
      mcpPolicy: snapshot.mcpPolicy,
      mcpAudit: snapshot.mcpAudit,
      mcpApprovals: snapshot.mcpApprovals,
    };

    const metaRecord: StoredVaultMetaRecordV2 =
      encrypted && cryptoKey && saltHex
        ? {
            schemaVersion: 2,
            revision: nextRevision,
            encrypted: true,
            envelope: await encryptPayloadWithKey(
              JSON.stringify(metaPayload),
              cryptoKey,
              saltHex,
              kdfIterations,
              2
            ),
            updatedAt: Date.now(),
          }
        : {
            schemaVersion: 2,
            revision: nextRevision,
            encrypted: false,
            meta: metaPayload,
            updatedAt: Date.now(),
          };

    await storage.setItem(STORAGE_VAULT_META_V2_KEY, metaRecord);

    return {
      revision: nextRevision,
      writtenNotesCount: noteRecordsToWrite.length,
      deletedNotesCount: deletedIds.length,
      externalRevisionConflict,
      nextSignatures: buildNoteSignatureMap(snapshot.notes),
    };
  });
}

/**
 * Lädt einen Tresor (v2 bevorzugt, Fallback auf v1) mit strikter Fehlererkennung
 * und OHNE stille Kürzung eigener Daten.
 */
export async function loadPersistedVault(params: {
  storage: PlatformStorageAdapter;
  encrypted: boolean;
  cryptoKey: CryptoKey | null;
}): Promise<LoadVaultOutcome> {
  const { storage, encrypted, cryptoKey } = params;

  const metaV2Res = await storage.readItem<StoredVaultMetaRecordV2>(STORAGE_VAULT_META_V2_KEY);
  if (metaV2Res.status === 'error') {
    return { status: 'error', code: 'STORAGE_READ_ERROR', error: metaV2Res.error };
  }

  // 1. Try Format v2 (meta + per-note records)
  if (metaV2Res.status === 'ok') {
    const metaRec = metaV2Res.value;
    const notesRes = await storage.getAllNoteRecords();
    if (notesRes.status === 'error') {
      return {
        status: 'error',
        code: 'STORAGE_READ_ERROR',
        error: notesRes.error,
        rawBackupJson: JSON.stringify({ metaV2: metaRec }, null, 2),
      };
    }

    const rawBackup = JSON.stringify(
      {
        format: 'aether-vault-raw-recovery-v2',
        metaV2: metaRec,
        noteRecordsCount: notesRes.status === 'ok' ? notesRes.value.length : 0,
        noteRecords: notesRes.status === 'ok' ? notesRes.value : [],
      },
      null,
      2
    );

    if (encrypted !== metaRec.encrypted) {
      return {
        status: 'error',
        code: 'CORRUPT_PAYLOAD',
        error: 'Verschlüsselungsstatus der Tresor-Metadaten stimmt nicht mit den Sicherheitseinstellungen überein.',
        rawBackupJson: rawBackup,
      };
    }

    let rawMetaObj: unknown;
    if (metaRec.encrypted) {
      if (!cryptoKey || !metaRec.envelope) {
        return {
          status: 'error',
          code: 'CORRUPT_PAYLOAD',
          error: 'Verschlüsselte Tresor-Metadaten sind unvollständig oder beschädigt.',
          rawBackupJson: rawBackup,
        };
      }
      let decryptedMetaStr: string;
      try {
        decryptedMetaStr = await decryptPayloadWithKey(metaRec.envelope, cryptoKey);
      } catch {
        return {
          status: 'error',
          code: 'CORRUPT_PAYLOAD',
          error: 'Tresor-Metadaten konnten nicht entschlüsselt werden (Authentifizierung fehlgeschlagen).',
          rawBackupJson: rawBackup,
        };
      }
      const parsedMeta = safeJsonParse<VaultMetaPayloadV2>(decryptedMetaStr, MAX_OWN_VAULT_BYTES);
      if (!parsedMeta.ok || !isPlainObject(parsedMeta.value)) {
        return {
          status: 'error',
          code: 'CORRUPT_PAYLOAD',
          error: 'Entschlüsselte Tresor-Metadaten enthalten ungültiges JSON.',
          rawBackupJson: rawBackup,
        };
      }
      rawMetaObj = parsedMeta.value;
    } else {
      rawMetaObj = metaRec.meta;
    }

    const validatedMeta = validateOwnVaultMeta(rawMetaObj);
    if (!validatedMeta.ok) {
      return {
        status: 'error',
        code: 'CORRUPT_PAYLOAD',
        error: validatedMeta.error,
        rawBackupJson: rawBackup,
      };
    }

    const defaultFolderId = validatedMeta.meta.folders[0]?.id ?? 'folder-alltag';
    const loadedNotes: VaultNote[] = [];
    const storedNoteRecords = notesRes.status === 'ok' ? notesRes.value : [];

    for (const rec of storedNoteRecords) {
      let rawNoteObj: unknown;
      if (encrypted) {
        if (!rec.encrypted || !rec.envelope || !cryptoKey) {
          return {
            status: 'error',
            code: 'CORRUPT_PAYLOAD',
            error: `Notiz-Record „${rec.id}“ ist unvollständig oder nicht verschlüsselt.`,
            rawBackupJson: rawBackup,
          };
        }
        let plainNoteStr: string;
        try {
          plainNoteStr = await decryptPayloadWithKey(rec.envelope, cryptoKey);
        } catch {
          return {
            status: 'error',
            code: 'CORRUPT_PAYLOAD',
            error: `Notiz „${rec.id}“ konnte nicht entschlüsselt werden.`,
            rawBackupJson: rawBackup,
          };
        }
        const parsedNote = safeJsonParse<VaultNote>(plainNoteStr, MAX_OWN_VAULT_BYTES);
        if (!parsedNote.ok || !isPlainObject(parsedNote.value)) {
          return {
            status: 'error',
            code: 'CORRUPT_PAYLOAD',
            error: `Entschlüsselte Notiz „${rec.id}“ enthält beschädigte Daten.`,
            rawBackupJson: rawBackup,
          };
        }
        rawNoteObj = parsedNote.value;
      } else {
        rawNoteObj = rec.note;
      }

      const validNote = validateOwnVaultNote(rawNoteObj, defaultFolderId);
      if (!validNote) {
        return {
          status: 'error',
          code: 'CORRUPT_PAYLOAD',
          error: `Notiz „${rec.id}“ ist strukturell beschädigt.`,
          rawBackupJson: rawBackup,
        };
      }
      loadedNotes.push(validNote);
    }

    loadedNotes.sort((a, b) => b.updatedAt - a.updatedAt);

    const typedMeta = rawMetaObj as VaultMetaPayloadV2;
    return {
      status: 'ok',
      data: {
        format: 'v2',
        revision: metaRec.revision,
        folders: validatedMeta.meta.folders,
        notes: loadedNotes,
        canvasNodes: validatedMeta.meta.canvasNodes,
        canvasEdges: validatedMeta.meta.canvasEdges,
        mcpPolicy: isPlainObject(typedMeta.mcpPolicy) ? (typedMeta.mcpPolicy as unknown as McpPolicy) : undefined,
        mcpAudit: Array.isArray(typedMeta.mcpAudit) ? typedMeta.mcpAudit : undefined,
        mcpApprovals: Array.isArray(typedMeta.mcpApprovals) ? typedMeta.mcpApprovals : undefined,
      },
    };
  }

  // 2. Fallback to Legacy Format v1 (`vault_payload_v1`)
  const v1Res = await storage.readItem<StoredVaultRecordV1>(STORAGE_VAULT_V1_KEY);
  if (v1Res.status === 'error') {
    return { status: 'error', code: 'STORAGE_READ_ERROR', error: v1Res.error };
  }
  if (v1Res.status === 'empty') {
    if (encrypted) {
      return {
        status: 'error',
        code: 'MISSING_ENCRYPTED_PAYLOAD',
        error:
          'Die Verschlüsselung ist aktiv, aber im lokalen Speicher wurde kein verschlüsselter Tresor gefunden. Um Datenverlust zu vermeiden, wird der Tresor nicht mit Beispieldaten überschrieben.',
      };
    }
    return { status: 'empty' };
  }

  const v1Record = v1Res.value;
  const rawV1Backup = JSON.stringify(
    { format: 'aether-vault-raw-recovery-v1', record: v1Record },
    null,
    2
  );

  if (encrypted) {
    if (!v1Record.encrypted || !v1Record.envelope || !cryptoKey) {
      return {
        status: 'error',
        code: 'CORRUPT_PAYLOAD',
        error: 'Verschlüsselter v1-Tresor ist beschädigt oder unvollständig.',
        rawBackupJson: rawV1Backup,
      };
    }
    let rawPlain: string;
    try {
      rawPlain = await decryptPayloadWithKey(v1Record.envelope, cryptoKey);
    } catch {
      return {
        status: 'error',
        code: 'CORRUPT_PAYLOAD',
        error: 'Verschlüsselter v1-Tresor konnte nicht entschlüsselt werden.',
        rawBackupJson: rawV1Backup,
      };
    }
    const parsed = safeJsonParse<VaultSnapshot>(rawPlain, MAX_OWN_VAULT_BYTES);
    if (!parsed.ok || !isPlainObject(parsed.value)) {
      return {
        status: 'error',
        code: 'CORRUPT_PAYLOAD',
        error: 'Entschlüsselter v1-Tresor enthält ungültiges JSON.',
        rawBackupJson: rawV1Backup,
      };
    }
    const validated = validateOwnVaultSnapshot(parsed.value);
    if (!validated.ok) {
      return {
        status: 'error',
        code: 'CORRUPT_PAYLOAD',
        error: validated.error,
        rawBackupJson: rawV1Backup,
      };
    }
    return {
      status: 'ok',
      rawV1Record: v1Record,
      data: {
        format: 'v1',
        revision: 0,
        folders: validated.snapshot.folders,
        notes: validated.snapshot.notes,
        canvasNodes: validated.snapshot.canvasNodes,
        canvasEdges: validated.snapshot.canvasEdges,
        mcpPolicy: parsed.value.mcpPolicy,
        mcpAudit: Array.isArray(parsed.value.mcpAudit) ? parsed.value.mcpAudit : undefined,
        mcpApprovals: Array.isArray(parsed.value.mcpApprovals) ? parsed.value.mcpApprovals : undefined,
      },
    };
  }

  // Unencrypted v1
  if (v1Record.encrypted || !v1Record.snapshot) {
    return {
      status: 'error',
      code: 'CORRUPT_PAYLOAD',
      error: 'Unverschlüsselter Tresor ist beschädigt oder unvollständig.',
      rawBackupJson: rawV1Backup,
    };
  }
  const validated = validateOwnVaultSnapshot(v1Record.snapshot);
  if (!validated.ok) {
    return {
      status: 'error',
      code: 'CORRUPT_PAYLOAD',
      error: validated.error,
      rawBackupJson: rawV1Backup,
    };
  }
  return {
    status: 'ok',
    rawV1Record: v1Record,
    data: {
      format: 'v1',
      revision: 0,
      folders: validated.snapshot.folders,
      notes: validated.snapshot.notes,
      canvasNodes: validated.snapshot.canvasNodes,
      canvasEdges: validated.snapshot.canvasEdges,
      mcpPolicy: v1Record.snapshot.mcpPolicy,
      mcpAudit: Array.isArray(v1Record.snapshot.mcpAudit) ? v1Record.snapshot.mcpAudit : undefined,
      mcpApprovals: Array.isArray(v1Record.snapshot.mcpApprovals)
        ? v1Record.snapshot.mcpApprovals
        : undefined,
    },
  };
}
