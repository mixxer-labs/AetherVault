import type { PasskeyWrappedKeyEnvelope } from '../types';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  generateSaltHex,
  hexToBytes,
  randomBytes,
} from './cryptoVault';

/**
 * Passkey / WebAuthn PRF Entsperren (wo vom Browser & Authenticator unterstützt):
 * - Verpackt den vorhandenen zufälligen 256-Bit-DEK mit einem HKDF-SHA256-Schlüssel
 *   aus dem WebAuthn-PRF-Secret.
 * - Master-Passphrase und 12 Recovery-Wörter bleiben IMMER als vollwertiger Rückfallweg erhalten.
 * - Keine Attrappen: Wenn der Browser oder Authenticator kein PRF unterstützt, wird dies ehrlich gemeldet.
 */

export function isWebAuthnAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.credentials?.create === 'function' &&
    typeof navigator.credentials?.get === 'function'
  );
}

/**
 * Leitet aus 32 Bytes PRF-Output via HKDF-SHA256 einen 256-Bit-AES-GCM Key-Wrapping-Key ab.
 */
export async function deriveWrappingKeyFromPrfSecret(
  prfOutput: ArrayBuffer | Uint8Array,
  saltHex: string
): Promise<CryptoKey> {
  const rawInput = prfOutput instanceof Uint8Array ? prfOutput : new Uint8Array(prfOutput);
  const copyBuf = new ArrayBuffer(rawInput.byteLength);
  new Uint8Array(copyBuf).set(rawInput);

  const hkdfBase = await globalThis.crypto.subtle.importKey(
    'raw',
    copyBuf,
    { name: 'HKDF' },
    false,
    ['deriveKey']
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: hexToBytes(saltHex),
      info: new TextEncoder().encode('aether-vault-passkey-prf-v2'),
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  );
}

/**
 * Verpackt einen exportierbaren DEK mit einem PRF-Output (auch direkt per Unit-Test prüfbar).
 */
export async function wrapDataKeyWithPrfOutput(
  extractableDataKey: CryptoKey,
  prfOutput: ArrayBuffer | Uint8Array,
  credentialIdBase64: string,
  prfSaltHex: string,
  label = 'Geräte-Passkey'
): Promise<PasskeyWrappedKeyEnvelope> {
  const kek = await deriveWrappingKeyFromPrfSecret(prfOutput, prfSaltHex);
  const iv = randomBytes(12);
  const wrapped = await globalThis.crypto.subtle.wrapKey('raw', extractableDataKey, kek, {
    name: 'AES-GCM',
    iv,
  });
  return {
    alg: 'AES-256-GCM',
    kdf: 'WebAuthn-PRF-HKDF-SHA256',
    credentialIdBase64,
    prfSaltHex,
    ivHex: bytesToHex(iv),
    wrappedKeyBase64: bytesToBase64(new Uint8Array(wrapped)),
    createdAt: Date.now(),
    label,
    version: 2,
  };
}

/**
 * Entpackt den DEK aus dem PasskeyWrappedKeyEnvelope mithilfe des PRF-Outputs.
 */
export async function unwrapDataKeyWithPrfOutput(
  envelope: PasskeyWrappedKeyEnvelope,
  prfOutput: ArrayBuffer | Uint8Array,
  extractable = false
): Promise<CryptoKey> {
  if (
    !envelope ||
    envelope.alg !== 'AES-256-GCM' ||
    envelope.kdf !== 'WebAuthn-PRF-HKDF-SHA256' ||
    envelope.version !== 2
  ) {
    throw new Error('Ungültiger Passkey-Schlüsselcontainer.');
  }
  const kek = await deriveWrappingKeyFromPrfSecret(prfOutput, envelope.prfSaltHex);
  const iv = hexToBytes(envelope.ivHex);
  const wrappedBytes = base64ToBytes(envelope.wrappedKeyBase64);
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

interface PrfExtensionResults {
  prf?: {
    enabled?: boolean;
    results?: {
      first?: ArrayBuffer;
    };
  };
}

/**
 * Registriert einen echten Passkey mit WebAuthn-PRF-Erweiterung und verpackt den DEK.
 */
export async function registerPasskeyForVault(
  extractableDataKey: CryptoKey,
  deviceName = 'Aether Vault'
): Promise<{ ok: true; envelope: PasskeyWrappedKeyEnvelope } | { ok: false; error: string }> {
  if (!isWebAuthnAvailable()) {
    return {
      ok: false,
      error: 'WebAuthn / Passkeys werden in diesem Browser-Kontext nicht unterstützt.',
    };
  }

  const prfSaltHex = generateSaltHex();
  const prfSaltBytes = hexToBytes(prfSaltHex);
  const challenge = randomBytes(32);
  const userId = randomBytes(16);

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'Aether Vault',
          id: window.location.hostname || undefined,
        },
        user: {
          id: userId,
          name: deviceName || 'Aether Vault',
          displayName: deviceName || 'Aether Vault',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'required',
        },
        timeout: 60_000,
        extensions: {
          prf: {
            eval: {
              first: prfSaltBytes,
            },
          },
        } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, error: 'Passkey-Erstellung wurde abgebrochen.' };
    }

    const ext = credential.getClientExtensionResults() as PrfExtensionResults;
    const prfFirst = ext.prf?.results?.first;
    const credentialIdBase64 = bytesToBase64(new Uint8Array(credential.rawId));

    // Some browsers return `enabled: true` on create() and only emit `results.first` on get()
    let prfSecret: ArrayBuffer | undefined = prfFirst;
    if (!prfSecret && ext.prf?.enabled) {
      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: randomBytes(32),
          allowCredentials: [
            {
              type: 'public-key',
              id: base64ToBytes(credentialIdBase64),
            },
          ],
          userVerification: 'required',
          timeout: 60_000,
          extensions: {
            prf: {
              eval: {
                first: prfSaltBytes,
              },
            },
          } as AuthenticationExtensionsClientInputs,
        },
      })) as PublicKeyCredential | null;
      const getExt = assertion?.getClientExtensionResults() as PrfExtensionResults | undefined;
      prfSecret = getExt?.prf?.results?.first;
    }

    if (!prfSecret || prfSecret.byteLength < 16) {
      return {
        ok: false,
        error:
          'Dieser Browser oder Authenticator unterstützt die WebAuthn-PRF-Erweiterung noch nicht. Deine Master-Passphrase schützt den Tresor weiterhin vollständig.',
      };
    }

    const envelope = await wrapDataKeyWithPrfOutput(
      extractableDataKey,
      prfSecret,
      credentialIdBase64,
      prfSaltHex,
      deviceName
    );
    return { ok: true, envelope };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Passkey-Registrierung wurde abgebrochen oder wird nicht unterstützt.',
    };
  }
}

/**
 * Entsperrt den DEK mittels gespeichertem Passkey + WebAuthn-PRF.
 */
export async function unlockVaultWithPasskeyPrf(
  envelope: PasskeyWrappedKeyEnvelope
): Promise<{ ok: true; dataKey: CryptoKey } | { ok: false; error: string }> {
  if (!isWebAuthnAvailable()) {
    return {
      ok: false,
      error: 'Passkeys sind in diesem Browser nicht verfügbar. Nutze deine Master-Passphrase.',
    };
  }

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [
          {
            type: 'public-key',
            id: base64ToBytes(envelope.credentialIdBase64),
          },
        ],
        userVerification: 'required',
        timeout: 60_000,
        extensions: {
          prf: {
            eval: {
              first: hexToBytes(envelope.prfSaltHex),
            },
          },
        } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return { ok: false, error: 'Passkey-Abfrage abgebrochen.' };
    }

    const ext = assertion.getClientExtensionResults() as PrfExtensionResults;
    const prfSecret = ext.prf?.results?.first;
    if (!prfSecret) {
      return {
        ok: false,
        error: 'Der Authenticator hat keinen PRF-Schlüssel geliefert. Bitte mit Master-Passphrase entsperren.',
      };
    }

    const dataKey = await unwrapDataKeyWithPrfOutput(envelope, prfSecret, false);
    return { ok: true, dataKey };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Passkey-Entsperrung fehlgeschlagen. Bitte Master-Passphrase nutzen.',
    };
  }
}
