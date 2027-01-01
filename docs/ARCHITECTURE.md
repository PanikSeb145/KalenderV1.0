# Architektur – KalenderV1.1

Dieses Dokument beschreibt den technischen Aufbau von App, Backend und Admin-Konsole. Für einen schnellen Überblick siehe [README.md](../README.md).

## 1. Überblick

KalenderV1.1 ist in vier Schichten aufgeteilt:

| Schicht | Ort | Aufgabe |
|---|---|---|
| Oberfläche App | `app/assets/www/` (HTML/CSS/JS) | Rendering, Interaktion, Dialoge, Themes, Ansichten |
| Android-Hülle | `app/src/de/kalender/v1/` (Java) | WebView, NativeBridge, SQLite-Treiber, Erinnerungen, Datei-/Clipboard-Zugriff |
| Fachlogik | `core/src/com/kalender/core/` (reines Java) | Validierung, Datenhaltung, Auth, Suche, Backups, Einstellungen |
| Admin-Konsole | `admin/` (C# 5, WinForms) | Kontenverwaltung, Exporte, QR-Code, Nutzungsauswertung |

Der Datenfluss der App:

```
JavaScript (K.rpc(action, payload))
   └─► bridge.js: AndroidBridge.rpc(...) ODER fetch('/rpc') im DesktopServer
          └─► NativeBridge.rpc → Backend.handle(action, payloadJson)
                 └─► SqlDb: AndroidSqlDb (android.database.sqlite) | JdbcSqlDb (JDBC/SQLite)
```

Jede Aktion läuft in `Backend.handle` innerhalb einer Transaktion (`BEGIN` … `COMMIT`, bei Fehler `ROLLBACK`) und liefert ein JSON-Objekt `{"ok":true,"data":…}` oder `{"ok":false,"error":"deutsche Meldung"}`. Die gleiche `Backend.java` wird verwendet in:

- der Android-App (über `NativeBridge`),
- den JVM-Tests (`tests/java/com/kalender/tests/BackendTest.java`),
- dem Test-/Demo-Server `tools/…/DesktopServer.java` (HTTP-Server für die WebView-Oberfläche, wird von den Playwright-Tests und der Screenshot-Erstellung genutzt).

## 2. Datenbank (SQLite)

Angelegt von `Backend.java` (`CREATE TABLE IF NOT EXISTS …`). Alle fachlichen Tabellen tragen `user_id`; jede Abfrage filtert danach (Datentrennung pro Konto).

| Tabelle | Spalten (Auszug) | Zweck |
|---|---|---|
| `meta` | `key`, `value` | u. a. Sitzung (`session_user_id`, `session_remember`) |
| `users` | `id`, `username` (UNIQUE, NOCASE), `display_name`, `email`, `role` (`user`/`admin`), `status` (`active`/`disabled`), `password_hash`, `created_at`, `updated_at`, `password_changed_at`, `last_login_at` | Konten |
| `markings` | `id`, `user_id`, `date` (`YYYY-MM-DD`), `label`, `color` (`#RRGGBB`), `created_at`, `updated_at` | Markierungen (mehrere pro Tag möglich) |
| `notes` | `id`, `user_id`, `date`, `title`, `content`, `created_at`, `updated_at` | Notizen |
| `events` | `id`, `user_id`, `date`, `title`, `all_day`, `start_time`, `end_time`, `color`, `note`, `reminder`, `created_at`, `updated_at` | Termine (ganztägig oder getaktet) |
| `settings` | `user_id` (PK), `theme` (`system`/`light`/`dark`), `accent`, `font_scale`, `week_start` (1 = Montag, 0 = Sonntag), `default_view` (`month`/`week`/`day`), `notifications`, `reminder_minutes` | Einstellungen je Konto |

Indizes: `idx_markings_user_date`, `idx_notes_user_date`, `idx_events_user_date` auf `(user_id, date)`.

## 3. RPC-Aktionen

| Bereich | Aktionen |
|---|---|
| Auth/Konten | `auth.status`, `auth.current`, `auth.login` (Benutzername oder E-Mail), `auth.logout`, `accounts.import` |
| Startseite/Kalender | `home.get`, `calendar.range`, `day.get` |
| Suche | `search` (optional Typfilter `all`/`events`/`notes`/`markings`) |
| Markierungen | `marking.add`, `marking.addMany`, `marking.update`, `marking.delete`, `marking.suggestions` |
| Notizen | `note.add`, `note.update`, `note.delete` |
| Termine | `event.add`, `event.update`, `event.delete` |
| Einstellungen/Erinnerungen | `settings.save`, `reminders.upcoming` |
| Backup/Export | `backup.export`, `backup.import` (Modus `merge` oder `replace`), `ics.export` |
| Info | `app.info` |

Wichtige Validierungen: Datum `YYYY-MM-DD`, Farbe `#RRGGBB`, Uhrzeit `HH:MM` mit `Ende > Start`, Titel/Inhalt-Längen, Pflichtfelder; Fehlermeldungen sind deutsch und werden im UI direkt angezeigt. Überschneidende Termine sind zulässig und werden in der Tagesansicht als überlappend markiert.

## 4. Android-App

**Manifest/Technik:** Paket `de.kalender.v1`, `minSdkVersion 26`, `targetSdkVersion 35`, `MainActivity` (`exported=true`, `launchMode=singleTop`, `adjustResize`, `enableOnBackInvokedCallback=false`), `ReminderReceiver` und `BootReceiver` (`exported=false`), `allowBackup=false`, `usesCleartextTraffic=false`, keine `INTERNET`-Berechtigung. Icon als adaptives Icon (`mipmap-anydpi-v26`).

**UI:** `MainActivity` lädt `file:///android_asset/www/index.html` in eine WebView (JS/DOM-Storage aktiviert). Die Oberfläche ist in Vanilla JS organisiert:

| Datei | Inhalt |
|---|---|
| `js/app.js` | Zustand, Anmeldung/Kontoimport, Startseite, Drawer, Navigation, Boot, `K.nativeBack`, `K.onNotificationDate` |
| `js/calendar.js` | Monats-/Wochen-/Tagesansicht, Tages-Sheet, Mehrfachauswahl, FAB, Sprungdialog |
| `js/dialogs.js` | Dialoge für Termine, Notizen, Markierungen, Bestätigungen |
| `js/settings.js` | Einstellungen, Backup-Export/-Import, Konten & Daten, Konto-Info |
| `js/bridge.js` | Brücke zur Android-Seite bzw. HTTP-Fallback (`/rpc`) für den Desktop-Server |
| `js/ui.js`, `js/util.js`, `js/icons.js` | DOM-Helfer, Toasts, Datums-/Formathelfer, Inline-SVG-Icons |
| `css/app.css` | Design-Tokens hell/dunkel, Komponenten, responsive Layouts, ≥ 48 dp Touch-Ziele |

**NativeBridge** (per `@JavascriptInterface`): `rpc`, `getAppInfo`, `setChrome`, `copyToClipboard`, `pickFile`, `saveFile`, `syncReminders`, `ensureNotificationPermission`, `openUrl`. Datei-Auswahl/-Speichern läuft über `ACTION_OPEN_DOCUMENT`/`ACTION_CREATE_DOCUMENT` mit `onActivityResult`-Rückruf.

**Erinnerungen:** Die App berechnet anstehende Erinnerungen (Backend-Aktion `reminders.upcoming`) und übergibt sie über `syncReminders` an `ReminderScheduler`. Dieser plant pro Termin einen Alarm (`AlarmManager`, exakt wenn `canScheduleExactAlarms()`, sonst ungenau) und speichert die Liste in SharedPreferences. `ReminderReceiver` zeigt eine Benachrichtigung (Kanal „termine“) mit Aktion „Später erinnern (10 Min.)“ und Deep-Link `kalender://reminder/<key>`; ein Tipp öffnet die App beim jeweiligen Datum (`onNewIntent`/`pendingOpenDate`). `BootReceiver` plant nach Neustart/Zeitänderung neu. Android 13+ fragt `POST_NOTIFICATIONS` bei Bedarf ab.

**Android-spezifische Anpassungen:** Edge-to-Edge unter Android 15 über Inset-Padding in `MainActivity`; Zurück-Taste wird zuerst an die Web-Oberfläche gegeben (`K.nativeBack`: Dialog → Drawer → Mehrfachauswahl → Startseite → `"exit"` → Activity wird beendet).

## 5. Admin-Konsole (Windows)

**Technik:** C# 5, WinForms, .NET Framework 4.8; Build mit `csc.exe` ohne NuGet-Pakete (`scripts/build_admin.ps1`, `/target:winexe`, Manifest `admin/app.manifest` mit `dpiAware=true`, Common-Controls v6, `asInvoker`).

| Datei | Aufgabe |
|---|---|
| `Program.cs` | Einstieg: `--store <datei>`, `--selftest <ordner>`, sonst GUI; ermittelt DPI-Faktor |
| `MainForm.cs` | Rahmen, Ersteinrichtung/Anmeldung, Shell mit Seitenleiste, Übersicht, Aktivitätsprotokoll, DPI-Layout |
| `MainForm.Pages.cs` | Seiten Konten und QR-Code, Dialoge für Export/Import |
| `Dialogs.cs` | `AccountDialog`, `PasswordDialog`, `ChangeAdminDialog` (Basis `BaseDialog`) |
| `Ui.cs` | Farben, Fonts, Buttons, Karten, ListView-Stil, Skalierungshelfer `Ui.S` |
| `AdminStore.cs` | Laden/Speichern (atomar), Konten-CRUD, Exporte, Nutzungsimport, Aktivitätslog, URL-Validierung |
| `AdminCrypto.cs` | PBKDF2-SHA256, Verifikation, Passwort-Generator, Stärkeanzeige |
| `QrCode.cs` | eigener QR-Encoder (Byte-Modus, EC-Level M, Versionen 1–10) + PNG-Rendering |
| `Json.cs` | eigener JSON-Parser/Writer (keine externen Abhängigkeiten) |
| `SelfTest.cs` | Headless-Selbsttest (45 Prüfungen), erzeugt Store, Kontodatei, QR-PNGs, Ergebnis-JSON |

**Speicherort:** `%APPDATA%\KalenderV1.0Admin\admin-store.json` (Format `kalender-admin`, Version 1) mit `adminPasswordHash`, `adminCreatedAt`, `adminPasswordChangedAt`, `apkUrl`, `repoUrl`, `accounts[]`, `usage{}` (Schlüssel: Benutzername klein), `activity[]` (max. 300). Schreiben über temporäre Datei + `File.Replace`/Move (atomar).

**Kontenmodell:** `id`, `username`, `displayName`, `email`, `role` (`user`/`admin`), `status` (`active`/`disabled`), `passwordHash`, `createdAt`, `updatedAt`, `passwordChangedAt`. Validierung: Benutzername 3–24 Zeichen (Buchstaben, Zahlen, Punkt, Unterstrich, Bindestrich; kleingeschrieben eindeutig), Anzeigename ≤ 60, E-Mail optional ≤ 120 mit einfacher Formatprüfung, Passwort ≥ 8 Zeichen.

**DPI-Skalierung:** Die UI ist in 96-DPI-Designpixeln gebaut (`AutoScaleMode.None`). Beim Laden skaliert `MainForm.ApplyDpiLayout` alle Bedienelemente einmalig per `Control.Scale` mit `Ui.Scale = DPI/96` (aus `Graphics.FromHwnd(0).DpiX`), skaliert ListView-Spalten, setzt die Mindestgröße (1020 × 580 logische Pixel, begrenzt auf den Arbeitsbereich) und passt die Fenstergröße an den Bildschirmbereich an. Layout-Handler rechnen mit `Ui.S(...)`; Dialoge skalieren in `BaseDialog.OnLoad`. Getestet bei 100 % (96 DPI) und 150 % (144 DPI).

## 6. Dateiformate

**Kontodatei (`kalender-accounts`, Version 1)** – Export aus der Admin-Konsole, Import in der App:

```json
{
  "format": "kalender-accounts",
  "version": 1,
  "exportedAt": "2026-12-26T00:00:00Z",
  "app": "KalenderV1.1 Admin 1.1.0",
  "accounts": [
    {
      "username": "anna",
      "displayName": "Anna Muster",
      "email": "anna@example.de",
      "role": "user",
      "status": "active",
      "passwordHash": "pbkdf2-sha256$210000$<salt-b64>$<hash-b64>",
      "createdAt": "2026-12-26T00:00:00Z"
    }
  ]
}
```

Beim Import werden Konten anhand des Benutzernamens zusammengeführt/aktualisiert; Konten, die nicht in der Datei stehen, werden deaktiviert (Daten bleiben erhalten). Enthält keine Klartext-Passwörter.

**Backup (`kalender-backup`, Version 1)** – Export aus der App, optionaler Import in der Admin-Konsole (Nutzungsdaten):

```json
{
  "format": "kalender-backup",
  "version": 1,
  "backupId": "…",
  "exportedAt": "2026-12-24T18:30:00Z",
  "appVersion": "1.1.0",
  "account": { "username": "anna", "displayName": "Anna Muster" },
  "markings": [{ "date": "2027-01-12", "label": "Urlaub", "color": "#14B8A6" }],
  "notes": [{ "date": "2027-01-18", "title": "Packliste", "content": "…" }],
  "events": [{ "date": "2027-01-18", "title": "Projektmeeting Q1", "allDay": false, "startTime": "09:00", "endTime": "11:00" }]
}
```

Die Admin-Konsole zählt Markierungen, Notizen und Termine (ganztägig/getaktet) und speichert den Stand je Konto. Der Import in der App unterstützt die Modi **Zusammenführen** und **Ersetzen** und ist auf das angemeldete Konto beschränkt.

**CSV-Export (Admin):** UTF-8 mit BOM, Semikolon-getrennt, Spalten `benutzername; anzeigename; email; rolle; status; passwort_hash; passwort_neu; erstellt_am; geaendert_am; passwort_geaendert_am`; Felder mit `;`, `"` oder Zeilenumbruch werden gequotet. `passwort_neu` ist nur für Konten gefüllt, deren Passwort in der aktuellen Admin-Sitzung erzeugt/gesetzt wurde.

## 7. Kryptographie

- **PBKDF2-HMAC-SHA256**, 210.000 Iterationen, 16-Byte-Salt (`SecureRandom`/`RNGCryptoServiceProvider`), 32-Byte-Schlüssel, Format `pbkdf2-sha256$210000$<Base64-Salt>$<Base64-Hash>`.
- Java: `Crypto.java` (eigene PBKDF2-Implementierung auf `HmacSHA256`), C#: `AdminCrypto.cs` (`Rfc2898DeriveBytes(..., HashAlgorithmName.SHA256)`).
- Gemeinsamer Testvektor: Passwort `Grüße123!`, Salt `0123456789abcdef`, 1.000 Iterationen, 32 Byte → `L/s2fJsuq01TTTDHY8/8ABFF0MESY28YGHY83VntQDQ=` (in BackendTest und Admin-SelfTest geprüft).
- Vergleich mit konstanter Laufzeit; ungültige/manipulierte Hash-Strings werden abgelehnt.
- **Passwort-Generator:** 16 Zeichen aus `ABCDEFGHJKLMNPQRSTUVWXYZ`, `abcdefghijkmnopqrstuvwxyz`, `23456789`, `!$%&*?+-=#@`; mindestens ein Zeichen je Klasse; Fisher-Yates-Mischung mit Rejection-Sampling.
- **Klartext-Passwörter** existieren nur flüchtig: im App-Speicher während der Anmeldung, in der Admin-Konsole nur im Arbeitsspeicher (`sessionPasswords`) für die CSV-Spalte `passwort_neu`, und in den einmaligen Hinweisdialogen nach Erstellung/Reset.

## 8. QR-Encoder (`admin/QrCode.cs`)

Eigene Implementierung ohne Fremdbibliothek:

- Byte-Modus (UTF-8/ASCII), Fehlerkorrektur-Level **M**, Versionen 1–10 (Kapazität 213 Bytes bei Version 10-M; längere URLs werden mit deutscher Meldung abgelehnt).
- Reed-Solomon über GF(2^8) (Polynom 0x11D), Blockinterleaving gemäß QR-Spezifikation, Tabellen `EccPerBlockM`/`NumBlocksM` für Version 1–10.
- Matrix mit Funktionsmustern (Sucher, Timing, Alignment, Dark-Module, Format-/Versionsinformationen), Auswahl der Maske über Penalty-Bewertung (Nayuki-Schema).
- Rendering: dunkle Module `#0B1220` auf Weiß, 4 Module Ruhezone, konfigurierbare Modulgröße (Vorschau in der UI, 12 px/Modul beim PNG-Export).
- Verifikation: Der Admin-SelfTest schreibt PNGs (`QR-default.png` 85 Bytes → Version 6, `QR-short.png` → Version 3, `QR-long.png` → Version 9, `QR-v10.png` → Version 10); `tests/admin/verify-qr.js` dekodiert sie mit jsQR und vergleicht die URLs. Zusätzlich prüft der SelfTest die Kapazitätsgrenzen (106/107, 122/123, 152/153, 180/181 Bytes) und dass 214 Bytes abgelehnt werden.

**URL-Validierung:** `https://` oder `http://`, nur ASCII-Zeichen 0x21–0x7E (keine Leerzeichen, keine Umlaute), max. 213 Bytes. Standard-URL: `https://github.com/PanikSeb145/KalenderV1.0/releases/latest/download/KalenderV1.1.apk`.

## 9. Build-Pipeline

**APK (`scripts/build_apk.ps1`)** – ohne Gradle:

1. `aapt2 compile` der Ressourcen → `res.zip`
2. `aapt2 link` gegen `platforms/android-35/android.jar` mit `--java` (erzeugt `R.java`), `--manifest`, `--min-sdk-version 26`, `--target-sdk-version 35`, `-o` Basis-APK (ohne `-A`, siehe Hinweis unten)
3. `javac` über `core/src`, `app/src` und generiertes `R.java` gegen `android.jar`
4. `d8` → `classes.dex`
5. `classes.dex` + `app/assets/**` als `assets/...` mit expliziten `/`-Trennern in das APK (ZIP), danach Kontrolle auf Backslash-freie Einträge; `zipalign -f 4`, `apksigner sign` (v2+v3; Keystore im Arbeitsordner, nicht im Repository)

Ergebnis: `KalenderV1.1.apk` (116.020 Bytes, Paket `de.kalender.v1`, versionCode 3, versionName 1.1.0).

**Wichtig zu den Assets:** `aapt2 link -A` schreibt die Asset-Einträge unter Windows mit Backslash als Trenner (`assets/www\index.html`). Android behandelt den Backslash als Teil des Dateinamens, wodurch `file:///android_asset/www/index.html` auf dem Gerät nicht gefunden wird (Build 1 zeigte deshalb eine WebView-Fehlerseite). Der Build bindet die Assets daher selbst mit expliziten `/`-Trennern ein (`assets/www/index.html`, `assets/www/js/app.js`, …) und prüft anschließend, dass kein ZIP-Eintrag einen Backslash enthält und alle Pflicht-Einträge vorhanden sind. `versionCode 3` kennzeichnet diesen korrigierten Build; die Signatur verwendet denselben Schlüssel wie Build 1.

**Admin-EXE (`scripts/build_admin.ps1`):** `csc.exe /target:winexe /codepage:65001 /optimize+ /win32manifest:admin\app.manifest /reference:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll` über alle `admin/*.cs` (C# 5, damit das mit Windows gelieferte .NET-Framework-4.x-`csc.exe` genügt). Optional wird `admin/app.ico` eingebunden, falls vorhanden.

## 10. Tests und Werkzeuge

- `tests/java/…/BackendTest.java`: 151 Prüfungen gegen `Backend` + `JdbcSqlDb` in einer temporären SQLite-Datei (inkl. Neustart-Simulation durch Neuöffnen der DB).
- `tools/…/DesktopServer.java`: JDK-`HttpServer`, liefert `app/assets/www` aus und stellt `POST /rpc` bereit; wird von Playwright (Edge/Chromium) genutzt.
- `tests/ui/e2e.js` (60 Prüfungen), `tests/ui/e2e-restart.js` (7 Prüfungen), `tests/ui/screenshots.js` (Demo-Daten + Screenshots).
- `tests/admin/verify-qr.js` (QR-Dekodierung mit jsQR), `tests/admin/interop.js` (Kontodatei aus der EXE → Import ins Java-Backend → Login), `tests/admin/gui-smoke.ps1` (echte EXE per Win32-Nachrichten: Ersteinrichtung, Konto anlegen, Passwort-Reset, Seitenwechsel, Abmelden/Anmelden).
- `docs/screenshots/` (aus `screenshots.js` bzw. `gui-smoke.ps1`), `docs/evidence/` (Protokolle der Testläufe).
