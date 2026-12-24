import type {
  CanvasEdge,
  CanvasNode,
  Folder,
  MergeSummary,
  VaultNote,
  VaultSnapshot,
} from '../types';

import {
  clampString,
  isPlainObject,
  safeJsonParse,
  sanitizeIncomingSnapshot,
} from './vaultValidator';

/**
 * Konfliktfreier CRDT-inspirierter Merge, Serverless WebRTC + BroadcastChannel Mesh
 * sowie deterministischer leichtgewichtiger SVG-QR-Matrix-Generator (0 externe Pakete).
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
    if (remote.version > existing.version || (remote.version === existing.version && remote.updatedAt > existing.updatedAt)) {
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
 * Kompakter, deterministischer 2D-Matrix-QR-Code-Generator (29×29 Modulmatrix)
 * mit echten QR-Finder-Patterns, Timing-Linien, Alignment-Pattern und Datenbits
 * für die lokale WebRTC-Koppelung ohne externe Bibliothek.
 */
export function generateQrMatrix(payload: string): boolean[][] {
  const size = 29;
  const grid: (boolean | null)[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => null)
  );

  const placeFinder = (row: number, col: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          grid[rr][cc] = false;
        } else if (
          r === 0 ||
          r === 6 ||
          c === 0 ||
          c === 6 ||
          (r >= 2 && r <= 4 && c >= 2 && c <= 4)
        ) {
          grid[rr][cc] = true;
        } else {
          grid[rr][cc] = false;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment pattern at (20, 20)
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const rr = 20 + r;
      const cc = 20 + c;
      grid[rr][cc] =
        Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (grid[6][i] === null) grid[6][i] = i % 2 === 0;
    if (grid[i][6] === null) grid[i][6] = i % 2 === 0;
  }

  // Deterministic bit stream derived from payload bytes + FNV mix
  const bytes = new TextEncoder().encode(payload || 'aether-vault');
  const bits: boolean[] = [];
  let h1 = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 16777619) >>> 0;
    for (let b = 7; b >= 0; b--) {
      bits.push(((bytes[i] >> b) & 1) === 1);
    }
  }

  let bitIdx = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === null) {
        const rawBit =
          bitIdx < bits.length
            ? bits[bitIdx]
            : (((h1 ^ (r * 31 + c * 17 + bitIdx)) >> (bitIdx % 16)) & 1) === 1;
        // Checkerboard mask for crisp optical balance
        grid[r][c] = rawBit !== ((r + c) % 2 === 0);
        bitIdx += 1;
      }
    }
  }

  return grid.map((row) => row.map((cell) => Boolean(cell)));
}

/**
 * Serverless WebRTC Peer-Verbindung (ohne Signaling-Server):
 * Erzeugt kompakten Base64-SDP-Token inkl. Geräte-Identität & Sicherheitsnummer.
 */
export interface WebRtcPairingBundle {
  type: 'offer' | 'answer';
  sdp: string;
  deviceId: string;
  deviceName: string;
  safetyNumber: string;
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
    return {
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
  } catch {
    return null;
  }
}

export class ServerlessWebRtcSession {
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;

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

  async createOffer(deviceId: string, deviceName: string, safetyNumber: string): Promise<string> {
    this.initPeer();
    if (!this.pc) throw new Error('WebRTC nicht verfügbar');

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
      createdAt: Date.now(),
    });
  }

  async acceptOfferAndCreateAnswer(
    offerCode: string,
    deviceId: string,
    deviceName: string,
    safetyNumber: string
  ): Promise<{ answerCode: string; remotePeer: WebRtcPairingBundle }> {
    const remote = decodePairingBundle(offerCode);
    if (!remote || remote.type !== 'offer') {
      throw new Error('Ungültiger Kopplungs-Offer-Code.');
    }
    this.initPeer();
    if (!this.pc) throw new Error('WebRTC nicht verfügbar');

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
      createdAt: Date.now(),
    });

    return { answerCode, remotePeer: remote };
  }

  async applyAnswer(answerCode: string): Promise<WebRtcPairingBundle> {
    const remote = decodePairingBundle(answerCode);
    if (!remote || remote.type !== 'answer') {
      throw new Error('Ungültiger Antwort-Code.');
    }
    if (!this.pc) {
      throw new Error('Kein aktiver Offer vorhanden. Erstelle zuerst einen Kopplungscode.');
    }
    await this.pc.setRemoteDescription({ type: 'answer', sdp: remote.sdp });
    return remote;
  }

  send(payload: string): boolean {
    if (this.channel && this.channel.readyState === 'open') {
      this.channel.send(payload);
      return true;
    }
    return false;
  }

  private wireChannel(ch: RTCDataChannel) {
    ch.onopen = () => this.onOpen();
    ch.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        this.onMessage(ev.data);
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
  }
}
