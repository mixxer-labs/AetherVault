import type { CanvasEdge, CanvasNode, Folder, McpPolicy, VaultNote } from '../types';
import { generateBearerToken } from '../services/cryptoVault';

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createSeedFolders(): Folder[] {
  const base = Date.now() - 1000 * 60 * 60 * 48;
  return [
    { id: 'folder-alltag', name: 'Alltag', icon: 'sun', createdAt: base },
    { id: 'folder-projekte', name: 'Projekte', icon: 'layers', createdAt: base + 10 },
    { id: 'folder-wissen', name: 'Wissen', icon: 'book', createdAt: base + 20 },
    { id: 'folder-ideen', name: 'Ideen', icon: 'sparkles', createdAt: base + 30 },
  ];
}

export function createDefaultMcpPolicy(): McpPolicy {
  return {
    level: 'approval',
    blindedTags: ['privat', 'finanzen', 'geheim'],
    bearerToken: generateBearerToken(),
    port: 3847,
    ollamaEndpoint: 'http://127.0.0.1:11434/api/tags',
    lmStudioEndpoint: 'http://127.0.0.1:1234/v1/models',
  };
}

export function createSeedNotes(): VaultNote[] {
  const now = Date.now();
  const today = getTodayIso();
  const future = new Date(now + 1000 * 60 * 120);
  const fY = future.getFullYear();
  const fM = String(future.getMonth() + 1).padStart(2, '0');
  const fD = String(future.getDate()).padStart(2, '0');
  const fH = String(future.getHours()).padStart(2, '0');
  const fMin = String(future.getMinutes()).padStart(2, '0');
  const reminderTime = `${fY}-${fM}-${fD}T${fH}:${fMin}`;

  const notes: VaultNote[] = [
    {
      id: 'note-willkommen',
      title: 'Willkommen in Aether Vault',
      folderId: 'folder-alltag',
      objectType: 'Notiz',
      status: 'Aktiv',
      priority: 'Hoch',
      tags: ['start', 'shortcuts', 'lokal'],
      pinned: true,
      tint: 'sky',
      aiBlinded: false,
      createdAt: now - 1000 * 60 * 60 * 36,
      updatedAt: now - 1000 * 60 * 15,
      version: 2,
      blocks: [
        {
          id: 'b-w1',
          type: 'callout',
          calloutTone: 'info',
          content:
            '100 % lokal, Ende-zu-Ende-verschlüsselt mit AES-256-GCM und null Cloud-Abhängigkeiten. Alle deine Gedanken bleiben ausschließlich auf deinen eigenen Geräten.',
        },
        {
          id: 'b-w2',
          type: 'paragraph',
          content:
            'Aether Vault vereint die Geschwindigkeit von schnellen Notizkarten mit einem ruhigen WYSIWYG-Block-Editor, strukturierten Datenbanken, einem interaktiven Wissensgraph und einer datenschutzgeschützten MCP-Schnittstelle.',
        },
        {
          id: 'b-w3',
          type: 'h2',
          content: 'Die wichtigsten Tastenkürzel',
        },
        {
          id: 'b-w4',
          type: 'bullet',
          content: 'Tippe „/“ im Editor für das Slash-Menü (2-Spalten, Tabelle, Skizze, Callout, Toggle).',
        },
        {
          id: 'b-w5',
          type: 'bullet',
          content: 'Tippe „[[“ für bidirektionale Wikilinks wie [[Architektur: Datenschutz & P2P]] oder [[KI-Agenten & MCP-Workflows]].',
        },
        {
          id: 'b-w6',
          type: 'bullet',
          content: 'Nutze Cmd/Ctrl + K für die Command Palette, Alt + 1–6 für die Ansichten und Cmd/Ctrl + L für die Tresor-Sperre.',
        },
        {
          id: 'b-w7',
          type: 'toggle',
          content: 'Wie funktionieren P2P-Sync & Zero-Trust MCP?',
          toggleOpen: false,
          toggleContent:
            'Öffne oben rechts „P2P-Sync“, um Geräte direkt ohne Cloud-Server zu koppeln (WebRTC-QR oder Tab-Mesh). Im „MCP-Hub“ kannst du live testen, wie KI-Agenten über Spec 2026-07-28 zugreifen – und wie private Notizen unsichtbar bleiben.',
        },
        {
          id: 'b-w8',
          type: 'h3',
          content: 'Erste Schritte zum Ausprobieren',
        },
        {
          id: 'b-w9',
          type: 'todo',
          checked: true,
          content: 'Erste Schnellnotiz in der Karten-Ansicht festhalten',
        },
        {
          id: 'b-w10',
          type: 'todo',
          checked: false,
          content: 'Im MCP-Inspector die KI-Sperrzone mit dem voreingestellten Privatsphäre-Test prüfen',
        },
        {
          id: 'b-w11',
          type: 'todo',
          checked: false,
          content: 'Master-Passphrase & 12-Wörter-Recovery im Privatsphäre-Zentrum aktivieren',
        },
      ],
      versions: [
        {
          id: 'ver-w-init',
          timestamp: now - 1000 * 60 * 60 * 12,
          label: 'Erstfassung',
          author: 'Nutzer',
          title: 'Willkommen in Aether Vault',
          tags: ['start'],
          status: 'Entwurf',
          priority: 'Mittel',
          blocks: [
            {
              id: 'b-w1-old',
              type: 'paragraph',
              content: 'Erster Entwurf des lokalen Aether-Vault-Leitfadens.',
            },
          ],
        },
      ],
    },
    {
      id: 'note-architektur',
      title: 'Architektur: Datenschutz & P2P',
      folderId: 'folder-wissen',
      objectType: 'Wissen',
      status: 'Aktiv',
      priority: 'Hoch',
      tags: ['kryptografie', 'p2p', 'signal-ethos'],
      pinned: true,
      tint: 'indigo',
      aiBlinded: false,
      createdAt: now - 1000 * 60 * 60 * 30,
      updatedAt: now - 1000 * 60 * 42,
      version: 3,
      blocks: [
        {
          id: 'b-a1',
          type: 'paragraph',
          content:
            'Das Sicherheitsmodell orientiert sich am Signal- und Firefox-Ethos: Kryptografie erfolgt lokal vor jeder Speicherung, ohne zentrale Konten, ohne Telemetrie und ohne Cloud-Relay.',
        },
        {
          id: 'b-a2',
          type: 'columns',
          content: '',
          leftColumn:
            'Verschlüsselung at Rest\n• PBKDF2-SHA256 (300.000 Iterationen)\n• 16-Byte Zufalls-Salt\n• AES-256-GCM mit frischem 96-Bit-IV\n• Lokale IndexedDB-Persistenz',
          rightColumn:
            'Serverloser P2P-Abgleich\n• Direktes WebRTC ohne Signaling-Server\n• Signal-Sicherheitsnummer + 6-Emoji-Prüfung\n• Konfliktfreier Versions-Merge\n• Air-Gapped .aether-Pakete',
        },
        {
          id: 'b-a3',
          type: 'code',
          language: 'typescript',
          content: `// Tauri-2-ready PlatformAdapter Schnittstelle
export interface PlatformAdapter {
  storage: PlatformStorageAdapter; // IndexedDB -> Rust SQLite/FS
  crypto: PlatformCryptoAdapter;   // WebCrypto -> Ring/RustCrypto
  p2p: PlatformP2PAdapter;         // WebRTC -> LAN mDNS + QUIC
  mcpBridge: PlatformMcpBridgeAdapter;
}`,
        },
        {
          id: 'b-a4',
          type: 'paragraph',
          content:
            'Die Agenten-Sicherheit wird im Dokument [[KI-Agenten & MCP-Workflows]] vertieft. Die native Desktop- und Mobile-Portierung ist in [[Cross-Platform Roadmap (Linux, Windows, macOS, Mobile)]] geplant.',
        },
      ],
      versions: [
        {
          id: 'ver-a-1',
          timestamp: now - 1000 * 60 * 60 * 18,
          label: 'PBKDF2-Parameter ergänzt',
          author: 'Nutzer',
          title: 'Architektur: Datenschutz & P2P',
          tags: ['kryptografie'],
          status: 'Entwurf',
          priority: 'Hoch',
          blocks: [
            {
              id: 'b-a1-old',
              type: 'paragraph',
              content: 'Grundkonzept für lokale AES-GCM-Verschlüsselung ohne Cloud-Server.',
            },
          ],
        },
      ],
    },
    {
      id: 'note-mcp-workflows',
      title: 'KI-Agenten & MCP-Workflows',
      folderId: 'folder-projekte',
      objectType: 'Projekt',
      status: 'Aktiv',
      priority: 'Hoch',
      tags: ['mcp', 'ki-agenten', 'zero-trust'],
      pinned: false,
      tint: 'violet',
      aiBlinded: false,
      dueDate: today,
      createdAt: now - 1000 * 60 * 60 * 24,
      updatedAt: now - 1000 * 60 * 28,
      version: 2,
      blocks: [
        {
          id: 'b-m1',
          type: 'paragraph',
          content:
            'Aether Vault implementiert das Model Context Protocol (Spec 2026-07-28) mit einer harten Zero-Trust-Firewall. Grundlage ist die Sicherheitsarchitektur aus [[Architektur: Datenschutz & P2P]].',
        },
        {
          id: 'b-m2',
          type: 'h2',
          content: 'Berechtigungsmatrix der lokalen MCP-Engine',
        },
        {
          id: 'b-m3',
          type: 'table',
          content: '',
          tableData: [
            ['Tool / Ressource', 'Zugriffsart', 'Freigabe-Modus', 'AI-Blinded-Schutz'],
            ['vault_search / note_read', 'Nur Lesen', 'Sofort erlaubt', 'Strikt ausgeblendet'],
            ['note_create / append', 'Schreiben', 'Human-in-the-Loop', 'Kein Zugriff'],
            ['note_update_properties', 'Schreiben', 'Diff-Vorschau + Rollback', 'Kein Zugriff'],
            ['aether://graph/topology', 'Ressource', 'Sofort erlaubt', 'Knoten entfernt'],
          ],
        },
        {
          id: 'b-m4',
          type: 'todo',
          checked: true,
          content: 'Stateless JSON-RPC 2.0 Handler nach MCP 2026-07-28 verifizieren',
        },
        {
          id: 'b-m5',
          type: 'todo',
          checked: false,
          content: 'Lokale Ollama-Integration auf 127.0.0.1:11434 mit Qwen 2.5 testen',
        },
      ],
      versions: [],
    },
    {
      id: 'note-wochenplanung',
      title: 'Wochenplanung & Einkauf',
      folderId: 'folder-alltag',
      objectType: 'Aufgabe',
      status: 'Aktiv',
      priority: 'Mittel',
      tags: ['alltag', 'einkauf', 'woche'],
      pinned: true,
      tint: 'amber',
      aiBlinded: false,
      dueDate: today,
      reminderAt: reminderTime,
      createdAt: now - 1000 * 60 * 60 * 14,
      updatedAt: now - 1000 * 60 * 9,
      version: 2,
      blocks: [
        {
          id: 'b-e1',
          type: 'paragraph',
          content: 'Kurze Übersicht für heute Nachmittag – lokal erinnert ohne Cloud-Kalender.',
        },
        {
          id: 'b-e2',
          type: 'todo',
          checked: true,
          content: 'Sauerteigbrot, Espresso-Bohnen und Hafermilch besorgen',
        },
        {
          id: 'b-e3',
          type: 'todo',
          checked: false,
          content: 'Wöchentliches lokales .aether-Backup auf USB-Stick speichern',
        },
        {
          id: 'b-e4',
          type: 'todo',
          checked: false,
          content: 'Abends 30 Minuten im Buch aus [[Buchnotizen: Digitaler Minimalismus]] weiterlesen',
        },
      ],
      versions: [],
    },
    {
      id: 'note-roadmap',
      title: 'Cross-Platform Roadmap (Linux, Windows, macOS, Mobile)',
      folderId: 'folder-projekte',
      objectType: 'Projekt',
      status: 'Aktiv',
      priority: 'Hoch',
      tags: ['tauri', 'linux', 'roadmap'],
      pinned: false,
      tint: 'emerald',
      aiBlinded: false,
      dueDate: today,
      createdAt: now - 1000 * 60 * 60 * 22,
      updatedAt: now - 1000 * 60 * 50,
      version: 2,
      blocks: [
        {
          id: 'b-r1',
          type: 'paragraph',
          content:
            'Durch die strikte Entkopplung über den PlatformAdapter lässt sich diese React/TypeScript-Codebasis direkt als native Tauri-2-App mit Rust-Backend ausliefern.',
        },
        {
          id: 'b-r2',
          type: 'h2',
          content: 'Zielplattformen & Paketformate',
        },
        {
          id: 'b-r3',
          type: 'bullet',
          content: 'Linux: AppImage, Flatpak, .deb (Debian/Ubuntu), .rpm (Fedora) & AUR (Arch Linux)',
        },
        {
          id: 'b-r4',
          type: 'bullet',
          content: 'macOS & Windows: Universelle Apple-Silicon/Intel-DMG sowie signierter MSI/NSIS-Installer',
        },
        {
          id: 'b-r5',
          type: 'bullet',
          content: 'Mobile: Tauri 2 Mobile für Android & iOS inkl. biometrischer Entsperrung',
        },
        {
          id: 'b-r6',
          type: 'todo',
          checked: true,
          content: 'PlatformAdapter-Interface von React-UI vollständig trennen',
        },
        {
          id: 'b-r7',
          type: 'todo',
          checked: false,
          content: 'Rust-stdio-Bridge für lokale MCP-Clients aus [[KI-Agenten & MCP-Workflows]] paketieren',
        },
      ],
      versions: [],
    },
    {
      id: 'note-buch-minimalismus',
      title: 'Buchnotizen: Digitaler Minimalismus',
      folderId: 'folder-wissen',
      objectType: 'Buch',
      status: 'Erledigt',
      priority: 'Niedrig',
      tags: ['bücher', 'fokus', 'minimalismus'],
      pinned: false,
      tint: 'neutral',
      aiBlinded: false,
      createdAt: now - 1000 * 60 * 60 * 72,
      updatedAt: now - 1000 * 60 * 60 * 5,
      version: 1,
      blocks: [
        {
          id: 'b-b1',
          type: 'quote',
          content:
            'Technologie soll unsere tiefsten Werte verstärken – nicht unsere Aufmerksamkeit in kleinen Portionen zersplittern.',
        },
        {
          id: 'b-b2',
          type: 'paragraph',
          content:
            'Kernprinzip für mein persönliches Wissenssystem: Werkzeuge müssen ruhig, schnell und dauerhaft in eigener Kontrolle sein – genau wie in [[Willkommen in Aether Vault]] beschrieben.',
        },
        {
          id: 'b-b3',
          type: 'h3',
          content: 'Wichtigste Erkenntnisse',
        },
        {
          id: 'b-b4',
          type: 'numbered',
          content: 'Aufmerksamkeit schützen: Fokus-Modus beim Schreiben statt endloser Tool-Leisten.',
        },
        {
          id: 'b-b5',
          type: 'numbered',
          content: 'Offene Formate bevorzugen: Markdown-Export verhindert Plattform-Lock-in.',
        },
      ],
      versions: [],
    },
    {
      id: 'note-finanzen-privat',
      title: 'Persönliche Finanzen & Notfall-Notizen',
      folderId: 'folder-alltag',
      objectType: 'Notiz',
      status: 'Wartend',
      priority: 'Hoch',
      tags: ['privat', 'finanzen', 'notfall'],
      pinned: false,
      tint: 'rose',
      aiBlinded: true,
      createdAt: now - 1000 * 60 * 60 * 40,
      updatedAt: now - 1000 * 60 * 60 * 2,
      version: 1,
      blocks: [
        {
          id: 'b-f1',
          type: 'callout',
          calloutTone: 'warning',
          content:
            'Diese Notiz ist doppelt geschützt: AI-Blinded ist aktiv und sie trägt die geschützten Tags #privat und #finanzen. Kein lokaler oder externer KI-Agent kann sie über MCP sehen oder finden.',
        },
        {
          id: 'b-f2',
          type: 'bullet',
          content: 'Notgroschen-Ziel: 6 Monatsausgaben auf separatem Tagesgeldkonto (Stand: 85 % erreicht).',
        },
        {
          id: 'b-f3',
          type: 'bullet',
          content: 'Hardware-Backup-Tresor & Recovery-Phrase: Feuerfest im Heim-Safe hinterlegt.',
        },
        {
          id: 'b-f4',
          type: 'todo',
          checked: false,
          content: 'Jährliche Steuerbelege im lokalen Archivordner prüfen',
        },
      ],
      versions: [],
    },
  ];

  return notes;
}

export function createSeedCanvas(): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  const nodes: CanvasNode[] = [
    {
      id: 'cn-1',
      kind: 'note',
      noteId: 'note-willkommen',
      title: 'Willkommen in Aether Vault',
      body: 'Zentraler Einstieg · Shortcuts /, [[, Cmd+K',
      x: 80,
      y: 90,
      width: 260,
      height: 132,
      tint: 'sky',
    },
    {
      id: 'cn-2',
      kind: 'note',
      noteId: 'note-architektur',
      title: 'Architektur: Datenschutz & P2P',
      body: 'AES-256-GCM · PBKDF2 300k · Serverless WebRTC',
      x: 420,
      y: 70,
      width: 270,
      height: 136,
      tint: 'indigo',
    },
    {
      id: 'cn-3',
      kind: 'note',
      noteId: 'note-mcp-workflows',
      title: 'KI-Agenten & MCP-Workflows',
      body: 'Zero-Trust Spec 2026-07-28 · Human-in-the-Loop',
      x: 420,
      y: 280,
      width: 270,
      height: 136,
      tint: 'violet',
    },
    {
      id: 'cn-4',
      kind: 'note',
      noteId: 'note-roadmap',
      title: 'Cross-Platform Roadmap',
      body: 'Tauri 2 · Linux (AppImage, Flatpak, Deb, RPM, Arch), macOS, Win, Mobile',
      x: 780,
      y: 170,
      width: 275,
      height: 146,
      tint: 'emerald',
    },
    {
      id: 'cn-5',
      kind: 'card',
      title: 'Design-Prinzip',
      body: 'Ruhiger Minimalismus + Liquid Glass · 0 Cloud-Calls · Kein Lock-in',
      x: 80,
      y: 295,
      width: 255,
      height: 120,
      tint: 'amber',
    },
  ];

  const edges: CanvasEdge[] = [
    { id: 'ce-1', fromNodeId: 'cn-1', toNodeId: 'cn-2', label: 'Kryptografie' },
    { id: 'ce-2', fromNodeId: 'cn-2', toNodeId: 'cn-3', label: 'Zero-Trust' },
    { id: 'ce-3', fromNodeId: 'cn-2', toNodeId: 'cn-4', label: 'PlatformAdapter' },
    { id: 'ce-4', fromNodeId: 'cn-3', toNodeId: 'cn-4', label: 'stdio Bridge' },
    { id: 'ce-5', fromNodeId: 'cn-1', toNodeId: 'cn-5', label: 'Leitbild' },
  ];

  return { nodes, edges };
}
