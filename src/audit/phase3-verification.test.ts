import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const readSource = (relPath: string): string =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('Phase 3: package.json is clean, named aether-vault v1.0.0, and free of unused server/AI/esbuild deps', () => {
  const pkg = JSON.parse(readSource('package.json')) as {
    name: string;
    version: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  assert.equal(pkg.name, 'aether-vault');
  assert.equal(pkg.version, '1.0.0');

  const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  for (const forbidden of ['@google/genai', 'express', 'dotenv', '@types/express', 'esbuild']) {
    assert.equal(
      forbidden in allDeps,
      false,
      `Unused or conflicting package "${forbidden}" must be removed from package.json`
    );
  }
});

test('Phase 3: .gitignore, .env.example, and vite.config.ts are clean and ESM-safe', () => {
  const gitignore = readSource('.gitignore');
  assert.match(gitignore, /\.aistudio\//);
  assert.match(gitignore, /dev-dist\//);
  assert.match(gitignore, /\.playwright-cli\//);

  const envExample = readSource('.env.example');
  assert.equal(envExample.includes('GEMINI_API_KEY'), false);

  const viteConfig = readSource('vite.config.ts');
  assert.equal(viteConfig.includes('__dirname'), false, 'vite.config.ts must use fileURLToPath instead of __dirname');
  assert.match(viteConfig, /fileURLToPath/);
  assert.match(viteConfig, /manualChunks/);
});

test('Phase 3: App.tsx and MobileShell.tsx lazy-load heavy views and modals via React.lazy + Suspense', () => {
  const appSrc = readSource('src/App.tsx');
  assert.match(appSrc, /const GraphView = lazy\(/);
  assert.match(appSrc, /const CanvasView = lazy\(/);
  assert.match(appSrc, /const DatabaseView = lazy\(/);
  assert.match(appSrc, /const SettingsModal = lazy\(/);
  assert.match(appSrc, /const SecurityVaultModal = lazy\(/);
  assert.match(appSrc, /const MobileShell = lazy\(/);
  assert.match(appSrc, /<Suspense/);

  const mobileSrc = readSource('src/components/MobileShell.tsx');
  assert.match(mobileSrc, /const GraphView = lazy\(/);
  assert.match(mobileSrc, /const CanvasView = lazy\(/);
  assert.match(mobileSrc, /const DatabaseView = lazy\(/);
});

test('Phase 3: Dead McpAgentHubModal is removed and extracted modules + README/PRIVACY exist', () => {
  assert.equal(
    fs.existsSync(path.join(ROOT, 'src/components/McpAgentHubModal.tsx')),
    false,
    'Orphaned McpAgentHubModal.tsx should be deleted'
  );

  for (const expectedFile of [
    'README.md',
    'PRIVACY.md',
    'src/context/vaultTypes.ts',
    'src/components/editor/blockEditorConfig.tsx',
    'src/components/editor/AutoTextarea.tsx',
    'src/components/editor/SketchCanvasBlock.tsx',
    'src/components/editor/NoteDiscoveryFooter.tsx',
    'src/components/editor/NoteOutlineSidebar.tsx',
    'src/components/mobile/MobileNoteActionSheet.tsx',
    'src/components/mobile/MobileMoreSheet.tsx',
  ]) {
    assert.equal(
      fs.existsSync(path.join(ROOT, expectedFile)),
      true,
      `Expected Phase 3 file missing: ${expectedFile}`
    );
  }

  const privacy = readSource('PRIVACY.md');
  assert.match(privacy, /AES-256-GCM/);
  assert.match(privacy, /Web Speech API/);
  assert.match(privacy, /LÖSCHEN/);
});
