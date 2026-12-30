# Aether Vault — Projektfortschritt (`PROGRESS.md`)

**Letztes Update:** 29.12.2026  
**Aktueller Stand:** **Alle Phasen 0–6 vollständig abgeschlossen** (inkl. WCAG 2.2 AA, Virtualisierung für 5.000 Notizen, Play-Store-/TWA-Vorbereitung und vollständigem `TODO_HUMAN.md`).

---

## Phasenübersicht

| Phase | Inhalt | Status | Abnahmekriterium |
|---|---|---|---|
| **Phase 0** | Befunde verifizieren, `AUDIT.md`, weitere Fehler ergänzen, P0-Repro-Tests | **Erledigt** | 8/8 P0-Befunde verifiziert + je 1 fehlschlagender Repro-Test + 11 zusätzliche Befunde (A1–A11) dokumentiert |
| **Phase 1** | Alle 8 P0-Fixes + v1→v2 Migration mit Backup + Recovery-Screen | **Erledigt** | 65/65 Tests grün (51 Bestand + 8 P0-Regressions + 6 Phase-1-Tests), Build & Lint sauber, Live-Browser-Flow verifiziert |
| **Phase 2** | Alle P1-Fixes (State/DOM beim Sperren leeren, PBKDF2 600k, Passphrase ≥12 + Stärke, lokale Fonts, strikte CSP, Persistenz, Lösch-Bestätigung) | **Erledigt** | 70/70 Tests grün, strikte CSP aktiv, 0 externe Requests & 0 Konsolenfehler beim Start, 0 Klartext im DOM bei Sperre |
| **Phase 3** | Aufräumen (Peer-Konflikt, ungenutzte Pakete, `.gitignore`, Modularisierung, Code-Splitting, README & Datenschutz) | **Erledigt** | Sauberes Install ohne Peer-Konflikte, Haupt-App-Bundle von 1.205,60 kB (318,73 kB gzip) auf **312,52 kB (76,49 kB gzip)** reduziert (-74 %), 74/74 Tests grün |
| **Phase 4** | Onboarding (≤3 Screens), vernünftige Defaults, i18n (DE & EN vollständig, + ES/FR/IT/PT-BR/TR/PL) | **Erledigt** | 87/87 Tests grün, ≤3-Screen-Onboarding + 2-Wort-Recovery-Prüfung, erste leere Notiz in <30 s, kein Seed-Zwang, „Mehr“ standardmäßig eingeklappt |
| **Phase 5** | Features „Zuerst“ (Universal-Eingabe, Fuzzy-Volltextsuche, Obsidian/Notion/Keep-Import, MD-ZIP-Export, Auto-Backup-Datei, Backup-Probe, Tresor-Gesundheit, verschlüsselte Anhänge) → „Danach“ (Passkey PRF, Vor einem Jahr, 30s-Zwischenablage, echter QR-Code & E2E-P2P, optionale Browser-KI) | **Erledigt** | 106/106 Tests grün, 0 Attrappen (echter ISO/IEC-18004 QR-Code & ECDH P-256 E2E-Sync), 0 Konsolenfehler, 0 externe Requests |
| **Phase 6** | WCAG 2.2 AA, Virtualisierung für 5.000 Notizen, Play-Store-/TWA-Vorbereitung | **Erledigt** | WCAG-Kontrast/Fokus-Fallen/Skip-Link, 5.000-Notizen-Virtualisierung & Benchmark, TWA-Manifest + `assetlinks.json` + `TWA_PLAY_STORE_GUIDE.md` + `TODO_HUMAN.md` verifiziert |

---

## Abgeschlossene Arbeiten in Phase 0

1. **Bestandsaufnahme & Checks ausgeführt:**
   - `npx tsc --noEmit`: 0 Fehler.
   - Bestehende Unit-Tests (`src/services/*.test.ts`, `src/utils/*.test.ts`): **51/51 grün**.
   - `npx vite build`: erfolgreich, Haupt-Bundle **1.205,60 kB (318,73 kB gzip)**.
   - `bun audit`: 3 moderate Funde in `vite-plugin-pwa > workbox-build > glob / minimatch`.
   - Browser-Verifikation (Chromium auf `http://localhost:3000`): 3 externe Requests an `fonts.googleapis.com` / `fonts.gstatic.com` beim Start bestätigt; 0 Konsolenfehler.
2. **Code-Audit dokumentiert (`AUDIT.md`):**
   - Alle 8 P0-, 8 P1- und 6 P2-Befunde mit exakten Zeilennummern bestätigt.
   - 11 weitere reale Fehler identifiziert (A1–A11).
3. **Fehlschlagende P0-Reproduktionstests erstellt (`src/audit/p0-regressions.test.ts`):**
   - Vor Phase 1: **0/8 pass, 8/8 fail**.
4. **Steuerungsdateien angelegt:** `AUDIT.md`, `DECISIONS.md`, `PROGRESS.md`, `TODO_HUMAN.md`.

---

## Abgeschlossene Arbeiten in Phase 1 (P0-Fixes)

1. **P0-1 & A4 — Echte Recovery per Key-Wrapping v2 + sichere v1→v2 Migration:**
   - `src/services/cryptoVault.ts`: Zufälliger 256-Bit-AES-GCM Data Encryption Key (DEK), zweifach verpackt via `wrapKey`/`unwrapKey` (Passphrase + Salt A, 12 Recovery-Wörter + Salt B). Bestehende v1-Tresore bleiben lesbar und nutzen die gespeicherte `kdfIterations`-Anzahl statt harter `300_000`.
   - Automatische v1→v2 Migration beim ersten Unlock legt vorher ein unverändertes Roh-Backup unter `vault_backup_v1_<timestamp>` an und zeigt die neuen 12 Recovery-Wörter einmalig zur Bestätigung an.
   - `src/components/LockScreen.tsx`: Vollständiger Recovery-Modus („Passphrase vergessen? Mit 12 Recovery-Wörtern wiederherstellen“) inkl. Neuverpackung des DEK mit neuer Passphrase.
2. **P0-2, P0-3 & A6 — Kein stiller Datenverlust bei Storage-Fehlern oder korruptem Payload:**
   - `src/services/platformAdapter.ts`: Diskriminiertes `readItem<T>(key)` (`ok` | `empty` | `error`) statt stillem `null`-Fallback.
   - `src/services/vaultStorage.ts` & `src/context/VaultContext.tsx` & `src/App.tsx`: Bei IndexedDB-Lesefehlern, fehlendem verschlüsseltem Payload trotz aktivierter Verschlüsselung oder korruptem/ungültigem entschlüsseltem Snapshot schaltet die App in einen **Read-Only Recovery-Screen** (Roh-Backup-Download, strikt keine Schreibzugriffe, kein Seed-Überschreiben).
3. **P0-4 — Eigene Tresordaten werden nie still gekürzt:**
   - `src/services/vaultValidator.ts`: Neue nicht-kürzende Validierung (`validateOwnVaultSnapshot`, `validateOwnVaultMeta`, `validateOwnVaultNote`) ohne Notiz-, Block- oder Ordner-Kappung für den eigenen Tresor. Import-Limits gelten nur für fremde Importe und liefern sichtbare `warnings: string[]`.
4. **P0-5 & P0-6 — Inkrementelle Per-Note-Verschlüsselung, Web Locks & Flush vor Lock/Tab-Wechsel:**
   - IndexedDB `DB_VERSION = 2` mit Object Store `vault_notes_v2` (ein verschlüsselter Record je `note.id` mit eigenem 96-Bit-IV; nur geänderte Notizen werden neu verschlüsselt).
   - Schreibzugriffe laufen über `navigator.locks.request('aether-vault-write', ...)` (mit In-Process-Mutex-Fallback) inkl. Revisionsprüfung gegen Blind-Überschreiben zwischen Tabs.
   - Sofortiger Flush (`persistVaultNow`) vor `lockVault`, Auto-Lock, `Cmd+L`, `visibilitychange` (`hidden`) und `pagehide`; sichtbare Fehleranzeige (`lastSaveError` + Toast) statt leerer `catch {}`.
5. **P0-7 — Ehrliche Spracherkennung (`VoiceCaptureModal.tsx`):**
   - Falsche Behauptung „100 % lokal verarbeitet – keine Cloud-Speicherung“ entfernt.
   - Fordert `rec.processLocally = true` an, wo verfügbar, und zeigt vor der ersten Nutzung immer einen expliziten Datenschutz-Zustimmungsdialog inkl. Hinweis auf mögliche Cloud-Nutzung von Browser-Spracherkennung und Systemtastatur-Diktat.
6. **P0-8 & A5 — Browser-MCP-Attrappe & `window.aetherAPI` entfernt:**
   - `McpAgentHubModal`, MCP-Tab in `SettingsModal`, `window.aetherAPI`, MCP-Endpunkt-Hint und MCP-Text in `metadata.json` entfernt.

---

## Abgeschlossene Arbeiten in Phase 2 (P1-Fixes)

1. **P1-1, A3, A8, A9 & A10 — Echte Sperr-Isolation (DOM-Unmount & RAM-Bereinigung):**
   - `src/App.tsx`: Im gesperrten Zustand wird ausschließlich `<LockScreen />` gerendert; Workspace-Shell, `BlockEditor` (inkl. Undo/Redo-Stack), `FocusTimerProvider` und alle Modals werden komplett unmounted.
   - `src/context/VaultContext.tsx`: Vereinheitlichtes `performLockAndWipe()` für manuelles Sperren, Auto-Lock und `Cmd/Ctrl+L` leert `notes`, `folders`, `canvasNodes`, `canvasEdges`, `searchQuery`, `selectedTag`, `toasts` und Modals aus dem React-State. Erinnerungs-Timer (A9) und globale Tastenkürzel (A10) sind im gesperrten Zustand strikt blockiert.
   - `src/context/FocusTimerContext.tsx` & `src/services/platformAdapter.ts`: Fokus-Tagesprotokoll unter `aether:focus_daily_log_v1` (mit automatischer Alt-Key-Migration) wird bei „Alle lokalen Daten löschen“ sauber mitgelöscht.
2. **P1-2, P1-3 & P1-4 — PBKDF2 600.000, ≥12-Zeichen-Passphrase & ehrliche Sicherheitshinweise:**
   - `src/services/cryptoVault.ts`: `PBKDF2_ITERATIONS = 600_000` (OWASP-Standard) bei voller Abwärtskompatibilität für bestehende v1-Tresore (`LEGACY_PBKDF2_ITERATIONS_V1 = 300_000`).
   - `src/utils/passphraseStrength.ts` & `src/components/PassphraseStrengthMeter.tsx`: Lokale Stärke- und Entropie-Bewertung, Mindestlänge 12 Zeichen für Master-Passphrase, Recovery-Neusetzung und `.aether`-Export (`SecurityVaultModal`, `SettingsModal`, `LockScreen`, `P2PSyncModal`).
   - Ehrlicher Hinweis in den Sicherheitseinstellungen, dass die Wartezeit nach 5 Fehlversuchen nur ein Browser-UI-Schutz ist und nicht gegen Offline-Angriffe auf eine kopierte Datenbank schützt.
3. **P1-5 & A11 — Lokale Fonts (0 externe Requests) & strikte Content Security Policy:**
   - `@fontsource-variable/plus-jakarta-sans` und `@fontsource/jetbrains-mono` lokal gebündelt; Google-Fonts-Links in `index.html` und `vite.config.ts` vollständig entfernt.
   - Strikte CSP in `index.html` (`default-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self' data:; ...`); irreführende feste „0 (Zero-Cloud)“-Zähler durch „Lokal · CSP aktiv“ ersetzt.
4. **P1-6, P1-7, P1-8 & A7 — Persistenz-Status, Klartext-Bereinigung & sichere Lösch-Bestätigung:**
   - `navigator.storage.persist()` wird beim Start angefragt und in `SettingsModal` → „Daten & Datenschutz“ ehrlich angezeigt (inkl. Fallback-Warnung, falls nicht IndexedDB aktiv ist).
   - Beim Aktivieren der Verschlüsselung werden eventuelle Klartext-Reste in `localStorage` explizit bereinigt (`cleanupLegacyPlaintextStorage`).
   - Alle destruktiven Aktionen („Alle Daten löschen“ & „Beispiel-Notizen laden“ in `SecurityVaultModal` & `SettingsModal`) erfordern nun die Texteingabe **`LÖSCHEN`** und bieten direkt daneben einen 1-Klick-Markdown-Backup-Download.
   - `LocalIntegrationsHubModal.tsx`: `mcpPolicy.bearerToken` wird aus unverschlüsselten JSON-Backups entfernt (A7).

---

## Abgeschlossene Arbeiten in Phase 3 (Aufräumen & Modularisierung)

1. **Abhängigkeiten, `.gitignore`, `.env.example` & Vite-ESM-Konfiguration bereinigt:**
   - `package.json`: `"name": "aether-vault"`, `"version": "1.0.0"`, ungenutzte Pakete (`@google/genai`, `express`, `dotenv`, `@types/express`) sowie der `esbuild`-Peer-Konflikt entfernt.
   - `.env.example` bereinigt; `.gitignore` ergänzt; `vite.config.ts` ESM-konform mit `manualChunks`; verwaiste `McpAgentHubModal.tsx` entfernt.
2. **Code-Splitting (`React.lazy` + `Suspense`) & Modularisierung:**
   - App-Hauptchunk um **-74 %** reduziert (1.205,60 kB → 312,52 kB).
   - `BlockEditor.tsx`, `VaultContext.tsx` und `MobileShell.tsx` sauber modularisiert; `README.md` und `PRIVACY.md` erstellt.

---

## Abgeschlossene Arbeiten in Phase 4 (Onboarding, Defaults & i18n)

1. **i18n-Engine & 8 Sprachpakete (`src/i18n/`):** DE & EN vollständig + ES/FR/IT/PT-BR/TR/PL, automatische Browser-Erkennung, `<html lang>`, lokalisiertes `SpeechRecognition.lang`.
2. **Vernünftige Defaults & ruhige Startansicht:** System-Theme, `prefers-reduced-motion`, 30-Tage-Papierkorb-Bereinigung, 5-Minuten-Auto-Lock, monatliche Backup-Erinnerung, leerer Erststart ohne Seed-Zwang, „Mehr“ eingeklappt.
3. **Erststart-Onboarding (≤3 Screens):** Sprache & Schnellstart, Passphrase + 12 Recovery-Wörter mit 2-Wort-Prüfung, direkt zur ersten leeren Notiz in <30 s.

---

## Abgeschlossene Arbeiten in Phase 5 (Features „Zuerst“ → „Danach“, keine Attrappen)

1. **Zuerst:** Universal-Eingabe ohne KI, tippfehlertolerante RAM-Volltextsuche, Markdown-ZIP-Export + Obsidian/Notion/Google-Keep-Import, automatische lokale `.aether`-Backup-Datei + echte Backup-Probe, 3-Säulen-Tresor-Gesundheit, verschlüsselte lokale Anhänge.
2. **Danach:** Passkey-Entsperren (WebAuthn PRF), Tagesansicht „Vor einem Jahr“ + ehrlicher PWA-Erinnerungshinweis, 30s-Zwischenablage, echter ISO/IEC-18004 QR-Code & ECDH-P-256 E2E-P2P-Sync, optionale native Browser-On-Device-KI (strikt unsichtbar wenn nicht vorhanden, `aiBlinded` gesperrt).

---

## Abgeschlossene Arbeiten in Phase 6 (WCAG 2.2 AA, 5.000-Notizen-Performance & Play Store / TWA)

1. **Virtualisierung & Performance für 5.000+ Notizen (`src/utils/virtualWindow.ts`, `src/utils/fuzzySearch.ts`):**
   - Deterministisches 1D- & 2D-Windowing (`computeVirtualRange`, `computeVirtualGridRange`, `getScrollOffsetForIndex`) integriert in `DocumentsView.tsx`, `CardsView.tsx`, `DatabaseView.tsx` (virtualisierte Tabelle + gestufte Kanban-/Galerie-Fenster) und `MobileShell.tsx` (Notiz- & Suchliste).
   - `fuzzySearch.ts` mit ASCII-Schnellpfad und allokationsarmen Rolling-Typed-Arrays für begrenzte Damerau-Levenshtein-Suche optimiert.
2. **WCAG 2.2 AA Barrierefreiheit (`src/index.css`, `src/utils/contrastAudit.ts`, `src/utils/useModalFocusTrap.ts`, `App.tsx`, alle Modals):**
   - Kontrast-Tokens für Hell- und Dunkelmodus sowie Glasflächen (`.liquid-glass-strong` / `.liquid-glass-pill`) auf ≥ 4,5:1 (Text) bzw. ≥ 3:1 (UI) gehärtet und mathematisch im Unit-Test geprüft.
   - Skip-Link („Zum Inhalt springen“ → `#main-content`), globale `:focus-visible`-Fokusringe, native `@media (prefers-reduced-motion: reduce)`-Regel, schmale/200%-Zoom-Reflow-Härtung ohne horizontalen Überlauf und ≥ 44×44 px Mobile-Touch-Ziele.
   - Zentrale Fokus-Falle + `Escape`-Schließen + Fokus-Wiederherstellung (`useModalFocusTrap`) sowie `role="dialog"` & `aria-modal="true"` in allen 10 Dialogen/Sheets verdrahtet.
3. **Play-Store- / TWA-Vorbereitung & vollständige Übergabe:**
   - `vite.config.ts`: `display_override`, `prefer_related_applications: false` und Workbox `navigateFallbackDenylist: [/^\/\.well-known\//]`, damit `assetlinks.json` niemals vom Service Worker abgefangen wird.
   - `public/.well-known/assetlinks.json` (Digital-Asset-Links-Vorlage), `TWA_PLAY_STORE_GUIDE.md` (Bubblewrap/Keystore/Data-Safety/Test-Leitfaden) und vollständiges `TODO_HUMAN.md` erstellt.





