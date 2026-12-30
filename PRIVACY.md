# Datenschutzhinweis — Aether Vault

**Stand:** Version 1.0  
**Grundsatz:** Aether Vault verarbeitet und speichert deine Notizen, Aufgaben und Einstellungen ausschließlich lokal auf deinem Gerät. Es gibt keinen Betreiber-Server, kein Nutzerkonto, kein Tracking und keine Telemetrie.

---

## 1. Welche Daten gespeichert werden — und wo

- **Notizen, Ordner, Aufgaben, Skizzen & Canvas-Elemente** werden lokal in der IndexedDB deines Browsers (`aether_vault_db_v1`) gespeichert (mit Fallback auf `localStorage`, falls IndexedDB blockiert ist).
- **Einstellungen, Design & Fokus-Protokoll** liegen lokal im Browser-Speicher deines Geräts.
- **Verschlüsselung (optional, empfohlen):** Wenn du die Tresor-Verschlüsselung aktivierst, werden alle Notizinhalte und Metadaten lokal per **AES-256-GCM** verschlüsselt (Schlüsselableitung über PBKDF2-SHA256 mit 600.000 Iterationen). Deine Passphrase und deine 12 Recovery-Wörter verlassen dein Gerät niemals.

---

## 2. Netzwerkverbindungen & Content-Security-Policy

- **Standardbetrieb: 0 externe Anfragen.** Alle Schriftarten, Icons und Skripte werden lokal ausgeliefert. Eine strikte Content-Security-Policy (`default-src 'self'`, `connect-src 'self'`) unterbindet unbeabsichtigte Abflüsse an Drittserver.
- Es werden keine Google Fonts, keine Analyse-Skripte, keine Crash-Reporter und keine KI-APIs geladen oder aufgerufen.

---

## 3. Optionale Funktionen mit expliziter Nutzeraktion

Zwei optionale Browser-Funktionen können Daten außerhalb des lokalen Speichers verarbeiten — **ausschließlich dann, wenn du sie aktiv auslöst**:

1. **Sprachdiktat (Web Speech API)**
   - Aether Vault setzt nach Möglichkeit `processLocally = true` für gerätelokale Spracherkennung.
   - Viele Browser (z. B. Chrome, Safari oder Edge ohne Offline-Sprachpaket) senden das Mikrofon-Audio dennoch an Spracherkennungsserver des jeweiligen Browser- oder Betriebssystem-Herstellers.
   - Deshalb zeigt Aether Vault vor dem ersten Start des Mikrofons einen **einmaligen Einwilligungshinweis** an. Ohne deine Zustimmung wird die Spracherkennung nicht gestartet.

2. **Direkter Geräte-Sync (WebRTC / QR-Austausch)**
   - Der optionale P2P-Sync erfolgt nur manuell durch dich zwischen deinen eigenen Geräten. Dabei wird eine direkte Verbindung zwischen den beteiligten Geräten aufgebaut; es existiert kein zentraler Aether-Vault-Server.

---

## 4. Export & vollständige Löschung

- **Export:** Du kannst deine Daten jederzeit als lesbares Markdown (`.md`) oder als verschlüsselte `.aether`-Datei exportieren.
- **Löschen:** Über *Einstellungen → Daten & Datenschutz* oder *Privatsphäre & Tresor* kannst du den gesamten lokalen Speicher (IndexedDB, `localStorage` und Fokus-Protokoll) nach ausdrücklicher Bestätigung (`LÖSCHEN`) vollständig von deinem Gerät entfernen. Alternativ kannst du die Website-Daten jederzeit direkt über die Browser-Einstellungen löschen.
