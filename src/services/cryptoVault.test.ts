import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptWithPassphrase,
  encryptWithPassphrase,
  generateDeviceIdentityFingerprint,
  generateRecoveryPhrase,
} from './cryptoVault';

test('AES-256-GCM encryption & decryption with PBKDF2 succeeds and rejects wrong passphrase', async () => {
  // Use minimum hardened PBKDF2 iteration floor (100,000) while verifying full AES-256-GCM flow
  const secret = JSON.stringify({ note: 'Geheimer Tresorinhalt äöüß' });
  const env = await encryptWithPassphrase(secret, 'starkes-passwort-2026', undefined, 100_000);

  assert.equal(env.alg, 'AES-256-GCM');
  assert.equal(env.ivHex.length, 24); // 96-bit IV = 12 bytes = 24 hex chars

  const decrypted = await decryptWithPassphrase(env, 'starkes-passwort-2026');
  assert.equal(decrypted, secret);

  await assert.rejects(() => decryptWithPassphrase(env, 'falsches-passwort'));
});

test('generateRecoveryPhrase returns 12 non-empty German words', () => {
  const words = generateRecoveryPhrase();
  assert.equal(words.length, 12);
  assert.equal(words.every((w) => w.length >= 3), true);
});

test('generateDeviceIdentityFingerprint creates 6x5-digit Signal safety number + 6 emojis', async () => {
  const fp = await generateDeviceIdentityFingerprint('deterministic-seed-aether');
  const groups = fp.safetyNumber.split(' ');
  assert.equal(groups.length, 6);
  assert.equal(groups.every((g) => /^\d{5}$/.test(g)), true);
  assert.equal(fp.emojiFingerprint.length, 6);
});
