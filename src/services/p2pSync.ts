import QRCode from 'qrcode';
import type {
  CanvasEdge,
  CanvasNode,
  Folder,
  MergeSummary,
  VaultNote,
  VaultSnapshot,
} from '../types';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  computeCombinedSafetyNumber,
  hexToBytes,
  randomBytes,
} from './cryptoVault';
import {
  clampString,
  isPlainObject,
  safeJsonParse,
  sanitizeIncomingSnapshot,
} from './vaultValidator';

/**
 * Konfliktfreier CRDT-inspirierter Merge, echte ISO/IEC-18004 QR-Code-Matrix,
 * sowie Ende-zu-Ende-verschlüsselte Serverless-WebRTC-Kopplung (ECDH P-256 + HKDF-SHA256 + AES-256-GCM)
 * mit expliziter Sicherheitsnummer-Bestätigung (authentifiziertes Pairing, keine Attrappen).
 */

function blocksEqual(a: VaultNote['blocks'], b: VaultNote['blocks']): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ba = a[i];
    const bb = b[i];
    if (
      ba.id !== bb.id ||
      ba.type !== bb.type ||
      ba.content !== bb.content ||
      Boolean(ba.checked) !== Boolean(bb.checked) ||
      (ba.toggleContent ?? '') !== (bb.toggleContent ?? '') ||
      Boolean(ba.toggleOpen) !== Boolean(bb.toggleOpen) ||
      (ba.calloutTone ?? '') !== (bb.calloutTone ?? '') ||
      (ba.language ?? '') !== (bb.language ?? '') ||
      (ba.leftColumn ?? '') !== (bb.leftColumn ?? '') ||
      (ba.rightColumn ?? '') !== (bb.rightColumn ?? '') ||
      (ba.sketchDataUrl ?? '') !== (bb.sketchDataUrl ?? '') ||
      (ba.attachmentDataUrl ?? '') !== (bb.attachmentDataUrl ?? '') ||
      (ba.attachmentName ?? '') !== (bb.attachmentName ?? '') ||
      JSON.stringify(ba.tableData ?? null) !== JSON.stringify(bb.tableData ?? null)
    ) {
      return false;
    }
  }
  return true;
}

export function mergeVaultSnapshots(
  local: Pick<VaultSnapshot, 'folders' | 'notes' | 'canvasNodes' | 'canvasEdges'>,
  incoming: Pick<VaultSnapshot, 'folders' | 'notes' | 'canvasNodes' | 'canvasEdges'>,
  peerLabel = 'Remote-Gerät'
): {
  folders: Folder[];
  notes: VaultNote[];
  canvasNodes: CanvasNode[];
  canvasEdges: CanvasEdge[];
  summary: MergeSummary;
} {
  const validatedIncoming = sanitizeIncomingSnapshot(incoming);
  const safeIncoming = validatedIncoming.ok
    ? validatedIncoming.snapshot
    : { folders: [], notes: [], canvasNodes: [], canvasEdges: [] };

  // 1. Folders union
  const folderMap = new Map<string, Folder>();
  for (const f of local.folders) folderMap.set(f.id, f);
  for (const f of safeIncoming.folders) {
    if (!folderMap.has(f.id)) folderMap.set(f.id, f);
  }

  // 2. Notes CRDT-inspired version/timestamp merge with conflict preservation
  const noteMap = new Map<string, VaultNote>();
  for (const n of local.notes) noteMap.set(n.id, n);

  const summary: MergeSummary = {
    added: 0,
    updated: 0,
    conflictsPreserved: 0,
    unchanged: 0,
  };

  for (const remote of safeIncoming.notes) {
    const existing = noteMap.get(remote.id);
    if (!existing) {
      noteMap.set(remote.id, remote);
      summary.added += 1;
      continue;
    }

    const equalBlocks = blocksEqual(existing.blocks, remote.blocks);
    const samePayload =
      existing.title === remote.title &&
      existing.icon === remote.icon &&
      Boolean(existing.deleted) === Boolean(remote.deleted) &&
      existing.updatedAt === remote.updatedAt &&
      existing.version === remote.version &&
      equalBlocks;

    if (samePayload) {
      summary.unchanged += 1;
      continue;
    }

    // Concurrent divergent edit at same version -> preserve both (never lose data!)
    if (
      existing.version === remote.version &&
      Math.abs(existing.updatedAt - remote.updatedAt) < 60_000 * 60 &&
      !equalBlocks
    ) {
      const winner = remote.updatedAt >= existing.updatedAt ? remote : existing;
      const loser = winner === remote ? existing : remote;

      const conflictSuffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const conflictCopy: VaultNote = {
        ...loser,
        id: `${loser.id}_conflict_${conflictSuffix}`,
        title: `${loser.title} (Sync-Konflikt ${clampString(peerLabel, 40, 'Peer')})`,
        version: loser.version + 1,
        updatedAt: Date.now(),
      };

      noteMap.set(winner.id, {
        ...winner,
        version: Math.max(existing.version, remote.version) + 1,
      });
      noteMap.set(conflictCopy.id, conflictCopy);
      summary.conflictsPreserved += 1;
      continue;
    }

    // Higher version or newer timestamp wins, keeping version history merged
    if (
      remote.version > existing.version ||
      (remote.version === existing.version && remote.updatedAt > existing.updatedAt)
    ) {
      const mergedVersions = [...existing.versions];
      for (const rv of remote.versions) {
        if (!mergedVersions.some((v) => v.id === rv.id)) {
          mergedVersions.push(rv);
        }
      }
      mergedVersions.sort((a, b) => b.timestamp - a.timestamp);
      noteMap.set(remote.id, {
        ...remote,
        versions: mergedVersions.slice(0, 30),
      });
      summary.updated += 1;
    } else {
      summary.unchanged += 1;
    }
  }

  // 3. Canvas Nodes & Edges union
  const nodeMap = new Map<string, CanvasNode>();
  for (const n of local.canvasNodes) nodeMap.set(n.id, n);
  for (const n of safeIncoming.canvasNodes) nodeMap.set(n.id, n);

  const edgeMap = new Map<string, CanvasEdge>();
  for (const e of local.canvasEdges) edgeMap.set(e.id, e);
  for (const e of safeIncoming.canvasEdges) edgeMap.set(e.id, e);

  return {
    folders: Array.from(folderMap.values()),
    notes: Array.from(noteMap.values()),
    canvasNodes: Array.from(nodeMap.values()),
    canvasEdges: Array.from(edgeMap.values()),
    summary,
  };
}

/**
 * Echter ISO/IEC-18004 QR-Code-Matrix-Generator (scannbar durch jede Smartphone-Kamera,
 * inkl. Reed-Solomon-Fehlerkorrektur & Format-Informationen, 100 % offline).
 */
export function generateQrMatrix(payload: string): boolean[][] {
  const safePayload = payload && payload.length > 0 ? payload : 'aether-vault';
  // QR Byte mode max capacity is ~2953 bytes (Level L); use Level L for long SDP codes, M for shorter codes
  const ecLevel = safePayload.length > 800 ? 'L' : 'M';
  const qr = QRCode.create(safePayload.slice(0, 2900), { errorCorrectionLevel: ecLevel });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const matrix: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      row.push(Boolean(data[r * size + c]));
    }
    matrix.push(row);
  }
  return matrix;
}

/**
 * Ende-zu-Ende-Kryptografie für P2P-Sync (ECDH P-256 + HKDF-SHA256 + AES-256-GCM):
 * Schützt alle Synchronisations-Nutzdaten zusätzlich auf Anwendungsebene
 * und bindet den Sitzungsschlüssel an die gemeinsam geprüfte Sicherheitsnummer.
 */
export interface E2eSyncEnvelope {
  e2e: 'AETHER-E2E-V1';
  ivHex: string;
  ciphertextBase64: string;
}

export async function createEcdhPairingKeyPair(): Promise<{
  keyPair: CryptoKeyPair;
  publicKeyJwk: JsonWebKey;
}> {
  const keyPair = await globalThis.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const publicKeyJwk = await globalThis.crypto.subtle.exportKey('jwk', keyPair.publicKey);
  return { keyPair, publicKeyJwk };
}

export async function deriveP2pSessionKey(
  localPrivateKey: CryptoKey,
  remotePublicKeyJwk: JsonWebKey,
  saltContext: string
): Promise<CryptoKey> {
  const remotePub = await globalThis.crypto.subtle.importKey(
    'jwk',
    remotePublicKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedBits = await globalThis.crypto.subtle.deriveBits(
    { name: 'ECDH', public: remotePub },
    localPrivateKey,
    256
  );
  const hkdfKey = await globalThis.crypto.subtle.importKey(
    'raw',
    sharedBits,
    { name: 'HKDF' },
    false,
    ['deriveKey']
  );
  const saltBytes = new TextEncoder().encode(saltContext);
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltBytes,
      info: new TextEncoder().encode('aether-vault-p2p-e2e-v1'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptP2pMessage(plaintext: string, sessionKey: CryptoKey): Promise<string> {
  const iv = randomBytes(12);
  const ct = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    sessionKey,
    new TextEncoder().encode(plaintext)
  );
  const envelope: E2eSyncEnvelope = {
    e2e: 'AETHER-E2E-V1',
    ivHex: bytesToHex(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(ct)),
  };
  return JSON.stringify(envelope);
}

export async function decryptP2pMessage(rawFrame: string, sessionKey: CryptoKey): Promise<string> {
  const parsed = safeJsonParse<unknown>(rawFrame, 64 * 1024 * 1024);
  if (!parsed.ok || !isPlainObject(parsed.value) || parsed.value.e2e !== 'AETHER-E2E-V1') {
    throw new Error('Ungültiges E2E-Sync-Paket (unverschlüsselte Nachrichten werden abgewiesen).');
  }
  const ivHex = typeof parsed.value.ivHex === 'string' ? parsed.value.ivHex : '';
  const ctB64 = typeof parsed.value.ciphertextBase64 === 'string' ? parsed.value.ciphertextBase64 : '';
  if (!/^[0-9a-fA-F]{24}$/.test(ivHex) || !ctB64) {
    throw new Error('Beschädigter E2E-Sync-Container.');
  }
  const plain = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: hexToBytes(ivHex) },
    sessionKey,
    base64ToBytes(ctB64)
  );
  return new TextDecoder().decode(plain);
}

/**
 * Serverless WebRTC Peer-Verbindung (ohne Signaling-Server):
 * Erzeugt kompakten Base64-SDP-Token inkl. Geräte-Identität, Sicherheitsnummer & ECDH-P256-Public-Key.
 */
export interface WebRtcPairingBundle {
  type: 'offer' | 'answer';
  sdp: string;
  deviceId: string;
  deviceName: string;
  safetyNumber: string;
  publicKeyJwk?: JsonWebKey;
  createdAt: number;
}

export function encodePairingBundle(bundle: WebRtcPairingBundle): string {
  const json = JSON.stringify(bundle);
  if (typeof Buffer !== 'undefined') {
    return `AETHER-P2P:${Buffer.from(json, 'utf-8').toString('base64')}`;
  }
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `AETHER-P2P:${btoa(bin)}`;
}

export function decodePairingBundle(code: string): WebRtcPairingBundle | null {
  if (typeof code !== 'string') return null;
  const cleaned = code.trim();
  if (cleaned.length === 0 || cleaned.length > 64_000) return null;
  const rawB64 = cleaned.startsWith('AETHER-P2P:') ? cleaned.slice(11) : cleaned;
  if (!/^[A-Za-z0-9+/=_-]+$/.test(rawB64)) return null;
  try {
    let json: string;
    if (typeof Buffer !== 'undefined') {
      json = Buffer.from(rawB64, 'base64').toString('utf-8');
    } else {
      const bin = atob(rawB64);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      json = new TextDecoder().decode(bytes);
    }
    const parsedRes = safeJsonParse<unknown>(json, 64_000);
    if (!parsedRes.ok || !isPlainObject(parsedRes.value)) return null;
    const raw = parsedRes.value;
    if (raw.type !== 'offer' && raw.type !== 'answer') return null;
    if (typeof raw.sdp !== 'string' || !raw.sdp.startsWith('v=0') || raw.sdp.length > 32_000) {
      return null;
    }
    const deviceId = clampString(raw.deviceId, 80, '').trim();
    if (!deviceId) return null;

    let publicKeyJwk: JsonWebKey | undefined;
    if (
      isPlainObject(raw.publicKeyJwk) &&
      raw.publicKeyJwk.kty === 'EC' &&
      raw.publicKeyJwk.crv === 'P-256' &&
      typeof raw.publicKeyJwk.x === 'string' &&
      typeof raw.publicKeyJwk.y === 'string'
    ) {
      publicKeyJwk = {
        kty: 'EC',
        crv: 'P-256',
        x: raw.publicKeyJwk.x,
        y: raw.publicKeyJwk.y,
      };
    }

    const decodedBundle: WebRtcPairingBundle = {
      type: raw.type,
      sdp: raw.sdp,
      deviceId,
      deviceName: clampString(raw.deviceName, 64, 'Peer-Gerät').trim() || 'Peer-Gerät',
      safetyNumber: clampString(raw.safetyNumber, 64, ''),
      createdAt:
        typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
          ? raw.createdAt
          : Date.now(),
    };
    if (publicKeyJwk) {
      decodedBundle.publicKeyJwk = publicKeyJwk;
    }
    return decodedBundle;
  } catch {
    return null;
  }
}

export class ServerlessWebRtcSession {
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private ecdhKeyPair: CryptoKeyPair | null = null;
  private localPublicKeyJwk: JsonWebKey | null = null;
  private sessionKey: CryptoKey | null = null;
  private peerAuthenticated = false;

  constructor(
    private readonly onOpen: () => void,
    private readonly onMessage: (data: string) => void,
    private readonly onClose: () => void
  ) {}

  private initPeer() {
    this.close();
    // 100% lokal / zero-cloud: keine externen STUN/TURN-Server
    this.pc = new RTCPeerConnection({ iceServers: [] });
    this.pc.onconnectionstatechange = () => {
      if (this.pc?.connectionState === 'disconnected' || this.pc?.connectionState === 'closed') {
        this.onClose();
      }
    };
  }

  private waitForIceGathering(pc: RTCPeerConnection): Promise<void> {
    return new Promise((resolve) => {
      if (pc.iceGatheringState === 'complete') {
        resolve();
        return;
      }
      const timeout = setTimeout(() => resolve(), 1400);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          clearTimeout(timeout);
          resolve();
        }
      };
    });
  }

  private async ensureEcdhKeys(): Promise<JsonWebKey> {
    if (!this.ecdhKeyPair || !this.localPublicKeyJwk) {
      const generated = await createEcdhPairingKeyPair();
      this.ecdhKeyPair = generated.keyPair;
      this.localPublicKeyJwk = generated.publicKeyJwk;
    }
    return this.localPublicKeyJwk;
  }

  async createOffer(deviceId: string, deviceName: string, safetyNumber: string): Promise<string> {
    this.initPeer();
    if (!this.pc) throw new Error('WebRTC nicht verfügbar');
    const pubJwk = await this.ensureEcdhKeys();

    this.channel = this.pc.createDataChannel('aether-vault-sync', { ordered: true });
    this.wireChannel(this.channel);

    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await this.waitForIceGathering(this.pc);

    return encodePairingBundle({
      type: 'offer',
      sdp: this.pc.localDescription?.sdp ?? offer.sdp ?? '',
      deviceId,
      deviceName,
      safetyNumber,
      publicKeyJwk: pubJwk,
      createdAt: Date.now(),
    });
  }

  async acceptOfferAndCreateAnswer(
    offerCode: string,
    deviceId: string,
    deviceName: string,
    safetyNumber: string
  ): Promise<{
    answerCode: string;
    remotePeer: WebRtcPairingBundle;
    verifiedSafety: { safetyNumber: string; emojiFingerprint: string[] };
  }> {
    const remote = decodePairingBundle(offerCode);
    if (!remote || remote.type !== 'offer') {
      throw new Error('Ungültiger Kopplungs-Offer-Code.');
    }
    if (!remote.publicKeyJwk) {
      throw new Error('Offer-Code enthält keinen gültigen E2E-ECDH-Schlüssel.');
    }
    this.initPeer();
    if (!this.pc) throw new Error('WebRTC nicht verfügbar');
    const pubJwk = await this.ensureEcdhKeys();

    const verifiedSafety = await computeCombinedSafetyNumber(
      `${safetyNumber}:${pubJwk.x ?? ''}`,
      `${remote.safetyNumber}:${remote.publicKeyJwk.x ?? ''}`
    );
    this.sessionKey = await deriveP2pSessionKey(
      this.ecdhKeyPair!.privateKey,
      remote.publicKeyJwk,
      verifiedSafety.safetyNumber
    );

    this.pc.ondatachannel = (ev) => {
      this.channel = ev.channel;
      this.wireChannel(this.channel);
    };

    await this.pc.setRemoteDescription({ type: 'offer', sdp: remote.sdp });
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await this.waitForIceGathering(this.pc);

    const answerCode = encodePairingBundle({
      type: 'answer',
      sdp: this.pc.localDescription?.sdp ?? answer.sdp ?? '',
      deviceId,
      deviceName,
      safetyNumber,
      publicKeyJwk: pubJwk,
      createdAt: Date.now(),
    });

    return { answerCode, remotePeer: remote, verifiedSafety };
  }

  async applyAnswer(
    answerCode: string,
    localSafetyNumber = ''
  ): Promise<{
    remotePeer: WebRtcPairingBundle;
    verifiedSafety: { safetyNumber: string; emojiFingerprint: string[] };
  }> {
    const remote = decodePairingBundle(answerCode);
    if (!remote || remote.type !== 'answer') {
      throw new Error('Ungültiger Antwort-Code.');
    }
    if (!remote.publicKeyJwk || !this.ecdhKeyPair || !this.localPublicKeyJwk) {
      throw new Error('Antwort-Code enthält keinen gültigen E2E-ECDH-Schlüssel.');
    }
    if (!this.pc) {
      throw new Error('Kein aktiver Offer vorhanden. Erstelle zuerst einen Kopplungscode.');
    }

    const verifiedSafety = await computeCombinedSafetyNumber(
      `${localSafetyNumber}:${this.localPublicKeyJwk.x ?? ''}`,
      `${remote.safetyNumber}:${remote.publicKeyJwk.x ?? ''}`
    );
    this.sessionKey = await deriveP2pSessionKey(
      this.ecdhKeyPair.privateKey,
      remote.publicKeyJwk,
      verifiedSafety.safetyNumber
    );

    await this.pc.setRemoteDescription({ type: 'answer', sdp: remote.sdp });
    return { remotePeer: remote, verifiedSafety };
  }

  /**
   * Schaltet die Übertragung erst frei, nachdem der Nutzer die gemeinsame Sicherheitsnummer bestätigt hat.
   */
  markSafetyNumberVerified(): void {
    this.peerAuthenticated = true;
  }

  isAuthenticated(): boolean {
    return this.peerAuthenticated && Boolean(this.sessionKey);
  }

  async sendEncrypted(payload: string): Promise<boolean> {
    if (!this.peerAuthenticated || !this.sessionKey) {
      return false;
    }
    if (this.channel && this.channel.readyState === 'open') {
      const encryptedFrame = await encryptP2pMessage(payload, this.sessionKey);
      this.channel.send(encryptedFrame);
      return true;
    }
    return false;
  }

  private wireChannel(ch: RTCDataChannel) {
    ch.onopen = () => this.onOpen();
    ch.onmessage = (ev) => {
      if (typeof ev.data === 'string' && this.sessionKey && this.peerAuthenticated) {
        void decryptP2pMessage(ev.data, this.sessionKey)
          .then((plaintext) => this.onMessage(plaintext))
          .catch(() => {
            // Reject tampered or unauthenticated frames silently
          });
      }
    };
    ch.onclose = () => this.onClose();
  }

  close() {
    try {
      this.channel?.close();
      this.pc?.close();
    } catch {
      // ignore
    }
    this.channel = null;
    this.pc = null;
    this.sessionKey = null;
    this.peerAuthenticated = false;
  }
}
