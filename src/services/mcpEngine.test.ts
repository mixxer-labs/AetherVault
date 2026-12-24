import test from 'node:test';
import assert from 'node:assert/strict';
import { executeMcpRequest, isNoteAiBlinded, MCP_SPEC_VERSION } from './mcpEngine';
import { createDefaultMcpPolicy, createSeedFolders, createSeedNotes } from '../data/seedVault';
import type { McpApprovalItem, McpAuditEntry, NoteBlock, ObjectType } from '../types';

function makeHarness(level: 'disabled' | 'read-only' | 'approval' | 'full' = 'approval') {
  const notes = createSeedNotes();
  const folders = createSeedFolders();
  const policy = { ...createDefaultMcpPolicy(), level };
  const approvals: McpApprovalItem[] = [];
  const audit: McpAuditEntry[] = [];

  return {
    notes,
    folders,
    policy,
    approvals,
    audit,
    ctx: {
      notes,
      folders,
      policy,
      onCreateNote: (input: {
        title: string;
        folderId: string;
        objectType: ObjectType;
        tags: string[];
        blocks: NoteBlock[];
      }) => {
        const created = {
          id: 'note-created-test',
          title: input.title,
          folderId: input.folderId,
          objectType: input.objectType,
          status: 'Aktiv' as const,
          priority: 'Mittel' as const,
          tags: input.tags,
          pinned: false,
          tint: 'neutral' as const,
          aiBlinded: false,
          blocks: input.blocks,
          versions: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
          version: 1,
        };
        notes.push(created);
        return { note: created, versionId: 'ver-init' };
      },
      onAppendBlock: () => null,
      onUpdateProperties: () => null,
      onQueueApproval: (item: McpApprovalItem) => approvals.push(item),
      onAppendAudit: (entry: McpAuditEntry) => audit.push(entry),
    },
  };
}

test('Zero-Trust AI-Blinded firewall strictly hides #privat and aiBlinded notes from vault_search and note_read', () => {
  const h = makeHarness('approval');
  const financeNote = h.notes.find((n) => n.id === 'note-finanzen-privat')!;
  assert.equal(isNoteAiBlinded(financeNote, h.policy), true);

  const searchRes = executeMcpRequest(
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'vault_search', arguments: { query: 'Finanzen' } },
    },
    h.ctx
  );

  assert.equal(searchRes.meta.protocolVersion, MCP_SPEC_VERSION);
  const structured = (searchRes.result as { structuredContent: { count: number } }).structuredContent;
  assert.equal(structured.count, 0);

  const readRes = executeMcpRequest(
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'note_read', arguments: { id: 'note-finanzen-privat' } },
    },
    h.ctx
  );
  assert.equal(readRes.error?.code, -32004);
});

test('Human-in-the-Loop approval mode queues write operations instead of mutating vault blindly', () => {
  const h = makeHarness('approval');
  const beforeCount = h.notes.length;

  const res = executeMcpRequest(
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'note_create',
        arguments: { title: 'Test-Agentennotiz', content: 'Inhalt' },
      },
    },
    h.ctx
  );

  assert.equal(h.notes.length, beforeCount);
  assert.equal(h.approvals.length, 1);
  assert.equal((res.result as { status: string }).status, 'pending_human_approval');
});

test('Disabled master switch blocks all MCP requests including server/discover', () => {
  const h = makeHarness('disabled');
  const res = executeMcpRequest(
    { jsonrpc: '2.0', id: 4, method: 'server/discover' },
    h.ctx
  );
  assert.equal(res.error?.code, -32001);
});
