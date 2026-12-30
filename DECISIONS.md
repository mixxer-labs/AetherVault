# Aether Vault — Architektur- & Sicherheitsentscheidungen (`DECISIONS.md`)

Alle wesentlichen Entscheidungen orientieren sich strikt an der Prioritätsfolge:  
**Kein Datenverlust → Ehrliche Sicherheit → Einfachheit → Neue Features**.

---

## D-001: Teststrategie & TDD-Reihenfolge (Phase 0)
- **Entscheidung:** Vor jedem Fix existiert ein reproduzierbarer Test in `src/audit/p0-regressions.test.ts` (Node built-in `node:test` + `tsx`). Bestehende 51 Tests in `src/services/*.test.ts` und `src/utils/*.test.ts` bleiben unberührt und dienen als Regressionsschutz.
- **Begründung:** Garantiert, dass jeder P0-Befund nachweislich existiert und nach Phase 1 verlässlich behoben ist.

## D-002: Key-Wrapping-Architektur & Migration von `version: 1` (Phase 1, P0-1)
- **Entscheidung:** Einführung eines **Vault-Key-Format v2** mit zufälligem 256-Bit-AES-GCM Data Encryption Key (DEK):
  - Der zufällige DEK wird zweifach verpackt (AES-256-GCM Key Wrapping):
    1. `wrappedByPassphrase`: DEK verschlüsselt mit KEK aus Master-Passphrase (PBKDF2-SHA256, 600.000 Iterationen ab Phase 2, Salt A).
    2. `wrappedByRecovery`: DEK verschlüsselt mit KEK aus den 12 Recovery-Wörtern (PBKDF2-SHA256, Salt B).
  - Kein Klartext-DEK und keine Klartext-Recovery-Wörter werden jemals persistiert.
  - **Abwärtskompatibilität (`version: 1`):** Bestehende v1-Tresore (direkt aus Passphrase abgeleiteter Schlüssel, 300.000 Iterationen) bleiben vollständig lesbar. Vor automatischer Migration beim nächsten Unlock wird ein vollständiges Backup des unveränderten v1-Eintrags unter `vault_backup_v1_<timestamp>` angelegt; anschließend wird der Nutzer zur Bestätigung der neuen 12 Recovery-Wörter aufgefordert.
  - **LockScreen:** „Passphrase vergessen? Mit 12 Recovery-Wörtern wiederherstellen“ erlaubt Entpacken des DEK per Recovery-Phrase und sofortiges Setzen einer neuen Master-Passphrase.

## D-003: Unterscheidung „Leer“ vs. „Lesefehler“ & Recovery-Screen (Phase 1, P0-2 & P0-3)
- **Entscheidung:** `PlatformStorageAdapter` erhält eine explizite `readItem<T>(key)`-Methode mit diskriminiertem Rückgabetyp:
  - `{ status: 'ok', value: T, backend }`
  - `{ status: 'empty', backend }`
  - `{ status: 'error', error: string, backend }`
- Bei `status === 'error'` während Hydration oder Unlock — sowie bei korruptem/ungültigem entschlüsseltem Snapshot oder fehlendem verschlüsseltem Payload trotz `encryptionEnabled: true` — wechselt die App in einen **Read-Only Recovery-Screen** (Export des Roh-Ciphertexts/Fehlerdiagnose, **strikt keine Schreibzugriffe / kein Auto-Save**).

## D-004: Keine stille Kürzung eigener Tresordaten (Phase 1, P0-4)
- **Entscheidung:** Eigene entschlüsselte Tresordaten werden strukturell geprüft (Schema-/Typ-Validierung ohne harte Mengenlimits), **niemals** abgeschnitten.
- Mengenlimits (`MAX_NOTES_PER_SNAPSHOT`, `MAX_BLOCKS_PER_NOTE`, Ordner-Limit) gelten ausschließlich für fremde Importe (P2P, `.aether`-Fremdarchiv, Markdown-Import) und liefern sichtbare `warnings: string[]` statt stillem Datenverlust.

## D-005: Per-Note verschlüsselte Records + Web Locks (Phase 1, P0-5 & P0-6)
- **Entscheidung:** Speicherformat v2 in IndexedDB (`DB_VERSION = 2`) mit dedizierten Object Stores:
  - `kv_vault` (Metadaten, Ordner, Canvas, Migration-Backups)
  - `vault_notes_v2` (ein verschlüsselter Record pro `note.id` mit `rev` / `updatedAt` / eigenem 96-Bit-IV, sodass eine Bearbeitung nur die geänderte Notiz neu verschlüsselt)
- Alle Schreibvorgänge werden über `navigator.locks.request('aether-vault-write', ...)` (mit In-Process-Mutex-Fallback, falls Web Locks fehlen) serialisiert; vor dem Schreiben wird die gespeicherte Revision geprüft, damit zwei offene Tabs einander nicht blind überschreiben.
- Vor jedem Lock (`lockVault`, Auto-Lock, `Cmd+L`) sowie auf `visibilitychange` (hidden) und `pagehide` wird ausstehendes Auto-Save sofort geflusht. Schreibfehler werden dem Nutzer sichtbar gemeldet.

## D-006: Ehrliche Spracherkennung & Ausblendung des Browser-MCP-Hubs (Phase 1, P0-7 & P0-8)
- **Sprache:** `SpeechRecognition` setzt `processLocally = true`, sobald die Browser-API diese Eigenschaft unterstützt. Vor der ersten Nutzung wird unabhängig davon immer ein expliziter Datenschutz-Zustimmungsdialog angezeigt (weil auch bei vorhandenem `processLocally`-Attribut fehlende Offline-Sprachpakete oder Browser-Fallbacks möglich sind), inkl. Hinweis auf Tastatur-Diktat und dessen mögliche Cloud-Nutzung.
- **MCP:** `McpAgentHubModal`, der MCP-Tab in `SettingsModal`, `window.aetherAPI` sowie MCP-Werbeaussagen in `metadata.json` werden vollständig ausgeblendet/entfernt. Die reine Logik in `src/services/mcpEngine.ts` (samt bestehenden Tests) bleibt bis zu einer ggf. echten Companion-App intern erhalten, wird aber nirgends im Browser-UI als lokaler Server beworben.

## D-007: Lock-Sicherheit, lokale Fonts & CSP (Phase 2)
- Beim Sperren wird nicht nur der Key verworfen, sondern die gesamte Workspace-UI unmounted und sämtlicher Klartext aus React-State, Suchfeldern, Undo-Stack und FocusTimer entfernt; Reminder & globale Shortcuts pausieren im Lock-Zustand.
- Google Fonts werden entfernt und lokal gebündelt (`@fontsource-variable/plus-jakarta-sans` & `@fontsource-variable/jetbrains-mono` oder lokale `.woff2`-Dateien), gefolgt von einer strikten Content Security Policy (`default-src 'self'; connect-src 'self'; ...`).

## D-008: Package Manager & Aufräumen (Phase 3)
- Beibehaltung von **Bun** (`bun.lock`) als primärem Package Manager nach Auflösung des `esbuild`-Peer-Konflikts (damit sowohl `bun install` als auch `npm install` sauber laufen). Ungenutzte Pakete (`@google/genai`, `express`, `dotenv`, `@types/express`) und `GEMINI_API_KEY` werden in Phase 3 entfernt.

## D-009: Phase-5-Funktionen ohne Attrappen (Phase 5)
- **Universal-Eingabe & Fuzzy-Suche:** 100 % deterministisch und lokal ohne KI; der Fuzzy-Suchindex lebt ausschließlich im RAM und wird beim Sperren sofort geleert.
- **Anhänge & Portabilität:** Anhänge erlauben strikt nur sichere Binär-/Text-MIME-Typen (PNG, JPEG, WEBP, GIF, PDF, TXT, CSV, JSON; kein SVG/HTML-XSS) und werden mit der jeweiligen Notiz per AES-256-GCM verschlüsselt. Export erfolgt verlustarm als echtes Markdown-ZIP (`fflate`) inkl. `attachments/`.
- **P2P-Sync & QR:** Echter ISO/IEC-18004 QR-Code (`qrcode`) ersetzt die frühere dekorative 29×29-Matrix. Zusätzlich zu WebRTC-DTLS sichert eine ECDH-P-256 + HKDF-SHA256 + AES-256-GCM Anwendungsschicht alle Sync-Pakete nach expliziter Sicherheitsnummer-Bestätigung.
- **Passkey PRF & On-Device-KI:** Passkeys verpacken den bestehenden 256-Bit-DEK zusätzlich per WebAuthn-PRF + HKDF-SHA256 (Master-Passphrase bleibt immer Rückfallweg). On-Device-KI erscheint in der UI ausschließlich dann, wenn der Browser tatsächlich eine native On-Device-API bereitstellt, und bleibt für `aiBlinded`-Notizen strikt gesperrt.

## D-010: Zero-Dependency-Virtualisierung, WCAG 2.2 AA & TWA-Härtung (Phase 6)
- **Virtualisierung ohne Zusatzpakete:** `src/utils/virtualWindow.ts` implementiert reines, deterministisches 1D- und 2D-Windowing (`computeVirtualRange`, `computeVirtualGridRange`, `getScrollOffsetForIndex`) ohne externe Laufzeit-Abhängigkeiten — vollständig unit-getestet für 5.000+ Notizen in `DocumentsView`, `CardsView`, `DatabaseView` und `MobileShell`.
- **WCAG 2.2 AA Kontrast & Fokus-Verwaltung:** Alle Hell-/Dunkel- und Glas-Farbtokens erreichen rechnerisch ≥ 4,5:1 für Normaltext und ≥ 3:1 für UI-Komponenten (inkl. Smaragd `#047857`, Bernstein `#B45309`, Muted `#525560` / `#A1A6B4`, Glas-Opazität `0.90–0.96`). Alle Dialoge nutzen die gemeinsame Fokus-Falle `useModalFocusTrap` mit `Escape`-Schließen und Fokus-Wiederherstellung.
- **TWA Digital Asset Links Schutz:** Workbox `navigateFallbackDenylist` schließt `/^\/\.well-known\//` explizit aus, damit der Offline-Service-Worker niemals die Android-TWA-Verifizierung (`/.well-known/assetlinks.json`) abfängt.


