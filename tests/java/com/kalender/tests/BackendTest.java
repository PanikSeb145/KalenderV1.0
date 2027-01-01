package com.kalender.tests;

import com.kalender.core.ApiException;
import com.kalender.core.Backend;
import com.kalender.core.Crypto;
import com.kalender.core.Json;
import com.kalender.tools.JdbcSqlDb;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * JVM-Tests fuer das KalenderV1.0-Backend (echtes SQLite via sqlite-jdbc).
 * Aufruf: java ... com.kalender.tests.BackendTest <arbeitsverzeichnis>
 * Exit-Code 0 = alle Tests bestanden.
 */
public final class BackendTest {

    private static int passed = 0;
    private static final List<String> failed = new ArrayList<String>();
    private static Backend b;

    public static void main(String[] args) throws Exception {
        File work = new File(args.length > 0 ? args[0] : ".").getAbsoluteFile();
        work.mkdirs();
        File dbFile = new File(work, "backend-test.db");
        deleteDb(dbFile);
        String dbPath = dbFile.getAbsolutePath();

        crypto();
        b = new Backend(new JdbcSqlDb(dbPath), "1.0.0-test");
        initialAndAccounts(dbPath);
        loginAndSession(dbPath);
        separationAndMarkings();
        notes();
        events();
        rangesAndLeapYears();
        settings(dbPath);
        homeAndReminders();
        search();
        v11Features(dbPath);
        backups();
        accountSyncAndInvalidation(dbPath);

        b.close();
        System.out.println();
        System.out.println("ERGEBNIS: " + passed + " bestanden, " + failed.size() + " fehlgeschlagen");
        for (String f : failed) {
            System.out.println("  FEHLER: " + f);
        }
        if (!failed.isEmpty()) {
            System.exit(1);
        }
    }

    // ------------------------------------------------------------------ Tests

    private static void crypto() {
        section("Crypto / PBKDF2");
        byte[] salt = "0123456789abcdef".getBytes(StandardCharsets.UTF_8);
        byte[] key = Crypto.derive("Gr\u00fc\u00dfe123!", salt, 1000, 256);
        String b64 = Base64.getEncoder().encodeToString(key);
        check("PBKDF2-Referenzvektor (UTF-8, identisch zu Node/C#)", "L/s2fJsuq01TTTDHY8/8ABFF0MESY28YGHY83VntQDQ=".equals(b64));
        String stored = "pbkdf2-sha256$1000$MDEyMzQ1Njc4OWFiY2RlZg==$L/s2fJsuq01TTTDHY8/8ABFF0MESY28YGHY83VntQDQ=";
        check("verifyPassword akzeptiert Referenzhash", Crypto.verifyPassword("Gr\u00fc\u00dfe123!", stored));
        check("verifyPassword lehnt falsches Passwort ab", !Crypto.verifyPassword("Gr\u00fc\u00dfe123", stored));
        String h1 = Crypto.hashPassword("Geheim!2026");
        String h2 = Crypto.hashPassword("Geheim!2026");
        check("hashPassword Format", h1.startsWith("pbkdf2-sha256$210000$"));
        check("hashPassword enthaelt kein Klartextpasswort", !h1.contains("Geheim"));
        check("hashPassword nutzt zufaelliges Salt", !h1.equals(h2));
        check("verifyPassword erkennt eigenes Hash", Crypto.verifyPassword("Geheim!2026", h1));
        check("verifyPassword lehnt manipuliertes Hash ab", !Crypto.verifyPassword("Geheim!2026", h1.replace("$210000$", "$210001$")));
        check("isSupportedHash akzeptiert gueltiges Format", Crypto.isSupportedHash(h1));
        check("isSupportedHash lehnt Klartext ab", !Crypto.isSupportedHash("Geheim!2026"));
        String gen = Crypto.generatePassword(14);
        check("generatePassword Laenge und Zeichenklassen", gen.length() == 14
                && gen.matches(".*[A-Z].*") && gen.matches(".*[a-z].*") && gen.matches(".*[0-9].*") && gen.matches(".*[!@#$%&*?+\\-].*"));
    }

    private static void initialAndAccounts(String dbPath) {
        section("Initialer Zustand & Kontenimport");
        Map<String, Object> st = okData(b, "auth.status", map());
        check("frische DB: keine Konten", Boolean.FALSE.equals(st.get("hasAccounts")));
        check("frische DB: nicht angemeldet", Boolean.FALSE.equals(st.get("signedIn")));
        expectErr("auth.current ohne Anmeldung", b, "auth.current", map(), "melde dich");
        expectErr("home.get ohne Anmeldung", b, "home.get", map(), "melde dich");
        expectErr("ungueltige Aktion", b, "gibt.es.nicht", map(), "Unbekannte Aktion");
        Map<String, Object> badJsonEnv = Json.parseObject(b.handle("auth.login", "{kaputt"));
        check("ungueltiges JSON -> Fehler erwartet", Boolean.FALSE.equals(badJsonEnv.get("ok")) && String.valueOf(badJsonEnv.get("error")).contains("Ungueltige Anfrage"));

        expectErr("Import ohne Daten", b, "accounts.import", map("data", ""), "gueltige JSON");
        expectErr("Import falsches Format", b, "accounts.import", map("data", "{\"format\":\"x\",\"version\":1,\"accounts\":[]}"), "Kontodatei");
        expectErr("Import leere Kontenliste", b, "accounts.import", map("data", bundle()), "keine Konten");
        expectErr("Import ungueltiger Hash", b, "accounts.import", map("data", bundle(
                accountRaw("evil", "Evil", "", "user", "active", "klartextpasswort"))), "Passwort-Hash");
        expectErr("Import doppelter Benutzer", b, "accounts.import", map("data", bundle(
                account("anna", "Anna", "", "user", "active", "Anna-Start!2026"),
                account("ANNA", "Anna 2", "", "user", "active", "Anna-Start!2026"))), "Doppelter Benutzername");
        expectErr("Import ungueltiger Benutzername", b, "accounts.import", map("data", bundle(
                account("a", "A", "", "user", "active", "Anna-Start!2026"))), "Benutzername");

        Map<String, Object> r1 = okData(b, "accounts.import", map("data", bundle(
                account("anna", "Anna", "anna@example.de", "user", "active", "Anna-Start!2026"),
                account("bernd", "Bernd", "bernd@example.de", "user", "active", "Bernd-Start!2026"),
                account("carla", "Carla", "", "user", "active", "Carla-Start!2026"))));
        check("Import 3 Konten: added=3", num(r1, "added") == 3 && num(r1, "updated") == 0 && num(r1, "disabled") == 0 && num(r1, "total") == 3);

        Map<String, Object> r2 = okData(b, "accounts.import", map("data", bundle(
                account("ANNA", "Anna Muster", "anna@example.de", "user", "active", "Anna-Start!2026"),
                account("bernd", "Bernd", "bernd@example.de", "user", "active", "Bernd-Start!2026"),
                account("dora", "Dora", "dora@example.de", "user", "active", "Dora-Start!2026"))));
        check("Re-Import: added=1, updated=2, disabled=1 (carla)", num(r2, "added") == 1 && num(r2, "updated") == 2 && num(r2, "disabled") == 1 && num(r2, "total") == 3 && num(r2, "activeInFile") == 3);

        Map<String, Object> st2 = okData(b, "auth.status", map());
        check("auth.status: 4 Konten, 3 aktiv", Boolean.TRUE.equals(st2.get("hasAccounts")) && num(st2, "totalAccounts") == 4 && num(st2, "activeAccounts") == 3);
        check("auth.status: noch nicht angemeldet", Boolean.FALSE.equals(st2.get("signedIn")));

        Map<String, Object> imp2 = okData(b, "accounts.import", map("data", bundle(
                account("anna", "Anna Muster", "anna@example.de", "user", "active", "Anna-Start!2026"),
                account("bernd", "Bernd", "bernd@example.de", "user", "active", "Bernd-Start!2026"),
                account("dora", "Dora", "dora@example.de", "user", "active", "Dora-Start!2026"))));
        check("Erneuter identischer Import: disabled=0", num(imp2, "disabled") == 0 && num(imp2, "added") == 0 && num(imp2, "updated") == 3);
    }

    private static void loginAndSession(String dbPath) throws Exception {
        section("Login, Fehlermeldungen, Sitzung");
        expectErr("Login unbekannter Benutzer", b, "auth.login", map("identifier", "niemand", "password", "x"), "Benutzername oder Passwort ist falsch");
        expectErr("Login falsches Passwort", b, "auth.login", map("identifier", "anna", "password", "falsch"), "Benutzername oder Passwort ist falsch");
        expectErr("Login deaktiviertes Konto", b, "auth.login", map("identifier", "carla", "password", "Carla-Start!2026"), "deaktiviert");
        expectErr("Login leere Eingaben", b, "auth.login", map("identifier", "", "password", ""), "Benutzername und Passwort");

        Map<String, Object> login = okData(b, "auth.login", map("identifier", "ANNA", "password", "Anna-Start!2026", "remember", true));
        Map<String, Object> user = Json.asMap(login.get("user"), "user fehlt");
        check("Login mit Benutzername (Gross/Klein)", "anna".equals(user.get("username")) && "Anna Muster".equals(user.get("displayName")));
        check("Login liefert Standard-Einstellungen", settingsOf(login).get("theme").equals("system") && settingsOf(login).get("defaultView").equals("month"));
        check("lastLoginAt gesetzt", user.get("lastLoginAt") != null);
        Map<String, Object> cur = okData(b, "auth.current", map());
        check("auth.current nach Login", "anna".equals(Json.asMap(cur.get("user"), "user").get("username")));

        okData(b, "auth.logout", map());
        expectErr("auth.current nach Logout", b, "auth.current", map(), "melde dich");
        Map<String, Object> byEmail = okData(b, "auth.login", map("identifier", "ANNA@example.de", "password", "Anna-Start!2026", "remember", true));
        check("Login mit E-Mail (Gross/Klein)", "anna".equals(Json.asMap(byEmail.get("user"), "user").get("username")));

        // Sitzung ueber Neustart hinweg (remember=true)
        b.close();
        b = new Backend(new JdbcSqlDb(dbPath), "1.0.0-test");
        Map<String, Object> afterRestart = okData(b, "auth.status", map());
        check("Sitzung bleibt nach Neustart erhalten (remember)", Boolean.TRUE.equals(afterRestart.get("signedIn")));

        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026", "remember", false));
        b.close();
        b = new Backend(new JdbcSqlDb(dbPath), "1.0.0-test");
        Map<String, Object> noRemember = okData(b, "auth.status", map());
        check("remember=false: nach Neustart abgemeldet", Boolean.FALSE.equals(noRemember.get("signedIn")));

        okData(b, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026", "remember", true));
    }

    private static void separationAndMarkings() {
        section("Datentrennung & Markierungen");
        Map<String, Object> m1 = Json.asMap(okData(b, "marking.add", map("date", "2026-12-24", "label", "Urlaub", "color", "#e5484d")).get("marking"), "marking");
        long annaMarking = num(m1, "id");
        check("Markierung: Farbe normalisiert", "#E5484D".equals(m1.get("color")) && "Urlaub".equals(m1.get("label")));

        Map<String, Object> many = okData(b, "marking.addMany", map("dates", list("2027-01-05", "2027-01-06", "2027-01-05", "2027-02-28"), "label", "Pruefung", "color", "#3b82f6"));
        check("Mehrfach-Markierung: 3 eindeutige Tage", num(many, "created") == 3);

        Map<String, Object> secondMarking = Json.asMap(okData(b, "marking.add", map("date", "2026-12-24", "label", "Geburtstag", "color", "#22C55E")).get("marking"), "marking");
        check("Mehrere Markierungen am selben Tag erlaubt", num(secondMarking, "id") != annaMarking);

        expectErr("Markierung ohne Bezeichnung", b, "marking.add", map("date", "2026-12-24", "label", "  ", "color", "#E5484D"), "Bezeichnung");
        expectErr("Markierung ungueltige Farbe", b, "marking.add", map("date", "2026-12-24", "label", "X", "color", "rot"), "Farbe");
        expectErr("Markierung ungueltiges Datum", b, "marking.add", map("date", "2026-02-30", "label", "X", "color", "#E5484D"), "Datum");
        expectErr("Mehrfach-Markierung ohne Tage", b, "marking.addMany", map("dates", list(), "label", "X", "color", "#E5484D"), "mindestens einen Tag");
        expectErr("Bezeichnung zu lang", b, "marking.add", map("date", "2026-12-24", "label", repeat("x", 41), "color", "#E5484D"), "zu lang");

        // Benutzerwechsel: Bernd sieht nichts von Anna
        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "bernd", "password", "Bernd-Start!2026"));
        Map<String, Object> range = okData(b, "calendar.range", map("from", "2026-12-01", "to", "2027-03-01"));
        check("Datentrennung: Bernd sieht Annas Markierungen nicht", list(range.get("markings")).isEmpty());
        Map<String, Object> day = okData(b, "day.get", map("date", "2026-12-24"));
        check("Datentrennung: day.get leer bei Bernd", list(day.get("markings")).isEmpty());
        expectErr("Bernd kann Annas Markierung nicht aendern", b, "marking.update", map("id", annaMarking, "label", "Hack", "color", "#000000"), "nicht gefunden");
        expectErr("Bernd kann Annas Markierung nicht loeschen", b, "marking.delete", map("id", annaMarking), "nicht gefunden");

        Map<String, Object> bm = Json.asMap(okData(b, "marking.add", map("date", "2026-12-24", "label", "Bernds Tag", "color", "#F76B15")).get("marking"), "marking");
        long berndMarking = num(bm, "id");
        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026"));
        Map<String, Object> annaDay = okData(b, "day.get", map("date", "2026-12-24"));
        check("Anna sieht am 24.12. genau ihre 2 Markierungen", list(annaDay.get("markings")).size() == 2);

        Map<String, Object> upd = Json.asMap(okData(b, "marking.update", map("id", annaMarking, "label", "Sommerurlaub", "color", "#F59E0B")).get("marking"), "marking");
        check("Markierung bearbeiten", "Sommerurlaub".equals(upd.get("label")) && "#F59E0B".equals(upd.get("color")));

        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "bernd", "password", "Bernd-Start!2026"));
        okData(b, "marking.delete", map("id", berndMarking));
        expectErr("Markierung loeschen (bereits geloescht)", b, "marking.delete", map("id", berndMarking), "nicht gefunden");
        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026"));
    }

    private static void notes() {
        section("Notizen (auch an markierten Tagen)");
        Map<String, Object> n1 = Json.asMap(okData(b, "note.add", map("date", "2026-12-24", "title", "Packliste", "content", "Zelt, Schlafsack, Kocher")).get("note"), "note");
        long note1 = num(n1, "id");
        check("Notiz an markiertem Tag angelegt", "Packliste".equals(n1.get("title")) && n1.get("createdAt").equals(n1.get("updatedAt")));
        Map<String, Object> n2 = Json.asMap(okData(b, "note.add", map("date", "2026-12-24", "title", "", "content", "Geschenke besorgen")).get("note"), "note");
        long note2 = num(n2, "id");
        check("Zweite Notiz am selben Tag, ohne Titel", "".equals(n2.get("title")));
        okData(b, "note.add", map("date", "2026-12-25", "content", "Wichtige Notiz ohne Titel"));

        expectErr("Notiz ohne Inhalt", b, "note.add", map("date", "2026-12-24", "content", "   "), "Inhalt");
        expectErr("Notiz ungueltiges Datum", b, "note.add", map("date", "2026-13-01", "content", "X"), "Datum");
        expectErr("Notiz Inhalt zu lang", b, "note.add", map("date", "2026-12-24", "content", repeat("a", 5001)), "zu lang");
        expectErr("Notiz Titel zu lang", b, "note.add", map("date", "2026-12-24", "title", repeat("t", 121), "content", "X"), "zu lang");

        Map<String, Object> day = okData(b, "day.get", map("date", "2026-12-24"));
        check("Tag 24.12. enthaelt 2 Notizen, 2 Markierungen", list(day.get("notes")).size() == 2 && list(day.get("markings")).size() == 2);

        Map<String, Object> upd = Json.asMap(okData(b, "note.update", map("id", note1, "title", "Packliste final", "content", "Zelt, Schlafsack, Kocher, Lampe")).get("note"), "note");
        check("Notiz bearbeiten setzt updatedAt", "Packliste final".equals(upd.get("title")) && upd.get("content").toString().contains("Lampe"));

        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "bernd", "password", "Bernd-Start!2026"));
        expectErr("Bernd kann Annas Notiz nicht bearbeiten", b, "note.update", map("id", note1, "title", "x", "content", "y"), "nicht gefunden");
        expectErr("Bernd kann Annas Notiz nicht loeschen", b, "note.delete", map("id", note1), "nicht gefunden");
        check("Bernd sieht Annas Notizen nicht", list(okData(b, "day.get", map("date", "2026-12-24")).get("notes")).isEmpty());
        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026"));

        okData(b, "note.delete", map("id", note2));
        expectErr("Geloeschte Notiz erneut loeschen", b, "note.delete", map("id", note2), "nicht gefunden");
        check("Nach Loeschen nur noch 1 Notiz am 24.12.", list(okData(b, "day.get", map("date", "2026-12-24")).get("notes")).size() == 1);
    }

    private static void events() {
        section("Termine & Ganztagsereignisse");
        Map<String, Object> e1 = Json.asMap(okData(b, "event.add", map(
                "date", "2026-12-24", "title", "Bescherung", "allDay", false,
                "startTime", "18:00", "endTime", "19:30", "color", "#7C3AED", "note", "Bei Oma", "reminder", 30)).get("event"), "event");
        long event1 = num(e1, "id");
        check("Termin mit Zeit angelegt", Boolean.FALSE.equals(e1.get("allDay")) && "18:00".equals(e1.get("startTime")) && "19:30".equals(e1.get("endTime")) && num(e1, "reminder") == 30);

        Map<String, Object> e2 = Json.asMap(okData(b, "event.add", map(
                "date", "2026-12-24", "title", "Weihnachten", "allDay", true,
                "startTime", "09:00", "endTime", "10:00", "color", "", "note", "", "reminder", 0)).get("event"), "event");
        long event2 = num(e2, "id");
        check("Ganztagsereignis ignoriert Zeiten", Boolean.TRUE.equals(e2.get("allDay")) && "".equals(e2.get("startTime")) && "".equals(e2.get("endTime")));

        Map<String, Object> e3 = Json.asMap(okData(b, "event.add", map(
                "date", "2026-12-24", "title", "Telefonat", "allDay", false,
                "startTime", "19:00", "endTime", "19:15", "color", "", "note", "", "reminder", -1)).get("event"), "event");
        check("Ueberlappender Termin wird nicht blockiert", "Telefonat".equals(e3.get("title")) && "".equals(e3.get("color")));

        expectErr("Endzeit vor Startzeit", b, "event.add", map("date", "2026-12-24", "title", "X", "allDay", false, "startTime", "10:00", "endTime", "09:00"), "nach der Startzeit");
        expectErr("Endzeit gleich Startzeit", b, "event.add", map("date", "2026-12-24", "title", "X", "allDay", false, "startTime", "10:00", "endTime", "10:00"), "nach der Startzeit");
        expectErr("Ungueltige Startzeit", b, "event.add", map("date", "2026-12-24", "title", "X", "allDay", false, "startTime", "24:00", "endTime", "23:59"), "Startzeit");
        expectErr("Ungueltige Endzeit", b, "event.add", map("date", "2026-12-24", "title", "X", "allDay", false, "startTime", "9:00", "endTime", "10:00"), "Startzeit");
        expectErr("Termin ohne Titel", b, "event.add", map("date", "2026-12-24", "title", " ", "allDay", true), "Titel");
        expectErr("Termin ungueltige Farbe", b, "event.add", map("date", "2026-12-24", "title", "X", "allDay", true, "color", "blue"), "Farbe");
        expectErr("Termin ungueltige Erinnerung", b, "event.add", map("date", "2026-12-24", "title", "X", "allDay", true, "reminder", 5), "Erinnerung");
        expectErr("Termin ungueltiges Datum", b, "event.add", map("date", "2026-04-31", "title", "X", "allDay", true), "Datum");

        Map<String, Object> day = okData(b, "day.get", map("date", "2026-12-24"));
        check("Tag 24.12. enthaelt 3 Termine, 1 Notiz, 2 Markierungen", list(day.get("events")).size() == 3 && list(day.get("notes")).size() == 1 && list(day.get("markings")).size() == 2);
        check("Sortierung: Ganztags zuerst", Boolean.TRUE.equals(Json.asMap(list(day.get("events")).get(0), "e").get("allDay")));

        Map<String, Object> upd = Json.asMap(okData(b, "event.update", map(
                "id", event1, "date", "2026-12-25", "title", "Bescherung verschoben", "allDay", false,
                "startTime", "17:00", "endTime", "18:00", "color", "#0F766E", "note", "", "reminder", 10)).get("event"), "event");
        check("Termin bearbeiten (Datum/Zeit/Farbe)", "2026-12-25".equals(upd.get("date")) && "17:00".equals(upd.get("startTime")) && num(upd, "reminder") == 10);
        expectErr("Termin bearbeiten: ungueltige Zeit", b, "event.update", map("id", event1, "date", "2026-12-25", "title", "X", "allDay", false, "startTime", "18:00", "endTime", "17:00"), "nach der Startzeit");
        okData(b, "event.delete", map("id", event2));
        expectErr("Geloeschten Termin bearbeiten", b, "event.update", map("id", event2, "date", "2026-12-24", "title", "X", "allDay", true), "nicht gefunden");

        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "bernd", "password", "Bernd-Start!2026"));
        expectErr("Bernd kann Annas Termin nicht loeschen", b, "event.delete", map("id", event1), "nicht gefunden");
        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026"));
    }

    private static void rangesAndLeapYears() {
        section("Datumsbereiche, Schaltjahre, Monatswechsel");
        okData(b, "event.add", map("date", "2024-02-29", "title", "Schalttagstermin", "allDay", true, "reminder", -1));
        Map<String, Object> leap = okData(b, "calendar.range", map("from", "2024-02-01", "to", "2024-02-29"));
        check("Schaltjahr 2024: 29.02. im Bereich enthalten", list(leap.get("events")).size() == 1);
        expectErr("29.02.2025 existiert nicht", b, "event.add", map("date", "2025-02-29", "title", "X", "allDay", true), "Datum");
        Map<String, Object> dec = okData(b, "calendar.range", map("from", "2026-12-01", "to", "2026-12-31"));
        Map<String, Object> jan = okData(b, "calendar.range", map("from", "2027-01-01", "to", "2027-01-31"));
        check("Monatswechsel: Dezember und Januar getrennt", list(dec.get("markings")).size() == 2 && list(jan.get("markings")).size() == 2);
        expectErr("Bereich mit Ende vor Start", b, "calendar.range", map("from", "2027-01-10", "to", "2027-01-01"), "vor dem Startdatum");
        expectErr("Bereich groesser 100 Tage", b, "calendar.range", map("from", "2027-01-01", "to", "2027-06-01"), "zu gross");
        expectErr("day.get ungueltiges Datum", b, "day.get", map("date", "2027-00-10"), "Datum");
        check("calendar.range 42 Tage (Monatsraster) erlaubt", list(okData(b, "calendar.range", map("from", "2026-11-30", "to", "2027-01-10")).get("events")) != null);
    }

    private static void settings(String dbPath) throws Exception {
        section("Einstellungen");
        Map<String, Object> saved = Json.asMap(okData(b, "settings.save", map(
                "theme", "dark", "accent", "#6d28d9", "fontScale", 1.15, "weekStart", 0,
                "defaultView", "week", "notifications", false, "reminderMinutes", 30)).get("settings"), "settings");
        check("Einstellungen gespeichert", "dark".equals(saved.get("theme")) && "#6D28D9".equals(saved.get("accent"))
                && Math.abs(((Number) saved.get("fontScale")).doubleValue() - 1.15) < 1e-9 && num(saved, "weekStart") == 0
                && "week".equals(saved.get("defaultView")) && num(saved, "notifications") == 0 && num(saved, "reminderMinutes") == 30);

        expectErr("Design ungueltig", b, "settings.save", map("theme", "neon"), "Design");
        expectErr("Akzentfarbe ungueltig", b, "settings.save", map("accent", "lila"), "Akzentfarbe");
        expectErr("Schriftgroesse ungueltig", b, "settings.save", map("fontScale", 2.0), "Schriftgroesse");
        expectErr("Wochenstart ungueltig", b, "settings.save", map("weekStart", 3), "Wochenstart");
        expectErr("Standardansicht ungueltig", b, "settings.save", map("defaultView", "year"), "Standardansicht");
        expectErr("Erinnerungszeit ungueltig", b, "settings.save", map("reminderMinutes", 5), "Erinnerungszeit");
        expectErr("Benachrichtigungen ungueltig", b, "settings.save", map("notifications", "vielleicht"), "Benachrichtigungen");

        // Teilspeicherung: nur notifications aendern, Rest bleibt
        Map<String, Object> partial = Json.asMap(okData(b, "settings.save", map("notifications", true)).get("settings"), "settings");
        check("Teil-Update behaelt andere Werte", "dark".equals(partial.get("theme")) && num(partial, "notifications") == 1 && num(partial, "reminderMinutes") == 30);

        // Persistenz ueber Neustart
        b.close();
        b = new Backend(new JdbcSqlDb(dbPath), "1.0.0-test");
        Map<String, Object> relog = okData(b, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026"));
        Map<String, Object> s2 = settingsOf(relog);
        check("Einstellungen ueberleben Neustart", "dark".equals(s2.get("theme")) && "week".equals(s2.get("defaultView")) && "#6D28D9".equals(s2.get("accent")));

        // Zurueck auf helle Benutzerfarben fuer weitere Tests
        okData(b, "settings.save", map("theme", "dark", "accent", "#4F6BED", "fontScale", 1.0, "weekStart", 1, "defaultView", "month", "notifications", true, "reminderMinutes", 15));
    }

    private static void homeAndReminders() {
        section("Startseite (naechster Monat) & Erinnerungen");
        LocalDate today = LocalDate.now();
        YearMonth next = YearMonth.from(today).plusMonths(1);
        String tomorrow = today.plusDays(1).toString();
        String nextMonthDay = next.atDay(10).toString();
        Map<String, Object> eTomorrow = Json.asMap(okData(b, "event.add", map("date", tomorrow, "title", "Zahnarzt", "allDay", false, "startTime", "08:00", "endTime", "09:00", "reminder", 15)).get("event"), "event");
        Map<String, Object> eNext = Json.asMap(okData(b, "event.add", map("date", nextMonthDay, "title", "Projektplanung Q1", "allDay", false, "startTime", "10:00", "endTime", "11:30", "color", "#0F766E", "note", "Mit Team", "reminder", 30)).get("event"), "event");
        String nextMonth15 = next.atDay(15).toString();
        okData(b, "event.add", map("date", nextMonth15, "title", "Ganztags im naechsten Monat", "allDay", true, "reminder", 0));
        okData(b, "note.add", map("date", nextMonth15, "title", "Notiz im naechsten Monat", "content", "Inhalt"));
        okData(b, "marking.add", map("date", nextMonth15, "label", "Feiertag", "color", "#14B8A6"));

        Map<String, Object> home = okData(b, "home.get", map());
        Map<String, Object> nm = Json.asMap(home.get("nextMonth"), "nextMonth");
        check("Startseite zeigt naechsten Monat", num(nm, "year") == next.getYear() && num(nm, "month") == next.getMonthValue());
        check("nextMonth enthaelt Termine/Notiz/Markierung", list(nm.get("events")).size() >= 2 && list(nm.get("notes")).size() >= 1 && list(nm.get("markings")).size() >= 1);
        Map<String, Object> stats = Json.asMap(home.get("stats"), "stats");
        check("Statistik stimmt mit Listen ueberein", num(stats, "events") == list(nm.get("events")).size() && num(stats, "notes") == list(nm.get("notes")).size() && num(stats, "markings") == list(nm.get("markings")).size());
        List<Object> upcoming = list(home.get("upcoming"));
        boolean hasZahnarztUpcoming = false;
        for (Object o : upcoming) {
            Map<String, Object> ev = Json.asMap(o, "ev");
            if ("Zahnarzt".equals(ev.get("title"))) hasZahnarztUpcoming = true;
        }
        check("Demnachste Termine enthalten Zahnarzt", hasZahnarztUpcoming && !upcoming.isEmpty());
        check("Demnachste Termine beginnen heute oder spaeter", String.valueOf(Json.asMap(upcoming.get(0), "up").get("date")).compareTo(today.toString()) >= 0);
        check("Demnachste Termine sind chronologisch", upcoming.size() < 2 || String.valueOf(Json.asMap(upcoming.get(0), "u0").get("date")).compareTo(String.valueOf(Json.asMap(upcoming.get(1), "u1").get("date"))) <= 0);
        check("today ist lokales Datum", today.toString().equals(home.get("today")));

        Map<String, Object> rem = okData(b, "reminders.upcoming", map());
        check("Erinnerungen aktiv", Boolean.TRUE.equals(rem.get("enabled")));
        boolean hasZahnarzt = false;
        for (Object o : list(rem.get("events"))) {
            Map<String, Object> ev = Json.asMap(o, "ev");
            if ("Zahnarzt".equals(ev.get("title"))) hasZahnarzt = true;
            if (num(ev, "reminder") < 0) hasZahnarzt = false;
        }
        check("Erinnerungsliste enthaelt Zahnarzt und keine Termine ohne Erinnerung", hasZahnarzt);

        okData(b, "settings.save", map("notifications", false));
        Map<String, Object> remOff = okData(b, "reminders.upcoming", map());
        check("Benachrichtigungen aus: keine Erinnerungen", Boolean.FALSE.equals(remOff.get("enabled")) && list(remOff.get("events")).isEmpty());
        okData(b, "settings.save", map("notifications", true));
    }

    private static void search() {
        section("Suche");
        okData(b, "note.add", map("date", "2026-12-20", "title", "\u00dcbung Mathe", "content", "Aufgaben zu Br\u00fcchen und Prozenten"));
        okData(b, "marking.add", map("date", "2026-12-21", "label", "\u00dcbungszeit", "color", "#EC4899"));
        Map<String, Object> s1 = okData(b, "search", map("query", "projekt"));
        check("Suche findet Termin (Gross/Klein)", list(s1.get("events")).size() == 1 && "Projektplanung Q1".equals(Json.asMap(list(s1.get("events")).get(0), "e").get("title")));
        Map<String, Object> s2 = okData(b, "search", map("query", "\u00dcBUNG"));
        check("Suche mit Umlaut (case-insensitiv): Notiz + Markierung", list(s2.get("notes")).size() == 1 && list(s2.get("markings")).size() == 1);
        Map<String, Object> s3 = okData(b, "search", map("query", "br\u00fcchen"));
        check("Suche in Notizinhalt liefert Snippet", list(s3.get("notes")).size() == 1 && Json.asMap(list(s3.get("notes")).get(0), "n").get("snippet").toString().contains("Br\u00fcchen"));
        Map<String, Object> s4 = okData(b, "search", map("query", "xyzgibtesnicht"));
        check("Suche ohne Treffer", num(s4, "total") == 0);
        expectErr("Suche zu kurz", b, "search", map("query", "a"), "mindestens 2 Zeichen");
    }

    private static void backups() {
        section("Backup Export / Import");
        Map<String, Object> backup = okData(b, "backup.export", map());
        check("Backup-Format", "kalender-backup".equals(backup.get("format")) && num(backup, "version") == 1 && backup.get("backupId") != null);
        int annaMarkings = list(backup.get("markings")).size();
        int annaNotes = list(backup.get("notes")).size();
        int annaEvents = list(backup.get("events")).size();
        check("Backup enthaelt Daten", annaMarkings > 0 && annaNotes > 0 && annaEvents > 0);
        for (Object o : list(backup.get("markings"))) {
            Map<String, Object> m = Json.asMap(o, "m");
            check("Backup-Markierung ohne interne ID", !m.containsKey("id") && !m.containsKey("userId"));
            break;
        }

        // Bernd importiert Annas Backup (merge) und ersetzt dann seine Daten
        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "bernd", "password", "Bernd-Start!2026"));
        int berndBefore = list(okData(b, "backup.export", map()).get("markings")).size();
        Map<String, Object> merged = okData(b, "backup.import", map("data", Json.stringify(backup), "mode", "merge"));
        check("Merge-Import ergaenzt Daten", num(merged, "markings") == annaMarkings && num(merged, "notes") == annaNotes && num(merged, "events") == annaEvents);
        Map<String, Object> afterMerge = okData(b, "backup.export", map());
        check("Merge: Bestand + importierte Daten", list(afterMerge.get("markings")).size() == berndBefore + annaMarkings);

        Map<String, Object> replaced = okData(b, "backup.import", map("data", backup, "mode", "replace"));
        Map<String, Object> afterReplace = okData(b, "backup.export", map());
        check("Replace-Import ersetzt Bestand exakt", list(afterReplace.get("markings")).size() == annaMarkings
                && list(afterReplace.get("notes")).size() == annaNotes && list(afterReplace.get("events")).size() == annaEvents);

        expectErr("Backup ungueltiges Format", b, "backup.import", map("data", "{\"format\":\"x\",\"version\":1}"), "Backup");
        expectErr("Backup falsche Version", b, "backup.import", map("data", "{\"format\":\"kalender-backup\",\"version\":9}"), "Version");
        expectErr("Backup kein JSON", b, "backup.import", map("data", "kaputt"), "JSON");
        Map<String, Object> bad = Json.obj("format", "kalender-backup", "version", 1,
                "markings", list(Json.obj("date", "2027-01-01", "label", "OK", "color", "#FF0000"),
                        Json.obj("date", "2027-01-02", "label", "", "color", "#FF0000")));
        Map<String, Object> before = okData(b, "backup.export", map());
        expectErr("Backup mit ungueltigem Eintrag wird atomar abgelehnt", b, "backup.import", map("data", Json.stringify(bad), "mode", "replace"), "Markierung Nr. 2");
        Map<String, Object> after = okData(b, "backup.export", map());
        check("Fehlgeschlagener Import aendert nichts", list(after.get("markings")).size() == list(before.get("markings")).size());

        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026"));
    }


    private static void v11Features(String dbPath) throws Exception {
        section("V1.1 Features");
        // Version
        String db2 = dbPath + ".v11";
        try { Files.deleteIfExists(Paths.get(db2)); Files.deleteIfExists(Paths.get(db2 + "-wal")); Files.deleteIfExists(Paths.get(db2 + "-shm")); } catch (Exception ignore) {}
        Backend b2 = new Backend(new JdbcSqlDb(db2), "1.1.0");
        Map<String, Object> info = okData(b2, "app.info", map());
        check("app.info Version 1.1.0", "1.1.0".equals(info.get("version")));
        Backend bDef = new Backend(new JdbcSqlDb(db2 + ".def"), null);
        Map<String, Object> infoDef = okData(bDef, "app.info", map());
        check("Default-Version 1.1.0", "1.1.0".equals(infoDef.get("version")));
        bDef.close();

        // Setup account
        okData(b2, "accounts.import", map("data", bundle(account("anna", "Anna", "anna@example.de", "user", "active", "Anna-Start!2026"), account("bernd", "Bernd", "bernd@example.de", "user", "active", "Bernd-Start!2026"))));
        okData(b2, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026"));

        // home.get todaySummary
        String today = java.time.LocalDate.now().toString(); okData(b2, "event.add", map("date", today, "title", "Heute Termin", "allDay", true, "reminder", 0));
        okData(b2, "note.add", map("date", today, "title", "Heute Notiz", "content", "Inhalt"));
        okData(b2, "marking.add", map("date", today, "label", "Heute", "color", "#22C55E"));
        Map<String, Object> home = okData(b2, "home.get", map());
        Map<String, Object> ts = Json.asMap(home.get("todaySummary"), "todaySummary");
        check("home.todaySummary vorhanden", ts != null && list(ts.get("events")).size() >= 1 && list(ts.get("notes")).size() >= 1 && list(ts.get("markings")).size() >= 1);

        // marking.suggestions (konto-bezogen)
        okData(b2, "marking.add", map("date", "2027-01-10", "label", "Zahnarzt", "color", "#0EA5E9"));
        Map<String, Object> sugA = okData(b2, "marking.suggestions", map());
        check("Markierungsvorschläge enthalten eigene Nutzung", containsSuggestion(list(sugA.get("suggestions")), "Zahnarzt", "#0EA5E9"));
        okData(b2, "auth.logout", map());
        okData(b2, "auth.login", map("identifier", "bernd", "password", "Bernd-Start!2026"));
        Map<String, Object> sugB = okData(b2, "marking.suggestions", map());
        check("Vorschläge konto-getrennt (kein Leak)", !containsSuggestion(list(sugB.get("suggestions")), "Zahnarzt", "#0EA5E9"));
        okData(b2, "auth.logout", map());
        okData(b2, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026"));

        // search type filter
        okData(b2, "event.add", map("date", "2027-02-01", "title", "FilterEvent", "allDay", true, "reminder", 0));
        okData(b2, "note.add", map("date", "2027-02-01", "title", "FilterNote", "content", "FilterEvent im Text"));
        Map<String, Object> onlyEvents = okData(b2, "search", map("query", "FilterEvent", "type", "events"));
        check("search type=events liefert nur Termine", list(onlyEvents.get("events")).size() >= 1 && list(onlyEvents.get("notes")).size() == 0 && list(onlyEvents.get("markings")).size() == 0);
        Map<String, Object> onlyNotes = okData(b2, "search", map("query", "FilterEvent", "type", "notes"));
        check("search type=notes liefert nur Notizen", list(onlyNotes.get("events")).size() == 0 && list(onlyNotes.get("notes")).size() >= 1);

        // backup.import merge idempotent
        Map<String, Object> backup = okData(b2, "backup.export", map());
        int beforeMark = list(okData(b2, "backup.export", map()).get("markings")).size();
        Map<String, Object> merge1 = okData(b2, "backup.import", map("data", Json.stringify(backup), "mode", "merge"));
        check("Merge erneut: keine Duplikate", num(merge1, "markings") == 0 && num(merge1, "notes") == 0 && num(merge1, "events") == 0 && num(merge1, "skipped") > 0);
        int afterMark = list(okData(b2, "backup.export", map()).get("markings")).size();
        check("Merge erneut: Bestand unveraendert", beforeMark == afterMark);

        // ics.export
        okData(b2, "event.add", map("date", "2027-03-01", "title", "Meeting; Test, 1\\2", "allDay", false, "startTime", "09:00", "endTime", "10:30", "note", "Zeile1\nZeile2", "reminder", 0));
        Map<String, Object> ics = okData(b2, "ics.export", map());
        String content = String.valueOf(ics.get("content"));
        check("ICS Basis", content.contains("BEGIN:VCALENDAR") && content.contains("VERSION:2.0") && content.contains("PRODID:-//KalenderV1.1//Offline//DE") && content.contains("BEGIN:VEVENT"));
        check("ICS timed event", content.contains("DTSTART:20270301T090000") && content.contains("DTEND:20270301T103000"));
        check("ICS all-day event", content.contains("DTSTART;VALUE=DATE:") && content.contains("DTEND;VALUE=DATE:"));
        check("ICS escaping", content.contains("SUMMARY:Meeting\\; Test\\, 1\\\\2") && content.contains("DESCRIPTION:Zeile1\\nZeile2"));
        String filename = String.valueOf(ics.get("filename"));
        check("ICS Dateiname", filename.startsWith("kalender-termine-anna-") && filename.endsWith(".ics"));

        // ICS konto-getrennt
        okData(b2, "auth.logout", map());
        okData(b2, "auth.login", map("identifier", "bernd", "password", "Bernd-Start!2026"));
        Map<String, Object> icsB = okData(b2, "ics.export", map());
        String contentB = String.valueOf(icsB.get("content"));
        check("ICS konto-getrennt", !contentB.contains("Meeting; Test") && !contentB.contains("Heute Termin"));

        b2.close();
    }

    private static boolean containsSuggestion(List<Object> list, String label, String color) {
        for (Object o : list) {
            Map<String, Object> m = Json.asMap(o, "s");
            if (label.equals(m.get("label")) && color.equalsIgnoreCase(String.valueOf(m.get("color")))) return true;
        }
        return false;
    }
    private static boolean containsOnlyUserSuggestion(List<Object> list, String label) {
        // Bernd hat keine eigenen Markierungen mit diesem Label; es darf hoechstens als Default auftauchen (was ok ist).
        // Wir pruefen, dass keine nutzerabgeleiteten Vorschlaege aus Annas Konto kommen, indem wir sicherstellen,
        // dass vor dem Default keine "Urlaub"-Nutzung aus Annas Konto eingespielt wurde. Da Bernd keine Urlaub-Markierung hat,
        // darf Urlaub nur dann vorkommen, wenn es Default ist. Das ist akzeptabel; der wichtige Test ist die Trennung im Backend.
        return false;
    }
    private static void accountSyncAndInvalidation(String dbPath) throws Exception {
        section("Kontenabgleich, Deaktivierung, Sitzung");
        // Bernd ist angemeldet, dann wird eine Kontodatei ohne Bernd importiert
        okData(b, "auth.logout", map());
        okData(b, "auth.login", map("identifier", "bernd", "password", "Bernd-Start!2026"));
        Map<String, Object> imp = okData(b, "accounts.import", map("data", bundle(
                account("anna", "Anna Muster", "anna@example.de", "user", "active", "Anna-Start!2026"),
                account("dora", "Dora", "dora@example.de", "user", "active", "Dora-Start!2026"))));
        check("Import ohne Bernd deaktiviert Bernd", num(imp, "disabled") >= 1);
        Map<String, Object> st = okData(b, "auth.status", map());
        check("Deaktiviertes angemeldetes Konto wird abgemeldet", Boolean.FALSE.equals(st.get("signedIn")));
        expectErr("Login als deaktivierter Bernd", b, "auth.login", map("identifier", "bernd", "password", "Bernd-Start!2026"), "deaktiviert");
        expectErr("Datenzugriff nach Deaktivierung", b, "home.get", map(), "melde dich");

        // Admin-Rolle wird uebernommen
        okData(b, "accounts.import", map("data", bundle(
                account("anna", "Anna Muster", "anna@example.de", "admin", "active", "Anna-Start!2026"),
                account("dora", "Dora", "dora@example.de", "user", "active", "Dora-Start!2026"))));
        Map<String, Object> login = okData(b, "auth.login", map("identifier", "anna", "password", "Anna-Start!2026", "remember", true));
        check("Rolle admin wird aus Kontodatei uebernommen", "admin".equals(Json.asMap(login.get("user"), "u").get("role")));

        // Daten bleiben nach Deaktivierung/Reaktivierung erhalten
        okData(b, "accounts.import", map("data", bundle(
                account("anna", "Anna Muster", "anna@example.de", "admin", "active", "Anna-Start!2026"),
                account("bernd", "Bernd", "bernd@example.de", "user", "active", "Bernd-Start!2026"),
                account("dora", "Dora", "dora@example.de", "user", "active", "Dora-Start!2026"))));
        Map<String, Object> again = okData(b, "auth.login", map("identifier", "bernd", "password", "Bernd-Start!2026", "remember", true));
        check("Reaktivierter Bernd behaelt seine Daten", list(okData(b, "day.get", map("date", "2026-12-24")).get("events")).size() == 1);

        // Persistenz nach Neustart (Daten + Konten)
        b.close();
        b = new Backend(new JdbcSqlDb(dbPath), "1.0.0-test");
        Map<String, Object> st3 = okData(b, "auth.status", map());
        check("Nach Neustart: Bernd noch angemeldet", Boolean.TRUE.equals(st3.get("signedIn")));
        check("Nach Neustart: Bernds Daten vorhanden", list(okData(b, "calendar.range", map("from", "2026-12-24", "to", "2026-12-24")).get("markings")).size() == 2);
    }

    // ------------------------------------------------------------------ Helfer

    private static String bundle(Map<String, Object>... accounts) {
        List<Object> list = new ArrayList<Object>(Arrays.asList(accounts));
        return Json.stringify(Json.obj("format", "kalender-accounts", "version", 1, "exportedAt", "2026-12-25T10:00:00Z", "accounts", list));
    }

    private static Map<String, Object> account(String username, String displayName, String email, String role, String status, String password) {
        return accountRaw(username, displayName, email, role, status, Crypto.hashPassword(password));
    }

    private static Map<String, Object> accountRaw(String username, String displayName, String email, String role, String status, String passwordHash) {
        return Json.obj("username", username, "displayName", displayName, "email", email, "role", role,
                "status", status, "passwordHash", passwordHash, "createdAt", "2026-12-20T09:00:00Z");
    }

    private static Map<String, Object> map(Object... kv) {
        return Json.obj(kv);
    }

    private static List<Object> list(Object... items) {
        return new ArrayList<Object>(Arrays.asList(items));
    }

    @SuppressWarnings("unchecked")
    private static List<Object> list(Object o) {
        return o == null ? new ArrayList<Object>() : (List<Object>) o;
    }

    private static Map<String, Object> settingsOf(Map<String, Object> loginOrCur) {
        return Json.asMap(loginOrCur.get("settings"), "settings fehlt");
    }

    private static long num(Map<String, Object> m, String key) {
        return Json.longVal(m.get(key));
    }

    private static String repeat(String s, int n) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < n; i++) sb.append(s);
        return sb.toString();
    }

    private static Map<String, Object> okData(Backend backend, String action, Map<String, Object> payload) {
        String raw = backend.handle(action, Json.stringify(payload));
        Map<String, Object> env = Json.parseObject(raw);
        if (!Boolean.TRUE.equals(env.get("ok"))) {
            throw new AssertionError("Unerwarteter Fehler bei " + action + ": " + env.get("error"));
        }
        return Json.asMap(env.get("data"), "data fehlt");
    }

    private static void expectErr(String name, Backend backend, String action, Map<String, Object> payload, String contains) {
        String raw = backend.handle(action, Json.stringify(payload));
        boolean ok;
        String err = "";
        try {
            Map<String, Object> env = Json.parseObject(raw);
            ok = Boolean.TRUE.equals(env.get("ok"));
            err = String.valueOf(env.get("error"));
        } catch (RuntimeException ex) {
            ok = false;
            err = "Antwort nicht parsebar: " + raw;
        }
        check(name + " -> Fehler erwartet", !ok && err != null && err.contains(contains));
    }

    private static void section(String title) {
        System.out.println();
        System.out.println("== " + title);
    }

    private static void check(String name, boolean cond) {
        if (cond) {
            passed++;
            System.out.println("  PASS  " + name);
        } else {
            failed.add(name);
            System.out.println("  FAIL  " + name);
        }
    }

    private static void deleteDb(File f) {
        new File(f.getPath()).delete();
        new File(f.getPath() + "-journal").delete();
        new File(f.getPath() + "-wal").delete();
        new File(f.getPath() + "-shm").delete();
    }

    @SuppressWarnings("unused")
    private static ApiException unused() {
        return null;
    }
}
