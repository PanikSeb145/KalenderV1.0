using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace KalenderAdmin
{
    public class AdminStoreException : Exception
    {
        public AdminStoreException(string message) : base(message) { }
    }

    public class AdminAccount
    {
        public string Id = "";
        public string Username = "";
        public string DisplayName = "";
        public string Email = "";
        public string Role = "user";
        public string Status = "active";
        public string PasswordHash = "";
        public string CreatedAt = "";
        public string UpdatedAt = "";
        public string PasswordChangedAt = "";

        public bool IsActive { get { return Status == "active"; } }
        public AdminAccount Clone()
        {
            return (AdminAccount)MemberwiseClone();
        }
    }

    public class UsageRecord
    {
        public string Username = "";
        public string DisplayName = "";
        public string ImportedAt = "";
        public string ExportedAt = "";
        public string BackupId = "";
        public string AppVersion = "";
        public int Markings;
        public int Notes;
        public int Events;
        public int AllDayEvents;
        public int TimedEvents;

        public int Total { get { return Markings + Notes + Events; } }
    }

    public class ActivityEntry
    {
        public string At = "";
        public string Action = "";
        public string Detail = "";
    }

    public class AdminData
    {
        public string AdminPasswordHash = "";
        public string AdminCreatedAt = "";
        public string AdminPasswordChangedAt = "";
        public string ApkUrl = AdminStore.DefaultApkUrl;
        public string RepoUrl = AdminStore.DefaultRepoUrl;
        public string LastAccountsExportAt = "";
        public bool AccountsDirty = false;
        public List<AdminAccount> Accounts = new List<AdminAccount>();
        public Dictionary<string, UsageRecord> Usage = new Dictionary<string, UsageRecord>();
        public List<ActivityEntry> Activity = new List<ActivityEntry>();
    }

    /// <summary>
    /// Lokaler Datenspeicher der Admin-Anwendung (JSON im Benutzerprofil, standardmaessig
    /// %APPDATA%\KalenderV1.0Admin\admin-store.json). Es werden nur Passwort-Hashes gespeichert.
    /// </summary>
    public class AdminStore
    {
        public const string Format = "kalender-admin";
        public const int Version = 1;
        public const string DefaultApkUrl = "https://github.com/PanikSeb145/KalenderV1.0/releases/latest/download/KalenderV1.1.apk";
        public const string DefaultRepoUrl = "https://github.com/PanikSeb145/KalenderV1.0";
        public const int MaxActivity = 300;
        public const int MaxQrUrlBytes = 213;
        public const string AppVersion = "1.1.0";

        private static readonly Regex UsernameRe = new Regex("^[A-Za-z0-9._-]{3,24}$", RegexOptions.Compiled);
        private static readonly Regex HexColorRe = new Regex("^#[0-9A-Fa-f]{6}$", RegexOptions.Compiled);

        public string StorePath { get; private set; }
        public AdminData Data { get; private set; }

        private AdminStore(string path, AdminData data)
        {
            StorePath = path;
            Data = data;
        }

        public static string DefaultStorePath()
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "KalenderV1.0Admin");
            return Path.Combine(dir, "admin-store.json");
        }

        public bool IsAdminConfigured { get { return AdminCrypto.IsSupportedHash(Data.AdminPasswordHash); } }

        public static string NowIso()
        {
            return DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
        }

        public static string DisplayDate(string iso)
        {
            if (string.IsNullOrEmpty(iso)) return "–";
            DateTime dt;
            if (!DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out dt)) return iso;
            return dt.ToLocalTime().ToString("dd.MM.yyyy HH:mm", CultureInfo.InvariantCulture);
        }

        // ------------------------------------------------------------ Laden / Speichern

        public static AdminStore Load(string path)
        {
            if (!File.Exists(path))
            {
                // Falls Hauptdatei fehlt, versuche eine vorhandene Sicherung wiederherzustellen.
                string bakMissing = path + ".bak";
                string replMissing = path + ".replacebak";
                if (File.Exists(replMissing)) return LoadRecovered(path, replMissing);
                if (File.Exists(bakMissing)) return LoadRecovered(path, bakMissing);
                return new AdminStore(path, new AdminData());
            }
            try
            {
                return LoadFromFile(path, path);
            }
            catch (AdminStoreException)
            {
                string repl = path + ".replacebak";
                string bak = path + ".bak";
                if (File.Exists(repl))
                {
                    try { return LoadRecovered(path, repl); } catch { }
                }
                if (File.Exists(bak))
                {
                    try { return LoadRecovered(path, bak); } catch { }
                }
                throw;
            }
        }

        private static AdminStore LoadRecovered(string path, string backupPath)
        {
            AdminStore recovered = LoadFromFile(path, backupPath);
            try
            {
                string dir = Path.GetDirectoryName(path);
                if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
                File.Copy(backupPath, path, true);
            }
            catch { }
            return recovered;
        }

        private static AdminStore LoadFromFile(string path, string readPath)
        {
            string text;
            try { text = File.ReadAllText(readPath, Encoding.UTF8); }
            catch (Exception ex) { throw new AdminStoreException("Die Admin-Datei konnte nicht gelesen werden: " + ex.Message); }
            if (text != null && text.Length > 0 && text[0] == '\uFEFF') text = text.Substring(1);
            AdminData data;
            try { data = FromDict(Json.AsObj(Json.Parse(text))); }
            catch (FormatException ex) { throw new AdminStoreException("Die Admin-Datei ist beschaedigt oder ungueltig: " + ex.Message); }
            catch (Exception ex)
            {
                if (ex is AdminStoreException) throw;
                throw new AdminStoreException("Die Admin-Datei ist beschaedigt oder ungueltig: " + ex.Message);
            }
            return new AdminStore(path, data);
        }

        private static AdminData FromDict(Dictionary<string, object> d)
        {
            if (d == null || Json.Str(d, "format") != Format) throw new AdminStoreException("Das ist keine gueltige Admin-Datei (Format passt nicht).");
            if (Json.Long(d, "version", -1) != Version) throw new AdminStoreException("Nicht unterstuetzte Version der Admin-Datei.");
            AdminData data = new AdminData();
            data.AdminPasswordHash = Json.Str(d, "adminPasswordHash");
            data.AdminCreatedAt = Json.Str(d, "adminCreatedAt");
            data.AdminPasswordChangedAt = Json.Str(d, "adminPasswordChangedAt");
            string apk = Json.Str(d, "apkUrl").Trim();
            string repo = Json.Str(d, "repoUrl").Trim();
            data.ApkUrl = apk.Length > 0 ? apk : DefaultApkUrl;
            data.RepoUrl = repo.Length > 0 ? repo : DefaultRepoUrl;
            data.LastAccountsExportAt = Json.Str(d, "lastAccountsExportAt");
            data.AccountsDirty = Json.Bool(d, "accountsDirty", false);
            foreach (object o in Json.Arr(d, "accounts"))
            {
                Dictionary<string, object> a = Json.AsObj(o);
                if (a == null) continue;
                AdminAccount acc = new AdminAccount();
                acc.Id = Json.Str(a, "id");
                acc.Username = Json.Str(a, "username");
                acc.DisplayName = Json.Str(a, "displayName");
                acc.Email = Json.Str(a, "email");
                acc.Role = Json.Str(a, "role");
                acc.Status = Json.Str(a, "status");
                acc.PasswordHash = Json.Str(a, "passwordHash");
                acc.CreatedAt = Json.Str(a, "createdAt");
                acc.UpdatedAt = Json.Str(a, "updatedAt");
                acc.PasswordChangedAt = Json.Str(a, "passwordChangedAt");
                if (acc.Role.Length == 0) acc.Role = "user";
                if (acc.Status.Length == 0) acc.Status = "active";
                data.Accounts.Add(acc);
            }
            Dictionary<string, object> usage = d.ContainsKey("usage") ? Json.AsObj(d["usage"]) : null;
            if (usage != null)
            {
                foreach (KeyValuePair<string, object> kv in usage)
                {
                    Dictionary<string, object> u = Json.AsObj(kv.Value);
                    if (u == null) continue;
                    UsageRecord rec = new UsageRecord();
                    rec.Username = Json.Str(u, "username");
                    rec.DisplayName = Json.Str(u, "displayName");
                    rec.ImportedAt = Json.Str(u, "importedAt");
                    rec.ExportedAt = Json.Str(u, "exportedAt");
                    rec.BackupId = Json.Str(u, "backupId");
                    rec.AppVersion = Json.Str(u, "appVersion");
                    rec.Markings = (int)Json.Long(u, "markings", 0);
                    rec.Notes = (int)Json.Long(u, "notes", 0);
                    rec.Events = (int)Json.Long(u, "events", 0);
                    rec.AllDayEvents = (int)Json.Long(u, "allDayEvents", 0);
                    rec.TimedEvents = (int)Json.Long(u, "timedEvents", 0);
                    data.Usage[kv.Key.ToLowerInvariant()] = rec;
                }
            }
            foreach (object o in Json.Arr(d, "activity"))
            {
                Dictionary<string, object> e = Json.AsObj(o);
                if (e == null) continue;
                ActivityEntry en = new ActivityEntry();
                en.At = Json.Str(e, "at");
                en.Action = Json.Str(e, "action");
                en.Detail = Json.Str(e, "detail");
                data.Activity.Add(en);
            }
            return data;
        }

        private static Dictionary<string, object> ToDict(AdminData data)
        {
            List<object> accounts = new List<object>();
            foreach (AdminAccount a in data.Accounts)
            {
                accounts.Add(Json.Obj(
                    "id", a.Id, "username", a.Username, "displayName", a.DisplayName, "email", a.Email,
                    "role", a.Role, "status", a.Status, "passwordHash", a.PasswordHash,
                    "createdAt", a.CreatedAt, "updatedAt", a.UpdatedAt, "passwordChangedAt", a.PasswordChangedAt));
            }
            Dictionary<string, object> usage = new Dictionary<string, object>();
            foreach (KeyValuePair<string, UsageRecord> kv in data.Usage)
            {
                UsageRecord u = kv.Value;
                usage[kv.Key] = Json.Obj(
                    "username", u.Username, "displayName", u.DisplayName, "importedAt", u.ImportedAt,
                    "exportedAt", u.ExportedAt, "backupId", u.BackupId, "appVersion", u.AppVersion,
                    "markings", u.Markings, "notes", u.Notes, "events", u.Events,
                    "allDayEvents", u.AllDayEvents, "timedEvents", u.TimedEvents);
            }
            List<object> activity = new List<object>();
            foreach (ActivityEntry e in data.Activity) activity.Add(Json.Obj("at", e.At, "action", e.Action, "detail", e.Detail));
            return Json.Obj(
                "format", Format, "version", Version,
                "adminPasswordHash", data.AdminPasswordHash,
                "adminCreatedAt", data.AdminCreatedAt, "adminPasswordChangedAt", data.AdminPasswordChangedAt,
                "apkUrl", data.ApkUrl, "repoUrl", data.RepoUrl,
                "lastAccountsExportAt", data.LastAccountsExportAt, "accountsDirty", data.AccountsDirty,
                "accounts", accounts, "usage", usage, "activity", activity);
        }

        public void Save()
        {
            string dir = Path.GetDirectoryName(StorePath);
            if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
            string tmp = StorePath + ".tmp";
            string bak = StorePath + ".bak";
            string json = Json.StringifyPretty(ToDict(Data));
            File.WriteAllText(tmp, json, new UTF8Encoding(false));
            if (File.Exists(StorePath))
            {
                try
                {
                    File.Replace(tmp, StorePath, bak, true);
                    try { if (File.Exists(bak)) File.Delete(bak); } catch { }
                }
                catch
                {
                    // Fallback: Original zuerst als Sicherung sichern; Sicherung bleibt fuer Load-Recovery erhalten.
                    string fallbackBak = StorePath + ".replacebak";
                    try
                    {
                        File.Copy(StorePath, fallbackBak, true);
                        // Zweiter Versuch ueber Replace (anderer Backup-Pfad), sonst kontrollierter Copy.
                        try
                        {
                            File.Replace(tmp, StorePath, StorePath + ".bak2", true);
                            try { if (File.Exists(StorePath + ".bak2")) File.Delete(StorePath + ".bak2"); } catch { }
                            try { File.Delete(tmp); } catch { }
                        }
                        catch
                        {
                            File.Copy(tmp, StorePath, true);
                            try { File.Delete(tmp); } catch { }
                        }
                    }
                    catch
                    {
                        if (!File.Exists(StorePath))
                        {
                            File.Move(tmp, StorePath);
                        }
                        else
                        {
                            throw;
                        }
                    }
                }
            }
            else
            {
                File.Move(tmp, StorePath);
            }
        }

        // ------------------------------------------------------------ Protokoll

        public void Log(string action, string detail)
        {
            ActivityEntry e = new ActivityEntry();
            e.At = NowIso();
            e.Action = action ?? "";
            e.Detail = detail ?? "";
            Data.Activity.Insert(0, e);
            while (Data.Activity.Count > MaxActivity) Data.Activity.RemoveAt(Data.Activity.Count - 1);
        }

        public void ClearActivity()
        {
            Data.Activity.Clear();
            Log("Protokoll geleert", "Das Aktivitätsprotokoll wurde geleert.");
            Save();
        }

        // ------------------------------------------------------------ Admin-Passwort

        public void SetupAdmin(string password)
        {
            if (!AdminCrypto.IsPasswordAcceptable(password))
                throw new AdminStoreException("Das Admin-Passwort muss mindestens " + AdminCrypto.MinPasswordLength + " Zeichen lang sein.");
            string now = NowIso();
            Data.AdminPasswordHash = AdminCrypto.Hash(password);
            Data.AdminCreatedAt = now;
            Data.AdminPasswordChangedAt = now;
            Log("Admin-Passwort festgelegt", "Lokales Admin-Passwort eingerichtet (PBKDF2-SHA256, 210.000 Iterationen).");
            Save();
        }

        public bool VerifyAdmin(string password)
        {
            return AdminCrypto.Verify(password, Data.AdminPasswordHash);
        }

        public void ChangeAdminPassword(string currentPassword, string newPassword)
        {
            if (!VerifyAdmin(currentPassword)) throw new AdminStoreException("Das aktuelle Admin-Passwort ist falsch.");
            if (!AdminCrypto.IsPasswordAcceptable(newPassword))
                throw new AdminStoreException("Das neue Admin-Passwort muss mindestens " + AdminCrypto.MinPasswordLength + " Zeichen lang sein.");
            Data.AdminPasswordHash = AdminCrypto.Hash(newPassword);
            Data.AdminPasswordChangedAt = NowIso();
            Log("Admin-Passwort geändert", "Das lokale Admin-Passwort wurde geändert.");
            Save();
        }

        // ------------------------------------------------------------ Konto-Validierung

        private static string Clean(string s) { return s == null ? "" : s.Trim(); }

        public static string ValidateUsername(string raw)
        {
            string u = Clean(raw);
            if (!UsernameRe.IsMatch(u)) throw new AdminStoreException("Ungueltiger Benutzername (3–24 Zeichen: Buchstaben, Zahlen, Punkt, Unterstrich, Bindestrich).");
            return u;
        }

        public static string ValidateDisplayName(string raw, string username)
        {
            string n = Clean(raw);
            if (n.Length == 0) n = username;
            if (n.Length > 60) throw new AdminStoreException("Der Anzeigename ist zu lang (max. 60 Zeichen).");
            return n;
        }

        public static string ValidateEmail(string raw)
        {
            string e = Clean(raw);
            if (e.Length > 120) throw new AdminStoreException("Die E-Mail-Adresse ist zu lang (max. 120 Zeichen).");
            if (e.Length > 0 && (!e.Contains("@") || Regex.IsMatch(e, "\\s"))) throw new AdminStoreException("Bitte gib eine gueltige E-Mail-Adresse an.");
            return e;
        }

        public static string ValidateRole(string raw)
        {
            string r = Clean(raw).ToLowerInvariant();
            if (r != "user" && r != "admin") throw new AdminStoreException("Ungueltige Rolle (erlaubt: Benutzer, Admin).");
            return r;
        }

        public AdminAccount FindByUsername(string username)
        {
            if (string.IsNullOrEmpty(username)) return null;
            return Data.Accounts.FirstOrDefault(a => string.Equals(a.Username, username.Trim(), StringComparison.OrdinalIgnoreCase));
        }

        public AdminAccount FindById(string id)
        {
            return Data.Accounts.FirstOrDefault(a => a.Id == id);
        }

        // ------------------------------------------------------------ Konto-Operationen

        public AdminAccount CreateAccount(string rawUsername, string rawDisplayName, string rawEmail, string rawRole, string password)
        {
            string username = ValidateUsername(rawUsername);
            if (FindByUsername(username) != null) throw new AdminStoreException("Der Benutzername '" + username + "' ist bereits vergeben.");
            string displayName = ValidateDisplayName(rawDisplayName, username);
            string email = ValidateEmail(rawEmail);
            string role = ValidateRole(rawRole);
            if (!AdminCrypto.IsPasswordAcceptable(password)) throw new AdminStoreException("Das Passwort muss mindestens " + AdminCrypto.MinPasswordLength + " Zeichen lang sein.");
            string now = NowIso();
            AdminAccount a = new AdminAccount();
            a.Id = Guid.NewGuid().ToString();
            a.Username = username;
            a.DisplayName = displayName;
            a.Email = email;
            a.Role = role;
            a.Status = "active";
            a.PasswordHash = AdminCrypto.Hash(password);
            a.CreatedAt = now;
            a.UpdatedAt = now;
            a.PasswordChangedAt = now;
            Data.Accounts.Add(a);
            Data.AccountsDirty = true;
            Log("Konto erstellt", "Konto '" + username + "' angelegt (" + (role == "admin" ? "Admin" : "Benutzer") + ").");
            Save();
            return a;
        }

        public void UpdateAccount(string id, string rawDisplayName, string rawEmail, string rawRole)
        {
            AdminAccount a = FindById(id);
            if (a == null) throw new AdminStoreException("Das Konto wurde nicht gefunden.");
            string displayName = ValidateDisplayName(rawDisplayName, a.Username);
            string email = ValidateEmail(rawEmail);
            string role = ValidateRole(rawRole);
            a.DisplayName = displayName;
            a.Email = email;
            a.Role = role;
            a.UpdatedAt = NowIso();
            Data.AccountsDirty = true;
            Log("Konto bearbeitet", "Konto '" + a.Username + "' aktualisiert.");
            Save();
        }

        public void SetStatus(string id, string status)
        {
            AdminAccount a = FindById(id);
            if (a == null) throw new AdminStoreException("Das Konto wurde nicht gefunden.");
            if (status != "active" && status != "disabled") throw new AdminStoreException("Ungueltiger Kontostatus.");
            if (a.Status == status) return;
            a.Status = status;
            a.UpdatedAt = NowIso();
            Data.AccountsDirty = true;
            Log(status == "active" ? "Konto aktiviert" : "Konto deaktiviert", "Konto '" + a.Username + "' " + (status == "active" ? "aktiviert" : "deaktiviert") + ".");
            Save();
        }

        public void ResetPassword(string id, string newPassword)
        {
            AdminAccount a = FindById(id);
            if (a == null) throw new AdminStoreException("Das Konto wurde nicht gefunden.");
            if (!AdminCrypto.IsPasswordAcceptable(newPassword)) throw new AdminStoreException("Das Passwort muss mindestens " + AdminCrypto.MinPasswordLength + " Zeichen lang sein.");
            string now = NowIso();
            a.PasswordHash = AdminCrypto.Hash(newPassword);
            a.PasswordChangedAt = now;
            a.UpdatedAt = now;
            Data.AccountsDirty = true;
            Log("Passwort zurückgesetzt", "Neues Passwort für Konto '" + a.Username + "' gesetzt.");
            Save();
        }

        public void DeleteAccount(string id)
        {
            AdminAccount a = FindById(id);
            if (a == null) throw new AdminStoreException("Das Konto wurde nicht gefunden.");
            Data.Accounts.Remove(a);
            string key = a.Username.ToLowerInvariant();
            if (Data.Usage.ContainsKey(key))
            {
                Data.Usage.Remove(key);
                Log("Konto gelöscht", "Konto '" + a.Username + "' und zugehörige Nutzungsdaten entfernt.");
            }
            else
            {
                Log("Konto gelöscht", "Konto '" + a.Username + "' gelöscht.");
            }
            Data.AccountsDirty = true;
            Save();
        }

        // ------------------------------------------------------------ Export: Kontodatei (fuer die App)

        public Dictionary<string, object> BuildAccountsBundle()
        {
            List<object> accounts = new List<object>();
            foreach (AdminAccount a in Data.Accounts.OrderBy(a => a.Username, StringComparer.OrdinalIgnoreCase))
            {
                accounts.Add(Json.Obj(
                    "username", a.Username, "displayName", a.DisplayName, "email", a.Email,
                    "role", a.Role, "status", a.Status, "passwordHash", a.PasswordHash,
                    "createdAt", a.CreatedAt));
            }
            return Json.Obj("format", "kalender-accounts", "version", 1, "app", "KalenderV1.1 Admin 1.1.0", "exportedAt", NowIso(), "accounts", accounts);
        }

        public void ExportAccountsBundle(string path)
        {
            string json = Json.StringifyPretty(BuildAccountsBundle());
            File.WriteAllText(path, json, new UTF8Encoding(false));
            Data.LastAccountsExportAt = NowIso();
            Data.AccountsDirty = false;
            Log("Kontodatei exportiert", Data.Accounts.Count + " Konto/Konten als kalender-accounts.json exportiert.");
            Save();
        }

        // ------------------------------------------------------------ Export: Zugangsdaten-CSV

        public static string CsvEscape(string s)
        {
            if (s == null) return "";
            bool needsQuote = s.IndexOfAny(new char[] { ';', '"', '\r', '\n' }) >= 0;
            if (!needsQuote) return s;
            return "\"" + s.Replace("\"", "\"\"") + "\"";
        }

        /// <summary>
        /// CSV (Semikolon-getrennt, UTF-8 mit BOM fuer Excel). Enthaelt nur Passwort-Hashes.
        /// Die Spalte "passwort_neu" enthaelt ausschliesslich Passwoerter, die in der aktuellen
        /// Sitzung erzeugt wurden (nur im Arbeitsspeicher, werden nie gespeichert).
        /// </summary>
        public string BuildCredentialsCsv(IDictionary<string, string> sessionPasswords)
        {
            StringBuilder sb = new StringBuilder();
            sb.Append("benutzername;anzeigename;email;rolle;status;passwort_hash;passwort_neu;erstellt_am;geaendert_am;passwort_geaendert_am\r\n");
            foreach (AdminAccount a in Data.Accounts.OrderBy(a => a.Username, StringComparer.OrdinalIgnoreCase))
            {
                string fresh = "";
                if (sessionPasswords != null) sessionPasswords.TryGetValue(a.Username.ToLowerInvariant(), out fresh);
                sb.Append(CsvEscape(a.Username)).Append(';')
                  .Append(CsvEscape(a.DisplayName)).Append(';')
                  .Append(CsvEscape(a.Email)).Append(';')
                  .Append(CsvEscape(a.Role)).Append(';')
                  .Append(CsvEscape(a.Status)).Append(';')
                  .Append(CsvEscape(a.PasswordHash)).Append(';')
                  .Append(CsvEscape(fresh ?? "")).Append(';')
                  .Append(CsvEscape(a.CreatedAt)).Append(';')
                  .Append(CsvEscape(a.UpdatedAt)).Append(';')
                  .Append(CsvEscape(a.PasswordChangedAt)).Append("\r\n");
            }
            return sb.ToString();
        }

        public void ExportCredentialsCsv(string path, IDictionary<string, string> sessionPasswords)
        {
            string csv = BuildCredentialsCsv(sessionPasswords);
            File.WriteAllText(path, csv, new UTF8Encoding(true));
            int fresh = 0;
            if (sessionPasswords != null) fresh = Data.Accounts.Count(a => sessionPasswords.ContainsKey(a.Username.ToLowerInvariant()) && !string.IsNullOrEmpty(sessionPasswords[a.Username.ToLowerInvariant()]));
            Log("Zugangsdaten exportiert", "CSV mit " + Data.Accounts.Count + " Konto/Konten exportiert (" + fresh + " neue Passwörter aus dieser Sitzung).");
            Save();
        }

        // ------------------------------------------------------------ Nutzungsdaten (Backup-Import)

        public UsageRecord ImportUsageBackup(string jsonText)
        {
            if (string.IsNullOrEmpty(jsonText)) throw new AdminStoreException("Die Backup-Datei ist leer.");
            object parsed;
            try { parsed = Json.Parse(jsonText); }
            catch (FormatException) { throw new AdminStoreException("Die Backup-Datei ist keine gueltige JSON-Datei."); }
            Dictionary<string, object> d = Json.AsObj(parsed);
            if (d == null || Json.Str(d, "format") != "kalender-backup") throw new AdminStoreException("Das ist keine gueltige Kalender-Backup-Datei.");
            if (Json.Long(d, "version", -1) != 1) throw new AdminStoreException("Nicht unterstuetzte Backup-Version.");
            Dictionary<string, object> acc = Json.AsObj(d.ContainsKey("account") ? d["account"] : null);
            string username = acc != null ? Json.Str(acc, "username").Trim() : "";
            if (username.Length == 0) throw new AdminStoreException("Die Backup-Datei enthaelt kein Konto.");
            string displayName = acc != null ? Json.Str(acc, "displayName").Trim() : "";
            if (displayName.Length == 0) displayName = username;

            List<object> events = Json.Arr(d, "events");
            int allDay = 0, timed = 0;
            foreach (object o in events)
            {
                Dictionary<string, object> e = Json.AsObj(o);
                if (e != null && Json.Bool(e, "allDay", false)) allDay++; else timed++;
            }
            UsageRecord rec = new UsageRecord();
            rec.Username = username;
            rec.DisplayName = displayName;
            rec.ImportedAt = NowIso();
            rec.ExportedAt = Json.Str(d, "exportedAt");
            rec.BackupId = Json.Str(d, "backupId");
            rec.AppVersion = Json.Str(d, "appVersion");
            rec.Markings = Json.Arr(d, "markings").Count;
            rec.Notes = Json.Arr(d, "notes").Count;
            rec.Events = events.Count;
            rec.AllDayEvents = allDay;
            rec.TimedEvents = timed;
            Data.Usage[username.ToLowerInvariant()] = rec;
            bool known = FindByUsername(username) != null;
            Log("Nutzungsdaten importiert", "Backup von '" + username + "'" + (known ? "" : " (kein lokales Konto)") + ": "
                + rec.Markings + " Markierungen, " + rec.Notes + " Notizen, " + rec.Events + " Termine.");
            Save();
            return rec;
        }

        public UsageRecord UsageFor(AdminAccount account)
        {
            if (account == null) return null;
            UsageRecord rec;
            return Data.Usage.TryGetValue(account.Username.ToLowerInvariant(), out rec) ? rec : null;
        }

        // ------------------------------------------------------------ Einstellungen

        public static string ValidateUrl(string raw)
        {
            string u = Clean(raw);
            if (u.Length == 0) throw new AdminStoreException("Bitte gib eine URL ein.");
            if (!u.StartsWith("https://", StringComparison.OrdinalIgnoreCase) && !u.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
                throw new AdminStoreException("Die URL muss mit https:// oder http:// beginnen.");
            foreach (char c in u)
            {
                if (c <= 0x20 || c > 0x7E)
                    throw new AdminStoreException("Die URL darf nur ASCII-Zeichen ohne Leerzeichen enthalten (Umlaute z. B. als punycode, Umlaute in Pfaden percent-encodiert).");
            }
            if (u.Length > MaxQrUrlBytes)
                throw new AdminStoreException("Die URL ist zu lang für den QR-Code (max. " + MaxQrUrlBytes + " Bytes, Version 10-M).");
            return u;
        }

        public void SetApkUrl(string rawUrl)
        {
            string u = ValidateUrl(rawUrl);
            if (u == Data.ApkUrl) return;
            Data.ApkUrl = u;
            Log("APK-Link geändert", u);
            Save();
        }
    }
}
