import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { VaultNote } from '../types';
import {
  computeVirtualGridRange,
  computeVirtualRange,
  getScrollOffsetForIndex,
  resolveGridColumns,
} from '../utils/virtualWindow';
import {
  AETHER_THEME_TOKENS,
  compositeOver,
  contrastRatio,
  hexToRgb,
  meetsWcagAA,
} from '../utils/contrastAudit';
import { createFuzzySearchIndex } from '../utils/fuzzySearch';
import { sortNotes } from '../utils/noteStats';

const ROOT = process.cwd();

function buildSyntheticNotes(count: number): VaultNote[] {
  const now = Date.now();
  const out: VaultNote[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const isTarget = i === 3842;
    out[i] = {
      id: `note_${i}`,
      title: isTarget ? 'Zahnarzt Termin Kontrolle #gesundheit' : `Notiz Nummer ${i} Projektplanung`,
      folderId: i % 3 === 0 ? 'folder-work' : 'folder-alltag',
      objectType: i % 5 === 0 ? 'Aufgabe' : 'Notiz',
      status: i % 2 === 0 ? 'Aktiv' : 'Entwurf',
      priority: i % 7 === 0 ? 'Hoch' : 'Mittel',
      tags: isTarget ? ['gesundheit', 'termin'] : ['alltag', `gruppe${i % 12}`],
      pinned: i < 5,
      aiBlinded: i % 20 === 0,
      tint: 'neutral',
      version: 1,
      blocks: [
        {
          id: `b_${i}_1`,
          type: 'paragraph',
          content: isTarget
            ? 'Am Donnerstag um 14:30 Uhr Zahnarzt Kontrolle in der Innenstadt wahrnehmen.'
            : `Lokaler Notizinhalt Nummer ${i} mit Stichworten fuer schnelle Offline-Volltextsuche im Tresor.`,
        },
      ],
      versions: [],
      createdAt: now - (count - i) * 60_000,
      updatedAt: now - (count - i) * 30_000,
    };
  }
  return out;
}

test('Phase 6 — computeVirtualRange bounds DOM nodes cleanly for 5,000 items', () => {
  const empty = computeVirtualRange({
    itemCount: 0,
    itemHeight: 112,
    gap: 4,
    viewportHeight: 700,
    scrollTop: 0,
  });
  assert.equal(empty.visibleCount, 0);
  assert.equal(empty.totalHeight, 0);

  const top = computeVirtualRange({
    itemCount: 5000,
    itemHeight: 112,
    gap: 4,
    viewportHeight: 700,
    scrollTop: 0,
    overscan: 6,
  });
  assert.equal(top.startIndex, 0);
  assert.ok(top.visibleCount > 0 && top.visibleCount <= 20, `expected <=20 visible items, got ${top.visibleCount}`);
  assert.equal(top.totalHeight, 5000 * 116 - 4);

  const middle = computeVirtualRange({
    itemCount: 5000,
    itemHeight: 112,
    gap: 4,
    viewportHeight: 700,
    scrollTop: 290_000,
    overscan: 6,
  });
  assert.ok(middle.startIndex > 2400 && middle.endIndex < 2530);
  assert.ok(middle.visibleCount <= 25, `expected <=25 visible items in middle, got ${middle.visibleCount}`);
  assert.equal(middle.offsetTop, middle.startIndex * 116);

  const bottom = computeVirtualRange({
    itemCount: 5000,
    itemHeight: 112,
    gap: 4,
    viewportHeight: 700,
    scrollTop: 9_999_999,
    overscan: 6,
  });
  assert.equal(bottom.endIndex, 5000);
  assert.ok(bottom.visibleCount <= 20);
});

test('Phase 6 — computeVirtualGridRange & scroll helpers scale smoothly to 5,000 cards', () => {
  assert.equal(resolveGridColumns(1100), 3);
  assert.equal(resolveGridColumns(720), 2);
  assert.equal(resolveGridColumns(390), 1);

  const grid = computeVirtualGridRange({
    itemCount: 5000,
    columns: 3,
    rowHeight: 248,
    rowGap: 16,
    viewportHeight: 800,
    scrollTop: 220_000,
    overscanRows: 2,
  });
  assert.equal(grid.totalRows, Math.ceil(5000 / 3));
  assert.ok(grid.visibleCount <= 27, `expected <=27 visible cards, got ${grid.visibleCount}`);
  assert.ok(grid.startIndex > 2400 && grid.endIndex <= 5000);

  // Scroll-into-view helper
  assert.equal(getScrollOffsetForIndex(0, 112, 4, 600, 0), null);
  assert.equal(getScrollOffsetForIndex(20, 112, 4, 600, 0), 20 * 116 + 112 - 600);
  assert.equal(getScrollOffsetForIndex(2, 112, 4, 600, 1000), 2 * 116);
});

test('Phase 6 — 5,000-note RAM fuzzy search & sort benchmark completes quickly with accurate typo recall', () => {
  const notes = buildSyntheticNotes(5000);

  const t0 = performance.now();
  const index = createFuzzySearchIndex(notes);
  const rebuildMs = performance.now() - t0;

  assert.equal(index.size, 5000);
  assert.ok(rebuildMs < 1500, `Expected 5,000-note index rebuild < 1500ms, took ${rebuildMs.toFixed(1)}ms`);

  const t1 = performance.now();
  const typoHits = index.search('Zahnarst', 20);
  const searchMs = performance.now() - t1;

  assert.ok(typoHits.length >= 1, 'Expected typo query "Zahnarst" to find "Zahnarzt" in 5,000 notes');
  assert.equal(typoHits[0].noteId, 'note_3842');
  assert.ok(searchMs < 350, `Expected 5,000-note fuzzy search < 350ms, took ${searchMs.toFixed(1)}ms`);

  const t2 = performance.now();
  const sorted = sortNotes(notes, 'updated');
  const sortMs = performance.now() - t2;
  assert.equal(sorted.length, 5000);
  assert.ok(sortMs < 250, `Expected 5,000-note sort < 250ms, took ${sortMs.toFixed(1)}ms`);
});

test('Phase 6 — WCAG 2.2 AA contrast ratio audit passes >= 4.5:1 for Light & Dark theme and glass surfaces', () => {
  const light = AETHER_THEME_TOKENS.light;
  const dark = AETHER_THEME_TOKENS.dark;

  const lightSurfaces = [
    hexToRgb(light.bg),
    hexToRgb(light.sidebar),
    hexToRgb(light.listBg),
    hexToRgb(light.surface),
    compositeOver(light.glassStrong, hexToRgb(light.bg)),
    compositeOver(light.glassPill, hexToRgb(light.bg)),
  ];

  for (const bg of lightSurfaces) {
    assert.ok(
      meetsWcagAA(hexToRgb(light.text), bg, 'normal-text'),
      `Light primary text contrast failed (${contrastRatio(hexToRgb(light.text), bg).toFixed(2)}:1)`
    );
    assert.ok(
      meetsWcagAA(hexToRgb(light.textMuted), bg, 'normal-text'),
      `Light muted text contrast failed (${contrastRatio(hexToRgb(light.textMuted), bg).toFixed(2)}:1)`
    );
  }

  // Light accent button contrast (foreground on accent)
  const lightAccentPairs = [
    [light.accentBlueContrast, light.accentBlue],
    [light.accentGraphiteContrast, light.accentGraphite],
    [light.accentEmeraldContrast, light.accentEmerald],
    [light.accentAmberContrast, light.accentAmber],
  ] as const;
  for (const [fg, bg] of lightAccentPairs) {
    const ratio = contrastRatio(hexToRgb(fg), hexToRgb(bg));
    assert.ok(ratio >= 4.5, `Light accent pair ${fg} on ${bg} contrast ${ratio.toFixed(2)}:1 < 4.5`);
  }

  const darkSurfaces = [
    hexToRgb(dark.bg),
    hexToRgb(dark.sidebar),
    hexToRgb(dark.listBg),
    hexToRgb(dark.surface),
    compositeOver(dark.glassStrong, hexToRgb(dark.bg)),
    compositeOver(dark.glassPill, hexToRgb(dark.bg)),
  ];

  for (const bg of darkSurfaces) {
    assert.ok(
      meetsWcagAA(hexToRgb(dark.text), bg, 'normal-text'),
      `Dark primary text contrast failed (${contrastRatio(hexToRgb(dark.text), bg).toFixed(2)}:1)`
    );
    assert.ok(
      meetsWcagAA(hexToRgb(dark.textMuted), bg, 'normal-text'),
      `Dark muted text contrast failed (${contrastRatio(hexToRgb(dark.textMuted), bg).toFixed(2)}:1)`
    );
  }

  const darkAccentPairs = [
    [dark.accentBlueContrast, dark.accentBlue],
    [dark.accentGraphiteContrast, dark.accentGraphite],
    [dark.accentEmeraldContrast, dark.accentEmerald],
    [dark.accentAmberContrast, dark.accentAmber],
  ] as const;
  for (const [fg, bg] of darkAccentPairs) {
    const ratio = contrastRatio(hexToRgb(fg), hexToRgb(bg));
    assert.ok(ratio >= 4.5, `Dark accent pair ${fg} on ${bg} contrast ${ratio.toFixed(2)}:1 < 4.5`);
  }
});

test('Phase 6 — WCAG 2.2 AA skip link, focus-visible, reduced-motion & modal focus traps wired across all dialogs', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.match(css, /:focus-visible/);
  assert.match(css, /\.skip-link/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);

  const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appTsx, /href="#main-content"/);
  assert.match(appTsx, /id="main-content"/);

  const modalFiles = [
    'src/components/SecurityVaultModal.tsx',
    'src/components/SettingsModal.tsx',
    'src/components/P2PSyncModal.tsx',
    'src/components/LocalIntegrationsHubModal.tsx',
    'src/components/VoiceCaptureModal.tsx',
    'src/components/CommandPalette.tsx',
    'src/components/VersionHistoryDrawer.tsx',
    'src/components/PWAInstallButton.tsx',
    'src/components/mobile/MobileNoteActionSheet.tsx',
    'src/components/mobile/MobileMoreSheet.tsx',
  ];

  for (const relPath of modalFiles) {
    const content = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    assert.match(content, /role="dialog"/, `${relPath} missing role="dialog"`);
    assert.match(content, /aria-modal="true"/, `${relPath} missing aria-modal="true"`);
    assert.match(content, /useModalFocusTrap/, `${relPath} missing useModalFocusTrap`);
  }
});

test('Phase 6 — Play Store / TWA manifest, assetlinks.json, icons & developer docs are complete and valid', () => {
  const assetLinksPath = path.join(ROOT, 'public/.well-known/assetlinks.json');
  assert.ok(fs.existsSync(assetLinksPath), 'public/.well-known/assetlinks.json missing');
  const assetLinks = JSON.parse(fs.readFileSync(assetLinksPath, 'utf8'));
  assert.ok(Array.isArray(assetLinks) && assetLinks.length >= 1);
  assert.ok(assetLinks[0].relation.includes('delegate_permission/common.handle_all_urls'));
  assert.equal(assetLinks[0].target.namespace, 'android_app');
  assert.ok(Array.isArray(assetLinks[0].target.sha256_cert_fingerprints));

  // Verify PWA icon assets exist
  for (const icon of [
    'public/icon.svg',
    'public/apple-touch-icon.png',
    'public/pwa-192x192.png',
    'public/pwa-512x512.png',
    'public/pwa-maskable-512x512.png',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, icon)), `Missing PWA icon asset: ${icon}`);
  }

  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.match(viteCfg, /display_override/);
  assert.match(viteCfg, /navigateFallbackDenylist/);
  assert.match(viteCfg, /well-known/);
  assert.match(viteCfg, /runtimeCaching:\s*\[\]/);

  const twaGuide = fs.readFileSync(path.join(ROOT, 'TWA_PLAY_STORE_GUIDE.md'), 'utf8');
  assert.match(twaGuide, /bubblewrap/i);
  assert.match(twaGuide, /assetlinks\.json/);
  assert.match(twaGuide, /Data Safety/i);

  const todoHuman = fs.readFileSync(path.join(ROOT, 'TODO_HUMAN.md'), 'utf8');
  assert.match(todoHuman, /assetlinks\.json/);
  assert.match(todoHuman, /Keystore/i);
  assert.match(todoHuman, /Mikrofon/);
  assert.match(todoHuman, /Passkey/);
  assert.match(todoHuman, /VoiceOver|NVDA|TalkBack/);
});
