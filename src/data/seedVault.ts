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
      icon: '✨',
      folderId: 'folder-alltag',
      objectType: 'Notiz',
      status: 'Aktiv',
      priority: 'Hoch',
      tags: ['start', 'tipps', 'privat'],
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
            'Deine Notizen gehören dir allein: Alles bleibt zu 100 % lokal auf deinem Gerät, funktioniert komplett offline und lässt sich auf Wunsch mit AES-256 verschlüsseln.',
        },
        {
          id: 'b-w2',
          type: 'paragraph',
          content:
            'Halte schnelle Gedanken, Einkaufslisten, Projekte und Tagebucheinträge an einem ruhigen Ort fest – ganz ohne Konto, Abo oder Cloud-Zwang.',
        },
        {
          id: 'b-w3',
          type: 'h2',
          content: 'So holst du am meisten heraus',
        },
        {
          id: 'b-w4',
          type: 'bullet',
          content: 'Sprachnotiz: Tippe auf das Mikrofon, um Ideen oder Aufgaben direkt einzusprechen.',
        },
        {
          id: 'b-w5',
          type: 'bullet',
          content: 'Verknüpfen: Verbinde verwandte Gedanken wie [[Reise- & Projektideen]] oder [[Buchnotizen: Digitaler Minimalismus]] mit [[.',
        },
        {
          id: 'b-w6',
          type: 'bullet',
          content: 'Tagesfokus: Starte unter „Heute“ den Fokus-Timer mit sanftem Offline-Regen oder Rauschen.',
        },
        {
          id: 'b-w7',
          type: 'toggle',
          content: 'Wie sichere oder übertrage ich meine Notizen?',
          toggleOpen: false,
          toggleContent:
            'Unter „Ordner-Sync, Kalender & Import“ kannst du deine Notizen jederzeit als offene Markdown-Dateien sichern, Kalendertermine (.ics) übernehmen oder Geräte direkt per QR-Code verbinden.',
        },
        {
          id: 'b-w8',
          type: 'h3',
          content: 'Deine ersten Schritte',
        },
        {
          id: 'b-w9',
          type: 'todo',
          checked: true,
          content: 'Aether Vault geöffnet und bereit zum Schreiben',
        },
        {
          id: 'b-w10',
          type: 'todo',
          checked: false,
          content: 'Eine erste eigene Notiz oder Sprachnotiz anlegen',
        },
        {
          id: 'b-w11',
          type: 'todo',
          checked: false,
          content: 'Optional unter „Privatsphäre & Tresor“ ein eigenes Sperr-Passwort setzen',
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
              content: 'Erste Startnotiz in deinem persönlichen Aether Vault.',
            },
          ],
        },
      ],
    },
    {
      id: 'note-wochenplanung',
      title: 'Wochenplanung & Einkauf',
      icon: '☀️',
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
          content: 'Kurze Übersicht für heute Nachmittag – alles griffbereit ohne Cloud-Kalender.',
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
          content: 'Lokales Backup der wichtigsten Notizen sichern',
        },
        {
          id: 'b-e4',
          type: 'todo',
          checked: false,
          content: 'Abends 20 Minuten in [[Buchnotizen: Digitaler Minimalismus]] weiterlesen',
        },
      ],
      versions: [],
    },
    {
      id: 'note-projekte-ideen',
      title: 'Reise- & Projektideen',
      icon: '🧭',
      folderId: 'folder-projekte',
      objectType: 'Projekt',
      status: 'Aktiv',
      priority: 'Hoch',
      tags: ['reisen', 'planung', 'ideen'],
      pinned: false,
      tint: 'emerald',
      aiBlinded: false,
      dueDate: today,
      createdAt: now - 1000 * 60 * 60 * 28,
      updatedAt: now - 1000 * 60 * 35,
      version: 2,
      blocks: [
        {
          id: 'b-p1',
          type: 'paragraph',
          content:
            'Sammelplatz für geplante Kurztrips, kreative Wochenendprojekte und kleine Meilensteine. Inspiriert von [[Buchnotizen: Digitaler Minimalismus]].',
        },
        {
          id: 'b-p2',
          type: 'columns',
          content: '',
          leftColumn:
            'Kurztrip-Ziele\n• Südtirol – Wandern & Hütten\n• Kopenhagen – Architektur & Kaffee\n• Nordsee – Offline-Wochenende',
          rightColumn:
            'Packliste Basis\n• Reisepass & Ladekabel\n• Regenjacke & Trinkflasche\n• Notizbuch & Kopfhörer',
        },
        {
          id: 'b-p3',
          type: 'table',
          content: '',
          tableData: [
            ['Vorhaben', 'Zeitraum', 'Status'],
            ['Wochenendtrip Südtirol', 'Frühling', 'In Planung'],
            ['Arbeitsplatz aufräumen', 'Diese Woche', 'Aktiv'],
            ['Fotobuch sortieren', 'Offen', 'Idee'],
          ],
        },
        {
          id: 'b-p4',
          type: 'todo',
          checked: true,
          content: 'Lieblingsorte und Restaurant-Tipps sammeln',
        },
        {
          id: 'b-p5',
          type: 'todo',
          checked: false,
          content: 'Zugverbindungen und Unterkunft für das verlängerte Wochenende vergleichen',
        },
      ],
      versions: [],
    },
    {
      id: 'note-buch-minimalismus',
      title: 'Buchnotizen: Digitaler Minimalismus',
      icon: '📖',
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
          content: 'Aufmerksamkeit schützen: Feste Fokus-Zeiten ohne Benachrichtigungen einplanen.',
        },
        {
          id: 'b-b5',
          type: 'numbered',
          content: 'Offene Formate bevorzugen: Markdown-Export sorgt dafür, dass Notizen immer dir gehören.',
        },
      ],
      versions: [],
    },
    {
      id: 'note-finanzen-privat',
      title: 'Persönliche Finanzen & Notfall-Notizen',
      icon: '🔐',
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
            'Diese Notiz ist als Privat markiert und bleibt besonders geschützt auf diesem Gerät – perfekt für Versicherungsnummern, Budgets oder wichtige Unterlagen.',
        },
        {
          id: 'b-f2',
          type: 'bullet',
          content: 'Notgroschen-Ziel: 6 Monatsausgaben auf separatem Tagesgeldkonto (Stand: 85 % erreicht).',
        },
        {
          id: 'b-f3',
          type: 'bullet',
          content: 'Wichtige Dokumente & Backup-Schlüssel: Sicher zu Hause abgelegt.',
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
      body: '100 % lokal · Offline · Sprachdiktat & Fokus',
      x: 80,
      y: 90,
      width: 260,
      height: 128,
      tint: 'sky',
    },
    {
      id: 'cn-2',
      kind: 'note',
      noteId: 'note-wochenplanung',
      title: 'Wochenplanung & Einkauf',
      body: 'Tägliche Aufgaben & Erinnerungen auf einen Blick',
      x: 410,
      y: 70,
      width: 265,
      height: 128,
      tint: 'amber',
    },
    {
      id: 'cn-3',
      kind: 'note',
      noteId: 'note-projekte-ideen',
      title: 'Reise- & Projektideen',
      body: 'Kurztrips, Packlisten & Wochenendprojekte',
      x: 410,
      y: 255,
      width: 265,
      height: 128,
      tint: 'emerald',
    },
    {
      id: 'cn-4',
      kind: 'note',
      noteId: 'note-buch-minimalismus',
      title: 'Digitaler Minimalismus',
      body: 'Ruhige Werkzeuge für klaren Fokus im Alltag',
      x: 750,
      y: 160,
      width: 265,
      height: 128,
      tint: 'neutral',
    },
  ];

  const edges: CanvasEdge[] = [
    { id: 'ce-1', fromNodeId: 'cn-1', toNodeId: 'cn-2', label: 'Alltag' },
    { id: 'ce-2', fromNodeId: 'cn-1', toNodeId: 'cn-3', label: 'Ideen' },
    { id: 'ce-3', fromNodeId: 'cn-3', toNodeId: 'cn-4', label: 'Inspiration' },
    { id: 'ce-4', fromNodeId: 'cn-2', toNodeId: 'cn-4', label: 'Abendlektüre' },
  ];

  return { nodes, edges };
}
