import type { VaultNote } from '../types';
import {
  decryptPayloadWithKey,
  deriveAesKey,
  encryptPayloadWithKey,
  type EncryptedEnvelope,
} from './cryptoVault';
import { validateLoopbackUrl } from './vaultValidator';

/**
 * Gehärtete lokale Plattform-Abstraktion für Aether Vault:
 * - IndexedDB v2 mit getrennten Object Stores (`kv_vault` + `vault_notes_v2`)
 * - Explizite Unterscheidung `ok` | `empty` | `error` bei Lesezugriffen (P0-2)
 * - Web Locks (`navigator.locks`) mit In-Process-Mutex-Fallback gegen Tab-Race-Conditions (P0-6)
 */

export interface StorageStats {
  estimatedBytes: number;
  quotaBytes: number | null;
  backend: 'IndexedDB' | 'localStorage' | 'Memory';
  persisted?: boolean | null;
  isFallback?: boolean;
}

export type StorageReadResult<T> =
  | { status: 'ok'; value: T; backend: StorageStats['backend'] }
  | { status: 'empty'; backend: StorageStats['backend'] }
  | { status: 'error'; error: string; backend: StorageStats['backend'] };

export interface StoredNoteRecordV2 {
  id: string;
  rev: number;
  updatedAt: number;
  encrypted: boolean;
  envelope?: EncryptedEnvelope;
  note?: VaultNote;
}

export interface PlatformStorageAdapter {
  readItem<T>(key: string): Promise<StorageReadResult<T>>;
  getItem<T>(key: string): Promise<T | null>;
  setItem<T>(key: string, value: T): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllNoteRecords(): Promise<StorageReadResult<StoredNoteRecordV2[]>>;
  putNoteRecords(records: StoredNoteRecordV2[], deletedIds?: string[]): Promise<void>;
  clearNoteRecords(): Promise<void>;
  withWriteLock<T>(lockName: string, fn: () => Promise<T>): Promise<T>;
  clearAll(): Promise<void>;
  getStorageStats(): Promise<StorageStats>;
  cleanupLegacyPlaintextStorage?(): void;
  requestPersistentStorage?(): Promise<boolean | null>;
}

export interface PlatformCryptoAdapter {
  deriveKey(passphrase: string, saltHex: string, iterations?: number): Promise<CryptoKey>;
  encrypt(
    plaintext: string,
    key: CryptoKey,
    saltHex: string,
    iterations?: number,
    version?: number
  ): Promise<EncryptedEnvelope>;
  decrypt(envelope: EncryptedEnvelope, key: CryptoKey): Promise<string>;
}

export interface PlatformP2PAdapter {
  supportsWebRTC: boolean;
  supportsBroadcastMesh: boolean;
  createMeshChannel(name: string): BroadcastChannel | null;
}

export interface PlatformMcpBridgeAdapter {
  transportMode: 'browser-in-process' | 'tauri-stdio-http';
  localEndpointHint: string;
  testLocalLoopback(url: string): Promise<{ ok: boolean; status?: number; detail: string }>;
}

export interface PlatformNotificationAdapter {
  isSupported(): boolean;
  requestPermission(): Promise<NotificationPermission | 'unsupported'>;
  notify(title: string, body: string): void;
}

export interface PlatformAdapter {
  readonly platformName: 'Web (IndexedDB + Web Crypto)' | 'Tauri 2 Native (Rust)';
  readonly storage: PlatformStorageAdapter;
  readonly crypto: PlatformCryptoAdapter;
  readonly p2p: PlatformP2PAdapter;
  readonly mcpBridge: PlatformMcpBridgeAdapter;
  readonly notifications: PlatformNotificationAdapter;
}

const DB_NAME = 'aether-vault-local-db';
const DB_VERSION = 2;
const STORE_NAME = 'kv_vault';
const NOTES_STORE_NAME = 'vault_notes_v2';

function formatStorageError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return `${fallback}: ${err.message}`;
  if (typeof err === 'string' && err) return `${fallback}: ${err}`;
  return fallback;
}

class IndexedDbStorageAdapter implements PlatformStorageAdapter {
  private memoryFallback = new Map<string, unknown>();
  private memoryNoteRecords = new Map<string, StoredNoteRecordV2>();
  private dbPromise: Promise<IDBDatabase> | null = null;
  private activeBackend: StorageStats['backend'] = 'IndexedDB';
  private lockChains = new Map<string, Promise<unknown>>();

  private hasIndexedDb(): boolean {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  }

  private getDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (!this.hasIndexedDb()) {
        reject(new Error('IndexedDB nicht verfügbar'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
        if (!db.objectStoreNames.contains(NOTES_STORE_NAME)) {
          db.createObjectStore(NOTES_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          this.dbPromise = null;
        };
        db.onclose = () => {
          this.dbPromise = null;
        };
        this.activeBackend = 'IndexedDB';
        resolve(db);
      };
      req.onerror = () => {
        this.dbPromise = null;
        reject(req.error ?? new Error('IndexedDB konnte nicht geöffnet werden'));
      };
    });
    return this.dbPromise;
  }

  /**
   * Serialisiert Schreibvorgänge tab-übergreifend über Web Locks (`navigator.locks`),
   * mit In-Process-Mutex-Fallback in Umgebungen ohne Web Locks API.
   */
  async withWriteLock<T>(lockName: string, fn: () => Promise<T>): Promise<T> {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return navigator.locks.request(lockName, async () => fn());
    }
    const previous = this.lockChains.get(lockName) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const nextChain = previous.catch(() => {}).then(() => gate);
    this.lockChains.set(lockName, nextChain);

    await previous.catch(() => {});
    try {
      return await fn();
    } finally {
      release();
      if (this.lockChains.get(lockName) === nextChain) {
        this.lockChains.delete(lockName);
      }
    }
  }

  async readItem<T>(key: string): Promise<StorageReadResult<T>> {
    if (this.hasIndexedDb()) {
      try {
        const db = await this.getDb();
        const result = await new Promise<T | undefined>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const req = store.get(key);
          req.onsuccess = () => resolve(req.result as T | undefined);
          req.onerror = () => reject(req.error ?? new Error('IndexedDB-Lesefehler'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB-Transaktion abgebrochen'));
        });
        if (result !== undefined && result !== null) {
          return { status: 'ok', value: result, backend: 'IndexedDB' };
        }
        return { status: 'empty', backend: 'IndexedDB' };
      } catch (err) {
        return {
          status: 'error',
          error: formatStorageError(err, 'IndexedDB-Lesefehler'),
          backend: 'IndexedDB',
        };
      }
    }

    // Fallback only when IndexedDB API does not exist at all in the runtime
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(`aether:${key}`);
        this.activeBackend = 'localStorage';
        if (raw === null) {
          return { status: 'empty', backend: 'localStorage' };
        }
        return { status: 'ok', value: JSON.parse(raw) as T, backend: 'localStorage' };
      } catch (err) {
        return {
          status: 'error',
          error: formatStorageError(err, 'localStorage-Lesefehler'),
          backend: 'localStorage',
        };
      }
    }

    this.activeBackend = 'Memory';
    if (this.memoryFallback.has(key)) {
      return { status: 'ok', value: this.memoryFallback.get(key) as T, backend: 'Memory' };
    }
    return { status: 'empty', backend: 'Memory' };
  }

  async getItem<T>(key: string): Promise<T | null> {
    const res = await this.readItem<T>(key);
    if (res.status === 'error') {
      throw new Error(res.error);
    }
    return res.status === 'ok' ? res.value : null;
  }

  async setItem<T>(key: string, value: T): Promise<void> {
    this.memoryFallback.set(key, value);
    if (this.hasIndexedDb()) {
      const db = await this.getDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB-Schreibfehler'));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB-Schreibfehler'));
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB-Transaktion abgebrochen'));
      });
      return;
    }

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`aether:${key}`, JSON.stringify(value));
      this.activeBackend = 'localStorage';
      return;
    }

    this.activeBackend = 'Memory';
  }

  async removeItem(key: string): Promise<void> {
    this.memoryFallback.delete(key);
    if (this.hasIndexedDb()) {
      const db = await this.getDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB-Löschfehler'));
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB-Transaktion abgebrochen'));
      });
      return;
    }

    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`aether:${key}`);
    }
  }

  async getAllNoteRecords(): Promise<StorageReadResult<StoredNoteRecordV2[]>> {
    if (this.hasIndexedDb()) {
      try {
        const db = await this.getDb();
        if (!db.objectStoreNames.contains(NOTES_STORE_NAME)) {
          return { status: 'empty', backend: 'IndexedDB' };
        }
        const records = await new Promise<StoredNoteRecordV2[]>((resolve, reject) => {
          const tx = db.transaction(NOTES_STORE_NAME, 'readonly');
          const store = tx.objectStore(NOTES_STORE_NAME);
          const req = store.getAll();
          req.onsuccess = () => resolve((req.result as StoredNoteRecordV2[]) ?? []);
          req.onerror = () => reject(req.error ?? new Error('IndexedDB-Lesefehler (Notizen)'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB-Transaktion abgebrochen'));
        });
        if (records.length === 0) {
          return { status: 'empty', backend: 'IndexedDB' };
        }
        return { status: 'ok', value: records, backend: 'IndexedDB' };
      } catch (err) {
        return {
          status: 'error',
          error: formatStorageError(err, 'IndexedDB-Lesefehler (Notiz-Speicher)'),
          backend: 'IndexedDB',
        };
      }
    }

    const list = Array.from(this.memoryNoteRecords.values());
    if (list.length === 0) {
      return { status: 'empty', backend: 'Memory' };
    }
    return { status: 'ok', value: list, backend: 'Memory' };
  }

  async putNoteRecords(records: StoredNoteRecordV2[], deletedIds: string[] = []): Promise<void> {
    for (const r of records) {
      this.memoryNoteRecords.set(r.id, r);
    }
    for (const id of deletedIds) {
      this.memoryNoteRecords.delete(id);
    }

    if (this.hasIndexedDb()) {
      const db = await this.getDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(NOTES_STORE_NAME, 'readwrite');
        const store = tx.objectStore(NOTES_STORE_NAME);
        for (const r of records) {
          store.put(r);
        }
        for (const id of deletedIds) {
          store.delete(id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB-Schreibfehler (Notizen)'));
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB-Transaktion abgebrochen'));
      });
    }
  }

  async clearNoteRecords(): Promise<void> {
    this.memoryNoteRecords.clear();
    if (this.hasIndexedDb()) {
      const db = await this.getDb();
      if (!db.objectStoreNames.contains(NOTES_STORE_NAME)) return;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(NOTES_STORE_NAME, 'readwrite');
        tx.objectStore(NOTES_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB-Löschfehler (Notizen)'));
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB-Transaktion abgebrochen'));
      });
    }
  }

  cleanupLegacyPlaintextStorage(): void {
    this.memoryFallback.delete('vault_payload_v1');
    this.memoryFallback.delete('vault_meta_v2');
    this.memoryNoteRecords.clear();
    try {
      if (typeof localStorage !== 'undefined') {
        const legacyPlaintextKeys = [
          'aether:vault_payload_v1',
          'aether:vault_meta_v2',
          'aether:vault_notes_v2',
        ];
        for (const k of legacyPlaintextKeys) {
          localStorage.removeItem(k);
        }
      }
    } catch {
      // ignore storage access errors
    }
  }

  async requestPersistentStorage(): Promise<boolean | null> {
    try {
      if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
        return null;
      }
      const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      if (already) return true;
      return await navigator.storage.persist();
    } catch {
      return null;
    }
  }

  async clearAll(): Promise<void> {
    this.memoryFallback.clear();
    this.memoryNoteRecords.clear();
    if (this.hasIndexedDb()) {
      try {
        const db = await this.getDb();
        const stores = [STORE_NAME, NOTES_STORE_NAME].filter((s) =>
          db.objectStoreNames.contains(s)
        );
        if (stores.length > 0) {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(stores, 'readwrite');
            for (const s of stores) {
              tx.objectStore(s).clear();
            }
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
        }
      } catch {
        // Best-effort clear during explicit user reset
      }
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith('aether:') || k.startsWith('aether_'))) {
            keysToRemove.push(k);
          }
        }
        for (const k of keysToRemove) localStorage.removeItem(k);
      }
    } catch {
      // ignore
    }
  }

  async getStorageStats(): Promise<StorageStats> {
    let estimatedBytes = 0;
    let quotaBytes: number | null = null;
    let persisted: boolean | null = null;
    try {
      if (typeof navigator !== 'undefined' && navigator.storage) {
        if (navigator.storage.estimate) {
          const est = await navigator.storage.estimate();
          if (typeof est.usage === 'number') estimatedBytes = est.usage;
          if (typeof est.quota === 'number') quotaBytes = est.quota;
        }
        if (navigator.storage.persisted) {
          persisted = await navigator.storage.persisted();
        }
      }
    } catch {
      // fallback below
    }
    if (estimatedBytes === 0) {
      for (const val of this.memoryFallback.values()) {
        try {
          estimatedBytes += new TextEncoder().encode(JSON.stringify(val)).byteLength;
        } catch {
          // ignore
        }
      }
      for (const val of this.memoryNoteRecords.values()) {
        try {
          estimatedBytes += new TextEncoder().encode(JSON.stringify(val)).byteLength;
        } catch {
          // ignore
        }
      }
    }
    return {
      estimatedBytes,
      quotaBytes,
      backend: this.activeBackend,
      persisted,
      isFallback: this.activeBackend !== 'IndexedDB',
    };
  }
}

export class WebPlatformAdapter implements PlatformAdapter {
  readonly platformName = 'Web (IndexedDB + Web Crypto)' as const;
  readonly storage: PlatformStorageAdapter = new IndexedDbStorageAdapter();

  readonly crypto: PlatformCryptoAdapter = {
    deriveKey: (passphrase, saltHex, iterations) => deriveAesKey(passphrase, saltHex, iterations),
    encrypt: (plaintext, key, saltHex, iterations, version) =>
      encryptPayloadWithKey(plaintext, key, saltHex, iterations, version),
    decrypt: (envelope, key) => decryptPayloadWithKey(envelope, key),
  };

  readonly p2p: PlatformP2PAdapter = {
    supportsWebRTC: typeof RTCPeerConnection !== 'undefined',
    supportsBroadcastMesh: typeof BroadcastChannel !== 'undefined',
    createMeshChannel(name: string) {
      if (typeof BroadcastChannel === 'undefined') return null;
      return new BroadcastChannel(name);
    },
  };

  readonly mcpBridge: PlatformMcpBridgeAdapter = {
    transportMode: 'browser-in-process',
    localEndpointHint: '',
    async testLocalLoopback(url: string) {
      const validated = validateLoopbackUrl(url);
      if (!validated.ok) {
        return { ok: false, detail: validated.error };
      }
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 2500);
        const res = await fetch(validated.normalized, {
          method: 'GET',
          signal: controller.signal,
          redirect: 'error',
          credentials: 'omit',
          cache: 'no-store',
        });
        clearTimeout(timeout);
        return {
          ok: res.ok,
          status: res.status,
          detail: res.ok
            ? `Lokaler Dienst erreichbar (HTTP ${res.status}).`
            : `Lokaler Dienst antwortete mit HTTP ${res.status}.`,
        };
      } catch {
        return {
          ok: false,
          detail:
            'Kein lokaler Dienst auf diesem Port erreichbar (oder Redirect/CORS blockiert).',
        };
      }
    },
  };

  readonly notifications: PlatformNotificationAdapter = {
    isSupported: () => typeof Notification !== 'undefined',
    async requestPermission() {
      if (typeof Notification === 'undefined') return 'unsupported';
      return Notification.requestPermission();
    },
    notify(title: string, body: string) {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(title, { body });
        } catch {
          // Ignore browser restrictions inside sandboxed frames
        }
      }
    },
  };
}

export const platformAdapter: PlatformAdapter = new WebPlatformAdapter();
