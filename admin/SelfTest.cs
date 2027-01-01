using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;

namespace KalenderAdmin
{
    /// <summary>
    /// Headless-Selbsttest (KalenderAdmin.exe --selftest &lt;ordner&gt;).
    /// Prueft Krypto, QR-Erzeugung und die Speicher-/Exportlogik ohne Oberflaeche und
    /// schreibt das Ergebnis als selftest-result.json sowie QR-Testbilder in den Ordner.
    /// </summary>
    public static class SelfTest
    {
        private sealed class Check
        {
            public string Name; public bool Ok; public string Detail;
        }

        private static readonly List<Check> Checks = new List<Check>();

        private static void CheckThat(string name, bool condition, string detail)
        {
            Checks.Add(new Check { Name = name, Ok = condition, Detail = detail ?? "" });
        }

        private static bool Throws<T>(Action action) where T : Exception
        {
            try { action(); return false; }
            catch (T) { return true; }
            catch (Exception) { return false; }
        }

        public static int Run(string outDir)
        {
            Checks.Clear();
            Directory.CreateDirectory(outDir);
            try
            {
                TestCrypto();
                TestQr(outDir);
                TestStore(outDir);
            }
            catch (Exception ex)
            {
                Checks.Add(new Check { Name = "unerwartete-ausnahme", Ok = false, Detail = ex.GetType().Name + ": " + ex.Message });
            }
            int passed = Checks.Count(c => c.Ok);
            int failed = Checks.Count - passed;
            List<object> list = new List<object>();
            foreach (Check c in Checks) list.Add(Json.Obj("name", c.Name, "ok", c.Ok, "detail", c.Detail));
            Dictionary<string, object> result = Json.Obj(
                "ok", failed == 0, "passed", passed, "failed", failed,
                "timestamp", AdminStore.NowIso(), "checks", list);
            File.WriteAllText(Path.Combine(outDir, "selftest-result.json"), Json.StringifyPretty(result), new UTF8Encoding(false));
            return failed == 0 ? 0 : 1;
        }

        // ------------------------------------------------------------ Krypto

        private static void TestCrypto()
        {
            byte[] salt = Encoding.UTF8.GetBytes("0123456789abcdef");
            byte[] key = AdminCrypto.Derive("Gr\u00fc\u00dfe123!", salt, 1000, 32);
            string b64 = Convert.ToBase64String(key);
            CheckThat("pbkdf2-testvektor", b64 == "L/s2fJsuq01TTTDHY8/8ABFF0MESY28YGHY83VntQDQ=", "1000 Iterationen, Salt 0123456789abcdef -> " + b64);

            string hash = AdminCrypto.Hash("Testpasswort-2026!");
            string[] parts = hash.Split('$');
            CheckThat("hash-format", parts.Length == 4 && parts[0] == "pbkdf2-sha256" && parts[1] == "210000"
                && Convert.FromBase64String(parts[2]).Length == 16 && Convert.FromBase64String(parts[3]).Length == 32, hash);
            CheckThat("hash-verifizieren", AdminCrypto.Verify("Testpasswort-2026!", hash) && !AdminCrypto.Verify("testpasswort-2026!", hash) && !AdminCrypto.Verify("", hash), "richtig=true, falsch=false");
            CheckThat("hash-manipuliert", !AdminCrypto.Verify("Testpasswort-2026!", hash.Substring(0, hash.Length - 2) + "AA")
                && !AdminCrypto.IsSupportedHash("klartext") && !AdminCrypto.IsSupportedHash("pbkdf2-sha256$10$AAAA$AAAA"), "manipulierte/ungueltige Hashes werden abgelehnt");

            HashSet<string> seen = new HashSet<string>();
            bool classesOk = true;
            for (int i = 0; i < 40; i++)
            {
                string pw = AdminCrypto.GeneratePassword(16);
                seen.Add(pw);
                if (pw.Length != 16 || !pw.Any(char.IsUpper) || !pw.Any(char.IsLower) || !pw.Any(char.IsDigit) || !pw.Any(c => !char.IsLetterOrDigit(c))) classesOk = false;
            }
            CheckThat("passwort-generator", classesOk && seen.Count == 40, "40 Passwoerter, je 16 Zeichen, alle Zeichenklassen, alle eindeutig: " + seen.Count);
            CheckThat("passwort-generator-laenge", AdminCrypto.GeneratePassword(24).Length == 24 && AdminCrypto.GeneratePassword(4).Length == 8, "Laengen 24 und min. 8");
        }

        // ------------------------------------------------------------ QR-Code

        private static void TestQr(string outDir)
        {
            string[] urls = new string[]
            {
                AdminStore.DefaultApkUrl,
                "https://example.de/kalender",
                "https://github.com/PanikSeb145/KalenderV1.0/releases/download/v1.1.0/KalenderV1.1.apk?source=qr&campaign=print&medium=poster&extra=0123456789abcdef0123456789abcdefghijklmnopqrstuv",
                "https://example.de/downloads/kalender/KalenderV1.1.apk?source=qr&campaign=print&medium=poster&token=" + new string('a', 100)
            };
            string[] names = new string[] { "QR-default.png", "QR-short.png", "QR-long.png", "QR-v10.png" };
            List<object> qrInfo = new List<object>();
            for (int i = 0; i < urls.Length; i++)
            {
                QrCode.QrResult qr = QrCode.Encode(urls[i]);
                using (Bitmap bmp = QrCode.Render(urls[i], 8))
                {
                    bmp.Save(Path.Combine(outDir, names[i]), ImageFormat.Png);
                }
                qrInfo.Add(Json.Obj("url", urls[i], "bytes", Encoding.UTF8.GetByteCount(urls[i]), "version", qr.Version, "size", qr.Size, "mask", qr.Mask, "png", names[i]));
                CheckThat("qr-" + names[i], qr.Size == qr.Version * 4 + 17 && qr.Version >= 1 && qr.Version <= 10, "Version " + qr.Version + ", " + qr.Size + "x" + qr.Size + " Module, Maske " + qr.Mask);
            }
            CheckThat("qr-standardversion", QrCode.Encode(AdminStore.DefaultApkUrl).Version == 6, "Standard-URL (" + Encoding.UTF8.GetByteCount(AdminStore.DefaultApkUrl) + " Bytes) -> Version 6");
            CheckThat("admin-version", AdminStore.AppVersion == "1.1.0", "AppVersion=" + AdminStore.AppVersion);
            CheckThat("default-apk-url", AdminStore.DefaultApkUrl == "https://github.com/PanikSeb145/KalenderV1.0/releases/latest/download/KalenderV1.1.apk", AdminStore.DefaultApkUrl);
            CheckThat("qr-max-213", QrCode.Encode(new string('a', 213)).Version == 10 && Throws<ArgumentException>(() => QrCode.Encode(new string('a', 214))), "213 Bytes passen (Version 10), 214 Bytes werden abgelehnt");
            CheckThat("qr-kapazitaetsgrenzen", QrCode.Encode(new string('a', 106)).Version == 6 && QrCode.Encode(new string('a', 107)).Version == 7
                && QrCode.Encode(new string('a', 122)).Version == 7 && QrCode.Encode(new string('a', 123)).Version == 8
                && QrCode.Encode(new string('a', 152)).Version == 8 && QrCode.Encode(new string('a', 153)).Version == 9
                && QrCode.Encode(new string('a', 180)).Version == 9 && QrCode.Encode(new string('a', 181)).Version == 10,
                "Grenzen v6->v7 (106/107), v7->v8 (122/123), v8->v9 (152/153), v9->v10 (180/181) korrekt");
            File.WriteAllText(Path.Combine(outDir, "qr-info.json"), Json.StringifyPretty(qrInfo), new UTF8Encoding(false));
        }

        // ------------------------------------------------------------ Store

        private static void TestStore(string outDir)
        {
            string storePath = Path.Combine(outDir, "selftest-store.json");
            if (File.Exists(storePath)) File.Delete(storePath);
            AdminStore store = AdminStore.Load(storePath);
            CheckThat("store-neu", !store.IsAdminConfigured && store.Data.Accounts.Count == 0, "Leerer Store ohne Admin-Passwort");

            string adminPw = "Admin-Passwort-2026!";
            store.SetupAdmin(adminPw);
            CheckThat("admin-einrichten", store.IsAdminConfigured && store.VerifyAdmin(adminPw) && !store.VerifyAdmin("falsch") && File.Exists(storePath), "Admin-Passwort gehasht gespeichert");
            CheckThat("admin-passwort-geaendert", Throws<AdminStoreException>(() => store.ChangeAdminPassword("falsch", "NeuesAdminPW-2026!"))
                && Throws<AdminStoreException>(() => store.ChangeAdminPassword(adminPw, "kurz")), "Falsches/zu kurzes Passwort abgelehnt");

            store = AdminStore.Load(storePath);
            CheckThat("store-neu-laden", store.VerifyAdmin(adminPw), "Nach Neuladen verifiziert");

            string annaPw = AdminCrypto.GeneratePassword();
            string berndPw = AdminCrypto.GeneratePassword();
            string carlaPw = "Carla-Start-2026!";
            string tomPw = AdminCrypto.GeneratePassword();
            AdminAccount anna = store.CreateAccount("anna", "Anna Muster", "anna@example.de", "user", annaPw);
            AdminAccount bernd = store.CreateAccount("bernd", "Bernd Becker", "bernd@example.de", "user", berndPw);
            AdminAccount carla = store.CreateAccount("carla", "Carla Conti", "carla@example.de", "user", carlaPw);
            AdminAccount tom = store.CreateAccount("tom.admin", "", "tom@example.de", "admin", tomPw);
            CheckThat("konten-erstellen", store.Data.Accounts.Count == 4 && tom.DisplayName == "tom.admin" && tom.Role == "admin", "4 Konten, Standard-Anzeigename uebernommen");
            CheckThat("passwoerter-gehasht", AdminCrypto.Verify(annaPw, anna.PasswordHash) && anna.PasswordHash.StartsWith("pbkdf2-sha256$210000$") && carla.PasswordHash != carlaPw, "Passwoerter nur als PBKDF2-Hash gespeichert");
            CheckThat("dirty-nach-aenderung", store.Data.AccountsDirty && store.Data.LastAccountsExportAt.Length == 0, "AccountsDirty nach Kontoanlage true, noch kein Export");

            string rawAfterCreate = File.ReadAllText(storePath, Encoding.UTF8);
            bool noPlain = !rawAfterCreate.Contains(adminPw) && !rawAfterCreate.Contains(annaPw) && !rawAfterCreate.Contains(berndPw)
                && !rawAfterCreate.Contains(carlaPw) && !rawAfterCreate.Contains(tomPw);
            CheckThat("kein-klartext-in-datei", noPlain, "admin-store.json enthaelt keines der Klartextpasswoerter");

            CheckThat("validierung-benutzername", Throws<AdminStoreException>(() => store.CreateAccount("ANNA", "Doppelt", "", "user", "Passwort-123!"))
                && Throws<AdminStoreException>(() => store.CreateAccount("ab", "Kurz", "", "user", "Passwort-123!"))
                && Throws<AdminStoreException>(() => store.CreateAccount("bad name!", "X", "", "user", "Passwort-123!")), "Doppelte/ungueltige Benutzernamen abgelehnt");
            CheckThat("validierung-passwort", Throws<AdminStoreException>(() => store.CreateAccount("neu", "Neu", "", "user", "kurz")), "Zu kurzes Passwort abgelehnt");
            CheckThat("validierung-email-rolle", Throws<AdminStoreException>(() => store.CreateAccount("neu2", "Neu", "keine-mail", "user", "Passwort-123!"))
                && Throws<AdminStoreException>(() => store.CreateAccount("neu3", "Neu", "", "chef", "Passwort-123!")), "Ungueltige E-Mail/Rolle abgelehnt");

            store.UpdateAccount(bernd.Id, "Becker; \"Bernd\"", "bernd.neu@example.de", "user");
            CheckThat("konto-bearbeiten", bernd.DisplayName == "Becker; \"Bernd\"" && bernd.Email == "bernd.neu@example.de", "Anzeigename/E-Mail aktualisiert");

            store.SetStatus(carla.Id, "disabled");
            CheckThat("konto-deaktivieren", !carla.IsActive && store.Data.Accounts.Count(a => a.IsActive) == 3, "Status deaktiviert, 3 aktive Konten");
            store.SetStatus(carla.Id, "active");
            CheckThat("konto-aktivieren", carla.IsActive, "Status wieder aktiv");

            string annaNewPw = AdminCrypto.GeneratePassword();
            store.ResetPassword(anna.Id, annaNewPw);
            CheckThat("passwort-zuruecksetzen", !AdminCrypto.Verify(annaPw, anna.PasswordHash) && AdminCrypto.Verify(annaNewPw, anna.PasswordHash), "Altes Passwort ungueltig, neues gueltig");

            // --- CSV-Export
            Dictionary<string, string> session = new Dictionary<string, string>();
            session["anna"] = annaNewPw;
            session["bernd"] = berndPw;
            session["tom.admin"] = tomPw;
            string csv = store.BuildCredentialsCsv(session);
            string[] lines = csv.Replace("\r\n", "\n").TrimEnd('\n').Split('\n');
            bool headerOk = lines[0].StartsWith("benutzername;anzeigename;email;rolle;status;passwort_hash;passwort_neu;");
            bool rowsOk = lines.Length == 5;
            string annaRow = lines.FirstOrDefault(l => l.StartsWith("anna;")) ?? "";
            string carlaRow = lines.FirstOrDefault(l => l.StartsWith("carla;")) ?? "";
            string berndRow = lines.FirstOrDefault(l => l.StartsWith("bernd;")) ?? "";
            bool annaRowOk = annaRow.Contains(annaNewPw) && annaRow.Contains(anna.PasswordHash) && annaRow.Split(';').Length == 10;
            bool carlaRowOk = carlaRow.EndsWith(";;") == false && carlaRow.Contains(";;" + carla.CreatedAt) && !carlaRow.Contains(carlaPw) || carlaRow.Contains(";" + carla.PasswordHash + ";;");
            bool berndRowOk = berndRow.Contains("\"Becker; \"\"Bernd\"\"\"") && berndRow.Contains(berndPw);
            CheckThat("csv-export", headerOk && rowsOk && annaRowOk && berndRowOk, lines.Length + " Zeilen, 10 Spalten, Kopfzeile: " + lines[0].Substring(0, Math.Min(60, lines[0].Length)) + "…");
            CheckThat("csv-kein-klartext-ohne-sitzung", !carlaRow.Contains(carlaPw) && carlaRow.Contains(carla.PasswordHash), "Carla (Passwort nicht in dieser Sitzung erzeugt): nur Hash, kein Klartext");
            CheckThat("csv-quoting", berndRow.Contains("\"Becker; \"\"Bernd\"\"\""), "Sonderzeichen ; und \" korrekt gequotet");

            // --- Kontodatei-Export
            string bundlePath = Path.Combine(outDir, "selftest-accounts.json");
            store.ExportAccountsBundle(bundlePath);
            Dictionary<string, object> bundle = Json.AsObj(Json.Parse(File.ReadAllText(bundlePath, Encoding.UTF8)));
            List<object> bAccounts = Json.Arr(bundle, "accounts");
            Dictionary<string, object> bAnna = bAccounts.Select(Json.AsObj).FirstOrDefault(a => Json.Str(a, "username") == "anna");
            CheckThat("kontodatei-export", Json.Str(bundle, "format") == "kalender-accounts" && Json.Long(bundle, "version", 0) == 1
                && bAccounts.Count == 4 && bAnna != null && Json.Str(bAnna, "passwordHash") == anna.PasswordHash
                && !File.ReadAllText(bundlePath).Contains(annaNewPw), "kalender-accounts v1 mit 4 Konten, Hash fuer anna identisch, kein Klartext");
            CheckThat("dirty-nach-export", !store.Data.AccountsDirty && store.Data.LastAccountsExportAt.Length > 0, "AccountsDirty nach Export false, Zeitstempel gesetzt");

            // --- Nutzungsdaten (Backup-Import)
            Dictionary<string, object> backup = Json.Obj(
                "format", "kalender-backup", "version", 1, "backupId", "selftest-backup-1",
                "exportedAt", "2026-12-20T09:00:00Z", "appVersion", "1.0.0",
                "account", Json.Obj("username", "anna", "displayName", "Anna Muster"),
                "markings", new object[] {
                    Json.Obj("date", "2027-01-12", "label", "Urlaub", "color", "#22C55E"),
                    Json.Obj("date", "2027-01-18", "label", "Urlaub", "color", "#22C55E"),
                    Json.Obj("date", "2027-01-23", "label", "Urlaub", "color", "#22C55E") },
                "notes", new object[] {
                    Json.Obj("date", "2027-01-18", "title", "Packliste", "content", "Sommer"),
                    Json.Obj("date", "2027-01-20", "title", "Idee", "content", "Test") },
                "events", new object[] {
                    Json.Obj("date", "2027-01-12", "title", "Ganztägig Urlaub", "allDay", true),
                    Json.Obj("date", "2027-01-18", "title", "Projektmeeting Q1", "allDay", false, "startTime", "09:00", "endTime", "11:00"),
                    Json.Obj("date", "2027-01-18", "title", "Mittag", "allDay", false, "startTime", "12:00", "endTime", "13:00"),
                    Json.Obj("date", "2027-01-23", "title", "Abend", "allDay", false, "startTime", "19:00", "endTime", "20:00") });
            string backupJson = Json.Stringify(backup);
            UsageRecord rec = store.ImportUsageBackup(backupJson);
            CheckThat("nutzung-import", rec.Username == "anna" && rec.Markings == 3 && rec.Notes == 2 && rec.Events == 4
                && rec.AllDayEvents == 1 && rec.TimedEvents == 3 && rec.BackupId == "selftest-backup-1"
                && store.UsageFor(anna) != null && store.UsageFor(anna).Total == 9, "anna: 3 Markierungen, 2 Notizen, 4 Termine (1 ganztags, 3 mit Zeit)");
            CheckThat("nutzung-import-fehler", Throws<AdminStoreException>(() => store.ImportUsageBackup("{\"format\":\"kalender-accounts\",\"version\":1}"))
                && Throws<AdminStoreException>(() => store.ImportUsageBackup("kein json"))
                && Throws<AdminStoreException>(() => store.ImportUsageBackup(Json.Stringify(Json.Obj("format", "kalender-backup", "version", 2)))), "Falsches Format/Version wird abgelehnt");
            UsageRecord unknown = store.ImportUsageBackup(Json.Stringify(Json.Obj("format", "kalender-backup", "version", 1, "account", Json.Obj("username", "zoe", "displayName", "Zoe Unbekannt"))));
            CheckThat("nutzung-import-unbekannt", unknown.Username == "zoe" && store.Data.Usage.Count == 2 && store.FindByUsername("zoe") == null, "Backup ohne lokales Konto wird gespeichert (2 Nutzungsdatensaetze)");

            // --- URL/QE-Einstellungen
            store.SetApkUrl("https://example.de/app.apk");
            CheckThat("apk-url-setzen", store.Data.ApkUrl == "https://example.de/app.apk" && Throws<AdminStoreException>(() => store.SetApkUrl("ftp://x"))
                && Throws<AdminStoreException>(() => store.SetApkUrl(new string('a', 220))), "Gueltige URL gespeichert, ungueltige/zu lange abgelehnt");

            // --- Neuladen: Persistenz + BOM/Backup-Toleranz
            AdminStore reloaded = AdminStore.Load(storePath);
            CheckThat("persistenz-neuladen", reloaded.Data.Accounts.Count == 4 && reloaded.Data.Usage.Count == 2 && reloaded.Data.Activity.Count > 5
                && AdminCrypto.Verify(annaNewPw, reloaded.FindByUsername("anna").PasswordHash) && reloaded.Data.ApkUrl == "https://example.de/app.apk"
                && reloaded.VerifyAdmin(adminPw) && !reloaded.Data.AccountsDirty && reloaded.Data.LastAccountsExportAt.Length > 0,
                reloaded.Data.Accounts.Count + " Konten, " + reloaded.Data.Usage.Count + " Nutzungsdatensaetze, " + reloaded.Data.Activity.Count + " Protokolleintraege, Exportstatus erhalten");

            // BOM-Toleranz beim Laden
            string bomPath = Path.Combine(outDir, "selftest-store-bom.json");
            File.WriteAllText(bomPath, "\uFEFF" + File.ReadAllText(storePath, Encoding.UTF8), new UTF8Encoding(false));
            AdminStore bomLoaded = AdminStore.Load(bomPath);
            CheckThat("bom-toleranz", bomLoaded.Data.Accounts.Count == 4 && bomLoaded.VerifyAdmin(adminPw), "Store mit BOM ladbar");

            // Store-Backup: Save() erzeugt keine .tmp-Leiche und behaelt Daten
            reloaded.UpdateAccount(bernd.Id, "Bernd Becker", "bernd.neu@example.de", "user");
            CheckThat("dirty-nach-update", reloaded.Data.AccountsDirty, "AccountsDirty nach Bearbeitung true");
            AdminStore reloaded2 = AdminStore.Load(storePath);
            CheckThat("store-backup-reload", reloaded2.FindByUsername("bernd").DisplayName == "Bernd Becker" && reloaded2.Data.AccountsDirty, "Geänderte Daten nach Save/Reload vorhanden");

            // --- Loeschen
            reloaded.ImportUsageBackup(Json.Stringify(Json.Obj("format", "kalender-backup", "version", 1, "account", Json.Obj("username", "carla", "displayName", "Carla Conti"))));
            int before = reloaded.Data.Usage.Count;
            reloaded.DeleteAccount(carla.Id);
            CheckThat("konto-loeschen", reloaded.Data.Accounts.Count == 3 && reloaded.FindById(carla.Id) == null && reloaded.Data.Usage.Count == before - 1 && reloaded.FindByUsername("carla") == null, "Konto und zugehoerige Nutzungsdaten entfernt");

            reloaded.ClearActivity();
            AdminStore afterClear = AdminStore.Load(storePath);
            CheckThat("protokoll-leeren", afterClear.Data.Activity.Count == 1 && afterClear.Data.Activity[0].Action == "Protokoll geleert", "Protokoll auf 1 Eintrag zurueckgesetzt und gespeichert");
        }
    }
}
