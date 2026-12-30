import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  decryptPayloadWithKey,
  deriveAesKey,
  encryptPayloadWithKey,
  generateSaltHex,
  LEGACY_PBKDF2_ITERATIONS_V1,
  PBKDF2_ITERATIONS,
} from '../services/cryptoVault';
import {
  evaluatePassphraseStrength,
  MIN_EXPORT_PASSPHRASE_LENGTH,
  MIN_VAULT_PASSPHRASE_LENGTH,
} from '../utils/passphraseStrength';

const ROOT = process.cwd();
const readSource = (relPath: string): string =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('Phase 2 (P1-2): PBKDF2 default is 600,000 iterations while legacy v1 300,000 remains decryptable', async () => {
  assert.equal(PBKDF2_ITERATIONS, 600_000);
  assert.equal(LEGACY_PBKDF2_ITERATIONS_V1, 300_000);

  const saltHex = generateSaltHex();
  const legacyKey = await deriveAesKey('alte-v1-passphrase', saltHex, LEGACY_PBKDF2_ITERATIONS_V1);
  const envelope = await encryptPayloadWithKey(
    'AETHER_VAULT_OK_V1',
    legacyKey,
    saltHex,
    LEGACY_PBKDF2_ITERATIONS_V1,
    1
  );
  const decrypted = await decryptPayloadWithKey(envelope, legacyKey);
  assert.equal(decrypted, 'AETHER_VAULT_OK_V1');
});

test('Phase 2 (P1-3): evaluatePassphraseStrength enforces >= 12 chars and scores entropy realistically', () => {
  assert.equal(MIN_VAULT_PASSPHRASE_LENGTH, 12);
  assert.equal(MIN_EXPORT_PASSPHRASE_LENGTH, 12);

  const tooShort = evaluatePassphraseStrength('Abc123!xyz');
  assert.equal(tooShort.meetsMinimum, false);
  assert.ok(tooShort.score <= 1);

  const commonWeak = evaluatePassphraseStrength('passwort123456');
  assert.equal(commonWeak.meetsMinimum, true);
  assert.ok(commonWeak.score <= 1, 'Common weak patterns must stay low-scored');

  const repeated = evaluatePassphraseStrength('aaaaaaaaaaaaaaa');
  assert.ok(repeated.score <= 1);

  const fourWords = evaluatePassphraseStrength('kaffee brücke laterne nordwind');
  assert.equal(fourWords.meetsMinimum, true);
  assert.ok(fourWords.score >= 3, `Expected >= 3 for 4-word passphrase, got ${fourWords.score}`);

  const strongMixed = evaluatePassphraseStrength('Gipfel-49!Komet#Meeresbrise');
  assert.equal(strongMixed.meetsMinimum, true);
  assert.equal(strongMixed.score, 4);
});

test('Phase 2 (P1-5): index.html has zero Google Fonts requests and defines strict offline CSP', () => {
  const html = readSource('index.html');
  assert.equal(html.includes('fonts.googleapis.com'), false, 'Google Fonts CSS must be removed');
  assert.equal(html.includes('fonts.gstatic.com'), false, 'Google Fonts preconnect must be removed');
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /default-src 'self'/);
  assert.match(html, /connect-src 'self'/);
  assert.match(html, /font-src 'self'/);

  const viteCfg = readSource('vite.config.ts');
  assert.equal(viteCfg.includes('fonts.googleapis.com'), false);
  assert.equal(viteCfg.includes('fonts.gstatic.com'), false);
});

test('Phase 2 (P1-1, A8, A9, A10): locked vault unmounts workspace DOM, wipes RAM state, and blocks reminders/shortcuts', () => {
  const appSrc = readSource('src/App.tsx');
  const lockReturnIdx = appSrc.indexOf('if (security.locked)');
  const desktopShellIdx = appSrc.indexOf('<DesktopShell');
  assert.ok(lockReturnIdx !== -1, 'App.tsx must early-return LockScreen when security.locked');
  assert.ok(
    lockReturnIdx < desktopShellIdx,
    'security.locked early return must happen BEFORE mounting DesktopShell/MobileShell'
  );

  const vaultSrc = readSource('src/context/VaultContext.tsx');
  assert.match(vaultSrc, /const performLockAndWipe\s*=/);
  assert.match(vaultSrc, /setNotes\(\[\]\)/);
  assert.match(vaultSrc, /setFolders\(\[\]\)/);
  assert.match(vaultSrc, /setSearchQuery\(''\)/);
  // Reminders & shortcuts guarded when locked
  const remIdx = vaultSrc.indexOf('const checkReminders');
  assert.match(vaultSrc.slice(remIdx, remIdx + 180), /if\s*\(\s*stateRef\.current\.security\.locked\s*\)\s*return/);
});

test('Phase 2 (P1-4, P1-7, P1-8, A3, A7): delete requires typed LÖSCHEN, persistence status wired, bearerToken stripped', () => {
  const secModal = readSource('src/components/SecurityVaultModal.tsx');
  const setModal = readSource('src/components/SettingsModal.tsx');
  const hubModal = readSource('src/components/LocalIntegrationsHubModal.tsx');
  const focusCtx = readSource('src/context/FocusTimerContext.tsx');

  // Neither modal calls resetDemoVault directly on a 1-click button
  assert.equal(/onClick=\{\(\)\s*=>\s*resetDemoVault\(/.test(secModal), false);
  assert.match(secModal, /LÖSCHEN/);
  assert.match(setModal, /LÖSCHEN/);
  assert.match(setModal, /requestPersistentStorage/);
  assert.match(setModal, /Offline-Angriffe/);
  assert.match(hubModal, /bearerToken:\s*''/);
  assert.match(focusCtx, /aether:focus_daily_log_v1/);
});
