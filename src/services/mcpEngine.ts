import type {
  Folder,
  McpApprovalItem,
  McpAuditEntry,
  McpPolicy,
  NoteBlock,
  NotePriority,
  NoteStatus,
  ObjectType,
  VaultNote,
} from '../types';
import {
  extractPlainTextFromBlocks,
  extractWikilinksFromBlocks,
  noteToMarkdown,
} from './markdownCodec';
import { constantTimeEqual } from './cryptoVault';
import {
  clampString,
  isValidIsoDate,
  MAX_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
  sanitizeEnum,
  sanitizeTagList,
  VALID_OBJECT_TYPES,
  VALID_PRIORITIES,
  VALID_STATUSES,
} from './vaultValidator';

const ALLOWED_APPEND_BLOCK_TYPES = ['paragraph', 'todo', 'bullet', 'callout', 'h2'] as const;

/**
 * Sliding-Window Rate Limiter für lokale MCP-Aufrufe (Standard: max. 60 Anfragen / Minute).
 */
export class McpRateLimiter {
  private timestamps: number[] = [];

  constructor(
    private readonly maxRequests = 60,
    private readonly windowMs = 60_000
  ) {}

  allow(now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    this.timestamps = this.timestamps.filter((ts) => ts > cutoff);
    if (this.timestamps.length >= this.maxRequests) {
      return false;
    }
    this.timestamps.push(now);
    return true;
  }

  reset() {
    this.timestamps = [];
  }
}

/**
 * Zero-Trust Model Context Protocol (MCP) JSON-RPC 2.0 Engine
 * konform zu MCP Specification `2026-07-28`:
 * - Stateless JSON-RPC 2.0
 * - `server/discover`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `prompts/list`, `prompts/get`
 * - Harte AI-Blinded-Firewall (notizspezifisch + konfigurierbare geschützte Tags)
 * - Human-in-the-Loop Freigabe-Warteschlange für Schreib-Tools
 * - Audit-Log mit 1-Klick-Rollback-Referenz
 */

export const MCP_SPEC_VERSION = '2026-07-28';

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: string | number;
  method: string;
  params?: Record<string, unknown>;
  meta?: {
    client?: string;
    authorization?: string;
    'Mcp-Method'?: string;
    'Mcp-Name'?: string;
  };
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number;
  meta: {
    protocolVersion: string;
    'Mcp-Method': string;
    'Mcp-Name'?: string;
  };
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
  };
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'vault_search',
    description:
      'Durchsucht sichtbare Tresor-Notizen nach Volltext, Tag, Objekttyp oder Ordner. AI-Blinded-Notizen sind unsichtbar.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Suchbegriff' },
        tag: { type: 'string', description: 'Optionaler Tag-Filter (z. B. #mcp)' },
        objectType: { type: 'string', description: 'Optionaler Objekttyp' },
        folder: { type: 'string', description: 'Optionaler Ordnername' },
      },
    },
  },
  {
    name: 'note_read',
    description:
      'Liest eine einzelne Notiz inkl. Blöcken, Eigenschaften und Backlinks als JSON oder Markdown.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Notiz-ID oder exakter Titel' },
        format: { type: 'string', enum: ['json', 'markdown'], default: 'json' },
      },
    },
  },
  {
    name: 'note_create',
    description: 'Erstellt eine neue Notiz inkl. Ordner, Objekttyp, Tags und Blöcken.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string' },
        folder: { type: 'string' },
        objectType: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        content: { type: 'string' },
      },
    },
  },
  {
    name: 'note_append_block',
    description: 'Hängt einen neuen Inhalts- oder Aufgaben-Block gezielt an eine bestehende Notiz an.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: 'object',
      required: ['noteId', 'content'],
      properties: {
        noteId: { type: 'string' },
        blockType: { type: 'string', enum: ['paragraph', 'todo', 'bullet', 'callout', 'h2'] },
        content: { type: 'string' },
      },
    },
  },
  {
    name: 'note_update_properties',
    description: 'Aktualisiert Status, Priorität, Tags oder Fälligkeitsdatum einer Notiz.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      required: ['noteId'],
      properties: {
        noteId: { type: 'string' },
        status: { type: 'string', enum: ['Entwurf', 'Aktiv', 'Wartend', 'Erledigt'] },
        priority: { type: 'string', enum: ['Niedrig', 'Mittel', 'Hoch'] },
        tags: { type: 'array', items: { type: 'string' } },
        dueDate: { type: 'string' },
      },
    },
  },
  {
    name: 'database_query',
    description: 'Führt strukturierte Filter- und Sortierabfragen über alle sichtbaren Tresor-Objekte aus.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        priority: { type: 'string' },
        objectType: { type: 'string' },
        tag: { type: 'string' },
      },
    },
  },
  {
    name: 'graph_neighbors',
    description: 'Erkundet verknüpfte Notizen und Backlinks ausgehend von einer Startnotiz bis Tiefe N.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      required: ['noteId'],
      properties: {
        noteId: { type: 'string' },
        depth: { type: 'number', default: 1 },
      },
    },
  },
  {
    name: 'daily_note_get_or_create',
    description: 'Ruft die Tagesnotiz für heute ab und sammelt offene Checklisten-Aufgaben aus sichtbaren Notizen.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'YYYY-MM-DD (Standard: heute)' },
      },
    },
  },
];

export const MCP_RESOURCES = [
  {
    uri: 'aether://vault/manifest',
    name: 'Tresor-Manifest',
    description: 'Überblick über Ordner, Objekttypen und sichtbare Dokumentanzahl.',
    mimeType: 'application/json',
  },
  {
    uri: 'aether://notes/index',
    name: 'Notizen-Index',
    description: 'Kompakter Katalog aller für KI freigegebenen Notizen.',
    mimeType: 'application/json',
  },
  {
    uri: 'aether://note/{id}',
    name: 'Notiz-Dokument',
    description: 'Vollständiges Markdown-Dokument einer freigegebenen Notiz.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'aether://graph/topology',
    name: 'Wissensgraph-Topologie',
    description: 'Knoten und gerichtete Wikilink-Kanten aller sichtbaren Notizen.',
    mimeType: 'application/json',
  },
  {
    uri: 'aether://tasks/due',
    name: 'Fällige Aufgaben & Erinnerungen',
    description: 'Offene Aufgaben und Erinnerungen außerhalb der KI-Sperrzone.',
    mimeType: 'application/json',
  },
];

export const MCP_PROMPTS = [
  {
    name: 'summarize_project',
    description: 'Erstellt eine strukturierte Projekt-Zusammenfassung inkl. offener Meilensteine.',
    arguments: [{ name: 'projectTitle', required: true }],
  },
  {
    name: 'extract_open_tasks',
    description: 'Extrahiert alle offenen Checklisten-Punkte nach Priorität sortiert.',
    arguments: [],
  },
  {
    name: 'find_knowledge_gaps',
    description: 'Identifiziert schwach vernetzte Wissensnotizen und fehlende Wikilinks.',
    arguments: [],
  },
  {
    name: 'weekly_review',
    description: 'Generiert einen strukturierten Wochenrückblick aus Tages- und Projektnotizen.',
    arguments: [],
  },
];

/**
 * Harte Zero-Trust-Prüfung: Ist eine Notiz vor KI-Agenten verborgen?
 */
export function isNoteAiBlinded(note: VaultNote, policy: McpPolicy): boolean {
  if (note.deleted) return true;
  if (note.aiBlinded) return true;
  const normalizedBlinded = new Set(
    policy.blindedTags.map((t) => t.trim().toLowerCase().replace(/^#/, ''))
  );
  return note.tags.some((tag) =>
    normalizedBlinded.has(tag.trim().toLowerCase().replace(/^#/, ''))
  );
}

export function getVisibleNotesForAgent(notes: VaultNote[], policy: McpPolicy): VaultNote[] {
  return notes.filter((n) => !isNoteAiBlinded(n, policy));
}

export interface McpExecutionContext {
  notes: VaultNote[];
  folders: Folder[];
  policy: McpPolicy;
  /** Sperrt alle MCP-Anfragen sofort, sobald der Tresor gesperrt ist */
  locked?: boolean;
  /** Erzwingt konstanten Bearer-Token-Abgleich für externe / window.aetherAPI-Clients */
  requireBearerAuth?: boolean;
  /** Optionaler Sliding-Window-Rate-Limiter */
  rateLimiter?: McpRateLimiter;
  onCreateNote: (input: {
    title: string;
    folderId: string;
    objectType: ObjectType;
    tags: string[];
    blocks: NoteBlock[];
  }) => { note: VaultNote; versionId: string };
  onAppendBlock: (
    noteId: string,
    block: NoteBlock
  ) => { note: VaultNote; versionId: string } | null;
  onUpdateProperties: (
    noteId: string,
    updates: {
      status?: NoteStatus;
      priority?: NotePriority;
      tags?: string[];
      dueDate?: string;
    }
  ) => { note: VaultNote; versionId: string } | null;
  onQueueApproval: (item: McpApprovalItem) => void;
  onAppendAudit: (entry: McpAuditEntry) => void;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function executeMcpRequest(
  request: JsonRpcRequest,
  ctx: McpExecutionContext
): JsonRpcResponse {
  const client = request.meta?.client ?? 'MCP-Inspector (Lokal)';
  const toolName =
    request.method === 'tools/call'
      ? String((request.params as { name?: string } | undefined)?.name ?? '')
      : undefined;

  const baseMeta = {
    protocolVersion: MCP_SPEC_VERSION,
    'Mcp-Method': typeof request?.method === 'string' ? request.method : 'invalid',
    ...(toolName ? { 'Mcp-Name': toolName } : {}),
  };

  // 0a. JSON-RPC 2.0 Envelope Check
  if (!request || request.jsonrpc !== '2.0' || typeof request.method !== 'string' || !request.method.trim()) {
    return {
      jsonrpc: '2.0',
      id: request?.id ?? 0,
      meta: baseMeta,
      error: {
        code: -32600,
        message: 'Ungültige JSON-RPC 2.0 Anfrage.',
      },
    };
  }

  // 0b. Tresor-Sperre: Zero-Trust blockiert sämtliche MCP-Zugriffe im gesperrten Zustand
  if (ctx.locked) {
    ctx.onAppendAudit({
      id: makeId('aud'),
      timestamp: Date.now(),
      client,
      method: request.method,
      toolName,
      status: 'blocked',
      summary: 'MCP-Zugriff blockiert: Tresor ist gesperrt.',
    });
    return {
      jsonrpc: '2.0',
      id: request.id,
      meta: baseMeta,
      error: {
        code: -32002,
        message: 'Zero-Trust Firewall: Tresor ist gesperrt. Bitte zuerst lokal entsperren.',
      },
    };
  }

  // 0c. Optionaler Bearer-Token-Abgleich (Konstantzeit)
  if (ctx.requireBearerAuth) {
    const authHeader = String(request.meta?.authorization ?? '').trim();
    const providedToken = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : authHeader;
    if (!providedToken || !constantTimeEqual(providedToken, ctx.policy.bearerToken)) {
      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: request.method,
        toolName,
        status: 'blocked',
        summary: 'MCP-Zugriff blockiert: Ungültiger oder fehlender Bearer-Token.',
      });
      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        error: {
          code: -32001,
          message: 'Authentifizierung fehlgeschlagen: Gültiger Bearer-Token erforderlich.',
        },
      };
    }
  }

  // 0d. Rate-Limiting gegen fehlerhafte oder übergriffige Agenten-Schleifen
  if (ctx.rateLimiter && !ctx.rateLimiter.allow()) {
    ctx.onAppendAudit({
      id: makeId('aud'),
      timestamp: Date.now(),
      client,
      method: request.method,
      toolName,
      status: 'blocked',
      summary: 'MCP-Zugriff gedrosselt: Rate-Limit überschritten.',
    });
    return {
      jsonrpc: '2.0',
      id: request.id,
      meta: baseMeta,
      error: {
        code: -32005,
        message: 'Rate-Limit überschritten (max. 60 Anfragen pro Minute).',
      },
    };
  }

  // Master-Schalter: Komplett aus
  if (ctx.policy.level === 'disabled') {
    ctx.onAppendAudit({
      id: makeId('aud'),
      timestamp: Date.now(),
      client,
      method: request.method,
      toolName,
      status: 'blocked',
      summary: 'MCP-Zugriff blockiert: Master-Schalter steht auf „Deaktiviert“.',
    });
    return {
      jsonrpc: '2.0',
      id: request.id,
      meta: baseMeta,
      error: {
        code: -32001,
        message: 'Zero-Trust Firewall: MCP-Server ist aktuell deaktiviert.',
      },
    };
  }

  const visibleNotes = getVisibleNotesForAgent(ctx.notes, ctx.policy);
  const folderNameById = Object.fromEntries(ctx.folders.map((f) => [f.id, f.name]));

  // 1. server/discover (MCP 2026-07-28)
  if (request.method === 'server/discover' || request.method === 'initialize') {
    ctx.onAppendAudit({
      id: makeId('aud'),
      timestamp: Date.now(),
      client,
      method: request.method,
      status: 'allowed',
      summary: `Server-Discovery (Spec ${MCP_SPEC_VERSION}, Modus: ${ctx.policy.level}).`,
    });
    return {
      jsonrpc: '2.0',
      id: request.id,
      meta: baseMeta,
      result: {
        protocolVersion: MCP_SPEC_VERSION,
        serverInfo: {
          name: 'Aether Vault Local MCP',
          version: '2.0.0',
          privacyMode: 'zero-trust-local-only',
          permissionLevel: ctx.policy.level,
          blindedTagsCount: ctx.policy.blindedTags.length,
        },
        capabilities: {
          tools: { listChanged: true },
          resources: { subscribe: false },
          prompts: { listChanged: false },
        },
      },
    };
  }

  // 2. tools/list
  if (request.method === 'tools/list') {
    ctx.onAppendAudit({
      id: makeId('aud'),
      timestamp: Date.now(),
      client,
      method: 'tools/list',
      status: 'allowed',
      summary: `${MCP_TOOLS.length} MCP-Tools bereitgestellt.`,
    });
    return {
      jsonrpc: '2.0',
      id: request.id,
      meta: baseMeta,
      result: { tools: MCP_TOOLS },
    };
  }

  // 3. resources/list
  if (request.method === 'resources/list') {
    ctx.onAppendAudit({
      id: makeId('aud'),
      timestamp: Date.now(),
      client,
      method: 'resources/list',
      status: 'allowed',
      summary: `${MCP_RESOURCES.length} MCP-Ressourcen aufgelistet.`,
    });
    return {
      jsonrpc: '2.0',
      id: request.id,
      meta: baseMeta,
      result: { resources: MCP_RESOURCES },
    };
  }

  // 4. resources/read
  if (request.method === 'resources/read') {
    const uri = String(request.params?.uri ?? '');
    if (uri === 'aether://vault/manifest') {
      const payload = {
        vault: 'Aether Vault',
        spec: MCP_SPEC_VERSION,
        visibleNotesCount: visibleNotes.length,
        folders: ctx.folders.map((f) => ({
          id: f.id,
          name: f.name,
          visibleCount: visibleNotes.filter((n) => n.folderId === f.id).length,
        })),
      };
      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'resources/read',
        status: 'allowed',
        summary: `Ressource ${uri} gelesen.`,
      });
      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(payload, null, 2) }],
        },
      };
    }

    if (uri === 'aether://notes/index') {
      const index = visibleNotes.map((n) => ({
        id: n.id,
        title: n.title,
        folder: folderNameById[n.folderId] ?? 'Alltag',
        objectType: n.objectType,
        status: n.status,
        priority: n.priority,
        tags: n.tags,
        updatedAt: new Date(n.updatedAt).toISOString(),
      }));
      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'resources/read',
        status: 'allowed',
        summary: `Notizen-Index (${index.length} sichtbare Notizen) gelesen.`,
      });
      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(index, null, 2) }],
        },
      };
    }

    if (uri.startsWith('aether://note/')) {
      const id = uri.replace('aether://note/', '').trim();
      const target = visibleNotes.find((n) => n.id === id || n.title.toLowerCase() === id.toLowerCase());
      if (!target) {
        ctx.onAppendAudit({
          id: makeId('aud'),
          timestamp: Date.now(),
          client,
          method: 'resources/read',
          status: 'blocked',
          summary: `Ressource ${uri} nicht gefunden oder in KI-Sperrzone.`,
        });
        return {
          jsonrpc: '2.0',
          id: request.id,
          meta: baseMeta,
          error: { code: -32004, message: 'Notiz nicht gefunden.' },
        };
      }
      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'resources/read',
        status: 'allowed',
        noteId: target.id,
        noteTitle: target.title,
        summary: `Notiz „${target.title}“ als Markdown gelesen.`,
      });
      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          contents: [
            {
              uri,
              mimeType: 'text/markdown',
              text: noteToMarkdown(target, folderNameById[target.folderId]),
            },
          ],
        },
      };
    }

    if (uri === 'aether://graph/topology') {
      const visibleTitles = new Map(visibleNotes.map((n) => [n.title.toLowerCase(), n.id]));
      const edges: { from: string; to: string; label: string }[] = [];
      for (const n of visibleNotes) {
        for (const link of extractWikilinksFromBlocks(n.blocks)) {
          const targetId = visibleTitles.get(link.toLowerCase());
          if (targetId && targetId !== n.id) {
            edges.push({ from: n.id, to: targetId, label: link });
          }
        }
      }
      const topology = {
        nodes: visibleNotes.map((n) => ({ id: n.id, title: n.title, type: n.objectType })),
        edges,
      };
      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'resources/read',
        status: 'allowed',
        summary: `Graph-Topologie (${topology.nodes.length} Knoten, ${edges.length} Kanten) gelesen.`,
      });
      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(topology, null, 2) }],
        },
      };
    }

    if (uri === 'aether://tasks/due') {
      const tasks = visibleNotes.flatMap((n) =>
        n.blocks
          .filter((b) => b.type === 'todo' && !b.checked)
          .map((b) => ({
            noteId: n.id,
            noteTitle: n.title,
            task: b.content,
            dueDate: n.dueDate ?? null,
            reminderAt: n.reminderAt ?? null,
            priority: n.priority,
          }))
      );
      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'resources/read',
        status: 'allowed',
        summary: `${tasks.length} offene Aufgaben abgerufen.`,
      });
      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(tasks, null, 2) }],
        },
      };
    }

    return {
      jsonrpc: '2.0',
      id: request.id,
      meta: baseMeta,
      error: { code: -32602, message: `Unbekannte Ressourcen-URI: ${uri}` },
    };
  }

  // 5. prompts/list & prompts/get
  if (request.method === 'prompts/list') {
    return {
      jsonrpc: '2.0',
      id: request.id,
      meta: baseMeta,
      result: { prompts: MCP_PROMPTS },
    };
  }

  if (request.method === 'prompts/get') {
    const promptName = String(request.params?.name ?? '');
    const args = (request.params?.arguments as Record<string, string> | undefined) ?? {};
    let message = '';
    if (promptName === 'summarize_project') {
      const title = args.projectTitle ?? 'Aktives Projekt';
      const match = visibleNotes.find((n) => n.title.toLowerCase().includes(title.toLowerCase()));
      message = match
        ? `Fasse das Projekt „${match.title}“ zusammen:\n\n${noteToMarkdown(match)}`
        : `Kein sichtbares Projekt zu „${title}“ gefunden.`;
    } else if (promptName === 'extract_open_tasks') {
      const open = visibleNotes.flatMap((n) =>
        n.blocks
          .filter((b) => b.type === 'todo' && !b.checked)
          .map((b) => `- [${n.priority}] (${n.title}): ${b.content}`)
      );
      message = `Offene Aufgaben aus ${visibleNotes.length} freigegebenen Notizen:\n${open.join('\n') || 'Keine offenen Aufgaben.'}`;
    } else if (promptName === 'find_knowledge_gaps') {
      const orphanNotes = visibleNotes
        .filter((n) => extractWikilinksFromBlocks(n.blocks).length === 0)
        .map((n) => `- ${n.title}`);
      message = `Notizen ohne ausgehende [[Wikilinks]]:\n${orphanNotes.join('\n') || 'Alle Notizen sind vernetzt.'}`;
    } else if (promptName === 'weekly_review') {
      message = `Wochenrückblick über ${visibleNotes.length} sichtbare Notizen: ${visibleNotes.map((n) => n.title).join(', ')}.`;
    } else {
      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        error: { code: -32602, message: `Unbekannter Prompt: ${promptName}` },
      };
    }

    ctx.onAppendAudit({
      id: makeId('aud'),
      timestamp: Date.now(),
      client,
      method: 'prompts/get',
      status: 'allowed',
      summary: `Prompt „${promptName}“ gerendert.`,
    });

    return {
      jsonrpc: '2.0',
      id: request.id,
      meta: baseMeta,
      result: {
        description: MCP_PROMPTS.find((p) => p.name === promptName)?.description,
        messages: [{ role: 'user', content: { type: 'text', text: message } }],
      },
    };
  }

  // 6. tools/call
  if (request.method === 'tools/call') {
    const name = String(request.params?.name ?? '');
    const args = (request.params?.arguments as Record<string, unknown> | undefined) ?? {};

    // Read-only tools
    if (name === 'vault_search') {
      const q = String(args.query ?? '').toLowerCase().trim();
      const tagFilter = String(args.tag ?? '').toLowerCase().replace(/^#/, '').trim();
      const typeFilter = String(args.objectType ?? '').toLowerCase().trim();
      const folderFilter = String(args.folder ?? '').toLowerCase().trim();

      const matches = visibleNotes
        .filter((n) => {
          if (tagFilter && !n.tags.some((t) => t.toLowerCase().replace(/^#/, '') === tagFilter)) {
            return false;
          }
          if (typeFilter && n.objectType.toLowerCase() !== typeFilter) return false;
          if (folderFilter && (folderNameById[n.folderId] ?? '').toLowerCase() !== folderFilter) {
            return false;
          }
          if (!q) return true;
          const haystack = `${n.title}\n${n.tags.join(' ')}\n${extractPlainTextFromBlocks(n.blocks)}`.toLowerCase();
          return haystack.includes(q);
        })
        .map((n) => ({
          id: n.id,
          title: n.title,
          folder: folderNameById[n.folderId] ?? 'Alltag',
          objectType: n.objectType,
          status: n.status,
          priority: n.priority,
          tags: n.tags,
          snippet: extractPlainTextFromBlocks(n.blocks).slice(0, 140),
        }));

      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'tools/call',
        toolName: 'vault_search',
        status: 'allowed',
        summary: `Suche „${q || '*'}“ lieferte ${matches.length} Treffer (KI-Sperrzone gefiltert).`,
      });

      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ count: matches.length, matches }, null, 2) }],
          structuredContent: { count: matches.length, matches },
        },
      };
    }

    if (name === 'note_read') {
      const id = String(args.id ?? '').trim();
      const format = String(args.format ?? 'json');
      const note = visibleNotes.find(
        (n) => n.id === id || n.title.toLowerCase() === id.toLowerCase()
      );
      if (!note) {
        ctx.onAppendAudit({
          id: makeId('aud'),
          timestamp: Date.now(),
          client,
          method: 'tools/call',
          toolName: 'note_read',
          status: 'blocked',
          summary: `Lesezugriff auf „${id}“ ohne Treffer (nicht vorhanden oder AI-Blinded).`,
        });
        return {
          jsonrpc: '2.0',
          id: request.id,
          meta: baseMeta,
          error: { code: -32004, message: 'Notiz nicht gefunden.' },
        };
      }

      const backlinks = visibleNotes
        .filter((other) =>
          extractWikilinksFromBlocks(other.blocks).some(
            (l) => l.toLowerCase() === note.title.toLowerCase()
          )
        )
        .map((other) => ({ id: other.id, title: other.title }));

      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'tools/call',
        toolName: 'note_read',
        status: 'allowed',
        noteId: note.id,
        noteTitle: note.title,
        summary: `Notiz „${note.title}“ gelesen (${format}).`,
      });

      if (format === 'markdown') {
        return {
          jsonrpc: '2.0',
          id: request.id,
          meta: baseMeta,
          result: {
            content: [
              { type: 'text', text: noteToMarkdown(note, folderNameById[note.folderId]) },
            ],
            structuredContent: { id: note.id, title: note.title, backlinks },
          },
        };
      }

      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  id: note.id,
                  title: note.title,
                  folder: folderNameById[note.folderId] ?? 'Alltag',
                  objectType: note.objectType,
                  status: note.status,
                  priority: note.priority,
                  tags: note.tags,
                  blocks: note.blocks,
                  backlinks,
                },
                null,
                2
              ),
            },
          ],
        },
      };
    }

    if (name === 'database_query') {
      const status = String(args.status ?? '').toLowerCase();
      const priority = String(args.priority ?? '').toLowerCase();
      const objectType = String(args.objectType ?? '').toLowerCase();
      const tag = String(args.tag ?? '').toLowerCase().replace(/^#/, '');

      const rows = visibleNotes
        .filter((n) => {
          if (status && n.status.toLowerCase() !== status) return false;
          if (priority && n.priority.toLowerCase() !== priority) return false;
          if (objectType && n.objectType.toLowerCase() !== objectType) return false;
          if (tag && !n.tags.some((t) => t.toLowerCase().replace(/^#/, '') === tag)) return false;
          return true;
        })
        .map((n) => ({
          id: n.id,
          title: n.title,
          folder: folderNameById[n.folderId] ?? 'Alltag',
          objectType: n.objectType,
          status: n.status,
          priority: n.priority,
          dueDate: n.dueDate ?? null,
          tags: n.tags,
        }));

      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'tools/call',
        toolName: 'database_query',
        status: 'allowed',
        summary: `Datenbankabfrage lieferte ${rows.length} Objekte.`,
      });

      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ count: rows.length, rows }, null, 2) }],
          structuredContent: { count: rows.length, rows },
        },
      };
    }

    if (name === 'graph_neighbors') {
      const startId = String(args.noteId ?? '').trim();
      const maxDepth = Math.min(Math.max(Number(args.depth ?? 1), 1), 3);
      const start = visibleNotes.find(
        (n) => n.id === startId || n.title.toLowerCase() === startId.toLowerCase()
      );
      if (!start) {
        return {
          jsonrpc: '2.0',
          id: request.id,
          meta: baseMeta,
          error: { code: -32004, message: 'Startnotiz nicht gefunden.' },
        };
      }

      const visited = new Set<string>([start.id]);
      const queue: { note: VaultNote; depth: number }[] = [{ note: start, depth: 0 }];
      const neighbors: { id: string; title: string; depth: number; relation: string }[] = [];

      while (queue.length > 0) {
        const current = queue.shift()!;
        if (current.depth >= maxDepth) continue;

        const outLinks = extractWikilinksFromBlocks(current.note.blocks).map((l) =>
          l.toLowerCase()
        );
        for (const candidate of visibleNotes) {
          if (visited.has(candidate.id)) continue;
          const isOutgoing = outLinks.includes(candidate.title.toLowerCase());
          const isIncoming = extractWikilinksFromBlocks(candidate.blocks).some(
            (l) => l.toLowerCase() === current.note.title.toLowerCase()
          );
          if (isOutgoing || isIncoming) {
            visited.add(candidate.id);
            neighbors.push({
              id: candidate.id,
              title: candidate.title,
              depth: current.depth + 1,
              relation: isOutgoing && isIncoming ? 'bidirektional' : isOutgoing ? 'ausgehend' : 'eingehend',
            });
            queue.push({ note: candidate, depth: current.depth + 1 });
          }
        }
      }

      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'tools/call',
        toolName: 'graph_neighbors',
        status: 'allowed',
        noteId: start.id,
        noteTitle: start.title,
        summary: `${neighbors.length} Graph-Nachbarn für „${start.title}“ (Tiefe ${maxDepth}).`,
      });

      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ root: { id: start.id, title: start.title }, neighbors }, null, 2),
            },
          ],
        },
      };
    }

    if (name === 'daily_note_get_or_create') {
      const today = String(args.date ?? new Date().toISOString().slice(0, 10));
      const daily = visibleNotes.find((n) => n.dailyDate === today);
      const openTasks = visibleNotes.flatMap((n) =>
        n.blocks
          .filter((b) => b.type === 'todo' && !b.checked)
          .map((b) => ({ noteTitle: n.title, task: b.content }))
      );

      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'tools/call',
        toolName: 'daily_note_get_or_create',
        status: 'allowed',
        summary: `Tagesnotiz-Status für ${today} mit ${openTasks.length} offenen Aufgaben abgerufen.`,
      });

      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  date: today,
                  dailyNote: daily ? { id: daily.id, title: daily.title } : null,
                  openTasks,
                },
                null,
                2
              ),
            },
          ],
        },
      };
    }

    // Write tools: check permission policy!
    if (
      name === 'note_create' ||
      name === 'note_append_block' ||
      name === 'note_update_properties'
    ) {
      if (ctx.policy.level === 'read-only') {
        ctx.onAppendAudit({
          id: makeId('aud'),
          timestamp: Date.now(),
          client,
          method: 'tools/call',
          toolName: name,
          status: 'blocked',
          summary: `Schreibzugriff „${name}“ abgelehnt (Modus: Nur Lesen).`,
        });
        return {
          jsonrpc: '2.0',
          id: request.id,
          meta: baseMeta,
          error: {
            code: -32003,
            message: 'Zero-Trust Firewall: Schreib-Tools sind im Modus „Nur Lesen“ gesperrt.',
          },
        };
      }

      // Strenge Parameter-Validierung für alle Schreib-Tools
      const paramError = validateWriteToolParams(name, args);
      if (paramError) {
        ctx.onAppendAudit({
          id: makeId('aud'),
          timestamp: Date.now(),
          client,
          method: 'tools/call',
          toolName: name,
          status: 'error',
          summary: `Ungültige Parameter für „${name}“: ${paramError}`,
        });
        return {
          jsonrpc: '2.0',
          id: request.id,
          meta: baseMeta,
          error: { code: -32602, message: paramError },
        };
      }

      // Check AI-Blinded guard for existing target note
      if (name === 'note_append_block' || name === 'note_update_properties') {
        const targetId = String(args.noteId ?? '');
        const visibleTarget = visibleNotes.find(
          (n) => n.id === targetId || n.title.toLowerCase() === targetId.toLowerCase()
        );
        if (!visibleTarget) {
          ctx.onAppendAudit({
            id: makeId('aud'),
            timestamp: Date.now(),
            client,
            method: 'tools/call',
            toolName: name,
            status: 'blocked',
            summary: `Schreibzugriff auf „${targetId}“ blockiert (nicht gefunden oder AI-Blinded).`,
          });
          return {
            jsonrpc: '2.0',
            id: request.id,
            meta: baseMeta,
            error: { code: -32004, message: 'Zielnotiz nicht gefunden.' },
          };
        }
      }

      // Human-in-the-Loop Approval Queue
      if (ctx.policy.level === 'approval') {
        const approvalItem = buildApprovalItem(name, args, client, visibleNotes);
        ctx.onQueueApproval(approvalItem);
        ctx.onAppendAudit({
          id: makeId('aud'),
          timestamp: Date.now(),
          client,
          method: 'tools/call',
          toolName: name,
          status: 'queued',
          noteId: approvalItem.targetNoteId,
          noteTitle: approvalItem.targetNoteTitle,
          summary: `Schreibaktion „${name}“ in Freigabe-Warteschlange eingereiht (Human-in-the-Loop).`,
        });
        return {
          jsonrpc: '2.0',
          id: request.id,
          meta: baseMeta,
          result: {
            status: 'pending_human_approval',
            approvalId: approvalItem.id,
            message:
              'Änderung wartet auf manuelle Freigabe durch den Nutzer in der Aether-Vault-Warteschlange.',
            diffPreview: approvalItem.diffPreview,
          },
        };
      }

      // Full access: execute immediately & log rollback version
      const outcome = applyWriteToolDirectly(name, args, ctx, visibleNotes);
      if (!outcome) {
        return {
          jsonrpc: '2.0',
          id: request.id,
          meta: baseMeta,
          error: { code: -32602, message: 'Schreibaktion konnte nicht angewendet werden.' },
        };
      }
      ctx.onAppendAudit({
        id: makeId('aud'),
        timestamp: Date.now(),
        client,
        method: 'tools/call',
        toolName: name,
        status: 'allowed',
        noteId: outcome.note.id,
        noteTitle: outcome.note.title,
        rollbackVersionId: outcome.versionId,
        summary: `Schreibaktion „${name}“ direkt auf „${outcome.note.title}“ ausgeführt.`,
      });
      return {
        jsonrpc: '2.0',
        id: request.id,
        meta: baseMeta,
        result: {
          status: 'applied',
          noteId: outcome.note.id,
          title: outcome.note.title,
          rollbackVersionId: outcome.versionId,
        },
      };
    }

    return {
      jsonrpc: '2.0',
      id: request.id,
      meta: baseMeta,
      error: { code: -32601, message: `Unbekanntes Tool: ${name}` },
    };
  }

  return {
    jsonrpc: '2.0',
    id: request.id,
    meta: baseMeta,
    error: { code: -32601, message: `Unbekannte MCP-Methode: ${request.method}` },
  };
}

function buildApprovalItem(
  toolName: 'note_create' | 'note_append_block' | 'note_update_properties',
  args: Record<string, unknown>,
  client: string,
  visibleNotes: VaultNote[]
): McpApprovalItem {
  if (toolName === 'note_create') {
    const title = String(args.title ?? 'Neue Agenten-Notiz');
    const content = String(args.content ?? '');
    return {
      id: makeId('apr'),
      timestamp: Date.now(),
      client,
      toolName,
      params: args,
      targetNoteTitle: title,
      diffPreview: {
        before: '(Neue Notiz im Tresor)',
        after: `+ Titel: ${title}\n+ Inhalt: ${content || '(leer)'}`,
      },
      status: 'pending',
    };
  }

  const targetId = String(args.noteId ?? '');
  const target = visibleNotes.find(
    (n) => n.id === targetId || n.title.toLowerCase() === targetId.toLowerCase()
  );

  if (toolName === 'note_append_block') {
    const blockType = String(args.blockType ?? 'paragraph');
    const content = String(args.content ?? '');
    return {
      id: makeId('apr'),
      timestamp: Date.now(),
      client,
      toolName,
      params: { ...args, noteId: target?.id ?? targetId },
      targetNoteId: target?.id,
      targetNoteTitle: target?.title ?? targetId,
      diffPreview: {
        before: `Bestehende Blöcke: ${target?.blocks.length ?? 0}`,
        after: `+ [${blockType}] ${content}`,
      },
      status: 'pending',
    };
  }

  return {
    id: makeId('apr'),
    timestamp: Date.now(),
    client,
    toolName: 'note_update_properties',
    params: { ...args, noteId: target?.id ?? targetId },
    targetNoteId: target?.id,
    targetNoteTitle: target?.title ?? targetId,
    diffPreview: {
      before: `Status: ${target?.status ?? '-'} · Priorität: ${target?.priority ?? '-'} · Tags: ${(target?.tags ?? []).join(', ')}`,
      after: `Status: ${String(args.status ?? target?.status ?? '-')} · Priorität: ${String(args.priority ?? target?.priority ?? '-')} · Tags: ${Array.isArray(args.tags) ? args.tags.join(', ') : (target?.tags ?? []).join(', ')}`,
    },
    status: 'pending',
  };
}

function validateWriteToolParams(
  toolName: 'note_create' | 'note_append_block' | 'note_update_properties',
  args: Record<string, unknown>
): string | null {
  if (toolName === 'note_create') {
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title || title.length > MAX_TITLE_LENGTH) {
      return `Titel ist erforderlich (1–${MAX_TITLE_LENGTH} Zeichen).`;
    }
    if (
      args.objectType !== undefined &&
      !(VALID_OBJECT_TYPES as readonly string[]).includes(String(args.objectType))
    ) {
      return `Ungültiger Objekttyp: „${String(args.objectType)}“.`;
    }
    if (args.content !== undefined && typeof args.content !== 'string') {
      return 'Inhalt muss ein Text sein.';
    }
    return null;
  }

  if (typeof args.noteId !== 'string' || !args.noteId.trim()) {
    return 'Parameter „noteId“ ist erforderlich.';
  }

  if (toolName === 'note_append_block') {
    if (typeof args.content !== 'string' || !args.content.trim()) {
      return 'Parameter „content“ darf nicht leer sein.';
    }
    if (
      args.blockType !== undefined &&
      !(ALLOWED_APPEND_BLOCK_TYPES as readonly string[]).includes(String(args.blockType))
    ) {
      return `Nicht unterstützter Block-Typ: „${String(args.blockType)}“.`;
    }
    return null;
  }

  if (
    args.status !== undefined &&
    !(VALID_STATUSES as readonly string[]).includes(String(args.status))
  ) {
    return `Ungültiger Status: „${String(args.status)}“.`;
  }
  if (
    args.priority !== undefined &&
    !(VALID_PRIORITIES as readonly string[]).includes(String(args.priority))
  ) {
    return `Ungültige Priorität: „${String(args.priority)}“.`;
  }
  if (args.dueDate !== undefined && !isValidIsoDate(args.dueDate)) {
    return 'Fälligkeitsdatum muss das Format YYYY-MM-DD besitzen.';
  }
  return null;
}

export function applyWriteToolDirectly(
  toolName: 'note_create' | 'note_append_block' | 'note_update_properties',
  args: Record<string, unknown>,
  ctx: McpExecutionContext,
  visibleNotes: VaultNote[]
): { note: VaultNote; versionId: string } | null {
  if (toolName === 'note_create') {
    const folderName = clampString(args.folder, 80, 'Projekte').toLowerCase();
    const folder =
      ctx.folders.find((f) => f.name.toLowerCase() === folderName) ?? ctx.folders[0];
    const content = clampString(args.content, MAX_TEXT_LENGTH, '');
    const tags = Array.isArray(args.tags) ? sanitizeTagList(args.tags) : ['ki-agent'];

    return ctx.onCreateNote({
      title: clampString(args.title, MAX_TITLE_LENGTH, 'Neue Agenten-Notiz').trim() || 'Neue Agenten-Notiz',
      folderId: folder?.id ?? 'folder-projekte',
      objectType: sanitizeEnum<ObjectType>(args.objectType, VALID_OBJECT_TYPES, 'Notiz'),
      tags,
      blocks: [
        {
          id: makeId('blk'),
          type: 'paragraph',
          content: content || 'Erstellt über lokale Zero-Trust MCP-Schnittstelle.',
        },
      ],
    });
  }

  const targetId = clampString(args.noteId, 160, '');
  const target = visibleNotes.find(
    (n) => n.id === targetId || n.title.toLowerCase() === targetId.toLowerCase()
  );
  if (!target) return null;

  if (toolName === 'note_append_block') {
    const blockType = sanitizeEnum(
      args.blockType,
      ALLOWED_APPEND_BLOCK_TYPES,
      'paragraph'
    ) as NoteBlock['type'];
    return ctx.onAppendBlock(target.id, {
      id: makeId('blk'),
      type: blockType,
      content: clampString(args.content, MAX_TEXT_LENGTH, ''),
      checked: blockType === 'todo' ? false : undefined,
      calloutTone: blockType === 'callout' ? 'info' : undefined,
    });
  }

  return ctx.onUpdateProperties(target.id, {
    status: args.status ? sanitizeEnum<NoteStatus>(args.status, VALID_STATUSES, target.status) : undefined,
    priority: args.priority
      ? sanitizeEnum<NotePriority>(args.priority, VALID_PRIORITIES, target.priority)
      : undefined,
    tags: Array.isArray(args.tags) ? sanitizeTagList(args.tags) : undefined,
    dueDate: isValidIsoDate(args.dueDate) ? args.dueDate : undefined,
  });
}

/**
 * Konfigurations-Generatoren für lokale & externe KI-Agenten (100% Loopback)
 */
export function generateMcpClientConfigs(policy: McpPolicy) {
  const endpoint = `http://127.0.0.1:${policy.port}/mcp`;

  const claudeDesktopStdio = JSON.stringify(
    {
      mcpServers: {
        'aether-vault': {
          command: 'aether-vault-mcp',
          args: ['--stdio', '--vault', '~/AetherVault'],
          env: {
            AETHER_MCP_SPEC: MCP_SPEC_VERSION,
            AETHER_MCP_TOKEN: policy.bearerToken,
            AETHER_PERMISSION_LEVEL: policy.level,
          },
        },
      },
    },
    null,
    2
  );

  const streamableHttpConfig = JSON.stringify(
    {
      mcpServers: {
        'aether-vault-http': {
          transport: 'streamable-http',
          url: endpoint,
          headers: {
            Authorization: `Bearer ${policy.bearerToken}`,
            'MCP-Protocol-Version': MCP_SPEC_VERSION,
          },
        },
      },
    },
    null,
    2
  );

  const ollamaToolsSchema = JSON.stringify(
    {
      endpoint: policy.ollamaEndpoint,
      model: 'qwen2.5:14b',
      tools: MCP_TOOLS.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema,
        },
      })),
    },
    null,
    2
  );

  const openApiSpec = JSON.stringify(
    {
      openapi: '3.1.0',
      info: {
        title: 'Aether Vault Local Agent API',
        version: '2.0.0',
        description: `Lokale Zero-Trust Loopback-API (MCP ${MCP_SPEC_VERSION})`,
      },
      servers: [{ url: `http://127.0.0.1:${policy.port}` }],
      paths: {
        '/mcp': {
          post: {
            summary: 'Stateless MCP JSON-RPC 2.0 Endpunkt',
            security: [{ bearerAuth: [] }],
          },
        },
        '/api/v1/notes': {
          get: { summary: 'Sichtbare Notizen auflisten (AI-Blinded gefiltert)' },
          post: { summary: 'Notiz erstellen (Human-in-the-Loop geschützt)' },
        },
      },
    },
    null,
    2
  );

  return {
    claudeDesktopStdio,
    streamableHttpConfig,
    ollamaToolsSchema,
    openApiSpec,
  };
}
