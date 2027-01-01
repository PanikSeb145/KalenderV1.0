# KalenderV1.1

**Offline-Kalender für Android (deutsch, mehrbenutzerfähig) mit Windows-Admin-Konsole zur Kontoverwaltung, QR-Code-Erstellung und Nutzungsauswertung.**

KalenderV1.1 besteht aus zwei Teilen, die vollständig ohne Internetverbindung funktionieren:

| Komponente | Datei | Zielsystem |
|---|---|---|
| **Kalender-App** | [`KalenderV1.1.apk`](releases/KalenderV1.1.apk) | Android 8.0+ (API 26–35) |
| **Admin-Konsole** | [`KalenderAdmin.exe`](releases/KalenderAdmin.exe) | Windows 10/11 (.NET Framework 4.8) |

Die App speichert alle Daten lokal in SQLite, trennt die Daten pro Konto und benötigt **keine Internet-Berechtigung**. Die Admin-Konsole läuft als lokale Windows-Anwendung: Sie legt Konten an, erzeugt Passwort-Hashes (PBKDF2-SHA256), exportiert eine Kontodatei für die App, erzeugt Zugangsdaten-CSV, QR-Code-PNGs für den APK-Download und wertet optionale Backups der App aus.

---

## Download (Release v1.1.0)

| Datei | SHA-256 |
|---|---|
| [KalenderV1.1.apk](https://github.com/PanikSeb145/KalenderV1.0/releases/download/v1.1.0/KalenderV1.1.apk) | `F6BA36D014A4E8E1DD6F0439AD40BA8E72319020EDC5E0D246DEBC41F62CAAD8` |
| [KalenderAdmin.exe](https://github.com/PanikSeb145/KalenderV1.0/releases/download/v1.1.0/KalenderAdmin.exe) | `A81203355EB3F80FB818E42D676F1D5C118A44A2D1140302670490319BB9AAB5` |
| [SHA256SUMS.txt](https://github.com/PanikSeb145/KalenderV1.0/releases/download/v1.1.0/SHA256SUMS.txt) | – |

Release-Seite: <https://github.com/PanikSeb145/KalenderV1.0/releases/tag/v1.1.0>  
Immer neueste APK (wird auch vom QR-Code der Admin-Konsole verwendet): <https://github.com/PanikSeb145/KalenderV1.0/releases/latest/download/KalenderV1.1.apk>

---

## Screenshots

### Kalender-App (Android, 412 × 915 px, helles und dunkles Design)

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/app-01-start-hell.png" width="235" alt="Startseite hell"><br><sub>Startseite (nur lesen)</sub></td>
    <td align="center"><img src="docs/screenshots/app-03-monat-hell.png" width="235" alt="Monatsansicht"><br><sub>Monatsansicht</sub></td>
    <td align="center"><img src="docs/screenshots/app-04-tag-details.png" width="235" alt="Tagesdetails"><br><sub>Tagesdetails mit Terminen, Notiz &amp; Markierung</sub></td>
    <td align="center"><img src="docs/screenshots/app-06-woche.png" width="235" alt="Wochenansicht"><br><sub>Wochenansicht</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/app-07-tag.png" width="235" alt="Tagesansicht"><br><sub>Tagesansicht</sub></td>
    <td align="center"><img src="docs/screenshots/app-05-termin-dialog.png" width="235" alt="Termin-Dialog"><br><sub>Neuer Termin</sub></td>
    <td align="center"><img src="docs/screenshots/app-02-navigation.png" width="235" alt="Navigation"><br><sub>Navigation (Drawer)</sub></td>
    <td align="center"><img src="docs/screenshots/app-08-einstellungen-hell.png" width="235" alt="Einstellungen"><br><sub>Einstellungen</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/app-10-start-dunkel.png" width="235" alt="Startseite dunkel"><br><sub>Startseite dunkel</sub></td>
    <td align="center"><img src="docs/screenshots/app-11-monat-dunkel.png" width="235" alt="Monat dunkel"><br><sub>Monatsansicht dunkel</sub></td>
    <td align="center"><img src="docs/screenshots/app-12-tag-details-dunkel.png" width="235" alt="Tagesdetails dunkel"><br><sub>Tagesdetails dunkel</sub></td>
    <td align="center"><img src="docs/screenshots/app-09-einstellungen-dunkel.png" width="235" alt="Einstellungen dunkel"><br><sub>Einstellungen dunkel</sub></td>
  </tr>
</table>

### Admin-Konsole (Windows, 150 % DPI-Skalierung)

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/admin-ersteinrichtung.png" width="420" alt="Ersteinrichtung"><br><sub>Ersteinrichtung (Admin-Passwort)</sub></td>
    <td align="center"><img src="docs/screenshots/admin-anmeldung.png" width="420" alt="Anmeldung"><br><sub>Anmeldung</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/admin-uebersicht.png" width="840" alt="Übersicht"><br><sub>Übersicht: Kennzahlen, importierte Nutzung, letzte Aktivitäten</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/admin-konten.png" width="840" alt="Konten"><br><sub>Kontoverwaltung</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/admin-neues-konto.png" width="400" alt="Neues Konto"><br><sub>Neues Konto mit Passwort-Generator</sub></td>
    <td align="center"><img src="docs/screenshots/admin-passwort-zuruecksetzen.png" width="400" alt="Passwort zurücksetzen"><br><sub>Passwort zurücksetzen</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/admin-qr-code.png" width="420" alt="QR-Code"><br><sub>QR-Code für den APK-Download</sub></td>
    <td align="center"><img src="docs/screenshots/admin-aktivitaet.png" width="420" alt="Aktivität"><br><sub>Aktivitätsprotokoll</sub></td>
  </tr>
</table>

Weitere Screenshots: [`docs/screenshots/`](docs/screenshots) (u. a. `admin-konto-bearbeiten.png`).

---

## Funktionen

### Kalender-App (Android)

- **Anmeldung** mit Benutzername **oder** E-Mail-Adresse und Passwort; optional „Angemeldet bleiben“.
  Klare deutsche Fehlermeldungen für falsches Passwort, deaktiviertes Konto und fehlende Konten („Noch keine Konten auf diesem Gerät“).
- **Konten offline einrichten:** Kontodatei (JSON) aus der Admin-Konsole per Einfügen oder Dateiauswahl importieren. Konten, die nicht mehr in der Datei stehen, werden deaktiviert.
- **Mehrbenutzer & Datentrennung:** Jede Anmeldung sieht ausschließlich die eigenen Markierungen, Notizen, Termine und Einstellungen (Trennung über `user_id` in jeder Tabelle). Abmelden und Kontowechsel über Drawer bzw. Einstellungen mit Bestätigung.
- **Markierungen:** beliebig viele Tage **einzeln oder gemeinsam** (Mehrfachauswahl-Modus) markieren; jede Markierung hat eine **Bezeichnung** und eine **Farbe**; bearbeiten und löschen; farbige Punkte/Balken in allen Ansichten. Beim Anlegen stehen **Schnellvorschläge** aus zuletzt/häufig genutzten eigenen Markierungen sowie deutsche Standardvorlagen (z. B. Urlaub, Geburtstag, Feiertag, Homeoffice, Wichtig) zur Auswahl.
- **Termine:** **ganztätig** oder **mit Uhrzeit** (Start/Ende, Validierung „Ende nach Start“), Farbe, Notiz und Erinnerung (0/10/15/30/60 Minuten oder „Zum Termin“). Bei Zeitänderung wird die Endzeit intelligent mitgeführt; **Dauerchips** (30 Min., 1 Std., 1,5 Std., 2 Std.) setzen die Endzeit schnell, und bestehende Termine lassen sich per **Duplizieren** als Vorlage für einen neuen Termin übernehmen. **Überschneidungen werden nicht blockiert**, sondern in der Tagesansicht als überlappend gekennzeichnet.
- **Notizen an jedem Tag** – auch an markierten Tagen – mit Titel, Inhalt, Erstell- und Änderungszeitstempel; vollständiges Anlegen, Bearbeiten und Löschen mit Bestätigung.
- **Drei Kalenderansichten:** Monat (6-Wochen-Raster mit Terminbalken, Markierungspunkten, Notizmarkern), Woche (7 Tageskarten mit KW und Terminzeiten) und Tag (Abschnitte Termine / Notizen / Markierungen). Navigation per **Wischgeste** (links/rechts) sowie **Tastatur** (Pfeil links/rechts, `t`/Pos1 für Heute) im Kalender; Ansicht und Ankerdatum werden gespeichert.
- **Tages-Sheet:** Tipp auf einen Tag öffnet alle Einträge des Tages zum Anlegen, Bearbeiten und Löschen.
- **Startseite (Home) = Nur-Lese-Übersicht:** **Heute-Karte** („Heute auf einen Blick“) mit heutigen Terminen/Notizen/Markierungen sowie nächster Monat als klickbarer **Mini-Kalender** mit Legende, Kennzahlen (Termine, Notizen, markierte Tage), „Demnächst“, markierte Tage und Notizen des nächsten Monats. Ein Tipp auf einen Eintrag/Tag springt zur Bearbeitung in die Tagesansicht des Kalender-Tabs - auf der Startseite selbst gibt es keine Bearbeiten-/Hinzufügen-Schaltflächen.
- **Suche** über Topbar: findet Termine, Notizen und Markierungen; **Kategorie-Filter** (Alle/Termine/Notizen/Markierungen) und sichere Treffer-Hervorhebung; Sprung zum Treffer.
- **Einstellungen:** Design (System / Hell / Dunkel), Akzentfarbe (8 Farben), Schriftgröße (S / M / L / XL), Wochenstart (Montag / Sonntag), Standardansicht (Monat / Woche / Tag), Benachrichtigungen (Ein/Aus) und Standard-Erinnerung für neue Termine, Kontoinformationen, Daten & Backup. Zusätzlich: **Kontodatei direkt in den Einstellungen importieren** sowie **Termine als ICS exportieren** (.ics, offline).
- **Benachrichtigungen:** lokale Termin-Erinnerungen zur gewählten Zeit (inkl. „Später erinnern“ nach 10 Minuten, Tipp öffnet den Tag), Neuplanung nach Neustart/Geräteboot.
- **Backup:** Export und Import (Zusammenführen oder Ersetzen) als JSON-Datei; Import validiert die Datei.
- **Bedienung & Gestaltung:** deutsches UI, Material-orientiertes Design mit hellen/dunklen Themes, Bedienelemente ≥ 48 dp, Leerzustände, Formularvalidierung, deutsche Bestätigungsdialoge vor Löschvorgängen, `resize`-fähige Layouts.
- **Persistenz:** SQLite-Datenbank auf dem Gerät; Sitzung, Einstellungen, Daten und Ansichten überleben App- und Geräteneustarts.

### Admin-Konsole (Windows, `KalenderAdmin.exe`)

- **Lokales Admin-Passwort:** Ersteinrichtung beim ersten Start, Anmeldung mit PBKDF2-Hash-Prüfung, Sperre von 30 Sekunden nach 5 Fehlversuchen, Passwort ändern.
- **Kontoverwaltung:** Konten anlegen (Benutzername, Anzeigename, E-Mail, Rolle Benutzer/Admin, Startpasswort), bearbeiten, aktivieren/deaktivieren, Passwort zurücksetzen, löschen (mit Bestätigung). Suche/Filter über die Kontenliste, **Status-/Rollen-Filter** sowie **klickbare Spaltensortierung** (mit Richtungspfeil).
- **Passwort-Generator:** 16 Zeichen, garantiert alle Zeichenklassen, kryptographisch zufällig (`RNGCryptoServiceProvider`); Stärkeanzeige; Kopieren in die Zwischenablage.
- **Export Kontodatei (JSON):** `kalender-accounts` v1 mit PBKDF2-Hashes - **ohne Klartext-Passwörter**; Import in der App. Bei unexportierten Kontoänderungen zeigt die Konsole einen **Exporthinweis** (Dirty/Export-Status).
- **Export Zugangsdaten-CSV:** Semikolon-getrennt, UTF-8 mit BOM (Excel-freundlich), Spalten `benutzername; anzeigename; email; rolle; status; passwort_hash; passwort_neu; erstellt_am; geaendert_am; passwort_geaendert_am`. Klartext erscheint **nur** in `passwort_neu` und nur für Passwörter, die in der aktuellen Sitzung erzeugt wurden (reiner Arbeitsspeicher, wird beim Abmelden/Beenden verworfen).
- **QR-Code:** lokale QR-Erzeugung (Byte-Modus, Fehlerkorrektur M, Versionen 1–10, max. 213 ASCII-Bytes) für den APK-Download-Link; Standard ist `https://github.com/PanikSeb145/KalenderV1.0/releases/latest/download/KalenderV1.1.apk`; eigene URL möglich; Export als PNG (12 px pro Modul, 4 Module Ruhezone), Link kopieren, im Browser öffnen.
- **Nutzungs-Metriken:** Import von App-Backups (`kalender-backup` v1) je Konto (Markierungen, Notizen, Termine - ganztägig/getaktet), auch als **Mehrfachimport** mehrerer Backup-Dateien; Dashboard mit Kennzahlen (Konten gesamt/aktiv/deaktiviert/mit Nutzungsdaten), Nutzungstabelle und Aktivitätsvorschau. Unbekannte Konten werden grau dargestellt.
- **Aktivitätsprotokoll:** lokale Historie der Admin-Aktionen (max. 300 Einträge, neueste zuerst), löschbar.
- **Lokale Speicherung:** `%APPDATA%\KalenderV1.0Admin\admin-store.json` (atomares Schreiben); abweichender Pfad über `--store <datei>`; deutschsprachige WinForms-Oberfläche mit DPI-Skalierung (getestet bei 100 % und 150 %).

### Sicherheit & Datenschutz

- **Keine Klartext-Passwörter** in gespeicherten Dateien oder Datenbanken: Alle Konten- und Admin-Passwörter werden als `pbkdf2-sha256$210000$<Salt>$<Hash>` gespeichert (PBKDF2-HMAC-SHA256, 210.000 Iterationen, 16-Byte-Salt, 32-Byte-Schlüssel (256 Bit) – kompatibel zur bestehenden Formatvorgabe). Vergleich mit konstanter Laufzeit.
- **Keine Konto-Enumeration** bei der App-Anmeldung: falscher Benutzername und falsches Passwort liefern dieselbe Meldung.
- **Datentrennung pro Konto** in allen Tabellen und Abfragen; Kontowechsel erfordert Abmeldung.
- **App ohne Internetzugriff:** keine `INTERNET`-Berechtigung, `usesCleartextTraffic="false"`, `allowBackup="false"`.
- **Minimale Berechtigungen:** nur `POST_NOTIFICATIONS` (Android 13+, für Terminerinnerungen), `RECEIVE_BOOT_COMPLETED` (Erinnerungen nach Neustart), `SCHEDULE_EXACT_ALARM`/`USE_EXACT_ALARM` (exakte Erinnerungen).
- **Offline-Bereitstellung:** Konten werden am PC verwaltet und per Datei auf das Gerät übertragen – kein Server, kein Cloud-Konto, keine Netzwerkverbindung nötig.
- Die CSV mit Zugangsdaten enthält Passwort-Hashes (und ggf. neue Klartext-Passwörter der Sitzung) und sollte sicher aufbewahrt und nach der Weitergabe gelöscht werden.

---

## Architektur (Überblick)

```
┌──────────────────────────── Android-Gerät (offline) ────────────────────────────┐
│  KalenderV1.1.apk  (de.kalender.v1, minSdk 26, targetSdk 35)                    │
│                                                                                  │
│  MainActivity (Java)  ──WebView──►  app/assets/www  (HTML + CSS + Vanilla-JS)   │
│     │  NativeBridge.rpc(action, payloadJson)          │ window.K (UI-Logik)     │
│     ▼                                                 ▼                          │
│  com.kalender.core.Backend (reines Java, Fachlogik + Validierung, Transaktionen)│
│     │  SqlDb-Interface                                                           │
│     ▼                                                                            │
│  AndroidSqlDb (android.database.sqlite)  ──►  SQLite-Datenbank (app-intern)      │
│                                                                                  │
│  ReminderScheduler / ReminderReceiver / BootReceiver (AlarmManager + Notification)│
└──────────────────────────────────────────────────────────────────────────────────┘
             ▲  Kontodatei (kalender-accounts.json)        │ Backup (kalender-backup.json)
             │  nur Hashes, offline per Datei/Clipboard     ▼  optional
┌──────────────────────────── Windows-PC (offline) ────────────────────────────────┐
│  KalenderAdmin.exe  (C# 5, WinForms, .NET Framework 4.8, keine Installation)     │
│  Program → MainForm (Übersicht, Konten, QR-Code, Aktivität) + Dialoge            │
│  AdminStore (Konten, Exporte, Nutzungsimport, Aktivitätslog) ─► admin-store.json │
│  AdminCrypto (PBKDF2-SHA256)   QrCode (eigener QR-Encoder v1–10, EC M)           │
│  SelfTest (--selftest, 45 Prüfungen)                                             │
└──────────────────────────────────────────────────────────────────────────────────┘
```

**Kernidee:** Die gesamte Fachlogik (Validierung, Tabellen, Rechte, Backups) liegt in `com.kalender.core.Backend` – reines Java ohne Android-Abhängigkeiten. Auf dem Gerät wird sie über `AndroidSqlDb` an SQLite angebunden, im Test und in den UI-Tests über `JdbcSqlDb`/`DesktopServer` an dieselbe SQLite-Datei. Dadurch laufen Backend-, UI- und Admin-Interoperabilitätstests gegen exakt denselben Code wie in der App.

Detaillierte Beschreibung (Datenbankschema, RPC-Aktionen, Dateiformate, Krypto, QR-Encoder, Erinnerungen, DPI-Skalierung): [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

### Projektstruktur

```
KalenderV1.0/
├── app/                       Android-App
│   ├── AndroidManifest.xml
│   ├── src/de/kalender/v1/    MainActivity, NativeBridge, AndroidSqlDb,
│   │                          ReminderScheduler, ReminderReceiver, BootReceiver
│   ├── assets/www/            WebView-Oberfläche (index.html, css/app.css, js/*.js)
│   └── res/                   Icon, Notification-Icon, Styles, Strings
├── core/src/com/kalender/core/  Backend, Crypto, Json, SqlDb, ApiException (reines Java)
├── admin/                     Admin-Konsole (C#): Program, MainForm(.Pages), Dialogs, Ui,
│                              AdminStore, AdminCrypto, QrCode, Json, SelfTest, app.manifest
├── tools/src/com/kalender/tools/  DesktopServer + JdbcSqlDb (nur für Tests/Demo)
├── scripts/                   build_apk.ps1, build_admin.ps1, run_backend_tests.ps1, run_ui_tests.ps1
├── tests/                     BackendTest.java, ui/ (Playwright-E2E + Screenshots), admin/ (QR, Interop, GUI-Smoke), fixtures/
├── releases/                  KalenderV1.1.apk, KalenderAdmin.exe, SHA256SUMS.txt
├── docs/                      ARCHITECTURE.md, TESTING.md, screenshots/, evidence/
├── README.md, LICENSE (MIT), .gitignore
```

---

## Installation

### Kalender-App (Android)

1. `KalenderV1.1.apk` herunterladen (direkt oder per QR-Code aus der Admin-Konsole).
2. Auf dem Gerät öffnen; falls gefragt, „Installation aus unbekannten Quellen“ für den Dateimanager/Browser erlauben.
3. Die APK ist mit einem **selbstsignierten Testschlüssel** signiert (nicht im Repository enthalten) – Android bzw. Play Protect kann deshalb eine Sicherheitswarnung anzeigen. Für eine Veröffentlichung im Play Store wäre ein eigener Upload-Key nötig.
4. Nach der Installation: Admin-Konsole starten, Konten anlegen, Kontodatei exportieren, auf das Gerät übertragen und in der App importieren (siehe unten).

**Voraussetzungen:** Android 8.0 (API 26) oder neuer, empfohlen Android 13+ für Benachrichtigungen.

### Admin-Konsole (Windows)

1. `KalenderAdmin.exe` herunterladen und starten (keine Installation, keine Admin-Rechte nötig).
2. Die EXE ist nicht code-signiert; Windows SmartScreen kann „Windows hat den PC geschützt“ anzeigen → „Weitere Informationen“ → „Trotzdem ausführen“.
3. Voraussetzung: Windows 10/11 mit .NET Framework 4.8 (Standard bei Windows 10 1903+ und Windows 11).

### Aus dem Quellcode bauen

**APK** (JDK 11+, Android SDK mit `build-tools` und `platforms/android-35`; kein Gradle nötig):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build_apk.ps1 -WorkDir C:\temp\kalender-build -OutFile C:\temp\KalenderV1.1.apk
```

**Admin-EXE** (nur .NET Framework 4.x, `csc.exe` ist bei Windows dabei):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build_admin.ps1 -OutFile C:\temp\KalenderAdmin.exe
```

**Tests:** siehe [`docs/TESTING.md`](docs/TESTING.md) (`scripts\run_backend_tests.ps1`, `scripts\run_ui_tests.ps1`, `tests\admin\*`).

---

## Bedienung

### 1. Konten anlegen und offline bereitstellen (Admin-Konsole)

1. `KalenderAdmin.exe` starten → beim ersten Start **Admin-Passwort** festlegen (mind. 8 Zeichen, wird als PBKDF2-Hash gespeichert).
2. Seite **Konten** → **+ Neues Konto** → Benutzername, optional Anzeigename/E-Mail, Rolle, Startpasswort („Generieren“ erzeugt ein sicheres 16-Zeichen-Passwort).
3. Das Startpasswort erscheint **einmalig** in einem Hinweisdialog – jetzt kopieren oder über **Zugangsdaten-CSV exportieren** sichern (Klartext nur in dieser Sitzung in Spalte `passwort_neu`).
4. **Kontodatei exportieren (JSON)** → `kalender-accounts.json` speichern. Diese Datei enthält nur PBKDF2-Hashes und den Kontostatus.
5. Datei auf das Android-Gerät übertragen (USB, LAN-Freigabe, Messenger – alles ohne Server der App).
6. Optional: Seite **QR-Code** → PNG speichern oder Link teilen, damit Nutzer die APK finden.

**Passwort zurücksetzen / Konto deaktivieren:** in der Admin-Konsole ändern → Kontodatei **erneut exportieren** → in der App erneut importieren. Die App übernimmt Status und Hashes; Konten, die nicht mehr in der Datei stehen, werden deaktiviert (Daten bleiben erhalten).

### 2. Erster Start der App

1. App öffnen → Anmeldebildschirm → **Kontodatei importieren** → JSON einfügen oder Datei auswählen → **Importieren**.
2. Mit **Benutzername oder E-Mail** und Passwort anmelden („Angemeldet bleiben“ ist standardmäßig aktiv).

### 3. App bedienen

- **Startseite:** Nur-Lese-Übersicht des nächsten Monats (Mini-Kalender, Kennzahlen, „Demnächst“, markierte Tage, Notizen). Tipp auf einen Eintrag öffnet den Tag im Kalender-Tab.
- **Kalender-Tab:** Umschalter **Monat | Woche | Tag**; Pfeile blättern, **Heute** springt zurück, Tipp auf den Titel öffnet den Sprungdialog (Monat/Jahr). Die Mehrfachauswahl (Häkchen-Symbol oben rechts) erlaubt das Markieren mehrerer Tage in einem Schritt.
- **Tag öffnen:** Tipp auf einen Tag → Tages-Sheet mit Terminen, Notizen und Markierungen; dort anlegen (+), bearbeiten (Stift) und löschen (Papierkorb, mit Bestätigung).
- **+ Eintrag (FAB):** schnelles Anlegen von Termin, Notiz oder Markierung.
- **Suche (Lupe):** findet Termine, Notizen und Markierungen.
- **Drawer (☰):** Startseite, Kalender, Suche, Einstellungen, Konto/Abmelden.
- **Einstellungen:** Design (System/Hell/Dunkel), Akzentfarbe, Schriftgröße, Wochenstart, Standardansicht, Benachrichtigungen + Standard-Erinnerung, Konto, Daten & Backup (Export/Import), Konto wechseln.

### 4. Nutzungsdaten in die Admin-Konsole holen (optional)

1. App → **Einstellungen → Daten & Backup → Backup exportieren** (JSON mit Konto, Markierungen, Notizen, Terminen).
2. Admin-Konsole → **Konten → Nutzungsdaten importieren (Backup)** → Datei auswählen.
3. Die Übersicht zeigt nun Kennzahlen und die Nutzungstabelle je Konto (Markierungen / Notizen / Termine / Gesamt). Erneuter Import desselben Kontos aktualisiert den Eintrag.

---

## Tests & Qualitätssicherung

Alle automatisierten Tests laufen gegen den echten Fachcode (Java-Backend, WebView-Oberfläche, Admin-EXE). Details, Testmatrix und Reproduktion: [`docs/TESTING.md`](docs/TESTING.md), Rohprotokolle: [`docs/evidence/`](docs/evidence).

| Testebene | Werkzeug | Ergebnis |
|---|---|---|
| Backend/Fachlogik (Krypto, Auth, Markierungen, Notizen, Termine, Suche, Backup, Settings, Neustart-Persistenz) | `BackendTest` (JVM, SQLite) | **151 / 151 bestanden** |
| UI-End-to-End (Playwright/Edge gegen `DesktopServer` + WebView-Oberfläche, 412×915) | `tests/ui/e2e.js` | **60 / 60 bestanden**, 0 JS-Fehler |
| Neustart-Persistenz (Server-Neustart, gleiche Datenbank, neuer Browser) | `tests/ui/e2e-restart.js` | **7 / 7 bestanden** |
| Admin-Selbsttest (PBKDF2-Testvektor, Generator, Konten, Exporte, CSV, Backup-Import, Protokoll) | `KalenderAdmin.exe --selftest` | **45 / 45 bestanden** |
| QR-Codes (4 erzeugte PNGs zurückdekodiert) | `tests/admin/verify-qr.js` (jsQR) | **4 / 4 bestanden** |
| Interoperabilität Admin-Kontodatei → Java-Backend (Import + Login) | `tests/admin/interop.js` | **8 / 8 bestanden** |
| Admin-GUI-Smoke-Test (echte EXE, Ersteinrichtung → Konten → QR → Abmelden/Anmelden) | `tests/admin/gui-smoke.ps1` (Win32) | **19 / 19** (frischer Store) + **6 / 6** (gefüllter Store) |

**On-Device-Test:** In der Build-Umgebung standen weder Gerät noch Emulator zur Verfügung. Die APK wurde gebaut, signiert und statisch geprüft (`aapt2 dump badging`, `apksigner verify`, ZIP-Inhaltsprüfung); die WebView-Oberfläche und das Java-Backend wurden über den Desktop-Server bzw. die JVM-Tests vollständig automatisiert getestet. Ein erster Test von Build 1 auf einem echten Handy deckte einen Fehler auf: `aapt2` hatte die Web-Assets mit Backslash-Pfaden eingepackt, sodass die WebView eine Fehlerseite zeigte. **Build 2 (versionCode 3)** behebt das (Assets mit `/`-Pfaden, im Build geprüft) – siehe [`docs/TESTING.md`](docs/TESTING.md). Die übrigen nativen Pfade (Berechtigungsdialog, AlarmManager, BootReceiver, Datei-Auswahl) sind implementiert, aber noch nicht auf einem Gerät ausgeführt (Checkliste M1–M10 in `docs/TESTING.md`).

---

## Bekannte Einschränkungen

- **On-Device-Tests noch nicht abgeschlossen:** Build 1 zeigte auf einem echten Handy wegen falscher Asset-Pfade (Backslash statt `/`) eine Fehlerseite; Build 2 (versionCode 3) behebt das und ist statisch verifiziert. Noch nicht auf einem Gerät geprüft sind WebView-Wrapper, Berechtigungsdialoge, Erinnerungen/Benachrichtigungen (inkl. Hersteller mit aggressivem Energiemanagement), BootReceiver und Datei-Auswahl.
- **Keine Synchronisation zwischen Geräten:** Die App ist bewusst offline; Datenübertragung erfolgt über Backup-Dateien.
- **Konten werden nicht automatisch aktualisiert:** Passwort-Reset oder Deaktivierung wirken erst nach erneutem Export der Kontodatei und Import in der App.
- **CSV-Export:** Klartext-Passwörter erscheinen nur für in der laufenden Admin-Sitzung erzeugte Passwörter; ältere Passwörter sind nur als Hash exportierbar (nicht umkehrbar).
- **QR-Code:** nur ASCII-URLs bis 213 Bytes (Version 10, Fehlerkorrektur M); die Admin-Konsole nutzt einen eigenen Encoder (Byte-Modus, keine Kanji-/Multibyte-Optimierung).
- **Admin-Konsole:** Windows-only (.NET Framework 4.8), ein lokaler Admin (kein Mehrbenutzer-Login in der Konsole); Nutzungsdaten sind eine Momentaufnahme des letzten Backup-Imports.
- **APK-Signatur:** selbstsignierter Testschlüssel, kein Play-Store-Upload-Key, keine automatische Update-Funktion.
- **Backup-Import in der App:** ersetzt oder ergänzt nur die Daten des angemeldeten Kontos; fremde Konten in einer Backup-Datei werden nicht übernommen.
- **Kleine Bildschirme:** Die Admin-Konsole ist für ≥ 1020 × 580 logische Pixel ausgelegt und passt sich an kleinere Arbeitsbereiche an; bei extrem kleinen Auflösungen (z. B. 1024 × 600) werden Inhalte kompakter dargestellt.

---

## Roadmap

- [ ] Mehrere Admin-Benutzer mit Rollen in der Konsole
- [ ] Optionaler verschlüsselter Export (Backup/Kontodatei mit Passphrase)
- [ ] Serien-Termine und ganztägige Zeiträume über mehrere Tage
- [ ] Import von ICS-Kalendern (offline)
- [ ] Tablet-Layout der App (zweispaltig)
- [ ] Signierter Release-Build mit eigenem Upload-Key und On-Device-Testmatrix
- [ ] Automatische Erinnerungs-Prüfung (WorkManager-Fallback) für Hersteller mit strengem Energiemanagement
- [ ] Englische Lokalisierung (aktuell durchgängig Deutsch)

---

## Eigene Entscheidungen (Design-Entscheidungen)

- **Native Android-Hülle mit WebView + Vanilla JS statt Kotlin/Compose oder Cross-Platform-Framework:** Die APK konnte ohne Gradle/Android Studio mit `aapt2`/`javac`/`d8`/`apksigner` gebaut werden; die Oberfläche ist mit HTML/CSS/JS schnell konsistent für hell/dunkel gestaltbar und über Playwright direkt testbar. Die sicherheitsrelevante Logik (Auth, Datenhaltung) bleibt in nativem Java.
- **Fachlogik in reinem Java (`com.kalender.core`):** identischer Code in App, JVM-Tests und Test-Server; SQLite-Zugriff über das Interface `SqlDb` (`AndroidSqlDb` auf dem Gerät, `JdbcSqlDb` im Test).
- **SQLite statt Dateien/SharedPreferences für Daten:** Transaktionen, Indizes auf `(user_id, date)`, saubere Datentrennung; Einstellungen und Sitzung liegen likewise in der Datenbank.
- **Migration von Markierungen:** Die Vorgabe forderte ausdrücklich Markierungen mit Bezeichnung und Farbe für beliebig viele Tage – umgesetzt als eigene Tabelle mit Mehrfachauswahl-Modus statt einer Einzelmarkierung pro Tag.
- **Terminüberschneidungen:** werden bewusst nicht blockiert, sondern in der Tagesansicht als „überlappend“ markiert (Wunsch: Überschneidungen werden angezeigt).
- **Startseite strikt lesend:** Bearbeiten erfolgt ausschließlich im Kalender-Tab; die Startseite verlinkt nur in die Tagesansicht.
- **PBKDF2-Format `pbkdf2-sha256$210000$<Salt>$<Hash>`** mit 16-Byte-Salt und 32-Byte-Hash: kompatibel zwischen Java (`Crypto.java`) und C# (`AdminCrypto.cs`), mit demselben Testvektor verifiziert.
- **Admin-Konsole in C# 5 ohne externe Bibliotheken:** kompiliert mit dem bei Windows mitgelieferten `csc.exe` (.NET Framework 4.8), keine Installation nötig; Oberfläche komplett auf Deutsch, mit eigener DPI-Skalierung (getestet bei 150 %).
- **Eigener QR-Encoder (`QrCode.cs`):** keine externe Abhängigkeit, deterministisch; Ergebnis wird per jsQR zurückdekodiert geprüft (Versionen 3, 6, 9 und 10).
- **Passwort-Generator und Sitzungs-Klartexte:** Generator nutzt `RNGCryptoServiceProvider` mit Rejection-Sampling; Klartext-Passwörter neuer Konten existieren nur im Arbeitsspeicher der Admin-Sitzung für die CSV-Spalte `passwort_neu` und werden beim Abmelden entfernt.
- **Nutzungsdaten über Backups statt Telemetrie:** Die App sendet nie Daten; der Admin importiert optional die Backup-Datei – so bleibt die App vollständig offline und der Datenfluss unter Kontrolle des Nutzers.
- **Build- und Testartefakte außerhalb des Repositories:** Builds, Datenbanken und Logs entstehen in einem lokalen Arbeitsordner; im Repository liegen nur Quellen, Skripte, Dokumentation, Screenshots, Nachweisprotokolle und die Release-Dateien.

---

## Lizenz

MIT-Lizenz – siehe [LICENSE](LICENSE).  
Copyright (c) 2026 Sebastian Gruber (PanikSeb145)
