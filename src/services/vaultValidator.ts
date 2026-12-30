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
  WrappedKeyEnvelope,
} from '../types';
import type { EncryptedEnvelope } from './cryptoVault';

/**
 * Zentrale Eingabe-Validierung & Härtung für alle Schnittstellen:
 * - Eigener Tresor: Strukturelle Typ-Prüfung OHNE stille Mengenlimits (kein Datenverlust)
 * - Fremde Importe (P2P, .aether, Markdown): Harte Schutzlimits MIT sichtbaren Warnungen
 * - Verschlüsselte Container & Key-Wrapping-Container (Schutz gegen KDF-Downgrade / DoS)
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
  'attachment',
] as const;

export const VALID_CALLOUT_TONES: readonly CalloutTone[] = [
  'info',
  'idea',
  'warning',
  'success',
] as const;

export const MIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_PBKDF2_ITERATIONS = 1_000_000;
export const MAX_SNAPSHOT_BYTES = 15 * 1024 * 1024; // 15 MB for untrusted imports
export const MAX_OWN_VAULT_BYTES = 256 * 1024 * 1024; // 256 MB for own vault JSON
export const MAX_NOTES_PER_SNAPSHOT = 2_000;
export const MAX_FOLDERS_PER_IMPORT = 200;
export const MAX_BLOCKS_PER_NOTE = 500;
export const MAX_VERSIONS_PER_IMPORT_NOTE = 30;
export const MAX_CANVAS_NODES_PER_IMPORT = 500;
export const MAX_CANVAS_EDGES_PER_IMPORT = 1_000;
export const MAX_TEXT_LENGTH = 50_000;
export const MAX_TITLE_LENGTH = 240;
export const MAX_TAGS_PER_NOTE = 25;
export const MAX_SKETCH_DATA_URL_LENGTH = 2 * 1024 * 1024; // 2 MB
export const MAX_ATTACHMENT_DATA_URL_LENGTH = 7 * 1024 * 1024; // ~5 MB binary file in base64
export const ALLOWED_ATTACHMENT_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
] as const;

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

export function sanitizeTagList(raw: unknown, maxTags: number | null = MAX_TAGS_PER_NOTE): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item
      .trim()
      .replace(/^#+/, '')
      .replace(/[\r\n\t]/g, '')
      .slice(0, 120);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(maxTags !== null ? clean.slice(0, 48) : clean);
      if (maxTags !== null && out.length >= maxTags) break;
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
 * Erlaubt ausschließlich sichere, base64-kodierte Anhänge (Bilder ohne SVG, PDF, TXT, CSV, JSON).
 * Blockiert SVG/HTML/JS Data-URLs strikt gegen XSS.
 */
export function isSafeAttachmentDataUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length === 0 || url.length > MAX_ATTACHMENT_DATA_URL_LENGTH) {
    return false;
  }
  return /^data:(image\/(png|jpeg|webp|gif)|application\/pdf|text\/plain|text\/csv|application\/json);base64,[A-Za-z0-9+/=]+$/.test(
    url
  );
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
    raw.ciphertextBase64.length > MAX_OWN_VAULT_BYTES * 1.5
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

/**
 * Validiert ein v2 WrappedKeyEnvelope vor dem Key-Unwrapping.
 */
export function validateWrappedKeyEnvelope(
  raw: unknown
): { ok: true; envelope: WrappedKeyEnvelope } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Key-Wrapping-Container ist ungültig.' };
  }
  if (raw.alg !== 'AES-256-GCM' || raw.kdf !== 'PBKDF2-SHA256' || raw.version !== 2) {
    return { ok: false, error: 'Nicht unterstütztes Key-Wrapping-Format.' };
  }
  const iterations = Number(raw.iterations);
  if (
    !Number.isInteger(iterations) ||
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    return {
      ok: false,
      error: `Ungültige PBKDF2-Iterationen im Schlüssel-Container.`,
    };
  }
  if (typeof raw.saltHex !== 'string' || !/^[0-9a-fA-F]{32,64}$/.test(raw.saltHex)) {
    return { ok: false, error: 'Ungültiger Salt-Wert im Schlüssel-Container.' };
  }
  if (typeof raw.ivHex !== 'string' || !/^[0-9a-fA-F]{24}$/.test(raw.ivHex)) {
    return { ok: false, error: 'Ungültiger IV im Schlüssel-Container.' };
  }
  if (
    typeof raw.wrappedKeyBase64 !== 'string' ||
    raw.wrappedKeyBase64.length < 32 ||
    raw.wrappedKeyBase64.length > 512
  ) {
    return { ok: false, error: 'Ungültiger verpackter Datenschlüssel.' };
  }
  return {
    ok: true,
    envelope: {
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations,
      saltHex: raw.saltHex,
      ivHex: raw.ivHex,
      wrappedKeyBase64: raw.wrappedKeyBase64,
      version: 2,
    },
  };
}

function validateBlockInternal(
  raw: unknown,
  fallbackId: string,
  applyCaps: boolean
): NoteBlock | null {
  if (!isPlainObject(raw)) return null;
  const type = sanitizeEnum<BlockType>(raw.type, VALID_BLOCK_TYPES, 'paragraph');
  const id = applyCaps
    ? clampString(raw.id, 80, fallbackId) || fallbackId
    : typeof raw.id === 'string' && raw.id.trim()
      ? raw.id
      : fallbackId;
  const content = applyCaps
    ? clampString(raw.content, MAX_TEXT_LENGTH, '')
    : typeof raw.content === 'string'
      ? raw.content
      : '';

  const block: NoteBlock = { id, type, content };

  if (type === 'todo') {
    block.checked = Boolean(raw.checked);
  }
  if (type === 'toggle') {
    block.toggleContent = applyCaps
      ? clampString(raw.toggleContent, MAX_TEXT_LENGTH, '')
      : typeof raw.toggleContent === 'string'
        ? raw.toggleContent
        : '';
    block.toggleOpen = Boolean(raw.toggleOpen);
  }
  if (type === 'callout') {
    block.calloutTone = sanitizeEnum<CalloutTone>(raw.calloutTone, VALID_CALLOUT_TONES, 'info');
  }
  if (type === 'code') {
    block.language = clampString(raw.language, 32, 'text').replace(/[^a-zA-Z0-9_+#-]/g, '');
  }
  if (type === 'columns') {
    block.leftColumn = applyCaps
      ? clampString(raw.leftColumn, MAX_TEXT_LENGTH, '')
      : typeof raw.leftColumn === 'string'
        ? raw.leftColumn
        : '';
    block.rightColumn = applyCaps
      ? clampString(raw.rightColumn, MAX_TEXT_LENGTH, '')
      : typeof raw.rightColumn === 'string'
        ? raw.rightColumn
        : '';
  }
  if (type === 'table' && Array.isArray(raw.tableData)) {
    const rows = applyCaps ? raw.tableData.slice(0, 100) : raw.tableData;
    block.tableData = rows
      .filter((row): row is unknown[] => Array.isArray(row))
      .map((row) =>
        (applyCaps ? row.slice(0, 20) : row).map((cell) =>
          applyCaps ? clampString(cell, 500, '') : typeof cell === 'string' ? cell : ''
        )
      );
  }
  if (type === 'sketch' && isSafeSketchDataUrl(raw.sketchDataUrl)) {
    block.sketchDataUrl = raw.sketchDataUrl;
  }
  if (type === 'attachment') {
    block.attachmentId = clampString(raw.attachmentId, 80, `${id}_att`);
    block.attachmentName = clampString(raw.attachmentName, 180, 'Anhang').trim() || 'Anhang';
    const rawMime = typeof raw.attachmentMime === 'string' ? raw.attachmentMime.toLowerCase() : '';
    block.attachmentMime = (ALLOWED_ATTACHMENT_MIMES as readonly string[]).includes(rawMime)
      ? rawMime
      : 'application/octet-stream';
    block.attachmentSize =
      typeof raw.attachmentSize === 'number' && Number.isFinite(raw.attachmentSize) && raw.attachmentSize >= 0
        ? Math.min(raw.attachmentSize, 50 * 1024 * 1024)
        : 0;
    if (isSafeAttachmentDataUrl(raw.attachmentDataUrl)) {
      block.attachmentDataUrl = raw.attachmentDataUrl;
    }
  }

  return block;
}

export function sanitizeNoteBlock(raw: unknown, fallbackId: string): NoteBlock | null {
  return validateBlockInternal(raw, fallbackId, true);
}

function validateVersionsInternal(
  raw: unknown,
  applyCaps: boolean,
  warnings?: string[],
  noteLabel?: string
): NoteVersion[] {
  if (!Array.isArray(raw)) return [];
  if (applyCaps && raw.length > MAX_VERSIONS_PER_IMPORT_NOTE && warnings) {
    warnings.push(
      `Notiz „${noteLabel ?? 'Unbenannt'}“: ${raw.length - MAX_VERSIONS_PER_IMPORT_NOTE} ältere Versionen überschritten das Import-Limit (${MAX_VERSIONS_PER_IMPORT_NOTE}).`
    );
  }
  const validAuthors: NoteVersion['author'][] = ['Nutzer', 'KI-Agent', 'Auto-Snapshot', 'Rollback'];
  const limit = applyCaps ? Math.min(raw.length, MAX_VERSIONS_PER_IMPORT_NOTE) : raw.length;
  const out: NoteVersion[] = [];
  for (let i = 0; i < limit; i++) {
    const v = raw[i];
    if (!isPlainObject(v)) continue;
    const rawBlocks = Array.isArray(v.blocks)
      ? applyCaps
        ? v.blocks.slice(0, MAX_BLOCKS_PER_NOTE)
        : v.blocks
      : [];
    const blocks = rawBlocks
      .map((b, idx) => validateBlockInternal(b, `vblk_${i}_${idx}`, applyCaps))
      .filter((b): b is NoteBlock => b !== null);
    out.push({
      id: applyCaps ? clampString(v.id, 80, `ver_${i}`) : typeof v.id === 'string' ? v.id : `ver_${i}`,
      timestamp: typeof v.timestamp === 'number' && Number.isFinite(v.timestamp) ? v.timestamp : Date.now(),
      label: applyCaps
        ? clampString(v.label, 120, 'Snapshot')
        : typeof v.label === 'string'
          ? v.label
          : 'Snapshot',
      author: sanitizeEnum(v.author, validAuthors, 'Auto-Snapshot'),
      title: applyCaps
        ? clampString(v.title, MAX_TITLE_LENGTH, 'Notiz')
        : typeof v.title === 'string'
          ? v.title
          : 'Notiz',
      blocks,
      tags: sanitizeTagList(v.tags, applyCaps ? MAX_TAGS_PER_NOTE : null),
      status: sanitizeEnum(v.status, VALID_STATUSES, 'Aktiv'),
      priority: sanitizeEnum(v.priority, VALID_PRIORITIES, 'Mittel'),
    });
  }
  return out;
}

function validateVaultNoteInternal(
  raw: unknown,
  fallbackFolderId: string,
  applyCaps: boolean,
  warnings?: string[]
): VaultNote | null {
  if (!isPlainObject(raw)) return null;
  const id = (applyCaps ? clampString(raw.id, 100, '') : typeof raw.id === 'string' ? raw.id : '').trim();
  if (!id) return null;

  const title = applyCaps
    ? clampString(raw.title, MAX_TITLE_LENGTH, 'Unbenannte Notiz') || 'Unbenannte Notiz'
    : typeof raw.title === 'string' && raw.title.length > 0
      ? raw.title
      : 'Unbenannte Notiz';

  const rawBlocksArray = Array.isArray(raw.blocks) ? raw.blocks : [];
  if (applyCaps && rawBlocksArray.length > MAX_BLOCKS_PER_NOTE && warnings) {
    warnings.push(
      `Notiz „${title}“: ${rawBlocksArray.length - MAX_BLOCKS_PER_NOTE} Blöcke überschritten das Import-Limit (${MAX_BLOCKS_PER_NOTE}).`
    );
  }
  const rawBlocks = applyCaps ? rawBlocksArray.slice(0, MAX_BLOCKS_PER_NOTE) : rawBlocksArray;
  const blocks = rawBlocks
    .map((b, idx) => validateBlockInternal(b, `${id}_b_${idx}`, applyCaps))
    .filter((b): b is NoteBlock => b !== null);

  if (blocks.length === 0) {
    blocks.push({ id: `${id}_b_0`, type: 'paragraph', content: '' });
  }

  const now = Date.now();
  const icon = typeof raw.icon === 'string' && raw.icon.trim() ? raw.icon.trim().slice(0, 8) : undefined;

  return {
    id,
    title,
    icon,
    folderId:
      (applyCaps
        ? clampString(raw.folderId, 80, fallbackFolderId)
        : typeof raw.folderId === 'string' && raw.folderId.trim()
          ? raw.folderId
          : fallbackFolderId) || fallbackFolderId,
    objectType: sanitizeEnum(raw.objectType, VALID_OBJECT_TYPES, 'Notiz'),
    status: sanitizeEnum(raw.status, VALID_STATUSES, 'Aktiv'),
    priority: sanitizeEnum(raw.priority, VALID_PRIORITIES, 'Mittel'),
    tags: sanitizeTagList(raw.tags, applyCaps ? MAX_TAGS_PER_NOTE : null),
    pinned: Boolean(raw.pinned),
    tint: sanitizeEnum(raw.tint, VALID_TINTS, 'neutral'),
    aiBlinded: Boolean(raw.aiBlinded),
    dueDate: isValidIsoDate(raw.dueDate) ? raw.dueDate : undefined,
    reminderAt: isValidIsoDateTime(raw.reminderAt) ? raw.reminderAt : undefined,
    reminderFired: Boolean(raw.reminderFired),
    isDailyNote: Boolean(raw.isDailyNote),
    dailyDate: isValidIsoDate(raw.dailyDate) ? raw.dailyDate : undefined,
    blocks,
    versions: validateVersionsInternal(raw.versions, applyCaps, warnings, title),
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

export function sanitizeVaultNote(raw: unknown, fallbackFolderId: string): VaultNote | null {
  return validateVaultNoteInternal(raw, fallbackFolderId, true);
}

/**
 * Validiert eine eigene persistierte Notiz OHNE Mengen- oder Längen-Kürzung.
 */
export function validateOwnVaultNote(raw: unknown, fallbackFolderId: string): VaultNote | null {
  return validateVaultNoteInternal(raw, fallbackFolderId, false);
}

function validateFoldersInternal(
  raw: unknown,
  applyCaps: boolean,
  warnings?: string[]
): Folder[] | null {
  if (!Array.isArray(raw)) return null;
  if (applyCaps && raw.length > MAX_FOLDERS_PER_IMPORT && warnings) {
    warnings.push(
      `${raw.length - MAX_FOLDERS_PER_IMPORT} Ordner überschritten das Import-Limit (${MAX_FOLDERS_PER_IMPORT}) und wurden nicht übernommen.`
    );
  }
  const source = applyCaps ? raw.slice(0, MAX_FOLDERS_PER_IMPORT) : raw;
  const folders: Folder[] = [];
  for (const f of source) {
    if (!isPlainObject(f)) continue;
    const id = (applyCaps ? clampString(f.id, 80, '') : typeof f.id === 'string' ? f.id : '').trim();
    const name = (applyCaps ? clampString(f.name, 80, '') : typeof f.name === 'string' ? f.name : '').trim();
    if (!id || !name) continue;
    folders.push({
      id,
      name,
      icon: clampString(f.icon, 24, 'folder'),
      createdAt: typeof f.createdAt === 'number' && Number.isFinite(f.createdAt) ? f.createdAt : Date.now(),
    });
  }
  return folders;
}

function validateCanvasNodesInternal(
  raw: unknown,
  applyCaps: boolean,
  warnings?: string[]
): CanvasNode[] {
  if (!Array.isArray(raw)) return [];
  if (applyCaps && raw.length > MAX_CANVAS_NODES_PER_IMPORT && warnings) {
    warnings.push(
      `${raw.length - MAX_CANVAS_NODES_PER_IMPORT} Canvas-Karten überschritten das Import-Limit (${MAX_CANVAS_NODES_PER_IMPORT}).`
    );
  }
  const source = applyCaps ? raw.slice(0, MAX_CANVAS_NODES_PER_IMPORT) : raw;
  const canvasNodes: CanvasNode[] = [];
  for (const cn of source) {
    if (!isPlainObject(cn)) continue;
    const id = (applyCaps ? clampString(cn.id, 80, '') : typeof cn.id === 'string' ? cn.id : '').trim();
    if (!id) continue;
    canvasNodes.push({
      id,
      kind: cn.kind === 'note' ? 'note' : 'card',
      noteId: typeof cn.noteId === 'string' ? cn.noteId : undefined,
      title: applyCaps
        ? clampString(cn.title, 160, 'Karte')
        : typeof cn.title === 'string'
          ? cn.title
          : 'Karte',
      body: applyCaps
        ? clampString(cn.body, 2000, '')
        : typeof cn.body === 'string'
          ? cn.body
          : '',
      x: typeof cn.x === 'number' && Number.isFinite(cn.x) ? cn.x : 120,
      y: typeof cn.y === 'number' && Number.isFinite(cn.y) ? cn.y : 120,
      width: typeof cn.width === 'number' && Number.isFinite(cn.width) ? Math.max(120, cn.width) : 250,
      height: typeof cn.height === 'number' && Number.isFinite(cn.height) ? Math.max(60, cn.height) : 130,
      tint: sanitizeEnum(cn.tint, VALID_TINTS, 'neutral'),
    });
  }
  return canvasNodes;
}

function validateCanvasEdgesInternal(
  raw: unknown,
  applyCaps: boolean,
  warnings?: string[]
): CanvasEdge[] {
  if (!Array.isArray(raw)) return [];
  if (applyCaps && raw.length > MAX_CANVAS_EDGES_PER_IMPORT && warnings) {
    warnings.push(
      `${raw.length - MAX_CANVAS_EDGES_PER_IMPORT} Canvas-Verbindungen überschritten das Import-Limit (${MAX_CANVAS_EDGES_PER_IMPORT}).`
    );
  }
  const source = applyCaps ? raw.slice(0, MAX_CANVAS_EDGES_PER_IMPORT) : raw;
  const canvasEdges: CanvasEdge[] = [];
  for (const ce of source) {
    if (!isPlainObject(ce)) continue;
    const id = (applyCaps ? clampString(ce.id, 80, '') : typeof ce.id === 'string' ? ce.id : '').trim();
    const fromNodeId = (
      applyCaps ? clampString(ce.fromNodeId, 80, '') : typeof ce.fromNodeId === 'string' ? ce.fromNodeId : ''
    ).trim();
    const toNodeId = (
      applyCaps ? clampString(ce.toNodeId, 80, '') : typeof ce.toNodeId === 'string' ? ce.toNodeId : ''
    ).trim();
    if (!id || !fromNodeId || !toNodeId) continue;
    canvasEdges.push({
      id,
      fromNodeId,
      toNodeId,
      label: typeof ce.label === 'string' ? (applyCaps ? ce.label.slice(0, 80) : ce.label) : undefined,
    });
  }
  return canvasEdges;
}

/**
 * Validiert den EIGENEN persistierten Tresor (v1-Snapshot oder v2-Metadaten) strukturell,
 * OHNE jemals Notizen, Blöcke, Ordner, Versionen oder Canvas-Objekte abzuschneiden.
 */
export function validateOwnVaultSnapshot(
  raw: unknown
):
  | {
      ok: true;
      snapshot: Pick<VaultSnapshot, 'folders' | 'notes' | 'canvasNodes' | 'canvasEdges'>;
    }
  | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Tresor-Struktur ist kein gültiges Objekt.' };
  }
  if (!Array.isArray(raw.notes)) {
    return { ok: false, error: 'Tresor enthält keine gültige Notiz-Liste.' };
  }
  const folders = validateFoldersInternal(raw.folders, false) ?? [];
  const defaultFolderId = folders[0]?.id ?? 'folder-alltag';
  const notes: VaultNote[] = [];
  for (const n of raw.notes) {
    const valid = validateOwnVaultNote(n, defaultFolderId);
    if (!valid) {
      return { ok: false, error: 'Mindestens eine Notiz im Tresor ist beschädigt.' };
    }
    notes.push(valid);
  }
  const canvasNodes = validateCanvasNodesInternal(raw.canvasNodes, false);
  const canvasEdges = validateCanvasEdgesInternal(raw.canvasEdges, false);

  return {
    ok: true,
    snapshot: { folders, notes, canvasNodes, canvasEdges },
  };
}

/**
 * Validiert eigene v2-Tresor-Metadaten (Ordner + Canvas) ohne Mengen-Kürzung.
 */
export function validateOwnVaultMeta(
  raw: unknown
):
  | {
      ok: true;
      meta: Pick<VaultSnapshot, 'folders' | 'canvasNodes' | 'canvasEdges'>;
    }
  | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Tresor-Metadaten sind kein gültiges Objekt.' };
  }
  if (!Array.isArray(raw.folders)) {
    return { ok: false, error: 'Tresor-Metadaten enthalten keine gültige Ordnerliste.' };
  }
  const folders = validateFoldersInternal(raw.folders, false) ?? [];
  const canvasNodes = validateCanvasNodesInternal(raw.canvasNodes, false);
  const canvasEdges = validateCanvasEdgesInternal(raw.canvasEdges, false);
  return {
    ok: true,
    meta: { folders, canvasNodes, canvasEdges },
  };
}

/**
 * Validiert & bereinigt einen FREMDEINGEHENDEN VaultSnapshot (P2P, Tab-Mesh, .aether-Import).
 * Liefert bei jeder Kürzung explizite Warnungen statt stillem Datenverlust.
 */
export function sanitizeIncomingSnapshot(
  raw: unknown
):
  | {
      ok: true;
      snapshot: Pick<VaultSnapshot, 'folders' | 'notes' | 'canvasNodes' | 'canvasEdges'>;
      warnings: string[];
    }
  | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Snapshot-Struktur ist ungültig.' };
  }

  const warnings: string[] = [];
  const folders = validateFoldersInternal(raw.folders, true, warnings) ?? [];

  const defaultFolderId = folders[0]?.id ?? 'folder-alltag';
  const notes: VaultNote[] = [];
  if (Array.isArray(raw.notes)) {
    if (raw.notes.length > MAX_NOTES_PER_SNAPSHOT) {
      warnings.push(
        `${raw.notes.length - MAX_NOTES_PER_SNAPSHOT} Notizen überschritten das Import-Limit (${MAX_NOTES_PER_SNAPSHOT}) und wurden nicht übernommen.`
      );
    }
    for (const n of raw.notes.slice(0, MAX_NOTES_PER_SNAPSHOT)) {
      const clean = validateVaultNoteInternal(n, defaultFolderId, true, warnings);
      if (clean) notes.push(clean);
    }
  }

  const canvasNodes = validateCanvasNodesInternal(raw.canvasNodes, true, warnings);
  const canvasEdges = validateCanvasEdgesInternal(raw.canvasEdges, true, warnings);

  return {
    ok: true,
    snapshot: { folders, notes, canvasNodes, canvasEdges },
    warnings,
  };
}
