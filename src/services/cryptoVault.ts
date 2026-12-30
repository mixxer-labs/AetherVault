import type { WrappedKeyEnvelope } from '../types';
import {
  MAX_PBKDF2_ITERATIONS,
  MIN_PBKDF2_ITERATIONS,
  validateEncryptedEnvelope,
  validateWrappedKeyEnvelope,
} from './vaultValidator';

export type { WrappedKeyEnvelope };

/**
 * Gehärtete lokale Web-Crypto-Implementierung für Aether Vault:
 * - Format v2: Zufälliger 256-Bit-AES-GCM Data Encryption Key (DEK), zweifach verpackt:
 *   1) KEK aus Master-Passphrase (PBKDF2-SHA256)
 *   2) KEK aus 12-Wörter-Recovery-Phrase (PBKDF2-SHA256, eigener Salt)
 * - Format v1: Abwärtskompatibel lesbar für automatische Migration mit Backup
 * - AES-256-GCM mit frischem 96-Bit-IV je Schreibvorgang
 * - Verzerrungsfreie 12-Wörter-Recovery-Phrase (Rejection Sampling) + SHA-256-Prüfhash
 * - Konstantzeit-Vergleich für Tokens & Prüfsummen
 * - Signal-ähnliche Sicherheitsnummer + 6-Emoji-Prüfsumme aus SHA-256
 */

const RECOVERY_WORDLIST = [
  'aether', 'alpin', 'anker', 'atlas', 'bernstein', 'birke', 'blüte', 'brise',
  'chrom', 'delta', 'düne', 'echo', 'eiche', 'eisen', 'falke', 'feder',
  'felsen', 'fjord', 'flamme', 'fluss', 'fokus', 'funke', 'garten', 'gipfel',
  'glanz', 'granit', 'hafen', 'harfe', 'horizont', 'indigo', 'insel', 'jade',
  'kiesel', 'klang', 'komet', 'kompass', 'koralle', 'kristall', 'krone', 'kupfer',
  'küste', 'laterne', 'lichtung', 'linde', 'lotus', 'luft', 'magnet', 'marmor',
  'meer', 'meridian', 'mond', 'moos', 'nebel', 'norden', 'oase', 'obsidian',
  'opal', 'orbit', 'ozean', 'palme', 'perle', 'pfad', 'prisma', 'quarz',
  'quelle', 'regen', 'reif', 'ring', 'rubin', 'ruhm', 'sand', 'saphir',
  'schatten', 'schild', 'schnee', 'segel', 'silber', 'smaragd', 'sonne', 'spektrum',
  'spiegel', 'stern', 'stille', 'strom', 'taiga', 'tanne', 'tau', 'tempel',
  'tinte', 'topas', 'tundra', 'ufer', 'ulme', 'uranus', 'vektor', 'vogel',
  'wald', 'welle', 'wind', 'wolke', 'wurzel', 'zenit', 'zeder', 'zirkel',
  'zypresse', 'akzent', 'amber', 'arktis', 'aurora', 'basalt', 'bogen', 'cedar',
  'cobalt', 'coron', 'drift', 'farne', 'firn', 'glimmer', 'havarie', 'iris',
  'jasmin', 'kajak', 'kapsel', 'kiefer', 'klippe', 'kobalt', 'lavendel', 'leuchte',
];

const FINGERPRINT_EMOJIS = [
  '🛡️', '🔐', '🧭', '🌌', '💎', '🦊', '🦉', '🌊',
  '🌿', '⚡', '🔮', '🏔️', '🌙', '☀️', '🪶', '🦋',
  '⚓', '🧩', '🗝️', '🕊️', '💠', '🌋', '🔭', '🪐',
  '🧊', '🔥', '🌾', '🪨', '🦚', '🐋', '🐚', '⭐',
];

export const LEGACY_PBKDF2_ITERATIONS_V1 = 300_000;
export const PBKDF2_ITERATIONS = 600_000;
export const VAULT_VERIFIER_V1 = 'AETHER_VAULT_OK_V1';
export const VAULT_VERIFIER_V2 = 'AETHER_VAULT_OK_V2';

export interface EncryptedEnvelope {
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltHex: string;
  ivHex: string;
  ciphertextBase64: string;
  version: number;
}

export interface WrappedVaultKeyBundle {
  formatVersion: 2;
  dataKey: CryptoKey;
  saltHex: string;
  kdfIterations: number;
  wrappedByPassphrase: WrappedKeyEnvelope;
  wrappedByRecovery: WrappedKeyEnvelope;
  recoveryWords: string[];
  recoverySaltHex: string;
  recoveryHashHex: string;
  verifier: EncryptedEnvelope;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error('Ungültige Hex-Zeichenkette.');
  }
  const buffer = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    const ab = new ArrayBuffer(buf.length);
    const out = new Uint8Array(ab);
    out.set(buf);
    return out;
  }
  const binary = atob(b64);
  const ab = new ArrayBuffer(binary.length);
  const out = new Uint8Array(ab);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const ab = new ArrayBuffer(length);
  const arr = new Uint8Array(ab);
  globalThis.crypto.getRandomValues(arr);
  return arr;
}

/**
 * Konstantzeit-Vergleich für Tokens und Hashes (schützt gegen Timing-Seitenkanäle).
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ba[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export function generateSaltHex(): string {
  return bytesToHex(randomBytes(16));
}

export function generateBearerToken(): string {
  return `aether_loc_${bytesToHex(randomBytes(24))}`;
}

/**
 * Erzeugt 12 Wörter mittels unverzerrtem Rejection Sampling aus CSPRNG.
 */
export function generateRecoveryPhrase(): string[] {
  const count = 12;
  const listLen = RECOVERY_WORDLIST.length;
  const maxUnbiased = Math.floor(0x100000000 / listLen) * listLen;
  const result: string[] = [];
  const buf = new Uint32Array(1);

  while (result.length < count) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] < maxUnbiased) {
      result.push(RECOVERY_WORDLIST[buf[0] % listLen]);
    }
  }
  return result;
}

export function normalizeRecoveryWords(input: string | string[]): string[] {
  const list = Array.isArray(input) ? input : input.trim().split(/\s+/);
  return list.map((w) => w.trim().toLowerCase()).filter(Boolean);
}

/**
 * Berechnet einen gesalzenen SHA-256-Hash der 12 Recovery-Wörter,
 * sodass die Wörter selbst NIEMALS im Klartext lokal gespeichert werden.
 */
export async function hashRecoveryPhrase(words: string[], saltHex: string): Promise<string> {
  const normalized = normalizeRecoveryWords(words).join(' ');
  const payload = new TextEncoder().encode(`aether-recovery-v1::${saltHex}::${normalized}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', payload);
  return bytesToHex(new Uint8Array(digest));
}

export async function deriveAesKey(
  passphrase: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  if (
    !Number.isInteger(iterations) ||
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error('PBKDF2-Iterationen liegen außerhalb des zulässigen Sicherheitsbereichs.');
  }
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function deriveWrappingKek(
  secret: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  if (
    !Number.isInteger(iterations) ||
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error('PBKDF2-Iterationen liegen außerhalb des zulässigen Sicherheitsbereichs.');
  }
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  );
}

async function wrapDataKeyWithSecret(
  dataKey: CryptoKey,
  secret: string,
  saltHex: string,
  iterations: number
): Promise<WrappedKeyEnvelope> {
  const kek = await deriveWrappingKek(secret, saltHex, iterations);
  const iv = randomBytes(12);
  const wrappedBuffer = await globalThis.crypto.subtle.wrapKey('raw', dataKey, kek, {
    name: 'AES-GCM',
    iv,
  });
  return {
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltHex,
    ivHex: bytesToHex(iv),
    wrappedKeyBase64: bytesToBase64(new Uint8Array(wrappedBuffer)),
    version: 2,
  };
}

async function unwrapDataKeyWithSecret(
  wrapped: WrappedKeyEnvelope,
  secret: string,
  extractable: boolean
): Promise<CryptoKey> {
  const checked = validateWrappedKeyEnvelope(wrapped);
  if (!checked.ok) {
    throw new Error(checked.error);
  }
  const kek = await deriveWrappingKek(secret, checked.envelope.saltHex, checked.envelope.iterations);
  const iv = hexToBytes(checked.envelope.ivHex);
  const wrappedBytes = base64ToBytes(checked.envelope.wrappedKeyBase64);
  return globalThis.crypto.subtle.unwrapKey(
    'raw',
    wrappedBytes,
    kek,
    { name: 'AES-GCM', iv },
    { name: 'AES-GCM', length: 256 },
    extractable,
    ['encrypt', 'decrypt']
  );
}

/**
 * Erzeugt ein Format-v2-Schlüsselpaket:
 * - Zufälliger 256-Bit-AES-GCM Data Encryption Key (DEK)
 * - Verpackt mit Master-Passphrase UND unabhängig verpackt mit 12-Wörter-Recovery-Phrase
 * - Live-DEK wird als nicht-exportierbarer CryptoKey zurückgegeben.
 */
export async function createWrappedVaultKeyBundle(
  passphrase: string,
  iterations = PBKDF2_ITERATIONS
): Promise<WrappedVaultKeyBundle> {
  const rawExtractableDek = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );

  const passphraseSaltHex = generateSaltHex();
  const recoverySaltHex = generateSaltHex();
  const recoveryWords = generateRecoveryPhrase();
  const normalizedRecoverySecret = `aether-recovery-key-v2::${normalizeRecoveryWords(recoveryWords).join(' ')}`;

  const wrappedByPassphrase = await wrapDataKeyWithSecret(
    rawExtractableDek,
    passphrase,
    passphraseSaltHex,
    iterations
  );
  const wrappedByRecovery = await wrapDataKeyWithSecret(
    rawExtractableDek,
    normalizedRecoverySecret,
    recoverySaltHex,
    iterations
  );
  const recoveryHashHex = await hashRecoveryPhrase(recoveryWords, recoverySaltHex);

  // Re-unwrap as non-extractable for live runtime session
  const runtimeDataKey = await unwrapDataKeyWithSecret(wrappedByPassphrase, passphrase, false);
  const verifier = await encryptPayloadWithKey(
    VAULT_VERIFIER_V2,
    runtimeDataKey,
    passphraseSaltHex,
    iterations,
    2
  );

  return {
    formatVersion: 2,
    dataKey: runtimeDataKey,
    saltHex: passphraseSaltHex,
    kdfIterations: iterations,
    wrappedByPassphrase,
    wrappedByRecovery,
    recoveryWords,
    recoverySaltHex,
    recoveryHashHex,
    verifier,
  };
}

export async function unwrapVaultDataKeyWithPassphrase(
  wrapped: WrappedKeyEnvelope,
  passphrase: string,
  extractable = false
): Promise<CryptoKey> {
  return unwrapDataKeyWithSecret(wrapped, passphrase, extractable);
}

export async function unwrapVaultDataKeyWithRecovery(
  wrapped: WrappedKeyEnvelope,
  recoveryWordsInput: string | string[],
  extractable = true
): Promise<CryptoKey> {
  const words = normalizeRecoveryWords(recoveryWordsInput);
  if (words.length !== 12) {
    throw new Error('Bitte genau 12 Recovery-Wörter eingeben.');
  }
  const normalizedRecoverySecret = `aether-recovery-key-v2::${words.join(' ')}`;
  return unwrapDataKeyWithSecret(wrapped, normalizedRecoverySecret, extractable);
}

/**
 * Verpackt einen per Recovery entpackten DEK mit einer neuen Master-Passphrase,
 * ohne den gesamten Tresor neu verschlüsseln zu müssen.
 */
export async function rewrapVaultDataKeyWithPassphrase(
  extractableDataKey: CryptoKey,
  newPassphrase: string,
  iterations = PBKDF2_ITERATIONS
): Promise<{
  wrappedByPassphrase: WrappedKeyEnvelope;
  runtimeDataKey: CryptoKey;
  saltHex: string;
  verifier: EncryptedEnvelope;
}> {
  const newSaltHex = generateSaltHex();
  const wrappedByPassphrase = await wrapDataKeyWithSecret(
    extractableDataKey,
    newPassphrase,
    newSaltHex,
    iterations
  );
  const runtimeDataKey = await unwrapDataKeyWithSecret(wrappedByPassphrase, newPassphrase, false);
  const verifier = await encryptPayloadWithKey(
    VAULT_VERIFIER_V2,
    runtimeDataKey,
    newSaltHex,
    iterations,
    2
  );
  return {
    wrappedByPassphrase,
    runtimeDataKey,
    saltHex: newSaltHex,
    verifier,
  };
}

export async function encryptPayloadWithKey(
  plaintext: string,
  key: CryptoKey,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS,
  version = 1
): Promise<EncryptedEnvelope> {
  const iv = randomBytes(12); // 96-bit IV
  const data = new TextEncoder().encode(plaintext);
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  );
  return {
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltHex,
    ivHex: bytesToHex(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(cipherBuffer)),
    version,
  };
}

export async function decryptPayloadWithKey(
  envelope: EncryptedEnvelope,
  key: CryptoKey
): Promise<string> {
  const checked = validateEncryptedEnvelope(envelope);
  if (!checked.ok) {
    throw new Error(checked.error);
  }
  const iv = hexToBytes(checked.envelope.ivHex);
  const ciphertext = base64ToBytes(checked.envelope.ciphertextBase64);
  const plainBuffer = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertext
  );
  return new TextDecoder().decode(plainBuffer);
}

export async function encryptWithPassphrase(
  plaintext: string,
  passphrase: string,
  saltHex?: string,
  iterations = PBKDF2_ITERATIONS
): Promise<EncryptedEnvelope> {
  const salt = saltHex ?? generateSaltHex();
  const key = await deriveAesKey(passphrase, salt, iterations);
  return encryptPayloadWithKey(plaintext, key, salt, iterations);
}

export async function decryptWithPassphrase(
  envelope: EncryptedEnvelope,
  passphrase: string
): Promise<string> {
  const checked = validateEncryptedEnvelope(envelope);
  if (!checked.ok) {
    throw new Error(checked.error);
  }
  const key = await deriveAesKey(
    passphrase,
    checked.envelope.saltHex,
    checked.envelope.iterations
  );
  return decryptPayloadWithKey(checked.envelope, key);
}

export interface DeviceFingerprint {
  safetyNumber: string;
  emojiFingerprint: string[];
  publicKeyHex: string;
}

/**
 * Erzeugt aus einem lokalen ECDH-Schlüssel (oder Seed) eine
 * Signal-ähnliche Sicherheitsnummer (6 Gruppen à 5 Ziffern) + 6 Emojis.
 */
export async function generateDeviceIdentityFingerprint(
  seedInput?: string
): Promise<DeviceFingerprint> {
  let rawBytes: Uint8Array<ArrayBuffer>;

  if (seedInput) {
    const encoded = new TextEncoder().encode(seedInput);
    const ab = new ArrayBuffer(encoded.byteLength);
    rawBytes = new Uint8Array(ab);
    rawBytes.set(encoded);
  } else {
    try {
      const keyPair = await globalThis.crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveBits']
      );
      const spki = await globalThis.crypto.subtle.exportKey('spki', keyPair.publicKey);
      rawBytes = new Uint8Array(spki);
    } catch {
      rawBytes = randomBytes(32);
    }
  }

  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', rawBytes);
  const hash = new Uint8Array(hashBuffer);

  // 6 groups of 5 digits (Signal-style safety number)
  const groups: string[] = [];
  for (let i = 0; i < 6; i++) {
    const offset = i * 4;
    const num =
      ((hash[offset] << 24) |
        (hash[offset + 1] << 16) |
        (hash[offset + 2] << 8) |
        hash[offset + 3]) >>>
      0;
    groups.push(String(num % 100000).padStart(5, '0'));
  }

  const emojiFingerprint: string[] = [];
  for (let i = 0; i < 6; i++) {
    emojiFingerprint.push(FINGERPRINT_EMOJIS[hash[24 + i] % FINGERPRINT_EMOJIS.length]);
  }

  return {
    safetyNumber: groups.join(' '),
    emojiFingerprint,
    publicKeyHex: bytesToHex(hash.slice(0, 16)),
  };
}

export async function computeCombinedSafetyNumber(
  localFingerprint: string,
  remoteFingerprint: string
): Promise<{ safetyNumber: string; emojiFingerprint: string[] }> {
  const sorted = [localFingerprint, remoteFingerprint].sort().join('::');
  const res = await generateDeviceIdentityFingerprint(sorted);
  return {
    safetyNumber: res.safetyNumber,
    emojiFingerprint: res.emojiFingerprint,
  };
}
