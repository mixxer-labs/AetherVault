# Aufgaben für den Entwickler (`TODO_HUMAN.md`)

Alles, was rechtliche Entscheidungen, externe Konten, geheime Schlüssel oder echte Hardware erfordert, liegt bewusst hier und wurde nicht automatisiert.

---

## 1. Rechtliches, Lizenz & Store-Angaben

- [ ] **Open-Source- oder proprietäre Lizenz wählen** und `LICENSE` im Projektstamm anlegen (z. B. MIT, Apache-2.0, AGPL-3.0 oder proprietär) sowie `"license"` in `package.json` setzen.
- [ ] **Datenschutzerklärung (`PRIVACY.md`) finalisieren:** Verantwortliche Person / Firma, Kontakt-E-Mail und ggf. Impressum ergänzen und unter einer dauerhaften öffentlichen HTTPS-URL veröffentlichen.
- [ ] **Ehrliche Produktbeschreibung prüfen:** Sicherstellen, dass Marketing- und Store-Texte keine Cloud-Synchronisation, kein KI-Hosting und keine garantierten Hintergrund-Erinnerungen bei geschlossener PWA versprechen.

---

## 2. Domain, HTTPS-Hosting & Sicherheits-Header

- [ ] **Finale Produktions-Domain festlegen** (z. B. `https://app.deine-domain.tld`) und `dist/` aus `bun run build` dort ausliefern.
- [ ] **HTTP-Sicherheitsheader am Server/CDN aktivieren:**
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `X-Frame-Options: DENY` / `Content-Security-Policy: ...; frame-ancestors 'none'`
- [ ] **Verifizieren im Produktions-Deployment:** Im Browser-Netzwerk-Tab prüfen, dass **0 externe Requests** auftreten und `/.well-known/assetlinks.json` ohne Redirect mit HTTP `200` und `application/json` ausgeliefert wird.

---

## 3. Google Play Store & Android TWA (`TWA_PLAY_STORE_GUIDE.md`)

- [ ] **Google Play Developer Account** einrichten/prüfen.
- [ ] **Eindeutige Android `package_name` festlegen** (z. B. `de.deinname.aethervault`).
- [ ] **Release-Keystore sicher erzeugen & offline verwahren** (niemals ins Git-Repository einchecken!).
- [ ] **Bubblewrap-TWA bauen** (`bubblewrap init` + `bubblewrap build` → `app-release-bundle.aab`).
- [ ] **Digital Asset Links vervollständigen:** Echte `package_name` und den **Play-App-Signing SHA-256 Fingerprint** (aus Google Play Console → *App-Signatur*) in `public/.well-known/assetlinks.json` eintragen, neu bauen und deployen.
- [ ] **Store-Assets erstellen:** Feature Graphic (`1024×500`), Smartphone-Screenshots (Hell & Dunkel), optional Tablet-Screenshots.
- [ ] **Google Play Data Safety Formular ausfüllen:** „Keine Datenerfassung / keine Weitergabe“ (inkl. transparentem Hinweis auf optionale Browser-Spracherkennung in der Datenschutzerklärung).
- [ ] **Internen Testtrack veröffentlichen** und TWA ohne Adressleiste auf einem echten Android-Gerät prüfen.

---

## 4. Pflicht-Tests auf echten Geräten (nicht in Headless-Chromium automatisierbar)

### Android (Chrome & installierte PWA / TWA)
- [ ] **PWA-Installation & Flugmodus:** Über „App installieren“ oder Play-Testtrack installieren, Flugmodus einschalten, App kalt starten, Notizen erstellen, verschlüsseln, sperren und wieder entsperren.
- [ ] **App-Shortcuts & Share Target:** Long-Press auf das App-Icon (*Neue Notiz*, *Diktat*, *Heute*) sowie Teilen eines Links/Textes aus Chrome/Messenger an Aether Vault testen.
- [ ] **System-Zurück-Geste:** Aus geöffnetem Editor, Modals und Bottom-Sheets zurückwischen — darf die App nicht vorzeitig schließen.
- [ ] **Passkey-Entsperren (WebAuthn PRF):** Fingerabdruck / Bildschirmsperre in *Privatsphäre & Tresor* aktivieren, Tresor sperren und per Passkey sowie per Master-Passphrase-Fallback entsperren.
- [ ] **Mikrofon & Spracherkennung:** Zustimmungsdialog prüfen, echte Sprachaufnahme starten, Berechtigung ablehnen & erneut testen.
- [ ] **Tastatur & Safe-Area:** Verhalten der virtuellen Tastatur im `BlockEditor` sowie Notch/Navigation-Bar-Abstände prüfen.

### iOS / iPadOS (Safari & Homescreen-PWA)
- [ ] **„Zum Home-Bildschirm“-Flow:** Über Safari-Teilen installieren, Offline-Start im Flugmodus prüfen.
- [ ] **Speicher-Persistenz & Backup-Hinweis:** Prüfen, ob Safari-Speicherverhalten sauber gemeldet wird und der `.aether`- & Markdown-ZIP-Export über die Dateien-App zuverlässig funktioniert.
- [ ] **Passkey (Face ID / Touch ID):** Prüfen, ob WebAuthn PRF verfügbar ist oder die ehrliche Nicht-unterstützt-Meldung angezeigt wird.

### Desktop (Chrome / Edge / Firefox / Safari)
- [ ] **Automatisches verschlüsseltes Backup (File System Access API):** In Chrome/Edge eine lokale `.aether`-Zieldatei verknüpfen, Notiz ändern, automatisches Schreiben prüfen und Datei mit der **Backup-Probe** testen. In Firefox/Safari den ehrlichen Fallback-Hinweis prüfen.
- [ ] **P2P-Sync zwischen 2 echten Geräten im selben WLAN:** QR-Code scannen / Offer & Answer austauschen, Sicherheitsnummer (6 Emojis + Zahlencode) vergleichen und bestätigen, Notizänderung Ende-zu-Ende synchronisieren.
- [ ] **Selbstzerstörende Zwischenablage (30 s):** Recovery-Wörter kopieren, Tab fokussiert lassen und nach 30 s prüfen, ob die Zwischenablage geleert wurde (sowie Hinweis auf OS-Zwischenablage-Historie beachten).
- [ ] **Screenreader-Durchlauf:** Mit **VoiceOver** (macOS/iOS), **NVDA** (Windows) oder **TalkBack** (Android) Skip-Link, Modals (Fokus-Falle & `Escape`), Block-Editor und Tab-Navigation testen.

---

## 5. Sicherheits- & Wartungschecks vor Release

- [ ] **Abhängigkeiten regelmäßig prüfen:** `bun audit` ausführen; bekannte Dev-Only-Funde in `vite-plugin-pwa > workbox-build > glob/minimatch` (nur Build-Zeit, kein Laufzeit-Code) bei Upstream-Update von `vite-plugin-pwa` aktualisieren.
- [ ] **Backup- & Recovery-Ernstfall proben:** Eigenen Test-Tresor verschlüsseln, `.aether`-Backup herunterladen, Browser-Speicher komplett löschen, Tresor per 12 Recovery-Wörtern und per `.aether`-Import wiederherstellen.
