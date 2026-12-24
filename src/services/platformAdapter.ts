import {
  decryptPayloadWithKey,
  deriveAesKey,
  encryptPayloadWithKey,
  type EncryptedEnvelope,
} from './cryptoVault';

/**
 * Tauri-2-Ready Plattform-Abstraktion:
 * Alle Speicher-, Krypto-, P2P-, MCP-Transport- und Benachrichtigungszugriffe laufen
 * über dieses Interface. Später kann ein nativer `TauriRustAdapter` (Windows, macOS,
 * Linux AppImage/Flatpak/Deb/RPM/Arch, Android, iOS) ohne UI-Änderungen eingehängt werden.
 */

export interface PlatformStorageAdapter {
  getItem<T>(key: string): Promise<T | null>;
  setItem<T>(key: string, value: T): Promise<void>;
  removeItem(key: string): Promise<void>;
  clearAll(): Promise<void>;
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

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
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
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB Fehler'));
  });
}

class IndexedDbStorageAdapter implements PlatformStorageAdapter {
  private memoryFallback = new Map<string, unknown>();

  async getItem<T>(key: string): Promise<T | null> {
    try {
      const db = await openVaultDb();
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
        return raw ? (JSON.parse(raw) as T) : ((this.memoryFallback.get(key) as T) ?? null);
      } catch {
        return (this.memoryFallback.get(key) as T) ?? null;
      }
    }
  }

  async setItem<T>(key: string, value: T): Promise<void> {
    this.memoryFallback.set(key, value);
    try {
      const db = await openVaultDb();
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
      } catch {
        // Fallback already in memoryFallback
      }
    }
  }

  async removeItem(key: string): Promise<void> {
    this.memoryFallback.delete(key);
    try {
      const db = await openVaultDb();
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
      const db = await openVaultDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // ignore
    }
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
      // Strikte Zero-Cloud-Prüfung: Nur 127.0.0.1 oder localhost erlaubt!
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return { ok: false, detail: 'Ungültige URL.' };
      }
      if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
        return {
          ok: false,
          detail: 'Aus Datenschutzgründen sind ausschließlich lokale Loopback-Adressen (127.0.0.1 / localhost) erlaubt.',
        };
      }
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 2500);
        const res = await fetch(url, { method: 'GET', signal: controller.signal });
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
            'Kein lokaler Dienst auf diesem Port erreichbar (oder CORS nicht aktiviert). Starte z. B. Ollama mit OLLAMA_ORIGINS="*".',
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
