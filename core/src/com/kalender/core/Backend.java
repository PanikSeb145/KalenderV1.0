package com.kalender.core;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Fachlogik und Datenhaltung von KalenderV1.0.
 *
 * Diese Klasse ist reines Java (keine Android-Abhaengigkeiten) und wird sowohl
 * in der Android-App (ueber NativeBridge) als auch im lokalen Testserver /
 * in den JVM-Tests verwendet. Alle Aktionen laufen innerhalb einer
 * Datenbanktransaktion und liefern eine JSON-Antwort:
 *
 *   {"ok":true,"data":...}  oder  {"ok":false,"error":"deutsche Meldung"}
 *
 * Datentrennung: Jede Abfrage filtert ueber user_id = aktuell angemeldeter
 * Benutzer. Der Benutzerkontext kommt ausschliesslich aus der Sitzung im
 * Backend (nie aus dem JS-Payload), damit die Oberflaeche keine fremden Daten
 * adressieren kann.
 */
public final class Backend {

    public static final int DATA_MODEL_VERSION = 1;
    public static final String FORMAT_ACCOUNTS = "kalender-accounts";
    public static final String FORMAT_BACKUP = "kalender-backup";
    private static final int MAX_BUNDLE_BYTES = 2 * 1024 * 1024;
    private static final int MAX_IMPORT_ITEMS = 5000;
    private static final long MAX_REMINDER_ROWS = 300;

    private static final Pattern DATE_RE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final Pattern TIME_RE = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");
    private static final Pattern COLOR_RE = Pattern.compile("#[0-9A-Fa-f]{6}");
    private static final Pattern USERNAME_RE = Pattern.compile("[A-Za-z0-9._-]{3,24}");
    private static final Set<String> THEMES = setOf("system", "light", "dark");
    private static final Set<String> VIEWS = setOf("month", "week", "day");
    private static final Set<String> ROLES = setOf("user", "admin");
    private static final Set<String> STATUSES = setOf("active", "disabled");
    private static final Set<Integer> EVENT_REMINDERS = new HashSet<Integer>(Arrays.asList(-1, 0, 10, 15, 30, 60));
    private static final Set<Integer> SETTINGS_REMINDERS = new HashSet<Integer>(Arrays.asList(0, 10, 15, 30, 60));

    private final SqlDb db;
    private final String appVersion;
    private long currentUserId = 0;

    public Backend(SqlDb db, String appVersion) {
        this.db = db;
        this.appVersion = appVersion == null ? "1.1.0" : appVersion;
        initSchema();
        restoreSession();
    }

    public String version() {
        return appVersion;
    }

    // ------------------------------------------------------------ Schema

    private void initSchema() {
        db.exec("CREATE TABLE IF NOT EXISTS meta ("
                + "key TEXT PRIMARY KEY, value TEXT NOT NULL)");
        db.exec("CREATE TABLE IF NOT EXISTS users ("
                + "id INTEGER PRIMARY KEY AUTOINCREMENT, "
                + "username TEXT NOT NULL UNIQUE COLLATE NOCASE, "
                + "display_name TEXT NOT NULL, "
                + "email TEXT NOT NULL DEFAULT '', "
                + "role TEXT NOT NULL DEFAULT 'user', "
                + "status TEXT NOT NULL DEFAULT 'active', "
                + "password_hash TEXT NOT NULL, "
                + "created_at TEXT NOT NULL, "
                + "updated_at TEXT NOT NULL, "
                + "last_login_at TEXT)");
        db.exec("CREATE TABLE IF NOT EXISTS markings ("
                + "id INTEGER PRIMARY KEY AUTOINCREMENT, "
                + "user_id INTEGER NOT NULL, "
                + "date TEXT NOT NULL, "
                + "label TEXT NOT NULL, "
                + "color TEXT NOT NULL, "
                + "created_at TEXT NOT NULL, "
                + "updated_at TEXT NOT NULL)");
        db.exec("CREATE INDEX IF NOT EXISTS idx_markings_user_date ON markings(user_id, date)");
        db.exec("CREATE TABLE IF NOT EXISTS notes ("
                + "id INTEGER PRIMARY KEY AUTOINCREMENT, "
                + "user_id INTEGER NOT NULL, "
                + "date TEXT NOT NULL, "
                + "title TEXT NOT NULL DEFAULT '', "
                + "content TEXT NOT NULL, "
                + "created_at TEXT NOT NULL, "
                + "updated_at TEXT NOT NULL)");
        db.exec("CREATE INDEX IF NOT EXISTS idx_notes_user_date ON notes(user_id, date)");
        db.exec("CREATE TABLE IF NOT EXISTS events ("
                + "id INTEGER PRIMARY KEY AUTOINCREMENT, "
                + "user_id INTEGER NOT NULL, "
                + "date TEXT NOT NULL, "
                + "title TEXT NOT NULL, "
                + "all_day INTEGER NOT NULL DEFAULT 0, "
                + "start_time TEXT NOT NULL DEFAULT '', "
                + "end_time TEXT NOT NULL DEFAULT '', "
                + "color TEXT NOT NULL DEFAULT '', "
                + "note TEXT NOT NULL DEFAULT '', "
                + "reminder INTEGER NOT NULL DEFAULT 15, "
                + "created_at TEXT NOT NULL, "
                + "updated_at TEXT NOT NULL)");
        db.exec("CREATE INDEX IF NOT EXISTS idx_events_user_date ON events(user_id, date)");
        db.exec("CREATE TABLE IF NOT EXISTS settings ("
                + "user_id INTEGER PRIMARY KEY, "
                + "theme TEXT NOT NULL DEFAULT 'system', "
                + "accent TEXT NOT NULL DEFAULT '#4F6BED', "
                + "font_scale REAL NOT NULL DEFAULT 1.0, "
                + "week_start INTEGER NOT NULL DEFAULT 1, "
                + "default_view TEXT NOT NULL DEFAULT 'month', "
                + "notifications INTEGER NOT NULL DEFAULT 1, "
                + "reminder_minutes INTEGER NOT NULL DEFAULT 15)");
        setMetaIfAbsent("schema_version", String.valueOf(DATA_MODEL_VERSION));
    }

    private void restoreSession() {
        String v = getMeta("session_user_id");
        if (v == null) {
            return;
        }
        try {
            long uid = Long.parseLong(v);
            Map<String, Object> row = queryOne("SELECT id, status FROM users WHERE id = ?", uid);
            if (row != null && "active".equals(row.get("status"))) {
                currentUserId = uid;
            } else {
                delMeta("session_user_id");
                delMeta("session_remember");
            }
        } catch (NumberFormatException ex) {
            delMeta("session_user_id");
            delMeta("session_remember");
        }
    }

    // ------------------------------------------------------------ RPC-Einstieg

    /** Zentrale RPC-Methode. payloadJson darf null/leer sein. */
    public synchronized String handle(String action, String payloadJson) {
        boolean started = false;
        try {
            Map<String, Object> payload = new LinkedHashMap<String, Object>();
            if (payloadJson != null && payloadJson.trim().length() > 0) {
                Object parsed = Json.parse(payloadJson);
                if (!(parsed instanceof Map)) {
                    throw new ApiException("Ungueltige Anfrage.");
                }
                payload = Json.asMap(parsed, "Ungueltige Anfrage.");
            }
            if (action == null || action.trim().isEmpty()) {
                throw new ApiException("Unbekannte Aktion.");
            }
            db.begin();
            started = true;
            Object data = dispatch(action.trim(), payload);
            db.commit();
            started = false;
            return Json.stringify(Json.obj("ok", Boolean.TRUE, "data", data == null ? new LinkedHashMap<String, Object>() : data));
        } catch (ApiException ex) {
            rollbackQuietly(started);
            return error(ex.getMessage());
        } catch (Json.ParseException ex) {
            rollbackQuietly(started);
            return error("Ungueltige Anfrage.");
        } catch (Throwable ex) {
            rollbackQuietly(started);
            log("Interner Fehler bei Aktion '" + action + "': " + ex);
            return error("Interner Fehler. Bitte versuche es erneut.");
        }
    }

    private void rollbackQuietly(boolean started) {
        if (started) {
            try {
                db.rollback();
            } catch (Throwable ex) {
                log("Rollback fehlgeschlagen: " + ex);
            }
        }
    }

    private static String error(String msg) {
        return Json.stringify(Json.obj("ok", Boolean.FALSE, "error", msg));
    }

    private Object dispatch(String action, Map<String, Object> p) {
        if ("auth.status".equals(action)) return authStatus();
        if ("auth.login".equals(action)) return authLogin(p);
        if ("auth.logout".equals(action)) return authLogout();
        if ("auth.current".equals(action)) return authCurrent();
        if ("accounts.import".equals(action)) return accountsImport(p);
        if ("home.get".equals(action)) return homeGet();
        if ("calendar.range".equals(action)) return calendarRange(p);
        if ("day.get".equals(action)) return dayGet(p);
        if ("marking.add".equals(action)) return markingAdd(p);
        if ("marking.addMany".equals(action)) return markingAddMany(p);
        if ("marking.update".equals(action)) return markingUpdate(p);
        if ("marking.delete".equals(action)) return markingDelete(p);
        if ("marking.suggestions".equals(action)) return markingSuggestions();
        if ("note.add".equals(action)) return noteAdd(p);
        if ("note.update".equals(action)) return noteUpdate(p);
        if ("note.delete".equals(action)) return noteDelete(p);
        if ("event.add".equals(action)) return eventAdd(p);
        if ("event.update".equals(action)) return eventUpdate(p);
        if ("event.delete".equals(action)) return eventDelete(p);
        if ("settings.save".equals(action)) return settingsSave(p);
        if ("reminders.upcoming".equals(action)) return remindersUpcoming();
        if ("search".equals(action)) return search(p);
        if ("backup.export".equals(action)) return backupExport();
        if ("backup.import".equals(action)) return backupImport(p);
        if ("ics.export".equals(action)) return icsExport();
        if ("app.info".equals(action)) return appInfo();
        throw new ApiException("Unbekannte Aktion.");
    }

    public void close() {
        try {
            db.close();
        } catch (Throwable ex) {
            log("DB schliessen fehlgeschlagen: " + ex);
        }
    }

    // ------------------------------------------------------------ Auth & Konten

    private Object authStatus() {
        int total = count("SELECT COUNT(*) AS c FROM users");
        int active = count("SELECT COUNT(*) AS c FROM users WHERE status = 'active'");
        Map<String, Object> res = new LinkedHashMap<String, Object>();
        res.put("hasAccounts", total > 0);
        res.put("totalAccounts", total);
        res.put("activeAccounts", active);
        res.put("version", appVersion);
        Map<String, Object> user = signedInUser();
        res.put("signedIn", user != null);
        if (user != null) {
            res.put("user", userJson(user));
            res.put("settings", settingsJson(currentUserId));
        }
        return res;
    }

    private Map<String, Object> signedInUser() {
        if (currentUserId <= 0) {
            return null;
        }
        Map<String, Object> row = queryOne("SELECT * FROM users WHERE id = ?", currentUserId);
        if (row == null || !"active".equals(row.get("status"))) {
            clearSessionInternal();
            return null;
        }
        return row;
    }

    private Object authLogin(Map<String, Object> p) {
        String identifier = trim(text(p, "identifier"));
        String password = text(p, "password");
        if (identifier.isEmpty() || password == null || password.isEmpty()) {
            throw new ApiException("Bitte gib Benutzername und Passwort ein.");
        }
        boolean remember = Json.bool(p, "remember", true);
        Map<String, Object> row = queryOne("SELECT * FROM users WHERE username = ? COLLATE NOCASE", identifier);
        if (row == null && identifier.indexOf('@') > 0) {
            row = queryOne("SELECT * FROM users WHERE email <> '' AND email = ? COLLATE NOCASE", identifier);
        }
        if (row == null) {
            // gleiche Meldung wie bei falschem Passwort (keine Konto-Enumeration)
            Crypto.verifyPassword(password, "pbkdf2-sha256$210000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
            throw new ApiException("Benutzername oder Passwort ist falsch.");
        }
        if (!Crypto.verifyPassword(password, String.valueOf(row.get("password_hash")))) {
            throw new ApiException("Benutzername oder Passwort ist falsch.");
        }
        if (!"active".equals(row.get("status"))) {
            throw new ApiException("Dieses Konto ist deaktiviert. Bitte wende dich an den Administrator.");
        }
        long uid = Json.longVal(row.get("id"));
        currentUserId = uid;
        String now = nowIso();
        db.update("UPDATE users SET last_login_at = ? WHERE id = ?", now, uid);
        ensureSettings(uid);
        if (remember) {
            setMeta("session_user_id", String.valueOf(uid));
            setMeta("session_remember", "1");
        } else {
            delMeta("session_user_id");
            delMeta("session_remember");
        }
        Map<String, Object> fresh = queryOne("SELECT * FROM users WHERE id = ?", uid);
        return Json.obj("user", userJson(fresh), "settings", settingsJson(uid));
    }

    private Object authLogout() {
        clearSessionInternal();
        return new LinkedHashMap<String, Object>();
    }

    private void clearSessionInternal() {
        currentUserId = 0;
        delMeta("session_user_id");
        delMeta("session_remember");
    }

    private Object authCurrent() {
        Map<String, Object> user = requireUser();
        return Json.obj("user", userJson(user), "settings", settingsJson(currentUserId));
    }

    private Object accountsImport(Map<String, Object> p) {
        Object raw = p.get("data");
        Object parsed;
        if (raw instanceof String) {
            String s = (String) raw;
            if (s.length() > MAX_BUNDLE_BYTES) {
                throw new ApiException("Die Kontodatei ist zu gross (max. 2 MB).");
            }
            try {
                parsed = Json.parse(stripBom(s));
            } catch (Json.ParseException ex) {
                throw new ApiException("Die Kontodatei ist keine gueltige JSON-Datei.");
            }
        } else if (raw instanceof Map) {
            parsed = raw;
        } else {
            throw new ApiException("Bitte waehle eine Kontodatei aus.");
        }
        Map<String, Object> bundle = Json.asMap(parsed, "Die Kontodatei ist ungueltig.");
        if (!FORMAT_ACCOUNTS.equals(bundle.get("format"))) {
            throw new ApiException("Das ist keine gueltige Kalender-Kontodatei.");
        }
        if (jsonInt(bundle.get("version"), -1) != 1) {
            throw new ApiException("Nicht unterstuetzte Version der Kontodatei.");
        }
        List<Object> accounts = Json.asList(bundle.get("accounts"), "Die Kontodatei enthaelt keine Konten.");
        if (accounts.isEmpty()) {
            throw new ApiException("Die Kontodatei enthaelt keine Konten.");
        }
        if (accounts.size() > 500) {
            throw new ApiException("Die Kontodatei enthaelt zu viele Konten (max. 500).");
        }
        String now = nowIso();
        Set<String> seen = new HashSet<String>();
        List<AccountInput> inputs = new ArrayList<AccountInput>();
        for (int idx = 0; idx < accounts.size(); idx++) {
            Object o = accounts.get(idx);
            if (!(o instanceof Map)) {
                throw new ApiException("Ungueltiger Kontoeintrag Nr. " + (idx + 1) + ".");
            }
            Map<String, Object> a = Json.asMap(o, "Ungueltiger Kontoeintrag.");
            String username = trim(text(a, "username"));
            if (!USERNAME_RE.matcher(username).matches()) {
                throw new ApiException("Ungueltiger Benutzername in Eintrag Nr. " + (idx + 1) + " (3-24 Zeichen: Buchstaben, Zahlen, . _ -).");
            }
            String key = username.toLowerCase(Locale.ROOT);
            if (!seen.add(key)) {
                throw new ApiException("Doppelter Benutzername in der Kontodatei: " + username);
            }
            String displayName = trim(text(a, "displayName"));
            if (displayName.isEmpty()) {
                displayName = username;
            }
            if (displayName.length() > 60) {
                throw new ApiException("Anzeigename zu lang bei Konto '" + username + "' (max. 60 Zeichen).");
            }
            String email = trim(text(a, "email"));
            if (email.length() > 120 || (!email.isEmpty() && (!email.contains("@") || email.matches(".*\\s.*")))) {
                throw new ApiException("Ungueltige E-Mail-Adresse bei Konto '" + username + "'.");
            }
            String role = trim(text(a, "role"));
            if (role.isEmpty()) role = "user";
            if (!ROLES.contains(role)) {
                throw new ApiException("Ungueltige Rolle bei Konto '" + username + "'.");
            }
            String status = trim(text(a, "status"));
            if (status.isEmpty()) status = "active";
            if (!STATUSES.contains(status)) {
                throw new ApiException("Ungueltiger Status bei Konto '" + username + "'.");
            }
            String hash = trim(text(a, "passwordHash"));
            if (!Crypto.isSupportedHash(hash)) {
                throw new ApiException("Ungueltiger Passwort-Hash bei Konto '" + username + "'.");
            }
            String createdAt = normalizeIso(text(a, "createdAt"), now);
            inputs.add(new AccountInput(username, displayName, email, role, status, hash, createdAt));
        }

        int added = 0;
        int updated = 0;
        for (AccountInput in : inputs) {
            Map<String, Object> existing = queryOne("SELECT id FROM users WHERE username = ? COLLATE NOCASE", in.username);
            if (existing != null) {
                db.update("UPDATE users SET display_name = ?, email = ?, role = ?, status = ?, password_hash = ?, updated_at = ? WHERE id = ?",
                        in.displayName, in.email, in.role, in.status, in.passwordHash, now, existing.get("id"));
                updated++;
            } else {
                db.update("INSERT INTO users(username, display_name, email, role, status, password_hash, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?)",
                        in.username, in.displayName, in.email, in.role, in.status, in.passwordHash, in.createdAt, now);
                added++;
            }
        }
        int disabled = 0;
        List<Map<String, Object>> local = db.query("SELECT id, username, status FROM users");
        for (Map<String, Object> row : local) {
            String uname = String.valueOf(row.get("username")).toLowerCase(Locale.ROOT);
            if (!seen.contains(uname) && !"disabled".equals(row.get("status"))) {
                db.update("UPDATE users SET status = 'disabled', updated_at = ? WHERE id = ?", now, row.get("id"));
                disabled++;
            }
        }
        // Falls das aktuell angemeldete Konto nicht mehr aktiv ist, Sitzung beenden.
        if (currentUserId > 0) {
            Map<String, Object> me = queryOne("SELECT status FROM users WHERE id = ?", currentUserId);
            if (me == null || !"active".equals(me.get("status"))) {
                clearSessionInternal();
            }
        }
        return Json.obj("added", added, "updated", updated, "disabled", disabled,
                "total", inputs.size(), "activeInFile", countActive(inputs));
    }

    private static int countActive(List<AccountInput> inputs) {
        int n = 0;
        for (AccountInput in : inputs) {
            if ("active".equals(in.status)) n++;
        }
        return n;
    }

    private static final class AccountInput {
        final String username, displayName, email, role, status, passwordHash, createdAt;

        AccountInput(String username, String displayName, String email, String role, String status, String passwordHash, String createdAt) {
            this.username = username;
            this.displayName = displayName;
            this.email = email;
            this.role = role;
            this.status = status;
            this.passwordHash = passwordHash;
            this.createdAt = createdAt;
        }
    }

    private Map<String, Object> requireUser() {
        if (currentUserId <= 0) {
            throw new ApiException("Bitte melde dich zuerst an.");
        }
        Map<String, Object> row = queryOne("SELECT * FROM users WHERE id = ?", currentUserId);
        if (row == null || !"active".equals(row.get("status"))) {
            clearSessionInternal();
            throw new ApiException("Dieses Konto ist nicht mehr aktiv. Bitte melde dich erneut an.");
        }
        return row;
    }

    // ------------------------------------------------------------ Startseite / Kalender

    private Object homeGet() {
        requireUser();
        LocalDate today = LocalDate.now();
        YearMonth next = YearMonth.from(today).plusMonths(1);
        String from = next.atDay(1).toString();
        String to = next.atEndOfMonth().toString();
        List<Map<String, Object>> markings = queryMarkings(from, to);
        List<Map<String, Object>> events = queryEvents(from, to);
        List<Map<String, Object>> notes = queryNoteSummaries(from, to);
        Set<String> markedDays = new HashSet<String>();
        for (Map<String, Object> m : markings) {
            markedDays.add(String.valueOf(m.get("date")));
        }
        List<Map<String, Object>> upcoming = db.query(
                "SELECT * FROM events WHERE user_id = ? AND date >= ? ORDER BY date ASC, all_day DESC, start_time ASC, id ASC LIMIT 8",
                currentUserId, today.toString());
        List<Map<String, Object>> upcomingJson = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> row : upcoming) {
            upcomingJson.add(eventJson(row));
        }
        Map<String, Object> nextMonth = new LinkedHashMap<String, Object>();
        nextMonth.put("year", next.getYear());
        nextMonth.put("month", next.getMonthValue());
        nextMonth.put("markings", markings);
        nextMonth.put("events", events);
        nextMonth.put("notes", notes);
        Map<String, Object> stats = Json.obj(
                "events", events.size(),
                "notes", notes.size(),
                "markings", markings.size(),
                "markedDays", markedDays.size());

        String todayStr = today.toString();
        Map<String, Object> todaySummary = Json.obj(
                "date", todayStr,
                "events", queryEvents(todayStr, todayStr),
                "notes", queryNoteSummaries(todayStr, todayStr),
                "markings", queryMarkings(todayStr, todayStr));

        return Json.obj("today", todayStr, "nextMonth", nextMonth, "upcoming", upcomingJson, "stats", stats, "todaySummary", todaySummary);
    }

    private Object calendarRange(Map<String, Object> p) {
        requireUser();
        LocalDate from = requireDate(text(p, "from"), "Ungueltiges Startdatum.");
        LocalDate to = requireDate(text(p, "to"), "Ungueltiges Enddatum.");
        if (to.isBefore(from)) {
            throw new ApiException("Das Enddatum liegt vor dem Startdatum.");
        }
        if (ChronoUnit.DAYS.between(from, to) > 100) {
            throw new ApiException("Der Zeitraum ist zu gross (max. 100 Tage).");
        }
        String f = from.toString();
        String t = to.toString();
        return Json.obj("from", f, "to", t,
                "markings", queryMarkings(f, t),
                "events", queryEvents(f, t),
                "notes", queryNoteSummaries(f, t));
    }

    private Object dayGet(Map<String, Object> p) {
        requireUser();
        String date = requireDate(text(p, "date"), "Ungueltiges Datum.").toString();
        List<Map<String, Object>> events = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> row : db.query(
                "SELECT * FROM events WHERE user_id = ? AND date = ? ORDER BY all_day DESC, start_time ASC, id ASC",
                currentUserId, date)) {
            events.add(eventJson(row));
        }
        List<Map<String, Object>> notes = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> row : db.query(
                "SELECT * FROM notes WHERE user_id = ? AND date = ? ORDER BY updated_at DESC, id DESC",
                currentUserId, date)) {
            notes.add(noteJson(row));
        }
        List<Map<String, Object>> markings = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> row : db.query(
                "SELECT * FROM markings WHERE user_id = ? AND date = ? ORDER BY created_at ASC, id ASC",
                currentUserId, date)) {
            markings.add(markingJson(row));
        }
        return Json.obj("date", date, "markings", markings, "notes", notes, "events", events);
    }

    private Object remindersUpcoming() {
        Map<String, Object> user = requireUser();
        Map<String, Object> settings = settingsJson(Json.longVal(user.get("id")));
        boolean enabled = Json.longVal(settings.get("notifications")) != 0;
        LocalDate today = LocalDate.now();
        List<Map<String, Object>> result = new ArrayList<Map<String, Object>>();
        if (enabled) {
            String from = today.minusDays(1).toString();
            String to = today.plusDays(45).toString();
            int n = 0;
            List<Map<String, Object>> rows = db.query(
                    "SELECT * FROM events WHERE user_id = ? AND reminder >= 0 AND date >= ? AND date <= ? ORDER BY date ASC, all_day DESC, start_time ASC, id ASC",
                    currentUserId, from, to);
            for (Map<String, Object> row : rows) {
                result.add(eventJson(row));
                if (++n >= MAX_REMINDER_ROWS) break;
            }
        }
        return Json.obj("enabled", enabled, "events", result);
    }

    private List<Map<String, Object>> queryMarkings(String from, String to) {
        List<Map<String, Object>> out = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> row : db.query(
                "SELECT * FROM markings WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date ASC, created_at ASC, id ASC",
                currentUserId, from, to)) {
            out.add(markingJson(row));
        }
        return out;
    }

    private List<Map<String, Object>> queryEvents(String from, String to) {
        List<Map<String, Object>> out = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> row : db.query(
                "SELECT * FROM events WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date ASC, all_day DESC, start_time ASC, id ASC",
                currentUserId, from, to)) {
            out.add(eventJson(row));
        }
        return out;
    }

    private List<Map<String, Object>> queryNoteSummaries(String from, String to) {
        List<Map<String, Object>> out = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> row : db.query(
                "SELECT id, date, title, updated_at FROM notes WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date ASC, updated_at DESC, id DESC",
                currentUserId, from, to)) {
            out.add(Json.obj("id", row.get("id"), "date", row.get("date"), "title", nvl(row.get("title")), "updatedAt", row.get("updated_at")));
        }
        return out;
    }

    // ------------------------------------------------------------ Markierungen

    private Object markingSuggestions() {
        requireUser();
        List<Map<String, Object>> out = new ArrayList<Map<String, Object>>();
        Set<String> seen = new HashSet<String>();

        // Zuletzt verwendete eigene Markierungen (nach letzter Aktualisierung), strikt pro Konto.
        List<Map<String, Object>> recent = db.query(
                "SELECT label, color, MAX(updated_at) AS last_used, COUNT(*) AS cnt "
                        + "FROM markings WHERE user_id = ? "
                        + "GROUP BY label, color "
                        + "ORDER BY last_used DESC, cnt DESC, id DESC LIMIT 12",
                currentUserId);
        for (Map<String, Object> row : recent) {
            String label = trim(nvl(row.get("label")));
            String color = normalizeColorOrEmpty(nvl(row.get("color")));
            if (label.isEmpty() || color.isEmpty()) continue;
            String key = fold(label) + "|" + color;
            if (!seen.add(key)) continue;
            out.add(Json.obj("label", label, "color", color));
            if (out.size() >= 6) break;
        }

        // Sinnvolle deutsche Standardvorlagen als Ergaenzung.
        String[][] defaults = new String[][]{
                {"Urlaub", "#22C55E"},
                {"Geburtstag", "#EC4899"},
                {"Feiertag", "#14B8A6"},
                {"Homeoffice", "#0EA5E9"},
                {"Wichtig", "#EF4444"},
                {"Arzttermin", "#F97316"},
                {"Familie", "#A855F7"},
                {"Pruefung", "#EAB308"}
        };
        for (int i = 0; i < defaults.length && out.size() < 8; i++) {
            String label = defaults[i][0];
            String color = defaults[i][1];
            String key = fold(label) + "|" + color;
            if (seen.add(key)) {
                out.add(Json.obj("label", label, "color", color));
            }
        }
        return Json.obj("suggestions", out);
    }

    private Object markingAdd(Map<String, Object> p) {
        requireUser();
        String date = requireDate(text(p, "date"), "Ungueltiges Datum.").toString();
        String label = requireMarkingLabel(text(p, "label"));
        String color = requireColor(text(p, "color"), true);
        String now = nowIso();
        db.update("INSERT INTO markings(user_id, date, label, color, created_at, updated_at) VALUES(?,?,?,?,?,?)",
                currentUserId, date, label, color, now, now);
        Map<String, Object> row = queryOne("SELECT * FROM markings WHERE id = ?", lastId());
        return Json.obj("marking", markingJson(row));
    }

    private Object markingAddMany(Map<String, Object> p) {
        requireUser();
        List<Object> rawDates = Json.asList(p.get("dates"), "Bitte waehle mindestens einen Tag aus.");
        if (rawDates.isEmpty()) {
            throw new ApiException("Bitte waehle mindestens einen Tag aus.");
        }
        if (rawDates.size() > 200) {
            throw new ApiException("Zu viele Tage auf einmal (max. 200).");
        }
        String label = requireMarkingLabel(text(p, "label"));
        String color = requireColor(text(p, "color"), true);
        Set<String> dates = new HashSet<String>();
        for (Object o : rawDates) {
            dates.add(requireDate(o == null ? null : String.valueOf(o), "Ungueltiges Datum in der Auswahl.").toString());
        }
        List<String> sorted = new ArrayList<String>(dates);
        Collections.sort(sorted);
        String now = nowIso();
        for (String date : sorted) {
            db.update("INSERT INTO markings(user_id, date, label, color, created_at, updated_at) VALUES(?,?,?,?,?,?)",
                    currentUserId, date, label, color, now, now);
        }
        return Json.obj("created", sorted.size(), "label", label, "color", color, "dates", sorted);
    }

    private Object markingUpdate(Map<String, Object> p) {
        requireUser();
        long id = requireId(p);
        String label = requireMarkingLabel(text(p, "label"));
        String color = requireColor(text(p, "color"), true);
        int n = db.update("UPDATE markings SET label = ?, color = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                label, color, nowIso(), id, currentUserId);
        if (n == 0) {
            throw new ApiException("Markierung nicht gefunden.");
        }
        Map<String, Object> row = queryOne("SELECT * FROM markings WHERE id = ?", id);
        return Json.obj("marking", markingJson(row));
    }

    private Object markingDelete(Map<String, Object> p) {
        requireUser();
        long id = requireId(p);
        int n = db.update("DELETE FROM markings WHERE id = ? AND user_id = ?", id, currentUserId);
        if (n == 0) {
            throw new ApiException("Markierung nicht gefunden.");
        }
        return Json.obj("deleted", id);
    }

    private String requireMarkingLabel(String raw) {
        String label = trim(raw);
        if (label.isEmpty()) {
            throw new ApiException("Bitte gib eine Bezeichnung fuer die Markierung ein.");
        }
        if (label.length() > 40) {
            throw new ApiException("Die Bezeichnung ist zu lang (max. 40 Zeichen).");
        }
        return label;
    }

    // ------------------------------------------------------------ Notizen

    private Object noteAdd(Map<String, Object> p) {
        requireUser();
        String date = requireDate(text(p, "date"), "Ungueltiges Datum.").toString();
        String title = validateNoteTitle(text(p, "title"));
        String content = validateNoteContent(text(p, "content"));
        String now = nowIso();
        db.update("INSERT INTO notes(user_id, date, title, content, created_at, updated_at) VALUES(?,?,?,?,?,?)",
                currentUserId, date, title, content, now, now);
        Map<String, Object> row = queryOne("SELECT * FROM notes WHERE id = ?", lastId());
        return Json.obj("note", noteJson(row));
    }

    private Object noteUpdate(Map<String, Object> p) {
        requireUser();
        long id = requireId(p);
        String title = validateNoteTitle(text(p, "title"));
        String content = validateNoteContent(text(p, "content"));
        int n = db.update("UPDATE notes SET title = ?, content = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                title, content, nowIso(), id, currentUserId);
        if (n == 0) {
            throw new ApiException("Notiz nicht gefunden.");
        }
        Map<String, Object> row = queryOne("SELECT * FROM notes WHERE id = ?", id);
        return Json.obj("note", noteJson(row));
    }

    private Object noteDelete(Map<String, Object> p) {
        requireUser();
        long id = requireId(p);
        int n = db.update("DELETE FROM notes WHERE id = ? AND user_id = ?", id, currentUserId);
        if (n == 0) {
            throw new ApiException("Notiz nicht gefunden.");
        }
        return Json.obj("deleted", id);
    }

    private String validateNoteTitle(String raw) {
        String title = trim(raw);
        if (title.length() > 120) {
            throw new ApiException("Der Notiztitel ist zu lang (max. 120 Zeichen).");
        }
        return title;
    }

    private String validateNoteContent(String raw) {
        String content = raw == null ? "" : raw.trim();
        if (content.isEmpty()) {
            throw new ApiException("Bitte gib einen Inhalt fuer die Notiz ein.");
        }
        if (content.length() > 5000) {
            throw new ApiException("Die Notiz ist zu lang (max. 5000 Zeichen).");
        }
        return content;
    }

    // ------------------------------------------------------------ Termine

    private Object eventAdd(Map<String, Object> p) {
        requireUser();
        int defaultReminder = (int) Json.longVal(settingsJson(currentUserId).get("reminderMinutes"));
        EventData e = validateEvent(p, defaultReminder);
        String now = nowIso();
        insertEvent(e, now, now);
        Map<String, Object> row = queryOne("SELECT * FROM events WHERE id = ?", lastId());
        return Json.obj("event", eventJson(row));
    }

    private Object eventUpdate(Map<String, Object> p) {
        requireUser();
        long id = requireId(p);
        Map<String, Object> existing = queryOne("SELECT * FROM events WHERE id = ? AND user_id = ?", id, currentUserId);
        if (existing == null) {
            throw new ApiException("Termin nicht gefunden.");
        }
        int defaultReminder = (int) Json.longVal(existing.get("reminder"));
        EventData e = validateEvent(p, defaultReminder);
        int n = db.update("UPDATE events SET date = ?, title = ?, all_day = ?, start_time = ?, end_time = ?, color = ?, note = ?, reminder = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                e.date, e.title, e.allDay ? 1 : 0, e.startTime, e.endTime, e.color, e.note, e.reminder, nowIso(), id, currentUserId);
        if (n == 0) {
            throw new ApiException("Termin nicht gefunden.");
        }
        Map<String, Object> row = queryOne("SELECT * FROM events WHERE id = ?", id);
        return Json.obj("event", eventJson(row));
    }

    private Object eventDelete(Map<String, Object> p) {
        requireUser();
        long id = requireId(p);
        int n = db.update("DELETE FROM events WHERE id = ? AND user_id = ?", id, currentUserId);
        if (n == 0) {
            throw new ApiException("Termin nicht gefunden.");
        }
        return Json.obj("deleted", id);
    }

    private static final class EventData {
        String date, title, startTime, endTime, color, note;
        boolean allDay;
        int reminder;
    }

    private EventData validateEvent(Map<String, Object> p, int defaultReminder) {
        EventData e = new EventData();
        e.title = trim(text(p, "title"));
        if (e.title.isEmpty()) {
            throw new ApiException("Bitte gib einen Titel fuer den Termin ein.");
        }
        if (e.title.length() > 120) {
            throw new ApiException("Der Titel ist zu lang (max. 120 Zeichen).");
        }
        e.date = requireDate(text(p, "date"), "Ungueltiges Datum.").toString();
        e.allDay = Json.bool(p, "allDay", false);
        if (e.allDay) {
            e.startTime = "";
            e.endTime = "";
        } else {
            String start = trim(text(p, "startTime"));
            String end = trim(text(p, "endTime"));
            if (!TIME_RE.matcher(start).matches()) {
                throw new ApiException("Bitte gib eine gueltige Startzeit an (HH:MM).");
            }
            if (!TIME_RE.matcher(end).matches()) {
                throw new ApiException("Bitte gib eine gueltige Endzeit an (HH:MM).");
            }
            if (end.compareTo(start) <= 0) {
                throw new ApiException("Die Endzeit muss nach der Startzeit liegen.");
            }
            e.startTime = start;
            e.endTime = end;
        }
        e.color = requireColor(text(p, "color"), false);
        e.note = trim(text(p, "note"));
        if (e.note.length() > 2000) {
            throw new ApiException("Die Notiz zum Termin ist zu lang (max. 2000 Zeichen).");
        }
        Object remRaw = p.get("reminder");
        if (remRaw == null) {
            e.reminder = defaultReminder;
        } else {
            int rem = jsonInt(remRaw, Integer.MIN_VALUE);
            if (!EVENT_REMINDERS.contains(rem)) {
                throw new ApiException("Ungueltige Erinnerungszeit.");
            }
            e.reminder = rem;
        }
        if (!EVENT_REMINDERS.contains(e.reminder)) {
            e.reminder = 15;
        }
        return e;
    }

    private void insertEvent(EventData e, String createdAt, String updatedAt) {
        db.update("INSERT INTO events(user_id, date, title, all_day, start_time, end_time, color, note, reminder, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                currentUserId, e.date, e.title, e.allDay ? 1 : 0, e.startTime, e.endTime, e.color, e.note, e.reminder, createdAt, updatedAt);
    }

    // ------------------------------------------------------------ Einstellungen

    private void ensureSettings(long userId) {
        db.update("INSERT OR IGNORE INTO settings(user_id) VALUES(?)", userId);
    }

    private Map<String, Object> settingsJson(long userId) {
        ensureSettings(userId);
        Map<String, Object> row = queryOne("SELECT * FROM settings WHERE user_id = ?", userId);
        Map<String, Object> out = new LinkedHashMap<String, Object>();
        out.put("theme", row.get("theme"));
        out.put("accent", row.get("accent"));
        out.put("fontScale", ((Number) row.get("font_scale")).doubleValue());
        out.put("weekStart", ((Number) row.get("week_start")).intValue());
        out.put("defaultView", row.get("default_view"));
        out.put("notifications", ((Number) row.get("notifications")).intValue());
        out.put("reminderMinutes", ((Number) row.get("reminder_minutes")).intValue());
        return out;
    }

    private Object settingsSave(Map<String, Object> p) {
        requireUser();
        Map<String, Object> cur = settingsJson(currentUserId);
        String theme = String.valueOf(cur.get("theme"));
        String accent = String.valueOf(cur.get("accent"));
        double fontScale = Json.num(cur, "fontScale");
        int weekStart = (int) Json.longVal(cur.get("weekStart"));
        String defaultView = String.valueOf(cur.get("defaultView"));
        int notifications = (int) Json.longVal(cur.get("notifications"));
        int reminderMinutes = (int) Json.longVal(cur.get("reminderMinutes"));

        if (p.containsKey("theme")) {
            String v = trim(text(p, "theme")).toLowerCase(Locale.ROOT);
            if (!THEMES.contains(v)) throw new ApiException("Ungueltiges Design.");
            theme = v;
        }
        if (p.containsKey("accent")) {
            String v = trim(text(p, "accent"));
            if (!COLOR_RE.matcher(v).matches()) throw new ApiException("Ungueltige Akzentfarbe.");
            accent = v.toUpperCase(Locale.ROOT);
        }
        if (p.containsKey("fontScale")) {
            Double v = Json.num(p, "fontScale");
            if (v == null || v.doubleValue() < 0.85 || v.doubleValue() > 1.35) {
                throw new ApiException("Ungueltige Schriftgroesse (erlaubt: 85%-135%).");
            }
            fontScale = Math.round(v.doubleValue() * 100.0) / 100.0;
        }
        if (p.containsKey("weekStart")) {
            Double v = Json.num(p, "weekStart");
            if (v == null || (v.doubleValue() != 0 && v.doubleValue() != 1)) {
                throw new ApiException("Ungueltiger Wochenstart.");
            }
            weekStart = (int) v.doubleValue();
        }
        if (p.containsKey("defaultView")) {
            String v = trim(text(p, "defaultView")).toLowerCase(Locale.ROOT);
            if (!VIEWS.contains(v)) throw new ApiException("Ungueltige Standardansicht.");
            defaultView = v;
        }
        if (p.containsKey("notifications")) {
            Object raw = p.get("notifications");
            if (raw instanceof Boolean) {
                notifications = ((Boolean) raw).booleanValue() ? 1 : 0;
            } else if (raw instanceof Number) {
                double d = ((Number) raw).doubleValue();
                if (d != 0 && d != 1) throw new ApiException("Ungueltiger Wert fuer Benachrichtigungen.");
                notifications = (int) d;
            } else {
                throw new ApiException("Ungueltiger Wert fuer Benachrichtigungen.");
            }
        }
        if (p.containsKey("reminderMinutes")) {
            int v = jsonInt(p.get("reminderMinutes"), Integer.MIN_VALUE);
            if (!SETTINGS_REMINDERS.contains(v)) throw new ApiException("Ungueltige Standard-Erinnerungszeit.");
            reminderMinutes = v;
        }
        db.update("UPDATE settings SET theme = ?, accent = ?, font_scale = ?, week_start = ?, default_view = ?, notifications = ?, reminder_minutes = ? WHERE user_id = ?",
                theme, accent, fontScale, weekStart, defaultView, notifications, reminderMinutes, currentUserId);
        return Json.obj("settings", settingsJson(currentUserId));
    }

    // ------------------------------------------------------------ Suche

    private Object search(Map<String, Object> p) {
        requireUser();
        String q = trim(text(p, "query"));
        if (q.length() < 2) {
            throw new ApiException("Bitte gib mindestens 2 Zeichen fuer die Suche ein.");
        }
        if (q.length() > 80) {
            throw new ApiException("Der Suchbegriff ist zu lang (max. 80 Zeichen).");
        }
        String type = trim(text(p, "type")).toLowerCase(Locale.ROOT);
        if (type.isEmpty()) type = "all";
        if (!"all".equals(type) && !"events".equals(type) && !"notes".equals(type) && !"markings".equals(type)) {
            throw new ApiException("Ungueltiger Suchtyp.");
        }
        String needle = fold(q);
        List<Map<String, Object>> events = new ArrayList<Map<String, Object>>();
        if ("all".equals(type) || "events".equals(type)) {
            for (Map<String, Object> row : db.query("SELECT * FROM events WHERE user_id = ? ORDER BY date DESC, all_day DESC, start_time ASC, id DESC", currentUserId)) {
                String title = nvl(row.get("title"));
                String note = nvl(row.get("note"));
                String titleFold = fold(title);
                String noteFold = fold(note);
                if (titleFold.contains(needle) || noteFold.contains(needle)) {
                    Map<String, Object> j = eventJson(row);
                    String basis = noteFold.contains(needle) ? note : (note.isEmpty() ? title : note);
                    j.put("snippet", snippet(basis, needle, 90));
                    events.add(j);
                    if (events.size() >= 20) break;
                }
            }
        }
        List<Map<String, Object>> notes = new ArrayList<Map<String, Object>>();
        if ("all".equals(type) || "notes".equals(type)) {
            for (Map<String, Object> row : db.query("SELECT * FROM notes WHERE user_id = ? ORDER BY date DESC, updated_at DESC, id DESC", currentUserId)) {
                String title = nvl(row.get("title"));
                String content = nvl(row.get("content"));
                String titleFold = fold(title);
                String contentFold = fold(content);
                if (titleFold.contains(needle) || contentFold.contains(needle)) {
                    notes.add(Json.obj("id", row.get("id"), "date", row.get("date"), "title", title,
                            "snippet", snippet(content, needle, 110), "updatedAt", row.get("updated_at")));
                    if (notes.size() >= 20) break;
                }
            }
        }
        List<Map<String, Object>> markings = new ArrayList<Map<String, Object>>();
        if ("all".equals(type) || "markings".equals(type)) {
            for (Map<String, Object> row : db.query("SELECT * FROM markings WHERE user_id = ? ORDER BY date DESC, id DESC", currentUserId)) {
                String label = nvl(row.get("label"));
                if (fold(label).contains(needle)) {
                    markings.add(markingJson(row));
                    if (markings.size() >= 20) break;
                }
            }
        }
        return Json.obj("query", q, "type", type, "events", events, "notes", notes, "markings", markings,
                "total", events.size() + notes.size() + markings.size());
    }

    private static int originalIndexForFolded(String text, int foldedIndex) {
        if (text == null || foldedIndex <= 0) return 0;
        int folded = 0;
        for (int i = 0; i < text.length(); i++) {
            if (folded >= foldedIndex) return i;
            char c = text.charAt(i);
            if (c == '\u00df') {
                // fold() expands ß to "ss" (2 chars)
                if (folded + 1 == foldedIndex) return i + 1;
                folded += 2;
            } else {
                folded += 1;
            }
        }
        return text.length();
    }

    private static String snippet(String text, String foldedNeedle, int max) {
        if (text == null) return "";
        String lower = fold(text);
        int idx = lower.indexOf(foldedNeedle);
        int origIdx = idx < 0 ? 0 : originalIndexForFolded(text, idx);
        int start = Math.max(0, origIdx - 30);
        int end = Math.min(text.length(), start + max);
        String s = text.substring(start, end);
        if (start > 0) s = "\u2026" + s;
        if (end < text.length()) s = s + "\u2026";
        return s;
    }

    // ------------------------------------------------------------ Backup Export/Import

    private Object backupExport() {
        Map<String, Object> user = requireUser();
        String now = nowIso();
        List<Map<String, Object>> markings = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> row : db.query("SELECT * FROM markings WHERE user_id = ? ORDER BY date ASC, created_at ASC, id ASC", currentUserId)) {
            markings.add(Json.obj("date", row.get("date"), "label", row.get("label"), "color", row.get("color"),
                    "createdAt", row.get("created_at"), "updatedAt", row.get("updated_at")));
        }
        List<Map<String, Object>> notes = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> row : db.query("SELECT * FROM notes WHERE user_id = ? ORDER BY date ASC, created_at ASC, id ASC", currentUserId)) {
            notes.add(Json.obj("date", row.get("date"), "title", nvl(row.get("title")), "content", row.get("content"),
                    "createdAt", row.get("created_at"), "updatedAt", row.get("updated_at")));
        }
        List<Map<String, Object>> events = new ArrayList<Map<String, Object>>();
        for (Map<String, Object> row : db.query("SELECT * FROM events WHERE user_id = ? ORDER BY date ASC, start_time ASC, id ASC", currentUserId)) {
            events.add(Json.obj("date", row.get("date"), "title", row.get("title"),
                    "allDay", Json.longVal(row.get("all_day")) != 0,
                    "startTime", nvl(row.get("start_time")), "endTime", nvl(row.get("end_time")),
                    "color", nvl(row.get("color")), "note", nvl(row.get("note")),
                    "reminder", ((Number) row.get("reminder")).intValue(),
                    "createdAt", row.get("created_at"), "updatedAt", row.get("updated_at")));
        }
        return Json.obj(
                "format", FORMAT_BACKUP,
                "version", 1,
                "backupId", UUID.randomUUID().toString(),
                "exportedAt", now,
                "appVersion", appVersion,
                "account", Json.obj("username", user.get("username"), "displayName", user.get("display_name")),
                "markings", markings,
                "notes", notes,
                "events", events);
    }

    private Object backupImport(Map<String, Object> p) {
        requireUser();
        Object raw = p.get("data");
        Object parsed;
        if (raw instanceof String) {
            String s = (String) raw;
            if (s.length() > 5 * 1024 * 1024) {
                throw new ApiException("Die Backup-Datei ist zu gross (max. 5 MB).");
            }
            try {
                parsed = Json.parse(stripBom(s));
            } catch (Json.ParseException ex) {
                throw new ApiException("Die Backup-Datei ist keine gueltige JSON-Datei.");
            }
        } else if (raw instanceof Map) {
            parsed = raw;
        } else {
            throw new ApiException("Bitte waehle eine Backup-Datei aus.");
        }
        Map<String, Object> backup = Json.asMap(parsed, "Die Backup-Datei ist ungueltig.");
        if (!FORMAT_BACKUP.equals(backup.get("format"))) {
            throw new ApiException("Das ist keine gueltige Kalender-Backup-Datei.");
        }
        if (jsonInt(backup.get("version"), -1) != 1) {
            throw new ApiException("Nicht unterstuetzte Backup-Version.");
        }
        String mode = trim(text(p, "mode"));
        if (mode.isEmpty()) mode = "merge";
        if (!"merge".equals(mode) && !"replace".equals(mode)) {
            throw new ApiException("Ungueltiger Importmodus.");
        }
        String now = nowIso();

        List<Object> mList = optionalList(backup.get("markings"), "markings");
        List<Object> nList = optionalList(backup.get("notes"), "notes");
        List<Object> eList = optionalList(backup.get("events"), "events");
        if (mList.size() > MAX_IMPORT_ITEMS || nList.size() > MAX_IMPORT_ITEMS || eList.size() > MAX_IMPORT_ITEMS) {
            throw new ApiException("Die Backup-Datei enthaelt zu viele Eintraege (max. 5000 pro Art).");
        }

        List<String[]> markings = new ArrayList<String[]>();
        for (int i = 0; i < mList.size(); i++) {
            try {
                Map<String, Object> m = Json.asMap(mList.get(i), "Eintrag ist kein Objekt.");
                String date = requireDate(text(m, "date"), "Ungueltiges Datum.").toString();
                String label = requireMarkingLabel(text(m, "label"));
                String color = requireColor(text(m, "color"), true);
                markings.add(new String[]{date, label, color, normalizeIso(text(m, "createdAt"), now), normalizeIso(text(m, "updatedAt"), now)});
            } catch (ApiException ex) {
                throw new ApiException("Ungueltige Markierung Nr. " + (i + 1) + ": " + ex.getMessage());
            }
        }
        List<String[]> notes = new ArrayList<String[]>();
        for (int i = 0; i < nList.size(); i++) {
            try {
                Map<String, Object> n = Json.asMap(nList.get(i), "Eintrag ist kein Objekt.");
                String date = requireDate(text(n, "date"), "Ungueltiges Datum.").toString();
                String title = validateNoteTitle(text(n, "title"));
                String content = validateNoteContent(text(n, "content"));
                String created = normalizeIso(text(n, "createdAt"), now);
                String updated = normalizeIso(text(n, "updatedAt"), created);
                if (updated.compareTo(created) < 0) updated = created;
                notes.add(new String[]{date, title, content, created, updated});
            } catch (ApiException ex) {
                throw new ApiException("Ungueltige Notiz Nr. " + (i + 1) + ": " + ex.getMessage());
            }
        }
        List<Object[]> events = new ArrayList<Object[]>();
        for (int i = 0; i < eList.size(); i++) {
            try {
                Map<String, Object> em = Json.asMap(eList.get(i), "Eintrag ist kein Objekt.");
                EventData e = validateEvent(em, 15);
                String created = normalizeIso(text(em, "createdAt"), now);
                String updated = normalizeIso(text(em, "updatedAt"), created);
                if (updated.compareTo(created) < 0) updated = created;
                events.add(new Object[]{e, created, updated});
            } catch (ApiException ex) {
                throw new ApiException("Ungueltiger Termin Nr. " + (i + 1) + ": " + ex.getMessage());
            }
        }

        if ("replace".equals(mode)) {
            db.update("DELETE FROM markings WHERE user_id = ?", currentUserId);
            db.update("DELETE FROM notes WHERE user_id = ?", currentUserId);
            db.update("DELETE FROM events WHERE user_id = ?", currentUserId);
        }

        int importedMarkings = 0;
        int importedNotes = 0;
        int importedEvents = 0;
        int skipped = 0;

        for (String[] m : markings) {
            if ("merge".equals(mode) && existsMarking(m[0], m[1], m[2])) {
                skipped++;
                continue;
            }
            db.update("INSERT INTO markings(user_id, date, label, color, created_at, updated_at) VALUES(?,?,?,?,?,?)",
                    currentUserId, m[0], m[1], m[2], m[3], m[4]);
            importedMarkings++;
        }
        for (String[] n : notes) {
            if ("merge".equals(mode) && existsNote(n[0], n[1], n[2])) {
                skipped++;
                continue;
            }
            db.update("INSERT INTO notes(user_id, date, title, content, created_at, updated_at) VALUES(?,?,?,?,?,?)",
                    currentUserId, n[0], n[1], n[2], n[3], n[4]);
            importedNotes++;
        }
        for (Object[] pair : events) {
            EventData e = (EventData) pair[0];
            if ("merge".equals(mode) && existsEvent(e)) {
                skipped++;
                continue;
            }
            insertEvent(e, (String) pair[1], (String) pair[2]);
            importedEvents++;
        }
        return Json.obj("mode", mode, "markings", importedMarkings, "notes", importedNotes, "events", importedEvents, "skipped", skipped);
    }

    private static List<Object> optionalList(Object raw, String name) {
        if (raw == null) {
            return new ArrayList<Object>();
        }
        if (!(raw instanceof List)) {
            throw new ApiException("Die Backup-Datei ist ungueltig (Feld '" + name + "').");
        }
        @SuppressWarnings("unchecked")
        List<Object> list = (List<Object>) raw;
        return list;
    }

    private boolean existsMarking(String date, String label, String color) {
        return count("SELECT COUNT(*) AS c FROM markings WHERE user_id = ? AND date = ? AND label = ? AND color = ?",
                currentUserId, date, label, color) > 0;
    }

    private boolean existsNote(String date, String title, String content) {
        return count("SELECT COUNT(*) AS c FROM notes WHERE user_id = ? AND date = ? AND title = ? AND content = ?",
                currentUserId, date, title, content) > 0;
    }

    private boolean existsEvent(EventData e) {
        return count("SELECT COUNT(*) AS c FROM events WHERE user_id = ? AND date = ? AND title = ? AND all_day = ? AND start_time = ? AND end_time = ? AND note = ?",
                currentUserId, e.date, e.title, e.allDay ? 1 : 0, e.startTime, e.endTime, e.note) > 0;
    }

    private Object icsExport() {
        Map<String, Object> user = requireUser();
        String now = nowIso();
        String dtstamp = icsUtcStamp(now);
        StringBuilder sb = new StringBuilder();
        icsLine(sb, "BEGIN:VCALENDAR");
        icsLine(sb, "VERSION:2.0");
        icsLine(sb, "PRODID:-//KalenderV1.1//Offline//DE");
        icsLine(sb, "CALSCALE:GREGORIAN");
        icsLine(sb, "METHOD:PUBLISH");
        icsLine(sb, "X-WR-CALNAME:KalenderV1.1 Termine");
        List<Map<String, Object>> rows = db.query(
                "SELECT * FROM events WHERE user_id = ? ORDER BY date ASC, all_day DESC, start_time ASC, id ASC",
                currentUserId);
        for (Map<String, Object> row : rows) {
            String date = nvl(row.get("date"));
            boolean allDay = Json.longVal(row.get("all_day")) != 0;
            String title = nvl(row.get("title"));
            String note = nvl(row.get("note"));
            String start = nvl(row.get("start_time"));
            String end = nvl(row.get("end_time"));
            long id = Json.longVal(row.get("id"));
            icsLine(sb, "BEGIN:VEVENT");
            icsLine(sb, "UID:event-" + id + "-" + currentUserId + "@kalender-v1.1.local");
            icsLine(sb, "DTSTAMP:" + dtstamp);
            if (allDay) {
                icsLine(sb, "DTSTART;VALUE=DATE:" + icsDate(date));
                icsLine(sb, "DTEND;VALUE=DATE:" + icsDate(LocalDate.parse(date).plusDays(1).toString()));
            } else {
                icsLine(sb, "DTSTART:" + icsDateTime(date, start));
                icsLine(sb, "DTEND:" + icsDateTime(date, end));
            }
            icsLine(sb, "SUMMARY:" + icsEscape(title));
            if (note.trim().length() > 0) {
                icsLine(sb, "DESCRIPTION:" + icsEscape(note));
            }
            icsLine(sb, "END:VEVENT");
        }
        icsLine(sb, "END:VCALENDAR");
        String username = safeFilePart(nvl(user.get("username")));
        String filename = "kalender-termine-" + username + "-" + LocalDate.now().toString() + ".ics";
        return Json.obj("filename", filename, "mime", "text/calendar", "content", sb.toString(), "count", rows.size());
    }

    private static String icsDate(String yyyyMmDd) {
        return yyyyMmDd.replace("-", "");
    }

    private static String icsDateTime(String yyyyMmDd, String hhMm) {
        return icsDate(yyyyMmDd) + "T" + hhMm.replace(":", "") + "00";
    }

    private static String icsUtcStamp(String isoInstant) {
        // isoInstant ist z.B. 2026-12-28T12:34:56Z
        String s = isoInstant == null ? nowIso() : isoInstant.trim();
        try {
            Instant i = Instant.parse(s);
            java.time.ZonedDateTime z = i.atZone(java.time.ZoneOffset.UTC);
            return String.format(Locale.ROOT, "%04d%02d%02dT%02d%02d%02dZ",
                    z.getYear(), z.getMonthValue(), z.getDayOfMonth(),
                    z.getHour(), z.getMinute(), z.getSecond());
        } catch (Exception ex) {
            // Fallback: einfache Umformung
            String digits = s.replaceAll("[^0-9]", "");
            if (digits.length() >= 14) {
                return digits.substring(0, 8) + "T" + digits.substring(8, 14) + "Z";
            }
            return "19700101T000000Z";
        }
    }

    private static String icsEscape(String value) {
        if (value == null) return "";
        String s = value.replace("\\", "\\\\");
        s = s.replace(";", "\\;");
        s = s.replace(",", "\\,");
        s = s.replace("\r\n", "\n");
        s = s.replace("\r", "\n");
        s = s.replace("\n", "\\n");
        return s;
    }

    private static void icsLine(StringBuilder sb, String line) {
        // RFC 5545: Zeilen nach 75 Oktetten (UTF-8) falten; Fortsetzungen mit fuehrendem Leerzeichen.
        byte[] bytes = line.getBytes(java.nio.charset.StandardCharsets.UTF_8);
        if (bytes.length <= 75) {
            sb.append(line).append("\r\n");
            return;
        }
        int pos = 0;
        boolean first = true;
        while (pos < bytes.length) {
            int limit = first ? 75 : 74; // Folgezeile: 1 Space + 74 Oktette Nutzdaten
            int take = Math.min(limit, bytes.length - pos);
            // Nicht mitten in einer UTF-8-Fortsetzungssequenz schneiden (10xxxxxx).
            while (pos + take < bytes.length && (bytes[pos + take] & 0xC0) == 0x80) {
                take--;
            }
            if (take <= 0) take = Math.min(limit, bytes.length - pos);
            if (!first) sb.append(' ');
            sb.append(new String(bytes, pos, take, java.nio.charset.StandardCharsets.UTF_8));
            sb.append("\r\n");
            pos += take;
            first = false;
        }
    }

    private static String safeFilePart(String s) {
        String v = trim(s);
        if (v.isEmpty()) return "benutzer";
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < v.length(); i++) {
            char c = v.charAt(i);
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-';
            out.append(ok ? c : '_');
            if (out.length() >= 40) break;
        }
        String r = out.toString();
        return r.isEmpty() ? "benutzer" : r;
    }

    private Object appInfo() {
        return Json.obj("version", appVersion, "dataModelVersion", DATA_MODEL_VERSION, "today", LocalDate.now().toString());
    }

    // ------------------------------------------------------------ JSON-Abbildungen

    private Map<String, Object> userJson(Map<String, Object> row) {
        return Json.obj(
                "id", row.get("id"),
                "username", row.get("username"),
                "displayName", row.get("display_name"),
                "email", nvl(row.get("email")),
                "role", row.get("role"),
                "status", row.get("status"),
                "createdAt", row.get("created_at"),
                "lastLoginAt", row.get("last_login_at"));
    }

    private Map<String, Object> markingJson(Map<String, Object> row) {
        return Json.obj(
                "id", row.get("id"),
                "date", row.get("date"),
                "label", row.get("label"),
                "color", row.get("color"),
                "createdAt", row.get("created_at"),
                "updatedAt", row.get("updated_at"));
    }

    private Map<String, Object> noteJson(Map<String, Object> row) {
        return Json.obj(
                "id", row.get("id"),
                "date", row.get("date"),
                "title", nvl(row.get("title")),
                "content", nvl(row.get("content")),
                "createdAt", row.get("created_at"),
                "updatedAt", row.get("updated_at"));
    }

    private Map<String, Object> eventJson(Map<String, Object> row) {
        return Json.obj(
                "id", row.get("id"),
                "date", row.get("date"),
                "title", row.get("title"),
                "allDay", Json.longVal(row.get("all_day")) != 0,
                "startTime", nvl(row.get("start_time")),
                "endTime", nvl(row.get("end_time")),
                "color", nvl(row.get("color")),
                "note", nvl(row.get("note")),
                "reminder", ((Number) row.get("reminder")).intValue(),
                "createdAt", row.get("created_at"),
                "updatedAt", row.get("updated_at"));
    }

    // ------------------------------------------------------------ DB-Helfer

    private Map<String, Object> queryOne(String sql, Object... args) {
        List<Map<String, Object>> rows = db.query(sql, args);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private int count(String sql, Object... args) {
        List<Map<String, Object>> rows = db.query(sql, args);
        if (rows.isEmpty()) return 0;
        Object v = rows.get(0).values().iterator().next();
        return (int) Json.longVal(v);
    }

    private long lastId() {
        List<Map<String, Object>> rows = db.query("SELECT last_insert_rowid() AS id");
        if (rows.isEmpty()) return 0;
        return Json.longVal(rows.get(0).values().iterator().next());
    }

    private String getMeta(String key) {
        Map<String, Object> row = queryOne("SELECT value FROM meta WHERE key = ?", key);
        return row == null ? null : String.valueOf(row.get("value"));
    }

    private void setMeta(String key, String value) {
        db.update("INSERT OR REPLACE INTO meta(key, value) VALUES(?,?)", key, value);
    }

    private void setMetaIfAbsent(String key, String value) {
        db.update("INSERT OR IGNORE INTO meta(key, value) VALUES(?,?)", key, value);
    }

    private void delMeta(String key) {
        db.update("DELETE FROM meta WHERE key = ?", key);
    }

    // ------------------------------------------------------------ Validierung / Utilities

    private static long requireId(Map<String, Object> p) {
        long id = Json.longVal(p.get("id"));
        if (id <= 0) {
            throw new ApiException("Ungueltige Kennung.");
        }
        return id;
    }

    private static String requireColor(String raw, boolean required) {
        String c = trim(raw);
        if (c.isEmpty()) {
            if (required) throw new ApiException("Bitte waehle eine Farbe aus.");
            return "";
        }
        if (!COLOR_RE.matcher(c).matches()) {
            throw new ApiException("Ungueltige Farbe (erwartet wird z. B. #4F6BED).");
        }
        return c.toUpperCase(Locale.ROOT);
    }

    private static String normalizeColorOrEmpty(String raw) {
        String c = trim(raw);
        if (c.isEmpty() || !COLOR_RE.matcher(c).matches()) {
            return "";
        }
        return c.toUpperCase(Locale.ROOT);
    }

    private static LocalDate requireDate(String raw, String message) {
        if (raw == null || !DATE_RE.matcher(raw).matches()) {
            throw new ApiException(message);
        }
        try {
            return LocalDate.parse(raw);
        } catch (DateTimeParseException ex) {
            throw new ApiException(message);
        }
    }

    private static int jsonInt(Object raw, int fallback) {
        if (raw instanceof Number) {
            double d = ((Number) raw).doubleValue();
            if (d == Math.rint(d) && !Double.isInfinite(d) && Math.abs(d) < 1e12) {
                return (int) d;
            }
            return fallback;
        }
        if (raw instanceof String) {
            try {
                return Integer.parseInt(((String) raw).trim());
            } catch (NumberFormatException ex) {
                return fallback;
            }
        }
        return fallback;
    }

    private static String normalizeIso(String raw, String fallback) {
        if (raw != null) {
            try {
                Instant instant = Instant.parse(raw.trim());
                return instant.toString();
            } catch (DateTimeParseException ignore) {
                // Fallback unten
            }
        }
        return fallback;
    }

    private static String nowIso() {
        return Instant.now().truncatedTo(ChronoUnit.SECONDS).toString();
    }

    private static String stripBom(String s) {
        if (s != null && s.length() > 0 && s.charAt(0) == '\uFEFF') {
            return s.substring(1);
        }
        return s;
    }

    private static String text(Map<String, Object> m, String key) {
        return Json.text(m, key);
    }

    private static String nvl(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }

    private static String fold(String s) {
        if (s == null) return "";
        // Unicode-fallunabhaengig inkl. deutscher Umlaute/ß.
        String lower = s.toLowerCase(Locale.ROOT);
        // ß bleibt bei toLowerCase ROOT gleich; fuer Vergleiche gegen "SS"/"ss" normalisieren.
        return lower.replace("\u00df", "ss");
    }

    private static Set<String> setOf(String... values) {
        return new HashSet<String>(Arrays.asList(values));
    }

    private static void log(String msg) {
        System.err.println("[KalenderBackend] " + msg);
    }
}
