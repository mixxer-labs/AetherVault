# Aether Vault

**Aether Vault** ist eine lokale, offline-fähige Notizen-, Aufgaben- und Wissens-PWA mit optionaler Ende-zu-Ende-Verschlüsselung direkt im Browser. Alle Daten verbleiben standardmäßig auf deinem Gerät — ohne Account, ohne Cloud-Server und ohne Telemetrie.

---

## Kernfunktionen

- **Block-Editor & Wissen**: Überschriften, Checklisten, Callouts, Toggles, 2-Spalten-Layouts, Mini-Tabellen, Code-Blöcke, Skizzen-Canvas, `[[Wikilinks]]`, Backlinks und lokale Themen-Verknüpfungen.
- **Ansichten**: Tagesansicht (*Heute* mit Fokus-Timer), Dokumente, Karten, Datenbank, Wissensgraph und freies Canvas.
- **Lokale Verschlüsselung (v2)**:
  - Zufälliger 256-Bit Data Encryption Key (DEK), per AES-256-GCM sowohl mit deiner **Passphrase** (PBKDF2-SHA256, 600.000 Iterationen, mind. 12 Zeichen) als auch mit **12 Recovery-Wörtern** verpackt (*Key-Wrapping*).
  - Inkrementelle Per-Note-Speicherung in IndexedDB (`vault_notes_v2`) mit Web-Locks (`navigator.locks`) gegen Tab-Konflikte.
  - Automatische, verlustfreie Migration von v1-Tresoren inkl. unangetastetem `vault_backup_v1_<timestamp>`-Backup.
  - Strenge Lock-Isolation: Beim Sperren werden Arbeitsfläche, Editor und Klartext-RAM-Zustand vollständig entfernt.
- **Import, Export & Sync**:
  - Markdown-Export/-Import, `.aether`-verschlüsselte Backups, lokaler Ordner-Sync (File System Access API), `.ics`-Kalenderexport und manueller WebRTC/QR-Geräteabgleich ohne Cloud-Zwischenspeicher.
- **Offline-Architektur**:
  - Lokale Schriften (`@fontsource-variable/plus-jakarta-sans`, `@fontsource/jetbrains-mono`), keine Google-Fonts-Anfragen.
  - Strikte Content-Security-Policy (`default-src 'self'`, `connect-src 'self'`).

---

## Lokale Entwicklung

```bash
# Abhängigkeiten installieren
npm install

# Entwicklungsserver starten (http://localhost:3000)
npm run dev

# Typprüfung
npm run lint

# Produktions-Build (PWA + Code-Splitting)
npm run build

# Automatisierte Tests (Node Test Runner + tsx)
npx tsx --test src/services/*.test.ts src/utils/*.test.ts src/audit/*.test.ts
```

Es werden keine API-Schlüssel oder externen Dienste benötigt (siehe `.env.example`).

---

## Architektur-Überblick

```text
src/
├── App.tsx                     # Haupt-Shell, Lock-Isolation & Lazy-Loading (Code-Splitting)
├── context/
│   ├── VaultContext.tsx        # Zentraler Tresor-Zustand, Auto-Save, Lock/Unlock & Migration
│   ├── vaultTypes.ts           # Typdefinitionen & Standard-Einstellungen
│   └── FocusTimerContext.tsx   # Lokaler Fokus-Timer & Tagesprotokoll
├── services/
│   ├── cryptoVault.ts          # Web Crypto AES-256-GCM, PBKDF2 (600k) & v2 Key-Wrapping
│   ├── vaultStorage.ts         # Inkrementelle Per-Note-Persistenz, Revisionen & v1→v2 Migration
│   ├── platformAdapter.ts      # IndexedDB/localStorage-Adapter, Web Locks & Persistenz-Check
│   ├── vaultValidator.ts       # Eigene Daten ohne Kürzung vs. Import-Sanitizing mit Warnungen
│   ├── p2pSync.ts              # Manueller P2P/BroadcastChannel/WebRTC-Snapshot-Merge
│   └── markdownCodec.ts        # Markdown-Serialisierung & Wikilink-Analyse
├── components/
│   ├── BlockEditor.tsx         # Block-basierter Editor + ausgelagerte Module in ./editor/
│   ├── MobileShell.tsx         # Mobile Oberfläche + ausgelagerte Sheets in ./mobile/
│   └── ...                     # Ansichten (Graph, Canvas, Datenbank, Karten, Heute) & Modals
└── audit/                      # Regressions- und Phasen-Verifikationstests
```

---

## Sicherheitsgrenzen (ehrlich dokumentiert)

- **Kein Schutz gegen kompromittierte Geräte**: Wenn Malware, bösartige Browser-Erweiterungen oder physischer Zugriff im entsperrten Zustand vorliegen, kann eine Web-App Daten im Arbeitsspeicher nicht abschirmen.
- **Offline-Brute-Force**: Ein Angreifer mit Zugriff auf deine IndexedDB- oder `.aether`-Datei kann Passphrasen offline durchprobieren. Nutze daher eine starke Passphrase (mind. 12 Zeichen, besser 4+ zufällige Wörter) und bewahre deine 12 Recovery-Wörter offline auf.
- **Browser-Speicherbereinigung**: Browser können Daten bei extremem Speichermangel bereinigen. Aktiviere in den Einstellungen *„Dauerhaften Speicher anfordern“* und lege regelmäßig verschlüsselte `.aether`- oder Markdown-Backups an.

Weitere Details zum Datenschutz findest du in [`PRIVACY.md`](./PRIVACY.md).
