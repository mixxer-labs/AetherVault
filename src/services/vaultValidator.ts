import type {
  BlockType,
  CalloutTone,
  CanvasEdge,
  CanvasNode,
  CardTint,
  Folder,
  NoteBlock,
  NotePriority,
  NoteStatus,
  NoteVersion,
  ObjectType,
  VaultNote,
  VaultSnapshot,
} from '../types';
import type { EncryptedEnvelope } from './cryptoVault';

/**
 * Zentrale Eingabe-Validierung & Härtung für alle Schnittstellen:
 * - P2P-Snapshots (WebRTC & BroadcastChannel)
 * - Verschlüsselte .aether-Archive
 * - Markdown-Importe
 * - Zero-Trust MCP JSON-RPC Parameter
 * - Lokale Loopback-URLs
 */

export const VALID_OBJECT_TYPES: readonly ObjectType[] = [
  'Notiz',
  'Projekt',
  'Aufgabe',
  'Wissen',
  'Meeting',
  'Buch',
] as const;

export const VALID_STATUSES: readonly NoteStatus[] = [
  'Entwurf',
  'Aktiv',
  'Wartend',
  'Erledigt',
] as const;

export const VALID_PRIORITIES: readonly NotePriority[] = [
  'Niedrig',
  'Mittel',
  'Hoch',
] as const;

export const VALID_TINTS: readonly CardTint[] = [
  'neutral',
  'sky',
  'indigo',
  'emerald',
  'amber',
  'rose',
  'violet',
] as const;

export const VALID_BLOCK_TYPES: readonly BlockType[] = [
  'paragraph',
  'h1',
  'h2',
  'h3',
  'todo',
  'bullet',
  'numbered',
  'quote',
  'divider',
  'toggle',
  'callout',
  'code',
  'columns',
  'table',
  'sketch',
] as const;

export const VALID_CALLOUT_TONES: readonly CalloutTone[] = [
  'info',
  'idea',
  'warning',
  'success',
] as const;

export const MIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_PBKDF2_ITERATIONS = 1_000_000;
export const MAX_SNAPSHOT_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_NOTES_PER_SNAPSHOT = 2_000;
export const MAX_BLOCKS_PER_NOTE = 500;
export const MAX_TEXT_LENGTH = 50_000;
export const MAX_TITLE_LENGTH = 240;
export const MAX_TAGS_PER_NOTE = 25;
export const MAX_SKETCH_DATA_URL_LENGTH = 2 * 1024 * 1024; // 2 MB

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Prototype-Pollution-sicheres JSON-Parsing mit Größenlimit.
 */
export function safeJsonParse<T = unknown>(
  raw: string,
  maxBytes = MAX_SNAPSHOT_BYTES
): { ok: true; value: T } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Eingabe ist kein gültiger Text.' };
  }
  if (raw.length > maxBytes) {
    return { ok: false, error: 'Datenpaket überschreitet das zulässige Größenlimit.' };
  }
  try {
    const parsed = JSON.parse(raw, (key, value) => {
      if (FORBIDDEN_KEYS.has(key)) return undefined;
      return value;
    }) as T;
    return { ok: true, value: parsed };
  } catch {
    return { ok: false, error: 'Ungültiges JSON-Format.' };
  }
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function clampString(value: unknown, maxLen = MAX_TEXT_LENGTH, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

export function sanitizeEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function isValidIsoDateTime(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?Z?)?$/.test(value);
}

export function sanitizeTagList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item
      .trim()
      .replace(/^#+/, '')
      .replace(/[\r\n\t]/g, '')
      .slice(0, 48);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
      if (out.length >= MAX_TAGS_PER_NOTE) break;
    }
  }
  return out;
}

/**
 * Erlaubt ausschließlich Raster-Skizzen als Base64-Data-URL (PNG, JPEG, WEBP).
 * Blockiert SVG (Script-Risiko) und beliebige Protokolle (javascript:, http:, etc.).
 */
export function isSafeSketchDataUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length === 0 || url.length > MAX_SKETCH_DATA_URL_LENGTH) {
    return false;
  }
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url);
}

/**
 * Strenge Validierung von lokalen Loopback-Adressen (Zero-Cloud + SSRF-Schutz).
 * Erlaubt nur http:// oder https:// auf 127.0.0.1, localhost oder [::1] ohne URL-Credentials.
 */
export function validateLoopbackUrl(
  rawUrl: string
): { ok: true; normalized: string } | { ok: false; error: string } {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0 || rawUrl.length > 512) {
    return { ok: false, error: 'Ungültige oder zu lange URL.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Ungültige URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Nur http:// oder https:// sind für lokale Loopback-Tests erlaubt.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: 'Zugangsdaten in der URL sind aus Sicherheitsgründen nicht erlaubt.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]') {
    return {
      ok: false,
      error:
        'Aus Datenschutzgründen sind ausschließlich lokale Loopback-Adressen (127.0.0.1 / localhost) erlaubt.',
    };
  }

  if (parsed.port) {
    const portNum = Number(parsed.port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return { ok: false, error: 'Ungültiger Port.' };
    }
  }

  return { ok: true, normalized: parsed.toString() };
}

/**
 * Validiert ein AES-256-GCM EncryptedEnvelope vor der Entschlüsselung
 * (Schutz gegen KDF-Downgrade und CPU-DoS durch extreme Iterationszahlen).
 */
export function validateEncryptedEnvelope(
  raw: unknown
): { ok: true; envelope: EncryptedEnvelope } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Verschlüsselungs-Container ist ungültig.' };
  }
  if (raw.alg !== 'AES-256-GCM' || raw.kdf !== 'PBKDF2-SHA256') {
    return { ok: false, error: 'Nicht unterstütztes Verschlüsselungsformat.' };
  }
  const iterations = Number(raw.iterations);
  if (
    !Number.isInteger(iterations) ||
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    return {
      ok: false,
      error: `Ungültige PBKDF2-Iterationen (erlaubt: ${MIN_PBKDF2_ITERATIONS.toLocaleString('de-DE')}–${MAX_PBKDF2_ITERATIONS.toLocaleString('de-DE')}).`,
    };
  }
  if (typeof raw.saltHex !== 'string' || !/^[0-9a-fA-F]{32,64}$/.test(raw.saltHex)) {
    return { ok: false, error: 'Ungültiger Salt-Wert.' };
  }
  if (typeof raw.ivHex !== 'string' || !/^[0-9a-fA-F]{24}$/.test(raw.ivHex)) {
    return { ok: false, error: 'Ungültiger AES-GCM Initialisierungsvektor (96-Bit erwartet).' };
  }
  if (
    typeof raw.ciphertextBase64 !== 'string' ||
    raw.ciphertextBase64.length === 0 ||
    raw.ciphertextBase64.length > MAX_SNAPSHOT_BYTES * 1.5
  ) {
    return { ok: false, error: 'Ungültige verschlüsselte Nutzdaten.' };
  }
  return {
    ok: true,
    envelope: {
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations,
      saltHex: raw.saltHex,
      ivHex: raw.ivHex,
      ciphertextBase64: raw.ciphertextBase64,
      version: typeof raw.version === 'number' ? raw.version : 1,
    },
  };
}

export function sanitizeNoteBlock(raw: unknown, fallbackId: string): NoteBlock | null {
  if (!isPlainObject(raw)) return null;
  const type = sanitizeEnum<BlockType>(raw.type, VALID_BLOCK_TYPES, 'paragraph');
  const id = clampString(raw.id, 80, fallbackId) || fallbackId;
  const content = clampString(raw.content, MAX_TEXT_LENGTH, '');

  const block: NoteBlock = { id, type, content };

  if (type === 'todo') {
    block.checked = Boolean(raw.checked);
  }
  if (type === 'toggle') {
    block.toggleContent = clampString(raw.toggleContent, MAX_TEXT_LENGTH, '');
    block.toggleOpen = Boolean(raw.toggleOpen);
  }
  if (type === 'callout') {
    block.calloutTone = sanitizeEnum<CalloutTone>(raw.calloutTone, VALID_CALLOUT_TONES, 'info');
  }
  if (type === 'code') {
    block.language = clampString(raw.language, 32, 'text').replace(/[^a-zA-Z0-9_+#-]/g, '');
  }
  if (type === 'columns') {
    block.leftColumn = clampString(raw.leftColumn, MAX_TEXT_LENGTH, '');
    block.rightColumn = clampString(raw.rightColumn, MAX_TEXT_LENGTH, '');
  }
  if (type === 'table' && Array.isArray(raw.tableData)) {
    block.tableData = raw.tableData
      .slice(0, 100)
      .filter((row): row is unknown[] => Array.isArray(row))
      .map((row) => row.slice(0, 20).map((cell) => clampString(cell, 500, '')));
  }
  if (type === 'sketch' && isSafeSketchDataUrl(raw.sketchDataUrl)) {
    block.sketchDataUrl = raw.sketchDataUrl;
  }

  return block;
}

function sanitizeNoteVersions(raw: unknown): NoteVersion[] {
  if (!Array.isArray(raw)) return [];
  const validAuthors: NoteVersion['author'][] = ['Nutzer', 'KI-Agent', 'Auto-Snapshot', 'Rollback'];
  const out: NoteVersion[] = [];
  for (let i = 0; i < Math.min(raw.length, 30); i++) {
    const v = raw[i];
    if (!isPlainObject(v)) continue;
    const blocks = Array.isArray(v.blocks)
      ? v.blocks
          .slice(0, MAX_BLOCKS_PER_NOTE)
          .map((b, idx) => sanitizeNoteBlock(b, `vblk_${i}_${idx}`))
          .filter((b): b is NoteBlock => b !== null)
      : [];
    out.push({
      id: clampString(v.id, 80, `ver_${i}`),
      timestamp: typeof v.timestamp === 'number' && Number.isFinite(v.timestamp) ? v.timestamp : Date.now(),
      label: clampString(v.label, 120, 'Snapshot'),
      author: sanitizeEnum(v.author, validAuthors, 'Auto-Snapshot'),
      title: clampString(v.title, MAX_TITLE_LENGTH, 'Notiz'),
      blocks,
      tags: sanitizeTagList(v.tags),
      status: sanitizeEnum(v.status, VALID_STATUSES, 'Aktiv'),
      priority: sanitizeEnum(v.priority, VALID_PRIORITIES, 'Mittel'),
    });
  }
  return out;
}

export function sanitizeVaultNote(raw: unknown, fallbackFolderId: string): VaultNote | null {
  if (!isPlainObject(raw)) return null;
  const id = clampString(raw.id, 100, '').trim();
  if (!id) return null;

  const rawBlocks = Array.isArray(raw.blocks) ? raw.blocks.slice(0, MAX_BLOCKS_PER_NOTE) : [];
  const blocks = rawBlocks
    .map((b, idx) => sanitizeNoteBlock(b, `${id}_b_${idx}`))
    .filter((b): b is NoteBlock => b !== null);

  if (blocks.length === 0) {
    blocks.push({ id: `${id}_b_0`, type: 'paragraph', content: '' });
  }

  const now = Date.now();
  const icon = typeof raw.icon === 'string' && raw.icon.trim() ? raw.icon.trim().slice(0, 8) : undefined;

  return {
    id,
    title: clampString(raw.title, MAX_TITLE_LENGTH, 'Unbenannte Notiz') || 'Unbenannte Notiz',
    icon,
    folderId: clampString(raw.folderId, 80, fallbackFolderId) || fallbackFolderId,
    objectType: sanitizeEnum(raw.objectType, VALID_OBJECT_TYPES, 'Notiz'),
    status: sanitizeEnum(raw.status, VALID_STATUSES, 'Aktiv'),
    priority: sanitizeEnum(raw.priority, VALID_PRIORITIES, 'Mittel'),
    tags: sanitizeTagList(raw.tags),
    pinned: Boolean(raw.pinned),
    tint: sanitizeEnum(raw.tint, VALID_TINTS, 'neutral'),
    aiBlinded: Boolean(raw.aiBlinded),
    dueDate: isValidIsoDate(raw.dueDate) ? raw.dueDate : undefined,
    reminderAt: isValidIsoDateTime(raw.reminderAt) ? raw.reminderAt : undefined,
    reminderFired: Boolean(raw.reminderFired),
    isDailyNote: Boolean(raw.isDailyNote),
    dailyDate: isValidIsoDate(raw.dailyDate) ? raw.dailyDate : undefined,
    blocks,
    versions: sanitizeNoteVersions(raw.versions),
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
    version:
      typeof raw.version === 'number' && Number.isInteger(raw.version) && raw.version > 0
        ? raw.version
        : 1,
    deleted: raw.deleted ? true : undefined,
    deletedAt:
      typeof raw.deletedAt === 'number' && Number.isFinite(raw.deletedAt)
        ? raw.deletedAt
        : undefined,
  };
}

/**
 * Validiert & bereinigt einen eingehenden VaultSnapshot (P2P, Tab-Mesh, .aether-Import).
 */
export function sanitizeIncomingSnapshot(
  raw: unknown
): { ok: true; snapshot: Pick<VaultSnapshot, 'folders' | 'notes' | 'canvasNodes' | 'canvasEdges'> } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Snapshot-Struktur ist ungültig.' };
  }

  const folders: Folder[] = [];
  if (Array.isArray(raw.folders)) {
    for (const f of raw.folders.slice(0, 200)) {
      if (!isPlainObject(f)) continue;
      const id = clampString(f.id, 80, '').trim();
      const name = clampString(f.name, 80, '').trim();
      if (!id || !name) continue;
      folders.push({
        id,
        name,
        icon: clampString(f.icon, 24, 'folder'),
        createdAt: typeof f.createdAt === 'number' && Number.isFinite(f.createdAt) ? f.createdAt : Date.now(),
      });
    }
  }

  const defaultFolderId = folders[0]?.id ?? 'folder-alltag';
  const notes: VaultNote[] = [];
  if (Array.isArray(raw.notes)) {
    for (const n of raw.notes.slice(0, MAX_NOTES_PER_SNAPSHOT)) {
      const clean = sanitizeVaultNote(n, defaultFolderId);
      if (clean) notes.push(clean);
    }
  }

  const canvasNodes: CanvasNode[] = [];
  if (Array.isArray(raw.canvasNodes)) {
    for (const cn of raw.canvasNodes.slice(0, 500)) {
      if (!isPlainObject(cn)) continue;
      const id = clampString(cn.id, 80, '').trim();
      if (!id) continue;
      canvasNodes.push({
        id,
        kind: cn.kind === 'note' ? 'note' : 'card',
        noteId: typeof cn.noteId === 'string' ? cn.noteId.slice(0, 100) : undefined,
        title: clampString(cn.title, 160, 'Karte'),
        body: clampString(cn.body, 2000, ''),
        x: typeof cn.x === 'number' && Number.isFinite(cn.x) ? Math.max(-10_000, Math.min(10_000, cn.x)) : 120,
        y: typeof cn.y === 'number' && Number.isFinite(cn.y) ? Math.max(-10_000, Math.min(10_000, cn.y)) : 120,
        width: typeof cn.width === 'number' && Number.isFinite(cn.width) ? Math.max(140, Math.min(800, cn.width)) : 250,
        height: typeof cn.height === 'number' && Number.isFinite(cn.height) ? Math.max(80, Math.min(600, cn.height)) : 130,
        tint: sanitizeEnum(cn.tint, VALID_TINTS, 'neutral'),
      });
    }
  }

  const canvasEdges: CanvasEdge[] = [];
  if (Array.isArray(raw.canvasEdges)) {
    for (const ce of raw.canvasEdges.slice(0, 1000)) {
      if (!isPlainObject(ce)) continue;
      const id = clampString(ce.id, 80, '').trim();
      const fromNodeId = clampString(ce.fromNodeId, 80, '').trim();
      const toNodeId = clampString(ce.toNodeId, 80, '').trim();
      if (!id || !fromNodeId || !toNodeId) continue;
      canvasEdges.push({
        id,
        fromNodeId,
        toNodeId,
        label: typeof ce.label === 'string' ? ce.label.slice(0, 80) : undefined,
      });
    }
  }

  return {
    ok: true,
    snapshot: { folders, notes, canvasNodes, canvasEdges },
  };
}
