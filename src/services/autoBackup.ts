import { decryptWithPassphrase } from './cryptoVault';
import {
  safeJsonParse,
  validateEncryptedEnvelope,
  validateOwnVaultSnapshot,
} from './vaultValidator';

/**
 * Automatisches verschlüsseltes Backup (File System Access API, wo verfügbar)
 * und echte Backup-Probe (Entschlüsselungs- & Integritätsprüfung ohne Veränderung des Tresors).
 */

export interface BackupProbeResult {
  ok: boolean;
  error?: string;
  notesCount?: number;
  activeNotesCount?: number;
  foldersCount?: number;
  attachmentsCount?: number;
  kdfIterations?: number;
  exportedAt?: number;
  fileSizeBytes?: number;
}

export interface SaveFileHandleLike {
  name: string;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
  getFile: () => Promise<File>;
  queryPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

const HANDLE_DB_NAME = 'aether_vault_handles_v1';
const HANDLE_STORE = 'handles';
const AUTO_BACKUP_HANDLE_KEY = 'auto_backup_aether_file';

export function isFileSystemBackupSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function'
  );
}

async function openHandleDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(HANDLE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(HANDLE_STORE)) {
          req.result.createObjectStore(HANDLE_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveAutoBackupFileHandle(handle: SaveFileHandleLike): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE, 'readwrite');
      tx.objectStore(HANDLE_STORE).put(handle, AUTO_BACKUP_HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadAutoBackupFileHandle(): Promise<SaveFileHandleLike | null> {
  const db = await openHandleDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).get(AUTO_BACKUP_HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as SaveFileHandleLike | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearAutoBackupFileHandle(): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE, 'readwrite');
      tx.objectStore(HANDLE_STORE).delete(AUTO_BACKUP_HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function pickAutoBackupFile(): Promise<SaveFileHandleLike | null> {
  const picker = (
    window as unknown as {
      showSaveFilePicker?: (opts?: {
        suggestedName?: string;
        types?: { description: string; accept: Record<string, string[]> }[];
      }) => Promise<SaveFileHandleLike>;
    }
  ).showSaveFilePicker;
  if (!picker) return null;

  const handle = await picker({
    suggestedName: `aether-vault-auto-backup.aether`,
    types: [
      {
        description: 'Verschlüsseltes Aether-Vault-Backup (.aether)',
        accept: { 'application/json': ['.aether'] },
      },
    ],
  });
  await saveAutoBackupFileHandle(handle);
  return handle;
}

export async function writeEncryptedAutoBackup(
  handle: SaveFileHandleLike,
  encryptedContent: string,
  requestPermissionIfNeeded = false
): Promise<{ ok: boolean; needsPermission?: boolean; error?: string }> {
  try {
    if (handle.queryPermission) {
      let perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted' && requestPermissionIfNeeded && handle.requestPermission) {
        perm = await handle.requestPermission({ mode: 'readwrite' });
      }
      if (perm !== 'granted') {
        return {
          ok: false,
          needsPermission: true,
          error: 'Dateizugriff muss vom Browser erneut freigegeben werden.',
        };
      }
    }
    const writable = await handle.createWritable();
    await writable.write(encryptedContent);
    await writable.close();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Schreiben in die Backup-Datei fehlgeschlagen.',
    };
  }
}

/**
 * Echte Backup-Probe:
 * Entschlüsselt eine verschlüsselte .aether-Backup-Datei vollständig via Web Crypto (AES-256-GCM + PBKDF2)
 * und validiert alle enthaltenen Notizen, Ordner und Anhänge — OHNE den laufenden Tresor zu verändern.
 */
export async function probeEncryptedBackup(
  rawJson: string,
  passphrase: string
): Promise<BackupProbeResult> {
  if (!rawJson || !rawJson.trim()) {
    return { ok: false, error: 'Die gewählte Backup-Datei ist leer.' };
  }
  if (!passphrase) {
    return { ok: false, error: 'Bitte gib das Passwort der Backup-Datei ein.' };
  }

  const parsedOuter = safeJsonParse<unknown>(rawJson, 256 * 1024 * 1024);
  if (!parsedOuter.ok) {
    return { ok: false, error: `Kein gültiges JSON-Backup: ${parsedOuter.error}` };
  }

  const outerObj =
    parsedOuter.value && typeof parsedOuter.value === 'object'
      ? (parsedOuter.value as Record<string, unknown>)
      : null;
  const candidateEnvelope = outerObj && 'envelope' in outerObj ? outerObj.envelope : parsedOuter.value;

  const envCheck = validateEncryptedEnvelope(candidateEnvelope);
  if (!envCheck.ok) {
    return { ok: false, error: envCheck.error };
  }

  let plaintext: string;
  try {
    plaintext = await decryptWithPassphrase(envCheck.envelope, passphrase);
  } catch {
    return {
      ok: false,
      error: 'Entschlüsselung fehlgeschlagen — falsches Passwort oder beschädigte Datei (AES-GCM Auth-Tag ungültig).',
    };
  }

  const parsedSnap = safeJsonParse<Record<string, unknown>>(plaintext, 256 * 1024 * 1024);
  if (!parsedSnap.ok) {
    return { ok: false, error: 'Entschlüsselter Inhalt ist kein gültiges Tresor-JSON.' };
  }

  const snapCheck = validateOwnVaultSnapshot(parsedSnap.value);
  if (!snapCheck.ok) {
    return { ok: false, error: `Tresor-Struktur im Backup beschädigt: ${snapCheck.error}` };
  }

  const notes = snapCheck.snapshot.notes;
  let attachmentsCount = 0;
  for (const n of notes) {
    for (const b of n.blocks) {
      if (b.type === 'attachment' && b.attachmentDataUrl) {
        attachmentsCount += 1;
      }
    }
  }

  const exportedAt =
    typeof parsedSnap.value.exportedAt === 'number' && Number.isFinite(parsedSnap.value.exportedAt)
      ? parsedSnap.value.exportedAt
      : undefined;

  return {
    ok: true,
    notesCount: notes.length,
    activeNotesCount: notes.filter((n) => !n.deleted).length,
    foldersCount: snapCheck.snapshot.folders.length,
    attachmentsCount,
    kdfIterations: envCheck.envelope.iterations,
    exportedAt,
    fileSizeBytes: new TextEncoder().encode(rawJson).byteLength,
  };
}
