import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeSketchDataUrl,
  safeJsonParse,
  sanitizeIncomingSnapshot,
  validateEncryptedEnvelope,
  validateLoopbackUrl,
} from './vaultValidator';
import { constantTimeEqual, hashRecoveryPhrase, generateRecoveryPhrase } from './cryptoVault';
import { decodePairingBundle, encodePairingBundle } from './p2pSync';
import { markdownToBlocks, noteToMarkdown, parseMarkdownNote } from './markdownCodec';
import { executeMcpRequest, McpRateLimiter } from './mcpEngine';
import { createDefaultMcpPolicy, createSeedFolders, createSeedNotes } from '../data/seedVault';
import { parseInlineTokens } from '../utils/inlineFormat';

describe('Aether Vault Backend & Interface Security Hardening', () => {
  it('strips prototype-pollution keys during safeJsonParse', () => {
    const payload = '{"__proto__":{"polluted":true},"constructor":{"bad":1},"safe":"ok"}';
    const parsed = safeJsonParse<Record<string, unknown>>(payload);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.value.safe, 'ok');
      assert.equal(({} as Record<string, unknown>).polluted, undefined);
      assert.equal(Object.prototype.hasOwnProperty.call(parsed.value, '__proto__'), false);
    }
  });

  it('blocks SVG and javascript sketch Data URLs while allowing PNG/JPEG/WEBP', () => {
    assert.equal(
      isSafeSketchDataUrl('data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+'),
      false
    );
    assert.equal(isSafeSketchDataUrl('javascript:alert(1)'), false);
    assert.equal(isSafeSketchDataUrl('https://evil.example/sketch.png'), false);
    assert.equal(
      isSafeSketchDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
      true
    );
  });

  it('blocks SVG XSS in Markdown sketch imports while preserving icon roundtrip', () => {
    const maliciousMd = `---\ntitle: "Test"\nicon: "🚀"\ntype: "InvalidInjectedType"\n---\n\n![Skizze](data:image/svg+xml;base64,PHN2Zy8+)\n\nNormaler Text`;
    const parsed = parseMarkdownNote(maliciousMd);
    assert.equal(parsed.icon, '🚀');
    assert.equal(parsed.objectType, 'Notiz'); // fallback enum
    assert.equal(parsed.blocks.some((b) => b.type === 'sketch'), false);

    const serialized = noteToMarkdown({ ...parsed, versions: [] }, 'Alltag');
    assert.equal(serialized.includes('icon: "🚀"'), true);

    const blocks = markdownToBlocks('![Skizze](data:image/png;base64,AAAA)\n');
    assert.equal(blocks[0].type, 'sketch');
  });

  it('strictly validates loopback URLs and rejects external hosts, credentials, and non-HTTP protocols', () => {
    assert.equal(validateLoopbackUrl('http://127.0.0.1:11434/api/tags').ok, true);
    assert.equal(validateLoopbackUrl('http://localhost:1234/v1/models').ok, true);
    assert.equal(validateLoopbackUrl('https://api.openai.com/v1/models').ok, false);
    assert.equal(validateLoopbackUrl('file://localhost/etc/passwd').ok, false);
    assert.equal(validateLoopbackUrl('http://user:pass@127.0.0.1:11434').ok, false);
  });

  it('rejects PBKDF2 downgrade and DoS iteration counts in encrypted envelopes', () => {
    const base = {
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      saltHex: '00112233445566778899aabbccddeeff',
      ivHex: '00112233445566778899aabb',
      ciphertextBase64: 'AAAA',
      version: 1,
    };
    assert.equal(validateEncryptedEnvelope({ ...base, iterations: 10 }).ok, false);
    assert.equal(validateEncryptedEnvelope({ ...base, iterations: 50_000_000 }).ok, false);
    assert.equal(validateEncryptedEnvelope({ ...base, iterations: 300_000 }).ok, true);
  });

  it('sanitizes untrusted P2P snapshots and rejects malformed WebRTC pairing bundles', () => {
    assert.equal(decodePairingBundle('AETHER-P2P:not-valid-base64!!!'), null);
    const badSdp = encodePairingBundle({
      type: 'offer',
      sdp: 'invalid-sdp-without-v0',
      deviceId: 'dev_1',
      deviceName: 'Test',
      safetyNumber: '12345',
      createdAt: Date.now(),
    });
    assert.equal(decodePairingBundle(badSdp), null);

    const goodBundle = encodePairingBundle({
      type: 'offer',
      sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n',
      deviceId: 'dev_ok',
      deviceName: 'MacBook',
      safetyNumber: '12345 67890',
      createdAt: Date.now(),
    });
    assert.equal(decodePairingBundle(goodBundle)?.deviceId, 'dev_ok');

    const res = sanitizeIncomingSnapshot({
      folders: [{ id: 'f1', name: 'Alltag', icon: 'folder', createdAt: 1 }],
      notes: [
        {
          id: 'n1',
          title: 'Untrusted',
          objectType: 'HACKED',
          status: 'INVALID',
          blocks: [
            { id: 'b1', type: 'sketch', content: '', sketchDataUrl: 'data:image/svg+xml;base64,AA==' },
            { id: 'b2', type: 'unknown_block', content: 'Hello' },
          ],
        },
      ],
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.snapshot.notes[0].objectType, 'Notiz');
      assert.equal(res.snapshot.notes[0].status, 'Aktiv');
      assert.equal(res.snapshot.notes[0].blocks[0].sketchDataUrl, undefined);
      assert.equal(res.snapshot.notes[0].blocks[1].type, 'paragraph');
    }
  });

  it('hashes recovery phrase with salt and compares tokens in constant time', async () => {
    const words = generateRecoveryPhrase();
    assert.equal(words.length, 12);
    const h1 = await hashRecoveryPhrase(words, '00112233445566778899aabbccddeeff');
    const h2 = await hashRecoveryPhrase(
      words.map((w) => w.toUpperCase()),
      '00112233445566778899aabbccddeeff'
    );
    assert.equal(constantTimeEqual(h1, h2), true);
    assert.equal(constantTimeEqual('abc', 'abd'), false);
    assert.equal(constantTimeEqual('abc', 'abcd'), false);
  });

  it('enforces MCP lock guard, Bearer auth, rate limiting, and strict write-tool validation', () => {
    const folders = createSeedFolders();
    const notes = createSeedNotes();
    const policy = { ...createDefaultMcpPolicy(), level: 'full' as const };
    const noopCtx = {
      notes,
      folders,
      policy,
      onCreateNote: () => ({ note: notes[0], versionId: 'v1' }),
      onAppendBlock: () => ({ note: notes[0], versionId: 'v1' }),
      onUpdateProperties: () => ({ note: notes[0], versionId: 'v1' }),
      onQueueApproval: () => {},
      onAppendAudit: () => {},
    };

    // 1. Locked vault blocks MCP
    const lockedRes = executeMcpRequest(
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      { ...noopCtx, locked: true }
    );
    assert.equal(lockedRes.error?.code, -32002);

    // 2. Bearer token enforcement
    const unauthRes = executeMcpRequest(
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { ...noopCtx, requireBearerAuth: true }
    );
    assert.equal(unauthRes.error?.code, -32001);

    const authRes = executeMcpRequest(
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/list',
        meta: { authorization: `Bearer ${policy.bearerToken}` },
      },
      { ...noopCtx, requireBearerAuth: true }
    );
    assert.equal(authRes.error, undefined);

    // 3. Rate limiting
    const limiter = new McpRateLimiter(2, 60_000);
    assert.equal(
      executeMcpRequest({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, { ...noopCtx, rateLimiter: limiter }).error,
      undefined
    );
    assert.equal(
      executeMcpRequest({ jsonrpc: '2.0', id: 5, method: 'tools/list' }, { ...noopCtx, rateLimiter: limiter }).error,
      undefined
    );
    assert.equal(
      executeMcpRequest({ jsonrpc: '2.0', id: 6, method: 'tools/list' }, { ...noopCtx, rateLimiter: limiter }).error?.code,
      -32005
    );

    // 4. Invalid write-tool enum param rejected with -32602
    const invalidParamRes = executeMcpRequest(
      {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: {
          name: 'note_create',
          arguments: { title: 'Test', objectType: 'MaliciousType' },
        },
      },
      noopCtx
    );
    assert.equal(invalidParamRes.error?.code, -32602);
  });

  it('parses inline formatting and [[Wikilinks]] safely without interpreting raw HTML', () => {
    const tokens = parseInlineTokens(
      'Hallo **Welt** <script>alert(1)</script> mit `code` und [[Architektur|Aether Spec]] sowie *kursiv* und ~~alt~~'
    );
    assert.equal(tokens.some((t) => t.type === 'bold' && t.value === 'Welt'), true);
    assert.equal(tokens.some((t) => t.type === 'code' && t.value === 'code'), true);
    assert.equal(
      tokens.some((t) => t.type === 'wikilink' && t.target === 'Architektur' && t.label === 'Aether Spec'),
      true
    );
    assert.equal(tokens.some((t) => t.type === 'italic' && t.value === 'kursiv'), true);
    assert.equal(tokens.some((t) => t.type === 'strike' && t.value === 'alt'), true);
    assert.equal(
      tokens.some((t) => t.type === 'text' && t.value.includes('<script>alert(1)</script>')),
      true
    );

    const literalBracketTokens = parseInlineTokens(
      'Tippe „[[“ für [[Architektur: Datenschutz & P2P]] oder [[KI-Agenten & MCP-Workflows]].'
    );
    const links = literalBracketTokens.filter((t) => t.type === 'wikilink');
    assert.equal(links.length, 2);
    assert.equal(links[0].type === 'wikilink' && links[0].target, 'Architektur: Datenschutz & P2P');
    assert.equal(links[1].type === 'wikilink' && links[1].target, 'KI-Agenten & MCP-Workflows');
  });
});
