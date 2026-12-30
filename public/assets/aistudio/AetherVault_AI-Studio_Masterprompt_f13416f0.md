# Aether Vault: Audit- und Build-Auftrag für Google AI Studio (Stand 28.12.2026)

## 0. Auftrag und Regeln

Du bist Lead Web Engineer, Security Engineer und Product Designer für **Aether Vault**: eine local-first, verschlüsselte Notiz- und Aufgaben-PWA (React 19, TypeScript, Vite, Tailwind 4). Ziel: die private Notiz-App, der man wirklich vertrauen kann und die ohne Einrichtung sofort angenehm ist.

Priorität, strikt in dieser Reihenfolge: **kein Datenverlust → ehrliche Sicherheit → Einfachheit → neue Features**.

- Arbeite autonom Phase für Phase. Entscheidungen in `DECISIONS.md`, Stand in `PROGRESS.md`, Dinge für den Entwickler in `TODO_HUMAN.md`. Auf „weiter“ folgt die nächste offene Phase.
- Halte nur an, wenn Nutzerdaten gefährdet wären, Kosten entstehen oder etwas fehlt, das nur der Entwickler liefern kann.
- Bestehenden Stack behalten, kein Rewrite. Funktionierendes nicht umbauen.
- Vor jedem Fix einen Test schreiben, der den Fehler zeigt. Nach jeder Phase: `tsc --noEmit`, alle Tests, `vite build` grün.
- Änderungen am Speicherformat: versioniert, mit Migration und automatischem Backup des alten Stands. Bestehende Tresore (`version: 1`) müssen lesbar bleiben.
- Keine Attrappen, keine erfundenen APIs, keine Werbeaussage, die der Code nicht erfüllt. „Getestet“ nur, was du ausgeführt hast.

## 1. Ausgangslage (externes Code-Audit vom 28.12.2026)

Gemessen: `tsc --noEmit` ohne Fehler, Build erfolgreich, 51/51 Tests grün, Haupt-Bundle 846 KB (235 KB gzip). `npm install` scheitert an einem Peer-Konflikt (`esbuild ^0.25` gegen Vite 8, das `^0.27 || ^0.28` erwartet); `bun install` funktioniert. `bun audit`: 3 moderate Funde in der Kette von `vite-plugin-pwa`.

Die P0- und P1-Befunde sind aus dem Code abgeleitet, nicht im Browser reproduziert. **Prüfe jeden per Test und dann behebe ihn.**

### P0: Datenverlust und falsche Sicherheitsversprechen

| # | Stelle | Problem | Fix |
|---|---|---|---|
| 1 | `VaultContext.tsx`, `enablePassphraseEncryption`, `verifyRecoveryPhrase` | Die 12 Recovery-Wörter werden nur als Hash geprüft. Der Schlüssel stammt allein aus der Passphrase. **Passphrase vergessen = alles verloren** | Zufälligen Data Key erzeugen, je einmal mit Passphrase-Key und Recovery-Key verschlüsselt speichern (Key Wrapping). „Passphrase vergessen“ im `LockScreen`. Bestehende Nutzer beim nächsten Unlock migrieren und neue Wörter bestätigen lassen |
| 2 | Hydration und `platformAdapter.getItem` | Lesefehler liefern `null` oder werden verschluckt. State startet mit Seed-Daten, Auto-Save kann den echten (auch verschlüsselten) Tresor überschreiben | „Leer“ und „Lesefehler“ unterscheiden. Bei Fehler: Recovery-Screen, **keine Schreibzugriffe** |
| 3 | `unlockVault` | Schlägt Parsen oder Validieren nach dem Entschlüsseln fehl, wird trotzdem entsperrt. Auto-Save überschreibt den Tresor mit dem Speicherstand im RAM | Unlock abbrechen, Ciphertext unverändert lassen, Export anbieten |
| 4 | `unlockVault` + `sanitizeIncomingSnapshot` | Der Import-Filter läuft auch auf dem eigenen Tresor und kürzt still (z. B. über 2000 Notizen, 500 Blöcke, 200 Ordner) | Eigene Daten nie kürzen. Limits nur für fremde Importe, mit Warnung |
| 5 | Auto-Save (350 ms Debounce) | Sperren oder Tab schließen innerhalb des Fensters verwirft die letzte Änderung | Vor Sperren flushen, zusätzlich bei `visibilitychange`/`pagehide`. Speicherfehler sichtbar melden statt `catch {}` |
| 6 | Speichermodell | Ganzer Snapshot als ein Wert: zwei Tabs überschreiben sich gegenseitig, jede Änderung verschlüsselt alles neu | Ein verschlüsselter Record pro Notiz mit Revision, Web Locks für Schreibzugriffe |
| 7 | `VoiceCaptureModal.tsx` | UI verspricht „100 % lokal“, die Web Speech API kann Audio aber an einen Cloud-Dienst senden. `processLocally` wird nicht gesetzt und wird in Chrome für Android nicht unterstützt | `processLocally: true`, wo verfügbar. Sonst vor der ersten Aufnahme klar erklären und Zustimmung holen, oder auf die Tastatur-Diktierfunktion verweisen (auch diese kann Cloud nutzen) |
| 8 | MCP-Hub, `generateMcpClientConfigs` | Ein Browser kann keinen Server auf `127.0.0.1` betreiben. Die Configs verweisen auf `aether-vault-mcp`, das im Projekt nicht existiert | Hub und Claims ausblenden. Nur wieder zeigen, wenn es eine echte Companion-App gibt |

### P1

- Sperren löscht nur den Key; Klartext bleibt im React-State. Beim Sperren State, Undo-Stack und Suchdaten leeren.
- PBKDF2 mit 300.000 Iterationen liegt unter der OWASP-Empfehlung von 600.000 für SHA-256. Für neue Tresore anheben, alte beim Unlock migrieren.
- Mindestlänge: Passphrase 6, Export 4 Zeichen. Auf mindestens 12 anheben, Stärkeanzeige, Passphrasen empfehlen.
- Die Sperre nach Fehlversuchen schützt nicht gegen Offline-Angriffe auf die Datenbank. Nicht als starken Schutz bewerben.
- Google Fonts werden extern geladen (widerspricht „100 % offline“). Fonts lokal bündeln, danach strikte CSP.
- Fallback nach `localStorage`/RAM ist unsichtbar. Sichtbar warnen, nach Aktivieren der Verschlüsselung Klartextreste löschen.
- „Alles löschen“ und „Demo laden“ (`resetDemoVault`): Bestätigung per Texteingabe und Backup-Angebot prüfen.
- `navigator.storage.persist()` anfragen und an Backups erinnern.

### P2: Aufräumen

- Peer-Konflikt lösen, ein Package Manager, ein Lockfile. `name`/`version` in `package.json` setzen
- Ungenutzte Pakete (`@google/genai`, `express`, `dotenv`, zugehörige Types) und `GEMINI_API_KEY` entfernen, falls wirklich unbenutzt
- `.aistudio/` (rund 8,5 MB, v. a. Screenshots) und `dev-dist/` aus dem Repo, in `.gitignore`
- `BlockEditor.tsx` (ca. 2900 Zeilen), `MobileShell.tsx`, `VaultContext.tsx` (je ca. 2000) entlang der Zuständigkeiten aufteilen, erst nach den P0-Tests
- Code-Splitting für Graph, Canvas, Settings, Modals
- Eigenes README statt AI-Studio-Vorlage, Datenschutztext. `LICENSE` nur nach Entscheidung des Entwicklers

## 2. Gute Voreinstellungen ohne Konfiguration

Onboarding mit höchstens 3 Screens: Sprache (automatisch) → „Tresor schützen“ (empfohlen, Passphrase und Recovery-Wörter mit Abfrage, „Später“ möglich) → leere erste Notiz.

Automatisch aktiv: System-Theme, Auto-Save, Versionsverlauf, Papierkorb 30 Tage, Auto-Lock 5 Minuten (bei Verschlüsselung), monatliche Backup-Erinnerung, lokale Fonts, reduzierte Bewegung nach Systemeinstellung. Seed-Notizen nur als wählbare Demo.

Nie vorab aktiv: Mikrofon, Benachrichtigungen, Sync, jede Netzwerkverbindung.

Startansicht: Liste, Suche, „+“. Database, Graph, Canvas und Sync unter „Mehr“.

## 3. Features (erst nach Phase 2)

**Zuerst**
- Universelle Eingabe: Text wird lokal und ohne KI als Notiz, Aufgabe oder Termin erkannt, mit 1 Tap korrigierbar
- Volltextsuche mit Tippfehlertoleranz (lokaler Index im RAM)
- Import aus Obsidian, Notion (Markdown/CSV), Google Keep; verlustarmer Export als Markdown-ZIP
- Automatisches verschlüsseltes Backup in eine gewählte Datei (File System Access API, wo verfügbar)
- **Backup-Probe:** prüft, ob das letzte Backup sich wirklich entschlüsseln lässt
- **Tresor-Gesundheit:** eine ehrliche Ampel für Verschlüsselung, Backup-Alter, Speicher-Persistenz
- Anhänge und Bilder, verschlüsselt

**Danach**
- Entsperren per Passkey/WebAuthn PRF, wo unterstützt (Passphrase bleibt Rückfallweg)
- „Heute“: offene Aufgaben, Erinnerungen, Notiz von vor einem Jahr
- Selbstzerstörende Zwischenablage für sensible Blöcke (soweit der Browser es zulässt)
- Geräte-Sync nur mit Ende-zu-Ende-Verschlüsselung und authentifiziertem Pairing (QR)
- Optionale On-Device-KI nur, wenn der Browser sie anbietet; ohne sie fehlt nichts Wichtiges

Ehrlich anzeigen: Erinnerungen einer PWA sind bei geschlossener App nicht garantiert.

Nicht bauen: Cloud-Konto, Tracking, Werbung, Plugin-Marktplatz, Echtzeit-Teamarbeit.

## 4. Sprachen und Qualität

- i18n einführen (aktuell hartcodiertes Deutsch): zuerst Deutsch und Englisch vollständig, danach Spanisch, Französisch, Italienisch, Portugiesisch (BR), Türkisch, Polnisch. Locale für Datum, Zahlen, Spracherkennung, Datumserkennung; `manifest` und `lang` anpassen
- WCAG 2.2 AA: Kontraste auch auf Glas-Flächen, Tastaturbedienung, Fokus, 200 % Zoom, Touch Targets
- Flüssig mit 5.000 Notizen (Virtualisierung)

## 5. Phasen und Abnahme

| Phase | Inhalt | Fertig, wenn |
|---|---|---|
| 0 | Befunde verifizieren, `AUDIT.md`, weitere Fehler ergänzen | Je P0 ein fehlschlagender Test |
| 1 | P0 | Tests grün, alte Tresore migrieren ohne Verlust |
| 2 | P1 | CSP aktiv, keine externen Requests beim Start |
| 3 | Aufräumen | `npm install` oder `bun install` sauber, kleineres Start-Bundle |
| 4 | Onboarding, Defaults, i18n | Erste Notiz in unter 30 Sekunden |
| 5 | Features „Zuerst“, dann „Danach“ | Keine Attrappen |
| 6 | Accessibility, Performance, Play-Store-Vorbereitung (TWA-Anleitung) | `TODO_HUMAN.md` vollständig |

Abschlussbericht: erledigt, offen, ungetestet (echte Geräte, Mikrofon, Installation), Risiken, nächste drei Schritte.

**Beginne jetzt mit Phase 0.**
