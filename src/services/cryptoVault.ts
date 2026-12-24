/**
 * Echte lokale Web-Crypto-Implementierung für Aether Vault:
 * - PBKDF2 (SHA-256, 300.000 Iterationen, 16-Byte-Salt)
 * - AES-256-GCM mit frischem 96-Bit-IV je Schreibvorgang
 * - Kryptografische 12-Wörter-Recovery-Phrase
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

export const PBKDF2_ITERATIONS = 300_000;

export interface EncryptedEnvelope {
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltHex: string;
  ivHex: string;
  ciphertextBase64: string;
  version: number;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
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

export function generateSaltHex(): string {
  return bytesToHex(randomBytes(16));
}

export function generateBearerToken(): string {
  return `aether_loc_${bytesToHex(randomBytes(18))}`;
}

export function generateRecoveryPhrase(): string[] {
  const entropy = randomBytes(12);
  return Array.from(entropy).map((b) => RECOVERY_WORDLIST[b % RECOVERY_WORDLIST.length]);
}

export async function deriveAesKey(
  passphrase: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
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

export async function encryptPayloadWithKey(
  plaintext: string,
  key: CryptoKey,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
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
    version: 1,
  };
}

export async function decryptPayloadWithKey(
  envelope: EncryptedEnvelope,
  key: CryptoKey
): Promise<string> {
  const iv = hexToBytes(envelope.ivHex);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);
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
  const key = await deriveAesKey(passphrase, envelope.saltHex, envelope.iterations);
  return decryptPayloadWithKey(envelope, key);
}

export interface DeviceFingerprint {
  safetyNumber: string;
  emojiFingerprint: string[];
  publicKeyHex: string;
}

/**
 * Erzeugt aus einem lokalen ECDSA/ECDH-Schlüssel (oder Seed) eine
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
