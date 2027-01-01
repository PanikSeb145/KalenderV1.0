# Changelog

## v1.1.0 (2026-12-28)

### Neue Funktionen / Verbesserungen
- **Kalender-App (V1.1.0 / versionCode 3):** Sichtbare Versionen/Titel auf KalenderV1.1 aktualisiert (APK, Login, Drawer, Einstellungen/Über, Browser-Testmodus).
- **Termin-Dialog:** Intelligente Endzeit-Mitführung bei Startzeitänderung (Dauer bleibt erhalten, Standard 60 Min., maximal bis 23:59), Dauer-Schnellwahl-Chips (30 Min., 1 Std., 1,5 Std., 2 Std.) und Aktion „Duplizieren“ für bestehende Termine.
- **Markierungen:** Schnellvorschläge aus zuletzt/häufig genutzten eigenen Markierungen (konto-bezogen) plus deutsche Standardvorlagen (Urlaub, Geburtstag, Feiertag, Homeoffice, Wichtig usw.), dedupliziert.
- **Startseite (nur Lesen):** „Heute auf einen Blick“-Kompaktkarte mit heutigen Terminen/Notizen/Markierungen und klickbarem Mini-Kalender (direkter Sprung in die Tagesansicht). Die Startseite bleibt strikt read-only (keine Bearbeitungs-/Formular-Elemente im Content-Bereich).
- **Kalender-Navigation:** Wischgeste links/rechts auf dem Kalenderbereich (Monat/Woche/Tag) und Tastaturnavigation (Pfeil links/rechts, `t`/`Pos1` für Heute) bei nicht fokussierten Eingabefeldern und ohne offenes Modal/Drawer.
- **Suche:** Kategorie-Filter (Alle/Termine/Notizen/Markierungen) und sichere Treffer-Hervorhebung (`<mark>`) mit konsequentem HTML-Escaping.
- **Einstellungen:** Kontodatei-Import direkt in den Einstellungen (mit anschließender `auth.status`-Prüfung) und Offline-ICS-Export (`.ics`, RFC-5545, UTF-8, CRLF, Foldung) für alle Termine des angemeldeten Kontos.
- **Admin-Konsole (1.1.0):** Filter für Kontenliste (Alle/Aktiv/Deaktiviert/Admins), klickbare Spaltensortierung mit Richtungspfeil, Hinweis bei unexportierten Kontoänderungen (`AccountsDirty`/`LastAccountsExportAt`), Mehrfachauswahl beim Nutzungs-Backup-Import, Tastenkürzel (Ctrl+1..4, Ctrl+N, Ctrl+F, F5) und tastaturfokussierbare Sidebar.
- **Zuverlässigkeit/Performance:** Idempotenter `backup.import` im Merge-Modus (Duplikat-Erkennung + `skipped`), kontobezogene lokale UI-Zustände (`lastView`/`lastAnchor`), SQLite `WAL` + `busy_timeout`, Suche mit optionalem `type`-Filter und robuster Unicode-Faltung (inkl. Ä/Ö/Ü/ß).
- **Admin-Speicher:** Atomareres Speichern der `admin-store.json` (Temp-Datei + Replace/Fallback) und BOM-tolerantes Laden.

### Behobene Fehler
- **Kalender-UI (Klick-Delegation nach Ab-/Neuanmeldung):** Die Klick-Delegation im Kalender war nach Abmeldung und erneuter Anmeldung nicht zuverlässig aktiv, wodurch UI-E2E-Abläufe fehlschlagen konnten. Die Bindung wird nun pro `#content`-Element neu initialisiert (`content.__calBound`); der temporäre Retry-Workaround im E2E-Test wurde entfernt.
- **UI-E2E-Ablauf:** Der zuvor fehlschlagende E2E-Ablauf im Zusammenhang mit der Klick-Delegation läuft nach der Korrektur wieder vollständig grün (Phase 1: 60/60, Phase 2: 7/7).
- **APK-Asset-Pfade (Build 1 → Build 2):** `aapt2` hatte Web-Assets unter Windows mit Backslash-Pfaden gepackt, wodurch die WebView die App auf dem Gerät nicht laden konnte. Der Build packt Assets jetzt mit `/`-Pfaden und prüft das Ergebnis; korrigierter Build als versionCode 3.
- **Admin-QR-Encoder / DPI / Übersicht:** Reed-Solomon-Berechnung des QR-Encoders korrigiert (QR-Codes dekodierbar), DPI-Skalierung der Admin-Konsole auf manuelles Layout umgestellt (150-%-Darstellung) und Spalten/Label-Darstellung in der Übersicht bereinigt (dokumentiert in `docs/TESTING.md`).

### Kompatibilität / Migration
- Keine Datenmigration nötig: gleicher Paketname (`de.kalender.v1`), gleiche DB (`kalender.db`), gleicher Admin-Store-Pfad (`%APPDATA%\KalenderV1.0Admin\admin-store.json`).
- Dateiformate bleiben kompatibel: `kalender-accounts` v1, `kalender-backup` v1, `kalender-admin` v1 (neue optionale Felder werden sicher mit Defaults gelesen).

### Tests / Build
- Backend-Tests erweitert (Version 1.1.0, todaySummary, marking.suggestions, merge-Dedupe/skipped, search type, ICS-Export/Datentrennung).
- Admin-Selbsttest erweitert (Version/Default-URL, Dirty/Export-Lebenszyklus, BOM/Reload-Persistenz).
- Releases neu gebaut: `KalenderV1.1.apk` (versionCode 3, versionName 1.1.0) und `KalenderAdmin.exe`.

## v1.0.0
- Initiale Offline-Version mit Android-App (WebView + lokaler SQLite/Java-Backend), Windows-Admin-Konsole, Kontodatei-/Backup-Import, QR-Code, Tests und Build-Skripten.
