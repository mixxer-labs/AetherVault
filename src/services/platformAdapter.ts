import {
  decryptPayloadWithKey,
  deriveAesKey,
  encryptPayloadWithKey,
  type EncryptedEnvelope,
} from './cryptoVault';
import { validateLoopbackUrl } from './vaultValidator';

/**
 * Tauri-2-Ready Plattform-Abstraktion (gehärtet):
 * Alle Speicher-, Krypto-, P2P-, MCP-Transport- und Benachrichtigungszugriffe laufen
 * über dieses Interface. Später kann ein nativer `TauriRustAdapter` (Windows, macOS,
 * Linux AppImage/Flatpak/Deb/RPM/Arch, Android, iOS) ohne UI-Änderungen eingehängt werden.
 */

export interface StorageStats {
  estimatedBytes: number;
  quotaBytes: number | null;
  backend: 'IndexedDB' | 'localStorage' | 'Memory';
}

export interface PlatformStorageAdapter {
  getItem<T>(key: string): Promise<T | null>;
  setItem<T>(key: string, value: T): Promise<void>;
  removeItem(key: string): Promise<void>;
  clearAll(): Promise<void>;
  getStorageStats(): Promise<StorageStats>;
}

export interface PlatformCryptoAdapter {
  deriveKey(passphrase: string, saltHex: string): Promise<CryptoKey>;
  encrypt(plaintext: string, key: CryptoKey, saltHex: string): Promise<EncryptedEnvelope>;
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
const DB_VERSION = 1;
const STORE_NAME = 'kv_vault';

class IndexedDbStorageAdapter implements PlatformStorageAdapter {
  private memoryFallback = new Map<string, unknown>();
  private dbPromise: Promise<IDBDatabase> | null = null;
  private activeBackend: StorageStats['backend'] = 'IndexedDB';

  private getDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB nicht verfügbar'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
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
        reject(req.error ?? new Error('IndexedDB Fehler'));
      };
    });
    return this.dbPromise;
  }

  async getItem<T>(key: string): Promise<T | null> {
    try {
      const db = await this.getDb();
      return await new Promise<T | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as T) ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      try {
        const raw = localStorage.getItem(`aether:${key}`);
        this.activeBackend = 'localStorage';
        return raw ? (JSON.parse(raw) as T) : ((this.memoryFallback.get(key) as T) ?? null);
      } catch {
        this.activeBackend = 'Memory';
        return (this.memoryFallback.get(key) as T) ?? null;
      }
    }
  }

  async setItem<T>(key: string, value: T): Promise<void> {
    this.memoryFallback.set(key, value);
    try {
      const db = await this.getDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
      try {
        localStorage.setItem(`aether:${key}`, JSON.stringify(value));
        this.activeBackend = 'localStorage';
      } catch {
        this.activeBackend = 'Memory';
      }
    }
  }

  async removeItem(key: string): Promise<void> {
    this.memoryFallback.delete(key);
    try {
      const db = await this.getDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      try {
        localStorage.removeItem(`aether:${key}`);
      } catch {
        // ignore
      }
    }
  }

  async clearAll(): Promise<void> {
    this.memoryFallback.clear();
    try {
      const db = await this.getDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // ignore
    }
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('aether:')) keysToRemove.push(k);
      }
      for (const k of keysToRemove) localStorage.removeItem(k);
    } catch {
      // ignore
    }
  }

  async getStorageStats(): Promise<StorageStats> {
    let estimatedBytes = 0;
    let quotaBytes: number | null = null;
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') estimatedBytes = est.usage;
        if (typeof est.quota === 'number') quotaBytes = est.quota;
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
    }
    return {
      estimatedBytes,
      quotaBytes,
      backend: this.activeBackend,
    };
  }
}

export class WebPlatformAdapter implements PlatformAdapter {
  readonly platformName = 'Web (IndexedDB + Web Crypto)' as const;
  readonly storage: PlatformStorageAdapter = new IndexedDbStorageAdapter();

  readonly crypto: PlatformCryptoAdapter = {
    deriveKey: (passphrase, saltHex) => deriveAesKey(passphrase, saltHex),
    encrypt: (plaintext, key, saltHex) => encryptPayloadWithKey(plaintext, key, saltHex),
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
    localEndpointHint: 'http://127.0.0.1:3847/mcp',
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
            'Kein lokaler Dienst auf diesem Port erreichbar (oder Redirect/CORS blockiert). Starte z. B. Ollama lokal mit OLLAMA_ORIGINS="*".',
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
