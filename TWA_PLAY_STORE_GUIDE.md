# Aether Vault — Google Play Store & TWA-Leitfaden (`TWA_PLAY_STORE_GUIDE.md`)

Dieser Leitfaden beschreibt die technischen Schritte, um die fertige PWA **Aether Vault** als **Trusted Web Activity (TWA)** im Google Play Store auszuliefern — ohne Cloud-Backend und ohne Adressleiste.

---

## 1. Voraussetzungen (bereits im Repository vorbereitet)

- **Web App Manifest (`vite.config.ts` / `dist/manifest.webmanifest`):**
  - `id: '/'`, `start_url: '/'`, `scope: '/'`, `display: 'standalone'`, `display_override: ['standalone', 'minimal-ui']`
  - `short_name: 'AetherVault'` (11 Zeichen, kompatibel mit Homescreen-Limits)
  - Separate Icons für `any` (`192×192`, `512×512`) und `maskable` (`512×512`) unter `public/`
  - Android App Shortcuts (`/?action=new-note`, `/?action=voice`, `/?action=today`)
  - Android Web Share Target (`share_title`, `share_text`, `share_url`)
- **Service Worker (`vite-plugin-pwa` / Workbox):**
  - Precaching aller lokalen Assets (`js, css, html, ico, png, svg, woff, woff2`)
  - `runtimeCaching: []` (keine externen URLs)
  - `navigateFallbackDenylist: [/^\/\.well-known\//]` — damit `.well-known/assetlinks.json` niemals vom Service Worker abgefangen wird.
- **Digital Asset Links Vorlage:** `public/.well-known/assetlinks.json`

---

## 2. Produktions-Hosting (HTTPS)

1. Baue das Produktions-Bundle:
   ```bash
   bun run build
   ```
2. Veröffentliche den Ordner `dist/` unter deiner finalen HTTPS-Domain (z. B. `https://app.deine-domain.tld`).
3. Empfohlene HTTP-Response-Header am Webserver / CDN:
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: no-referrer`
   - `Content-Security-Policy`: analog zum `<meta http-equiv="Content-Security-Policy">` in `index.html` (plus `frame-ancestors 'none'`).
4. Stelle sicher, dass `https://app.deine-domain.tld/.well-known/assetlinks.json` mit HTTP `200` und `Content-Type: application/json` ohne Redirect erreichbar ist.

---

## 3. Android TWA-Paket mit Bubblewrap erzeugen

1. Bubblewrap installieren (benötigt Node.js ≥ 18, JDK 17 und Android SDK Command-Line Tools):
   ```bash
   npm i -g @bubblewrap/cli
   ```
2. TWA-Projekt in einem separaten Ordner (nicht im Web-Repo) initialisieren:
   ```bash
   mkdir aether-vault-twa && cd aether-vault-twa
   bubblewrap init --manifest="https://app.deine-domain.tld/manifest.webmanifest"
   ```
   - **Application ID (`package_name`):** z. B. `de.deinname.aethervault` (einmalig, später nicht mehr änderbar)
   - **Keystore:** sicheren Release-Upload-Keystore erstellen und **offline sichern** (niemals ins Git-Repository einchecken!).
3. Signiertes Android App Bundle (`.aab`) bauen:
   ```bash
   bubblewrap build
   ```
   Erzeugt `app-release-bundle.aab` für die Google Play Console sowie `app-release-signed.apk` für lokale Gerätetests.

---

## 4. Digital Asset Links (`assetlinks.json`) verifizieren

Damit Chrome die Browser-Adressleiste in der TWA ausblendet, müssen Paketname und SHA-256-Zertifikats-Fingerprint exakt übereinstimmen:

1. **Lokaler Test-Fingerprint** aus dem Upload-Keystore auslesen:
   ```bash
   keytool -list -v -keystore android.keystore -alias android
   ```
2. **Play-App-Signing-Fingerprint** (nach dem ersten Upload in der Google Play Console unter *Einrichtung → App-Signatur* kopieren).
3. Beide Werte (Upload-Key für lokale Tests + Play-App-Signing-Key für Store-Nutzer) in `public/.well-known/assetlinks.json` eintragen, neu bauen und deployen:
   ```json
   [
     {
       "relation": ["delegate_permission/common.handle_all_urls"],
       "target": {
         "namespace": "android_app",
         "package_name": "de.deinname.aethervault",
         "sha256_cert_fingerprints": [
           "AA:BB:CC:...:PLAY_APP_SIGNING_SHA256",
           "DD:EE:FF:...:OPTIONAL_UPLOAD_KEY_SHA256"
         ]
       }
     }
   ]
   ```
4. Verifizierung testen über Google Statement List Generator/Tester oder direkt auf einem Android-Gerät via `adb install app-release-signed.apk`.

---

## 5. Google Play Console — Data Safety & Store-Eintrag

- **Datenschutzerklärung-URL:** Veröffentliche `PRIVACY.md` (mit Impressum/Kontaktadresse) unter einer öffentlichen HTTPS-URL und hinterlege sie in der Play Console.
- **Data Safety (Datensicherheit):**
  - *Erfasst oder teilt deine App Nutzerdaten?* → **Nein** (alle Notizen, Anhänge, Aufgaben und Einstellungen bleiben ausschließlich lokal im Gerät).
  - *Hinweis zur Spracherkennung:* In der Store-Beschreibung und Datenschutzerklärung transparent angeben, dass die optionale Browser-Spracherkennung je nach Gerät/Browser eine Einwilligung anfordert und ohne Offline-Sprachpaket ggf. den jeweiligen System-/Browser-Dienst nutzt.
- **Berechtigungen:** Keine eigenen Android-Berechtigungen erforderlich (Mikrofon/Dateizugriff werden erst bei expliziter Aktion im Browser/TWA-Kontext angefragt).
- **Store-Grafiken (manuell vor Release erstellen):**
  - App-Icon `512×512` PNG (vorhanden: `public/pwa-512x512.png`)
  - Feature Graphic `1024×500` PNG
  - Mindestens 2 Smartphone-Screenshots (9:16, z. B. `1080×1920`, Light & Dark Mode) sowie optional Tablet-Screenshots (7"/10").

---

## 6. Pflicht-Test vor dem öffentlichen Rollout (Interner Testtrack)

1. App aus dem **internen Testtrack** auf einem echten Android-Gerät installieren.
2. Prüfen, dass **keine Chrome-Adressleiste** erscheint (Asset Links verifiziert).
3. Flugmodus aktivieren → App komplett schließen & neu öffnen → Notizen anlegen, verschlüsseln, sperren, entsperren.
4. Android **App-Shortcuts** (Long-Press auf App-Icon: *Neue Notiz*, *Diktat*, *Heute*) testen.
5. Android **Teilen-Menü** (Text/URL aus einer anderen App an *Aether Vault* teilen) testen.
6. System-Zurück-Geste aus Editor und Modals prüfen (darf die App nicht unerwartet schließen).
