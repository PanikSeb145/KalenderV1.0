# Testdokumentation – KalenderV1.1

Diese Dokumentation beschreibt alle automatisierten und manuellen Tests, die Ergebnisse der Testläufe für Version 1.1.0 und wie sich die Tests reproduzieren lassen. Die Rohprotokolle liegen in [`docs/evidence/`](evidence).

## 1. Testumgebung

| Komponente | Version / Umgebung |
|---|---|
| Betriebssystem | Windows 11 Enterprise (Build 10.0.26300), 64-Bit |
| Anzeige | 2560 × 1440 physisch bei 150 % Skalierung (144 DPI) – prüft die DPI-Skalierung der Admin-Konsole |
| JDK | Eclipse Temurin 25.0.4.1+1 LTS (`javac`, `java`) |
| Node.js | v26.15.1 |
| Browser für UI-Tests | Microsoft Edge (Playwright `chromium.launch({ channel: 'msedge', headless: true })`), Viewport 412 × 915, `deviceScaleFactor: 2` |
| Android SDK | build-tools 35.0.0, Plattform `android-35` (nur Build und statische Prüfung; **kein Gerät/Emulator vorhanden**) |
| .NET | .NET Framework 4.8, `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe` |
| Java-Bibliotheken (nur Tests) | `sqlite-jdbc-3.46.1.3.jar`, `slf4j-api-2.0.16.jar`, `slf4j-nop-2.0.16.jar` |
| npm-Pakete (nur Tests) | `playwright-core`, `jsqr`, `pngjs` |
| Testdatum | 29.12.2026 (Systemdatum; alle Datumsberechnungen beziehen sich darauf, „nächster Monat“ = Januar 2027) |

Alle Builds, Datenbanken, Screenshots und Protokolle entstehen in einem lokalen Arbeitsordner außerhalb des Repositories; im Repository liegen nur Quellen, Skripte, Dokumentation, die Release-Dateien und die kopierten Nachweisprotokolle.

## 2. Ergebnisübersicht (Version 1.1.0)

| Nr. | Testsuite | Was geprüft wird | Ergebnis | Protokoll |
|---|---|---|---|---|
| T1 | `BackendTest` (JVM, SQLite) | Krypto, Auth, Kontoimport, Markierungen, Notizen, Termine, Suche, Startseite, Einstellungen, Backup, Neustart-Persistenz | **151 / 151 bestanden** | [`evidence/backend-test.log`](evidence/backend-test.log) |
| T2 | `tests/ui/e2e.js` (Phase 1) | Komplette App-Oberfläche im Browser gegen `DesktopServer` (Abschnitte A–K) | **60 / 60 bestanden**, 0 JS-Fehler | [`evidence/e2e-phase1.log`](evidence/e2e-phase1.log) |
| T3 | `tests/ui/e2e-restart.js` (Phase 2) | Server-Neustart, gleiche Datenbank, neuer Browser: Sitzung, Einstellungen, Daten, Suche, Ab-/Anmeldung | **7 / 7 bestanden**, 0 JS-Fehler | [`evidence/e2e-phase2-restart.log`](evidence/e2e-phase2-restart.log) |
| T4 | `KalenderAdmin.exe --selftest` | PBKDF2-Testvektor, Passwort-Generator, Store-Persistenz, Konten-CRUD, Validierung, CSV, Kontodatei-Export, Nutzungsimport, QR-Encoder, Aktivitätslog | **45 / 45 bestanden**, Exitcode 0 | [`evidence/admin-selftest-result.json`](evidence/admin-selftest-result.json) |
| T5 | `tests/admin/verify-qr.js` | Rückdekodierung der 4 vom SelfTest erzeugten QR-PNGs mit jsQR | **4 / 4 bestanden** | [`evidence/admin-qr-verify.log`](evidence/admin-qr-verify.log), [`evidence/admin-qr-info.json`](evidence/admin-qr-info.json) |
| T6 | `tests/admin/interop.js` | Kontodatei aus der Admin-EXE → Import in Java-Backend (`DesktopServer`) → Anmeldung per Benutzername/E-Mail | **8 / 8 bestanden** | [`evidence/admin-interop.log`](evidence/admin-interop.log) |
| T7 | `tests/admin/gui-smoke.ps1 -Fresh` | Echte `KalenderAdmin.exe`: Ersteinrichtung → Konten (leer) → Konto anlegen → Passwort zurücksetzen → QR-Code → Aktivität → Abmelden → falsche/richtige Anmeldung | **19 / 19 bestanden** | [`evidence/admin-gui-smoke-fresh.log`](evidence/admin-gui-smoke-fresh.log) |
| T8 | `tests/admin/gui-smoke.ps1` (gefüllter Store) | Echte `KalenderAdmin.exe` mit 7 Konten, Nutzungsdaten und Protokoll: Anmeldung, Seiten, Dialoge, Screenshots | **6 / 6 bestanden** | [`evidence/admin-gui-smoke-seeded.log`](evidence/admin-gui-smoke-seeded.log) |
| T9 | APK-Statikprüfung | `aapt2 dump badging`, `apksigner verify --verbose --print-certs`, ZIP-Inhaltsprüfung (Asset-Pfade, Inhalte) | bestanden (Version 1.1.0, versionCode 3, Signatur v2/v3 gültig, 10 Assets mit `/`-Pfaden) | [`evidence/apk-badging.txt`](evidence/apk-badging.txt), [`evidence/apk-signature.txt`](evidence/apk-signature.txt), [`evidence/apk-contents.txt`](evidence/apk-contents.txt) |
| T10 | `tests/ui/screenshots.js` | Demo-Daten per RPC + 12 App-Screenshots (hell/dunkel) | **12 Screenshots**, 0 JS-Fehler | [`evidence/ui-screenshots.log`](evidence/ui-screenshots.log) |

Gesamt: **300 bestandene Prüfungen, 0 Fehlschläge** (App/Backend: 151 + 60 + 7 = 218; Admin: 45 + 4 + 8 + 19 + 6 = 82). Hinzu kommen 12 App-Screenshots (T10) und 10 Admin-Screenshots (GUI-Smoke, in docs/screenshots/), die ohne JavaScript-Fehler erzeugt wurden.

### Gefundene und behobene Fehler während der Tests

- **QR-Encoder:** Reed-Solomon-Restberechnung in `QrCode.cs` war zunächst falsch (falsche Reihenfolge von Multiplikation und XOR) → alle QR-PNGs waren mit jsQR nicht dekodierbar. Nach der Korrektur: 4/4 dekodierbar. Außerdem erwartete der SelfTest anfangs die falsche QR-Version für die 85-Byte-Standard-URL (Version 8 statt korrekt Version 6); Erwartung und Kapazitätsgrenzen wurden an die Spezifikation angepasst.
- **Admin-Konsole unter 150 % DPI:** Mit `AutoScaleMode.Dpi` wurden Schriften größer, aber Bedienelemente nicht mit skaliert (Text abgeschnitten). Umgestellt auf manuelle Skalierung (`AutoScaleMode.None` + `Ui.Scale`/`Ui.S` + `Control.Scale` in `OnLoad`, Fensteranpassung an den Arbeitsbereich). Bei 144 DPI per Screenshot und GUI-Smoke-Test verifiziert.
- **Admin-Übersicht:** Nutzungstabelle hatte horizontales Scrollen bzw. abgeschnittene Datumsspalte; Spaltenbreiten angepasst. `&` in Labels wurde als Mnemonic verschluckt (`UseMnemonic=false` gesetzt).
- **APK-Asset-Pfade (auf einem echten Gerät gefunden – Build 1 → Build 2):** `aapt2 link -A app\assets` schreibt die ZIP-Einträge unter Windows mit Backslash (`assets/www\index.html`). Auf dem Android-Gerät ist der Backslash Teil des Dateinamens, `file:///android_asset/www/index.html` existiert dort nicht → die WebView zeigte statt der App eine Fehlerseite („Seite nicht verfügbar“). Die automatisierten Tests hatten das nicht erkannt, weil sie die Oberfläche über den Desktop-Server (`http://127.0.0.1`) laden und die APK nur per `aapt2 dump badging`/`apksigner` geprüft wurde. **Fix:** `scripts/build_apk.ps1` bindet die Assets selbst mit expliziten `/`-Trennern ein, prüft das Ergebnis (keine Backslash-Einträge, Pflicht-Einträge vorhanden) und setzt `versionCode 3` (gleicher Signaturschlüssel). Verifiziert per ZIP-Inhaltsprüfung und SHA-256-Vergleich aller 10 Web-Asset-Dateien (`assets/www/...`) mit `app/assets/www` (Dateiliste inkl. SHA-256-Prüfsummen in `evidence/apk-contents.txt`). Die On-Device-Prüfung (M1–M10) steht nach wie vor aus.
- **Klick-Delegation nach Ab-/Neuanmeldung (UI, behoben):** Nach erneuter Anmeldung konnte die Klick-Delegation im Kalender ausfallen, weil der gebundene DOM-Zustand nicht zuverlässig zum neu gerenderten Inhalt passte. Behoben durch bindungsbezogene Neuinitialisierung pro `#content`-Element (`content.__calBound`); der zuvor nötige Retry-Workaround im E2E-Ablauf wurde entfernt. Der betroffene UI-E2E-Ablauf läuft jetzt grün (Phase 1: 60/60, Phase 2: 7/7).

## 3. Abgleich mit den geforderten Testfällen

| Geforderter Testfall | Wo automatisiert geprüft | Ergebnis |
|---|---|---|
| **Login korrekt** | T2 A („Anmeldung als Anna (Benutzername) erfolgreich“), T1 (`auth.login`), T6 (Admin-Kontodatei → Login als `carla` per Name und E-Mail) | bestanden |
| **Login falsch** | T2 A („Falsches Passwort wird abgelehnt“, „Deaktiviertes Konto wird mit klarer Meldung abgelehnt“), T1 (gleiche Fehlermeldung bei unbekanntem Konto und falschem Passwort) | bestanden |
| **Kontowechsel** | T2 K („Konto wechseln über Einstellungen → Abmeldung mit Hinweis“, „Bernd anmelden: keine Daten von Anna sichtbar“, „Anna erneut anmelden: eigene Daten und Einstellungen unverändert“), T3 („Abmelden und erneut anmelden nach Neustart“) | bestanden |
| **Markierungen mit Bezeichnung und Farbe** | T2 D („Drei Tage auswählen und gemeinsam als ‚Urlaub‘ (grün) markieren“, „Markierungen erscheinen als farbige Punkte in allen drei Tagen“), T1 (Markierungen anlegen/ändern/löschen, Farbvalidierung) | bestanden |
| **Notiz an markiertem Tag** | T2 E („Notiz am markierten Tag anlegen“, „Notiz bearbeiten: Titel ändern, Zeitstempel ‚Geändert‘ erscheint“, Validierung, XSS-Sicherheit, Löschen mit Bestätigung) | bestanden |
| **Getaktete und ganztägige Termine** | T2 F (Zeitvalidierung, Überschneidung wird markiert statt blockiert, ganztägiger Termin, Bearbeiten, Löschen mit Bestätigung), T1 (Termin-CRUD) | bestanden |
| **Monats-/Wochen-/Tagesansicht wechseln** | T2 C (Monatsansicht, Navigation, Sprungdialog), T2 G (Wochenansicht mit 7 Tageskarten, Tagesansicht, Zurück zur Monatsansicht, FAB-Dialoge), T3 („Kalender öffnet mit Standardansicht ‚Woche‘ und Sonntag als Wochenstart“) | bestanden |
| **Startseite nur lesend** | T2 B („Startseite enthält keine Bearbeiten-/Hinzufügen-Elemente (nur lesen)“, Leerzustände), T2 I (Daten, Mini-Kalender, Klick öffnet Tagesansicht im Kalender-Tab) | bestanden |
| **Admin: Konto anlegen** | T4 (`konten-erstellen`, `validierung-*`, `konto-bearbeiten`, `konto-deaktivieren`, `konto-aktivieren`, `konto-loeschen`), T7 (Dialog „Neues Konto“ ausfüllen und anlegen) | bestanden |
| **Admin: Passwort** | T4 (`passwort-generator`, `passwoerter-gehasht`, `passwort-zuruecksetzen`, `admin-einrichten`, `admin-passwort-geaendert`, `csv-*`), T7 (Generator füllt Feld, „Passwort zurücksetzen“-Dialog speichert) | bestanden |
| **Admin: QR-Code** | T4 (`qr-*`), T5 (jsQR-Dekodierung), T8 (QR-Seite in der echten EXE) | bestanden |
| **Admin: Metriken** | T4 (`nutzung-import*`), T8 (Übersicht mit 7 Konten, 3 Nutzungseinträgen, Protokoll), manuelle Sichtprüfung der Screenshots | bestanden |
| **Offline-Betrieb** | Konzeptionell: APK ohne `INTERNET`-Berechtigung (T9 `apk-badging.txt`), App-Oberfläche und Backend laufen im Test vollständig gegen lokale Dateien/`127.0.0.1`; Admin-Konsole arbeitet nur mit lokaler JSON-Datei. UI-Tests T2/T3/T10 benötigen keine externen Netzressourcen (alle Assets lokal). | bestanden (siehe Einschränkung Abschnitt 7) |
| **Persistenz nach Neustart** | T1 („Nach Neustart: …“-Prüfungen mit neu geöffneter DB), T3 (Server-Neustart + neuer Browser: Sitzung, Einstellungen, Daten, Suche, An-/Abmeldung, Backup-Konsistenz), T4 (`store-neu-laden`, `persistenz-neuladen`) | bestanden |

## 4. Detaillierte Testinhalte

### 4.1 BackendTest (T1) – 151 Prüfungen

`tests/java/com/kalender/tests/BackendTest.java` gegen `com.kalender.core.Backend` mit `JdbcSqlDb` auf einer temporären SQLite-Datei. Geprüfte Bereiche:

- **Krypto:** PBKDF2-Testvektor, Hashformat, Verifikation, Ablehnung manipulierter Hashes, Passwort-Generator.
- **Auth/Kontoimport:** Ersteinrichtung, Kontodatei-Import (hinzufügen/aktualisieren/deaktivieren), Login per Benutzername/E-Mail, deaktiviertes Konto, Sitzung nach Neustart, Kontoimport ohne Klartext.
- **Markierungen:** mehrere Markierungen pro Tag, Mehrfachauswahl (`marking.addMany`), Farb-/Labelvalidierung, Bearbeiten, Löschen, Datentrennung.
- **Notizen:** Anlegen an markiertem Tag, Zeitstempel, Bearbeiten, Löschen, Längengrenzen, HTML wird nicht ausgeführt.
- **Termine:** getaktet/ganztägig, Zeitvalidierung, Überschneidung erlaubt, Erinnerungswerte, Bearbeiten, Löschen.
- **Suche/Abfragen:** `calendar.range`, `day.get`, `home.get`, Suche über Termine/Notizen/Markierungen, Datentrennung zwischen Konten.
- **Einstellungen:** Speichern/Laden aller Felder, Validierung (Theme, Akzent, Schriftgröße, Wochenstart, Standardansicht).
- **Backup:** Export, Import „merge“/„replace“, ungültige Dateien, keine Verdopplung, Konten-Beschränkung.
- **Neustart:** Neue `Backend`-Instanz auf derselben DB-Datei – Sitzung, Daten und Einstellungen bleiben erhalten.

### 4.2 UI-End-to-End Phase 1 (T2) – 60 Prüfungen

`tests/ui/e2e.js` bedient die echte WebView-Oberfläche (`app/assets/www`) in Edge über Playwright gegen `DesktopServer` (Port 17322, frische Datenbank). Abschnitte:

| Abschnitt | Inhalt | Prüfungen |
|---|---|---|
| A | Ersteinrichtung, Kontoimport (Einfügen, Datei, ungültige Datei), falsches Passwort, deaktiviertes Konto, Anmeldung Anna | 8 |
| B | Startseite: nächster Monat, Statistiken 0, Leerzustände, keine Bearbeiten-Elemente | 2 |
| C | Drawer, Monatsansicht (42 Zellen), Monatswechsel über Jahresgrenze, Sprungdialog | 4 |
| D | Mehrfachauswahl: aktivieren/abbrechen, 3 Tage markieren, Punkte sichtbar | 3 |
| E | Tages-Sheet, Notizvalidierung, Notiz anlegen, bearbeiten mit Zeitstempel, XSS-Schutz | 5 |
| F | Termin-Dialog/Validierung, Überschneidung markiert, bearbeiten, löschen mit Bestätigung, ganztägig, Monatsdarstellung | 6 |
| G | FAB-Schnellauswahl, FAB-Notiz, Wochenansicht, Wochenkarte → Sheet, Tagesansicht, Segmentwechsel | 6 |
| H | Suche nach Termin, Markierung, Notiz, ohne Treffer/zu kurz, zurücksetzen | 4 |
| I | Startseite mit Daten, Klick auf markierten Tag/Termin öffnet Tagesansicht | 2 |
| J | Einstellungen: Konto/Rolle, Design dunkel, Schriftgröße XL, Akzent Pink, Wochenstart Sonntag, Standardansicht Woche, Erinnerung 30 Min., Benachrichtigungen ein/aus (2 Erinnerungen geplant), Reload-Persistenz | 5 |
| K | Backup-Export, Konto wechseln, Datentrennung Bernd, Suche ohne Annas Einträge, ungültiges Backup, Import „Zusammenführen“, Import „Ersetzen“ ohne Verdopplung, Abmelden mit Bestätigung, erneute Anmeldung Anna, Daten unabhängig | 10 |
| V1.1 Features | Startseite (Heute-Karte + klickbarer Mini-Kalender, read-only), Termin (Dauerchips, Endzeit-Mitführung, Duplizieren), Markierungs-Schnellvorschläge, Suche (Filterchips + Treffer-Hervorhebung), Einstellungen (ICS-Export + Kontodatei-Import-Dialog) | 5 |

(Summe 60; einzelne Prüfschritte siehe [`evidence/e2e-phase1.log`](evidence/e2e-phase1.log).)

### 4.3 UI-End-to-End Phase 2 – Neustart (T3) – 7 Prüfungen

`tests/ui/e2e-restart.js` nach Stoppen und Neustarten des `DesktopServer` auf derselben Datenbank, mit neuem Browserkontext:

1. Neuer Browser lädt nach Server-Neustart direkt Annas Konto (Sitzung erhalten).
2. Alle Einstellungen sind nach Neustart erhalten.
3. Kalender öffnet mit Standardansicht „Woche“ und Sonntag als Wochenstart.
4. Termine, Notiz und Markierungen sind nach Neustart im Kalender sichtbar.
5. Suche funktioniert nach Neustart auf den persistenten Daten.
6. Abmelden und erneut anmelden nach Neustart (Kontodaten bleiben erhalten).
7. Backup-Datei aus Phase 1 bleibt konsistent zum gespeicherten Stand.

### 4.4 Admin-Selbsttest (T4) – 45 Prüfungen

`KalenderAdmin.exe --selftest <ordner>` arbeitet headless (ohne GUI) auf einem Store im Zielordner und schreibt `selftest-result.json`, `selftest-accounts.json`, `selftest-store.json`, `qr-info.json` und vier QR-PNGs. Exitcode 0 nur bei 45/45.

Geprüfte Punkte (45/45, vollständig laut admin-selftest-result.json): pbkdf2-testvektor, hash-format, hash-verifizieren, hash-manipuliert, passwort-generator, passwort-generator-laenge, qr-QR-default.png, qr-QR-short.png, qr-QR-long.png, qr-QR-v10.png, qr-standardversion, admin-version, default-apk-url, qr-max-213, qr-kapazitaetsgrenzen, store-neu, admin-einrichten, admin-passwort-geaendert, store-neu-laden, konten-erstellen, passwoerter-gehasht, dirty-nach-aenderung, kein-klartext-in-datei, validierung-benutzername, validierung-passwort, validierung-email-rolle, konto-bearbeiten, konto-deaktivieren, konto-aktivieren, passwort-zuruecksetzen, csv-export, csv-kein-klartext-ohne-sitzung, csv-quoting, kontodatei-export, dirty-nach-export, nutzung-import, nutzung-import-fehler, nutzung-import-unbekannt, apk-url-setzen, persistenz-neuladen, bom-toleranz, dirty-nach-update, store-backup-reload, konto-loeschen, protokoll-leeren.

Auszug aus `evidence/admin-selftest-result.json`: `"ok": true, "passed": 45, "failed": 0`.

### 4.5 QR-Dekodierung (T5) – 4 Prüfungen

`node tests/admin/verify-qr.js <admin-test-ordner>` liest `qr-info.json` und dekodiert die PNGs mit jsQR:

| PNG | URL | Erwartet | Dekodiert |
|---|---|---|---|
| `QR-default.png` | `https://github.com/PanikSeb145/KalenderV1.0/releases/latest/download/KalenderV1.1.apk` | Version 6, 41 × 41 Module | identisch |
| `QR-short.png` | `https://example.de/kalender` | Version 3, 29 × 29 | identisch |
| `QR-long.png` | `https://github.com/PanikSeb145/KalenderV1.0/releases/download/v1.1.0/KalenderV1.1.apk?source=qr&campaign=print&medium=poster&extra=…` | Version 9, 53 × 53 | identisch |
| `QR-v10.png` | `https://example.de/downloads/kalender/KalenderV1.1.apk?source=qr&campaign=print&medium=poster&token=aaa…` | Version 10, 57 × 57 | identisch |

### 4.6 Interoperabilität Admin → App-Backend (T6) – 8 Prüfungen

`tests/admin/interop.js` startet gegen einen frischen `DesktopServer`:

1. `accounts.import` akzeptiert die von der EXE erzeugte Kontodatei (`total=4, added=4, activeInFile=4`).
2. Vier Konten importiert.
3. Login `carla` / `Carla-Start-2026!` über Benutzernamen erfolgreich (Rolle `user`, Anzeigename „Carla Conti“).
4. Login über `CARLA@example.de` (Groß-/Kleinschreibung egal) erfolgreich.
5. Falsches Passwort wird abgelehnt („Benutzername oder Passwort ist falsch.“).
6. Unbekanntes Passwort für `tom.admin` wird abgelehnt.
7. Kontodatei enthält kein Klartext-Passwort, Hashformat `pbkdf2-sha256$210000$…`.
8. Sonderzeichen im Anzeigenamen (`Becker; "Bernd"`) bleiben erhalten (CSV-/JSON-Escaping).

### 4.7 GUI-Smoke-Test der Admin-EXE (T7/T8)

`tests/admin/gui-smoke.ps1` startet die echte `KalenderAdmin.exe` mit `--store <datei>` und bedient sie über Win32-Nachrichten (Fenstertexte, `WM_SETTEXT`, `BM_CLICK`, `WM_COMMAND`, ListView-Zeilenklick) – ohne externe UI-Automation-Bibliothek. Screenshots werden per Bildschirmaufnahme des jeweils obersten Fensters erzeugt (Ablage in `docs/screenshots/admin-*.png`).

**Frischer Store (`-Fresh`), 19 Prüfungen:**

1. Fenster erscheint und passt in den Bildschirmbereich (DPI 144, 1732 × 1196 Pixel im Arbeitsbereich 2560 × 1368).
2. Ersteinrichtung zeigt zwei Passwortfelder.
3. Admin-Passwort festgelegt → Übersicht erscheint.
4. Seite Konten mit Leerzustand („Noch keine Konten“).
5. Dialog „Neues Konto“ öffnet; 6. vier Eingabefelder; 7. „Generieren“ füllt ein 16-Zeichen-Passwort.
8. „Konto anlegen“ → Meldung „Konto erstellt“; 9. Konto erscheint in der Liste (1 Zeile).
10. Zeilenauswahl aktiviert die Aktionsbuttons; 11. Dialog „Passwort zurücksetzen“ öffnet; 12. schlägt 16-Zeichen-Passwort vor; 13. Speichern → Meldung „Passwort zurückgesetzt“.
14. QR-Seite zeigt URL-Feld; 15. Aktivitätsseite zeigt Protokoll.
16. Abmelde-Bestätigung erscheint; 17. Anmeldeseite erscheint danach; 18. falsches Admin-Passwort wird abgelehnt; 19. richtige Anmeldung klappt.

**Gefüllter Store (7 Konten, 3 Nutzungseinträge, Protokoll), 6 Prüfungen:** Anmeldeseite, Anmeldung → Übersicht, Kontenliste mit ≥ 5 Zeilen (7), Dialog „Konto bearbeiten“, Dialog „Passwort zurücksetzen“, Screenshots aller Seiten/Dialoge.

Hinweis: Das Skript enthält Debug-Ausgaben nur bei gesetztem `KALENDER_GUI_DEBUG=1`. Die finalen Ergebnisprotokolle [`evidence/admin-gui-smoke-fresh.log`](evidence/admin-gui-smoke-fresh.log) (19/19, frischer Store) und [`evidence/admin-gui-smoke-seeded.log`](evidence/admin-gui-smoke-seeded.log) (6/6, gefüllter Store mit 7 Konten) wurden am 29.12.2026 mit der finalen `releases/KalenderAdmin.exe` (SHA-256 `A81203355EB3F80FB818E42D676F1D5C118A44A2D1140302670490319BB9AAB5`, Build 29.12.2026 03:43:47) erzeugt; der EXE-Nachweis ist in den Protokollköpfen enthalten.

### 4.8 APK-Prüfung (T9)

```
package: name='de.kalender.v1' versionCode='3' versionName='1.1.0' compileSdkVersion='35'
minSdkVersion:'26'
targetSdkVersion:'35'
uses-permission: POST_NOTIFICATIONS, RECEIVE_BOOT_COMPLETED,
                 SCHEDULE_EXACT_ALARM (maxSdkVersion 32), USE_EXACT_ALARM
application-label:'KalenderV1.1'
launchable-activity: de.kalender.v1.MainActivity
Signer #1 certificate DN: CN=KalenderV1.0, OU=Offline-Kalender, O=KalenderV1.0, C=DE
Verified using v2 scheme (APK Signature Scheme v2): true
Verified using v3 scheme (APK Signature Scheme v3): true
```

Die APK enthält **keine** `INTERNET`-Berechtigung. SHA-256: `F6BA36D014A4E8E1DD6F0439AD40BA8E72319020EDC5E0D246DEBC41F62CAAD8` (116.020 Bytes, Build 2 / versionCode 3). Alle ZIP-Einträge der Web-Assets verwenden `/` als Pfadtrenner (`assets/www/index.html`, `assets/www/js/app.js`, …); die Eintragsliste inkl. SHA-256-Prüfsummen der 10 Web-Asset-Dateien steht in [`evidence/apk-contents.txt`](evidence/apk-contents.txt) und entspricht dem Inhalt von `app/assets/www`.

## 5. Reproduktion der Tests

Voraussetzungen: JDK 17+ und Node 18+ im `PATH`, Microsoft Edge installiert. Die drei JARs von Maven Central in einen Ordner `libs` legen:

- `org.xerial:sqlite-jdbc:3.46.1.3`
- `org.slf4j:slf4j-api:2.0.16`
- `org.slf4j:slf4j-nop:2.0.16`

npm-Pakete für die UI-/QR-Tests:

```powershell
npm install --prefix C:\temp\kv-ui playwright-core jsqr pngjs
```

**Backendtests (T1):**

```powershell
powershell -ExecutionPolicy Bypass -File scripts\run_backend_tests.ps1 -LibDir C:\temp\kalender-libs -OutDir C:\temp\kalender-backend-test
```

**UI-Tests + Screenshots (T2, T3, T10):**

```powershell
powershell -ExecutionPolicy Bypass -File scripts\run_ui_tests.ps1 -LibDir C:\temp\kalender-libs -NodeModules C:\temp\kv-ui\node_modules -OutDir C:\temp\kalender-ui-test -Port 17322
```

Das Skript kompiliert `core` + `tools`, startet den `DesktopServer` jeweils mit frischer Datenbank, führt `e2e.js`, danach `e2e-restart.js` (gleiche Datenbank nach Server-Neustart) und `screenshots.js` (frische Datenbank) aus und beendet die Serverprozesse wieder. `-SkipScreenshots` überspringt T10. Alternativ lassen sich die Node-Skripte direkt gegen einen laufenden `DesktopServer` starten (`node tests/ui/e2e.js <url> tests/fixtures/accounts-demo.json <state.json> <shot-ordner>` mit gesetztem `NODE_PATH`).

**Admin-EXE bauen und testen (T4, T5):**

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build_admin.ps1 -OutFile C:\temp\KalenderAdmin.exe
$p = Start-Process C:\temp\KalenderAdmin.exe -ArgumentList '--selftest','C:\temp\admin-test' -Wait -PassThru
"ExitCode: $($p.ExitCode)"     # erwartet: 0, selftest-result.json: passed 45, failed 0
$env:NODE_PATH = 'C:\temp\kv-ui\node_modules'
node tests\admin\verify-qr.js C:\temp\admin-test      # erwartet: 4 bestanden, 0 fehlgeschlagen
```

**Interop (T6):** `DesktopServer` mit frischer DB auf Port 17323 starten und `node tests\admin\interop.js http://127.0.0.1:17323 C:\temp\admin-test\selftest-accounts.json` ausführen (erwartet 8/8).

**GUI-Smoke (T7/T8):**

```powershell
powershell -ExecutionPolicy Bypass -File tests\admin\gui-smoke.ps1 -Exe C:\temp\KalenderAdmin.exe -Store C:\temp\gui-store.json -OutDir C:\temp\gui-shots -Fresh
# erwartet 19/19; interaktiver Desktop erforderlich (Fenster wird sichtbar, Mausklick für Zeilenauswahl)
```

**APK bauen und prüfen:**

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build_apk.ps1 -WorkDir C:\temp\kalender-build -OutFile C:\temp\KalenderV1.1.apk
aapt2 dump badging C:\temp\KalenderV1.1.apk
apksigner verify --verbose --print-certs C:\temp\KalenderV1.1.apk
```

## 6. Manuelle Prüfung (Checkliste)

Die folgenden Punkte sind für die Prüfung auf einem echten Android-Gerät vorgesehen. **Status: nicht durchgeführt**, da in der Build-Umgebung weder Gerät noch Emulator verfügbar waren (`adb devices` leer, kein Emulator-Image). Die äquivalenten Abläufe der Oberfläche und Fachlogik wurden über die automatisierten Tests T1–T3 und T10 auf dem Desktop-Server geprüft.

| # | Schritt auf dem Gerät | Erwartetes Ergebnis | Status |
|---|---|---|---|
| M1 | APK per Dateimanager installieren (unbekannte Quellen erlauben) | Installation erfolgreich, App-Symbol „KalenderV1.1“ erscheint | offen |
| M2 | App starten, Kontodatei per „Kontodatei importieren“ (Dateiauswahl) einlesen | Import erfolgreich, Hinweis „X aktive Konten“ | offen |
| M3 | Anmelden mit falschem Passwort, deaktiviertem Konto, unbekanntem Konto | jeweils klare deutsche Fehlermeldung | offen |
| M4 | Anmelden als Anna; App beenden und neu starten | angemeldet bleiben, Daten vorhanden | offen |
| M5 | Termin mit Erinnerung „Zum Termin“ in 2 Minuten anlegen; Benachrichtigungsdialog erlauben | Benachrichtigung erscheint zur Terminzeit, „Später erinnern (10 Min.)“ funktioniert, Tipp öffnet Datum | offen |
| M6 | Gerät neu starten | Erinnerung für zukünftigen Termin wird erneut geplant | offen |
| M7 | Backup exportieren (Dateiauswahl) und in der Admin-Konsole importieren | Datei wird gespeichert; Kennzahlen in der Admin-Übersicht stimmen | offen |
| M8 | Zurück-Taste in Dialog, Drawer, Mehrfachauswahl, auf Startseite | schließt der Reihe nach; auf der Startseite beendet sie die App | offen |
| M9 | Android 15: Randlos-Darstellung, Statusleisten-Icons hell/dunkel | keine Überlappung mit Status-/Navigationsleiste | offen |
| M10 | QR-Code aus der Admin-Konsole mit Gerätekamera scannen | Browser öffnet GitHub-Release-Download der APK | offen |

Zusätzlich wurden die Admin-Screenshots (T8) und die App-Screenshots (T10) gesichtet: Layout, Umlaute, Kontraste hell/dunkel, keine abgeschnittenen Texte.

## 7. Bekannte Testlücken und Einschränkungen

- **Kein vollständiger On-Device-Test der APK:** Ein erster Gerätetest von Build 1 deckte einen Asset-Pfadfehler auf (Backslash-Trenner, siehe Abschnitt „Gefundene und behobene Fehler“); Build 2 (versionCode 3) behebt ihn und wurde per ZIP- und Inhaltsprüfung verifiziert. Die übrigen gerätespezifischen Pfade – WebView-Wrapper, Berechtigungsdialoge, `AlarmManager`/Benachrichtigungen, BootReceiver und Datei-Auswahl (`ACTION_OPEN_DOCUMENT`/`ACTION_CREATE_DOCUMENT`) – sind implementiert und Teil des erfolgreichen APK-Builds, aber noch nicht auf einem Android-Gerät ausgeführt worden (Checkliste M1–M10 in Abschnitt 6).
- **Offline-Betrieb:** Die Tests laufen gegen `127.0.0.1` (lokaler DesktopServer). Dass die App ohne Netzwerk funktioniert, ist über die fehlende `INTERNET`-Berechtigung im APK-Manifest und die ausschließlich lokalen Assets belegt, nicht durch einen Flugmodus-Test auf einem Gerät.
- **Plattform:** Die UI-Tests nutzen Microsoft Edge (Chromium) als WebView-Proxy. Abweichungen zwischen Edge und der System-WebView auf Android (z. B. ältere WebView-Versionen) sind möglich, aber unwahrscheinlich, da nur Standard-HTML/CSS/JS ohne experimentelle APIs verwendet wird.
- **Admin-GUI-Smoke** ist ein Funktionstest über Win32-Nachrichten; er prüft nicht das visuelle Erscheinungsbild im Detail (dafür die Screenshots) und keine Barrierefreiheits-API (UIA lieferte für die WinForms-Fenster in der Testumgebung keine Steuerelementmuster).
- **DPI:** Die Admin-Konsole wurde bei 100 % (Design) und 150 % (Testdisplay) ausgelegt und geprüft; 125 %, 175 % und 200 % sind rechnerisch abgedeckt (gleiche Skalierungslogik), aber nicht separat auf einem Bildschirm vermessen.
- **Lasttests/Performance:** Es wurden keine Massendaten-Tests (z. B. tausende Einträge) durchgeführt; die Datenmengen der Tests liegen im zweistelligen Bereich.
