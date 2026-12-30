# Aether Vault — Verifiziertes Code- & Sicherheits-Audit (Phase 0)

**Stand:** 28.12.2026  
**Geprüfte Dateien:** `src/context/VaultContext.tsx`, `src/services/cryptoVault.ts`, `src/services/platformAdapter.ts`, `src/services/vaultValidator.ts`, `src/services/mcpEngine.ts`, `src/services/p2pSync.ts`, `src/services/markdownCodec.ts`, `src/context/FocusTimerContext.tsx`, `src/components/LockScreen.tsx`, `src/components/VoiceCaptureModal.tsx`, `src/components/McpAgentHubModal.tsx`, `src/components/SecurityVaultModal.tsx`, `src/components/SettingsModal.tsx`, `src/components/P2PSyncModal.tsx`, `src/components/LocalIntegrationsHubModal.tsx`, `src/components/CommandPalette.tsx`, `src/App.tsx`, `index.html`, `vite.config.ts`, `package.json`, `metadata.json`, `.gitignore`.

---

## 1. Gemessene Ausgangslage (reproduziert am 28.12.2026)

| Prüfung | Ergebnis | Details |
|---|---|---|
| `npx tsc --noEmit` | Grün (0 Fehler) | Typprüfung fehlerfrei |
| Bestehende Unit-Tests (`src/services/*.test.ts`, `src/utils/*.test.ts`) | 51/51 grün | Laufzeit ~3,0 s |
| Neue P0-Reproduktionstests (`src/audit/p0-regressions.test.ts`) | 8/8 rot (erwartet in Phase 0) | Belegt jeden P0-Befund #1–#8 |
| `npx vite build` | Erfolgreich (938 ms) | Haupt-Bundle `dist/assets/index-*.js`: **1.205,60 kB** (**318,73 kB gzip**), CSS: 118,70 kB (16,88 kB gzip), Vite-Warnung wg. `__dirname` in `vite.config.ts:131` |
| `bun audit` | 3 moderate Funde | `vite-plugin-pwa > workbox-build > glob@11.1.0` (1×), `minimatch@10.2.6 / 5.1.9` (2×) |
| Browser-Start (`http://localhost:3000`, Chromium) | **3 externe Requests** | `fonts.googleapis.com` CSS + 2× `fonts.gstatic.com` `.woff2` (widerspricht „100 % offline / 0 externe Requests“); 0 Konsolenfehler |
| Repository-Größen | `.aistudio/` 8,5 MB, `dev-dist/` 175 KB | Beide nicht in `.gitignore` |
| Große Monolith-Dateien | 3 Dateien > 2.000 Zeilen | `BlockEditor.tsx` (2.883), `MobileShell.tsx` (2.107), `VaultContext.tsx` (2.052), `SettingsModal.tsx` (1.238) |

---

## 2. Verifikation der P0-Befunde (Datenverlust & falsche Sicherheitsversprechen)

Alle 8 P0-Befunde aus dem Vorab-Audit wurden im Code verifiziert und mit je einem fehlschlagenden Test in `src/audit/p0-regressions.test.ts` reproduziert:

| # | Status | Fundstelle(n) | Verifizierter Befund | Repro-Test |
|---|---|---|---|---|
| **P0-1** | **Bestätigt** | `src/context/VaultContext.tsx:1139-1191`, `src/services/cryptoVault.ts:155-160`, `src/components/LockScreen.tsx:1-114` | `enablePassphraseEncryption` leitet den AES-Key direkt aus der Passphrase ab; `recoveryWords` werden nur als Einweg-SHA-256-Hash (`recoveryHashHex`) gespeichert. `verifyRecoveryPhrase` prüft nur diesen Hash. `LockScreen` hat keine „Passphrase vergessen“-Wiederherstellung. **Passphrase vergessen = vollständiger Datenverlust.** | `P0-1` (rot) |
| **P0-2** | **Bestätigt** | `src/services/platformAdapter.ts:106-126`, `src/context/VaultContext.tsx:454-486` | `IndexedDbStorageAdapter.getItem` fängt IDB-Fehler still ab, fällt auf `localStorage`/`memoryFallback` zurück und liefert `null` — ununterscheidbar von einem neuen leeren Tresor. `VaultContext` schluckt Fehler zusätzlich in `catch { // Fallback to seed data cleanly }`, setzt `hydratedRef.current = true` und erlaubt Auto-Save nach 350 ms, den realen Tresor zu überschreiben. | `P0-2` (rot) |
| **P0-3** | **Bestätigt** | `src/context/VaultContext.tsx:1255-1288` | Nach Entschlüsselung von `record.envelope` prüft `unlockVault` zwar `if (parsed.ok && isPlainObject(parsed.value))` und `if (validated.ok)`, setzt aber im Fehlerfall **trotzdem** `cryptoKeyRef.current = key`, `locked: false` und gibt `true` zurück. 350 ms später überschreibt Auto-Save den Ciphertext mit den im RAM liegenden Seed-/Alt-Daten. | `P0-3` (rot) |
| **P0-4** | **Bestätigt** | `src/context/VaultContext.tsx:1262`, `src/services/vaultValidator.ts:87-88, 356, 413, 430` | `unlockVault` ruft `sanitizeIncomingSnapshot` auf den eigenen entschlüsselten Tresor auf. Dort wird still gekürzt: max. 200 Ordner, max. 2.000 Notizen, max. 500 Blöcke pro Notiz, max. 30 Versionen, max. 500 Canvas-Nodes, max. 1.000 Edges — ohne jede Warnung. | `P0-4` (rot) |
| **P0-5** | **Bestätigt** | `src/context/VaultContext.tsx:511-562, 579-581, 643-646, 1203-1211` | Auto-Save hat 350 ms Debounce. Weder `lockVault`, noch Auto-Lock, noch `Cmd+L` flushen ausstehende Änderungen vorher. Es gibt keine `visibilitychange`-/`pagehide`-Handler. Speicherfehler werden in `catch { // Ignore transient storage errors }` still verschluckt. | `P0-5` (rot) |
| **P0-6** | **Bestätigt** | `src/context/VaultContext.tsx:100, 513-543`, `src/services/platformAdapter.ts:63-66` | Gesamter Tresor wird als einzelner monolithischer JSON-Snapshot unter `vault_payload_v1` gespeichert. Zwei offene Tabs überschreiben sich gegenseitig (Last-Write-Wins auf Gesamtsnapshot); jede kleine Tippeingabe serialisiert und verschlüsselt den kompletten Tresor neu; kein `navigator.locks`. | `P0-6` (rot) |
| **P0-7** | **Bestätigt** | `src/components/VoiceCaptureModal.tsx:108-112, 269` | UI verspricht pauschal `„100 % lokal verarbeitet – keine Cloud-Speicherung“` (Zeile 269). `SpeechRecognition` setzt `processLocally` nicht und holt vor Nutzung potenziell Cloud-gestützter Browser-Spracherkennung keine Einwilligung ein. | `P0-7` (rot) |
| **P0-8** | **Bestätigt** | `src/App.tsx:855`, `src/components/McpAgentHubModal.tsx`, `src/components/SettingsModal.tsx:913-1054`, `src/services/mcpEngine.ts:1411-1495`, `metadata.json:3` | Ein Browser kann keinen MCP-HTTP/stdio-Server auf `127.0.0.1:3847` betreiben; das referenzierte Binary `aether-vault-mcp` existiert im Projekt nicht. Dennoch ist `McpAgentHubModal` gemountet, `SettingsModal` enthält MCP-Code und `metadata.json` wirbt mit „Zero-Trust-MCP-Tresor“. | `P0-8` (rot) |

---

## 3. Verifikation der P1-Befunde

| # | Status | Fundstelle(n) | Verifizierter Befund |
|---|---|---|---|
| **P1-1** | **Bestätigt (+ verschärft, s. A8)** | `src/context/VaultContext.tsx:579, 644, 1209`, `src/App.tsx:832-863` | Sperren löscht nur `cryptoKeyRef.current = null`. Klartext-Notizen, Ordner, Canvas, Suchbegriffe, Undo-Stack in `BlockEditor` bleiben im React-State **und im gerenderten DOM hinter dem LockScreen**. |
| **P1-2** | **Bestätigt** | `src/services/cryptoVault.ts:42`, `src/context/VaultContext.tsx:1242`, `src/components/LockScreen.tsx:60` | `PBKDF2_ITERATIONS = 300_000` (OWASP-Empfehlung für PBKDF2-HMAC-SHA256: 600.000). Außerdem ist `300_000` in `unlockVault:1242` hartcodiert (siehe A4). |
| **P1-3** | **Bestätigt** | `src/components/SecurityVaultModal.tsx:60, 98`, `src/components/SettingsModal.tsx:206, 260`, `src/components/P2PSyncModal.tsx:222` | Mindestlänge Passphrase = 6 Zeichen, Export-Passwort = 4 Zeichen. Keine Stärkeanzeige, keine Empfehlung für lange Passphrasen. |
| **P1-4** | **Bestätigt** | `src/components/SettingsModal.tsx:736` | Bewirbt „Progressive Brute-Force-Sperre nach 5 Fehlversuchen“ ohne ehrlichen Hinweis, dass dies nur ein UI-Schutz im Browser ist und nicht gegen Offline-Angriffe auf eine kopierte IndexedDB schützt. |
| **P1-5** | **Bestätigt (im Browser gemessen)** | `index.html:25-30`, `vite.config.ts:86-114` | Lädt `Plus Jakarta Sans` und `JetBrains Mono` live von `fonts.googleapis.com` / `fonts.gstatic.com`. Keine CSP gesetzt. |
| **P1-6** | **Bestätigt** | `src/services/platformAdapter.ts:116-146`, `src/context/VaultContext.tsx:1151-1169` | Fallback von IndexedDB nach `localStorage`/RAM erfolgt lautlos. Beim Aktivieren der Verschlüsselung werden eventuelle Klartextreste in `localStorage` nicht explizit bereinigt. |
| **P1-7** | **Bestätigt** | `src/components/SecurityVaultModal.tsx:411-426`, `src/components/SettingsModal.tsx:1185-1224` | In `SecurityVaultModal` löschen beide Buttons (`resetDemoVault(false)` / `resetDemoVault(true)`) **sofort mit 1 Klick ohne jede Bestätigung oder Backup-Angebot**. In `SettingsModal` hat „Beispiel-Notizen laden“ gar keine Bestätigung, „Alle lokalen Daten löschen“ nur einen 2-Klick-Toggle ohne Texteingabe und ohne Backup-Angebot. |
| **P1-8** | **Bestätigt** | gesamte Codebase (`grep persist(` = 0 Treffer) | `navigator.storage.persist()` wird nirgends angefragt; es gibt keine Backup-Erinnerung und keine Anzeige des Persistenz-Status. |

---

## 4. Verifikation der P2-Befunde

| # | Status | Fundstelle(n) | Verifizierter Befund |
|---|---|---|---|
| **P2-1** | **Bestätigt** | `package.json:2, 4, 23, 31` | `name: "react-example"`, `version: "0.0.0"`, `esbuild: "^0.25.0"` kollidiert mit `vite: "^8.3.0"` (Peer-Konflikt bei `npm install`). Lockfile aktuell `bun.lock`. |
| **P2-2** | **Bestätigt** | `package.json:14, 17, 18, 26`, `.env.example` | `@google/genai`, `express`, `dotenv`, `@types/express` und `GEMINI_API_KEY` werden in `src/` und `vite.config.ts` nirgends importiert/genutzt. |
| **P2-3** | **Bestätigt** | `.gitignore`, `.aistudio/` (8,5 MB), `dev-dist/` (175 KB) | Weder `.aistudio/` noch `dev-dist/` stehen in `.gitignore`. |
| **P2-4** | **Bestätigt** | `BlockEditor.tsx` (2.883 Z.), `MobileShell.tsx` (2.107 Z.), `VaultContext.tsx` (2.052 Z.) | Stark monolithische Dateien; Aufteilung sinnvoll nach den P0-Fixes (Phase 3). |
| **P2-5** | **Bestätigt** | `src/App.tsx:42-57` | Alle Ansichten (`GraphView`, `CanvasView`, `DatabaseView`) und alle Modals sind statisch importiert → 1,2 MB Haupt-Bundle. |
| **P2-6** | **Bestätigt** | Workspace-Wurzel | Kein `README.md`, kein dedizierter Datenschutztext, keine `LICENSE` (Entscheidung Entwickler). |

---

## 5. Zusätzlich gefundene Fehler & Risiken (über das Vorab-Audit hinaus)

| ID | Schwere | Fundstelle | Problem | Empfohlener Fix |
|---|---|---|---|---|
| **A1** | **Hoch (Attrappe)** | `src/services/p2pSync.ts:172-249`, `src/components/P2PSyncModal.tsx:32-52` | `generateQrMatrix` erzeugt **keinen gültigen QR-Code** (keine Modus-/Längenbits, kein Reed-Solomon ECC, keine Format-Information, kein Zigzag-Layout) — kein QR-Scanner kann ihn lesen. | In Phase 5 durch echten standardkonformen QR-Encoder ersetzen oder bis dahin kein nicht-scannbares QR-Bild als QR-Code ausgeben. |
| **A2** | **Hoch** | `src/components/P2PSyncModal.tsx:95-124` | WebRTC `onmessage` nutzt ungeschütztes `JSON.parse(raw)` statt `safeJsonParse`; `pairedPeer?.deviceName` hängt in einer veralteten Closure; außerdem wird der komplette Vault-Snapshot bei `onopen` **automatisch gesendet, bevor** der Nutzer die Sicherheitsnummer verglichen hat. | `safeJsonParse` nutzen, Peer-Name über Ref lesen, Übertragung erst nach expliziter Safety-Number-Bestätigung (Phase 5). |
| **A3** | **Hoch** | `src/context/FocusTimerContext.tsx:11, 167, 185` | Fokus-Tagesprotokoll wird unter `aether_focus_daily_log_v1` direkt unverschlüsselt in `localStorage` gespeichert. `platformAdapter.storage.clearAll()` löscht nur Schlüssel mit Präfix `aether:` — „Alle lokalen Daten löschen“ lässt Fokus-Daten zurück! Außerdem bleibt `linkedNoteTitle` beim Sperren im State. | Über `platformAdapter` / verschlüsselten Vault speichern und beim Löschen & Sperren bereinigen (Phase 1/2). |
| **A4** | **Hoch** | `src/context/VaultContext.tsx:1237-1248` | `unlockVault` hardcodiert `iterations: 300_000` für die Verifier-Entschlüsselung und nutzt den Standardwert von `deriveAesKey`. Sobald PBKDF2 auf 600.000 angehoben wird, brechen bestehende v1-Tresore, wenn Iterationen nicht aus Metadaten gelesen werden. | Iterationen in `VaultSecurityMeta` (mit Fallback `300_000` für bestehende v1-Tresore) speichern und beim Unlock dynamisch verwenden (Phase 1/2). |
| **A5** | **Mittel** | `src/context/VaultContext.tsx:78, 1813-1843`, `src/data/seedVault.ts:24` | `window.aetherAPI` ist standardmäßig ohne Bearer-Token aktiv (`requireMcpTokenForWindowApi: false`) und `mcpPolicy.level` startet auf `'approval'` (Lesezugriff offen!). Jedes Skript / Browser-Extension im Page-Kontext kann im entsperrten Zustand alle nicht-blinded Notizen lesen. | Im Zuge von P0-8 `window.aetherAPI` entfernen/deaktivieren, bis eine echte Companion-Architektur existiert (Phase 1). |
| **A6** | **Mittel** | `src/context/VaultContext.tsx:1256-1277` | Wenn `STORAGE_SECURITY_KEY` (`encryptionEnabled: true`) existiert, aber `STORAGE_VAULT_KEY` fehlt (`null`), bricht `unlockVault` nicht ab, sondern entsperrt mit Seed-Daten im RAM und überschreibt ggf. den Speicher. | Fehlenden Payload bei aktivierter Verschlüsselung explizit abfangen und Recovery-Option zeigen statt lautlos Seed-Daten zu laden (Phase 1). |
| **A7** | **Mittel** | `src/components/LocalIntegrationsHubModal.tsx:135-171, 455-465` | Unverschlüsselter `.json`-Backup-Export enthält `mcpPolicy.bearerToken` im Klartext; Ordner-Import (`handleImportFromFolder`) erzeugt bei jedem Aufruf Duplikate statt ID-Abgleich und ruft `sanitizeVaultNote` nicht auf. | Sensible Session-Tokens aus Exporten ausschließen, Import deduplizieren & validieren (Phase 2/5). |
| **A8** | **Hoch** | `src/App.tsx:832-863` | `<LockScreen />` wird nur als Overlay *über* `<DesktopShell>` / `<MobileShell>` gerendert. Während der Tresor gesperrt ist, bleiben alle Notizinhalte im DOM (DevTools / Screenreader / Tab-Fokus lesbar!). | Bei `security.locked` Workspace-Shell, Editor und Modals komplett unmounten und State inkl. Suche & Undo-Stack leeren (Phase 1/2). |
| **A9** | **Mittel** | `src/context/VaultContext.tsx:591-620` | Lokaler Erinnerungs-Timer läuft auch im gesperrten Zustand weiter und zeigt `note.title` im Klartext in Toasts und System-Benachrichtigungen an. | Erinnerungs-Check bei `security.locked` pausieren (Phase 2). |
| **A10** | **Mittel** | `src/context/VaultContext.tsx:623-673, 971-994` | Globale Tastenkürzel (`⌘K`, `⌘N`, `⌘,`, `⌘S`, `Alt+1..6`) feuern auch auf dem LockScreen und können CommandPalette öffnen oder Notizen im Hintergrund anlegen. | Shortcuts im gesperrten Zustand blockieren (Phase 2). |
| **A11** | **Niedrig** | `src/components/SettingsModal.tsx:669`, `src/components/SecurityVaultModal.tsx:187` | Zeigt fest „0 (Zero-Cloud)“ / `cloudCallsCount: 0` an, obwohl beim Start 3 Google-Fonts-Requests ausgelöst werden (im Browser verifiziert). | Nach lokaler Font-Bündelung & CSP (Phase 2) ehrlich verifizieren und keine erfundenen Zähler anzeigen. |
