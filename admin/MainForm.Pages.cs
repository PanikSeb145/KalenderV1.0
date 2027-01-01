using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Text;
using System.Windows.Forms;

namespace KalenderAdmin
{
    /// <summary>Hauptfenster (Teil 2): Seiten „Konten“ und „QR-Code“.</summary>
    public sealed partial class MainForm
    {
        // Konten
        private TextBox txtSearchAccounts;
        private ComboBox cmbFilterAccounts;
        private Label lblAccountsDirty;
        private int accountSortColumn = 0;
        private bool accountSortAsc = true;
        private Button btnNewAccount, btnEditAccount, btnResetPassword, btnToggleAccount, btnDeleteAccount;
        private Button btnExportBundle, btnExportCsv, btnImportUsage;
        private ListView lvAccounts;
        private Label lblAccountsEmpty, lblAccountsHint, lblAccountsCount;
        private ContextMenuStrip ctxAccounts;
        private ToolStripMenuItem ctxEdit, ctxReset, ctxToggle, ctxDelete;

        // QR-Code
        private CardPanel cardQr, cardQrHint;
        private PictureBox picQr;
        private Label lblQrInfo, lblQrErr;
        private TextBox txtQrUrl;
        private Button btnQrApply, btnQrReset, btnQrCopy, btnQrSave, btnQrOpen, btnQrRepo;

        // ------------------------------------------------------------ Seite: Konten

        private Panel BuildAccountsPage()
        {
            Panel page = new Panel();
            page.Controls.Add(Ui.Title("Konten", 0, 0, 300));
            page.Controls.Add(Ui.Subtitle("Konten lokal verwalten. Passwörter werden nur als PBKDF2-Hash gespeichert – niemals im Klartext.", 0, 36, 700, 22));
            lblAccountsCount = Ui.Label("", 0, 6, 280, 24, Ui.F(9f, false), Ui.Muted, ContentAlignment.MiddleRight);
            page.Controls.Add(lblAccountsCount);

            txtSearchAccounts = Ui.Input(0, 68, 200, 34, false);
            txtSearchAccounts.TextChanged += delegate { RefreshAccountsList(); };
            page.Controls.Add(txtSearchAccounts);

            cmbFilterAccounts = new ComboBox();
            cmbFilterAccounts.DropDownStyle = ComboBoxStyle.DropDownList;
            cmbFilterAccounts.Font = Ui.F(9.2f, false);
            cmbFilterAccounts.Items.AddRange(new object[] { "Alle Konten", "Nur aktive", "Deaktivierte", "Nur Admins" });
            cmbFilterAccounts.SelectedIndex = 0;
            cmbFilterAccounts.Location = new Point(Ui.S(206), Ui.S(70));
            cmbFilterAccounts.Size = new Size(Ui.S(150), Ui.S(30));
            cmbFilterAccounts.SelectedIndexChanged += delegate { RefreshAccountsList(); };
            page.Controls.Add(cmbFilterAccounts);

            lblAccountsDirty = Ui.Label("", 370, 72, 520, 28, Ui.F(8.6f, false), Ui.Warn, ContentAlignment.MiddleLeft);
            page.Controls.Add(lblAccountsDirty);

            btnNewAccount = Ui.Button("+ Neues Konto", 0, 108, 132, 36, "primary");
            btnNewAccount.Click += delegate { NewAccount(); };
            page.Controls.Add(btnNewAccount);

            btnEditAccount = Ui.Button("Bearbeiten", 140, 108, 98, 36, "secondary");
            btnEditAccount.Click += delegate { EditSelectedAccount(); };
            page.Controls.Add(btnEditAccount);

            btnResetPassword = Ui.Button("Passwort zurücksetzen", 246, 108, 164, 36, "secondary");
            btnResetPassword.Click += delegate { ResetSelectedPassword(); };
            page.Controls.Add(btnResetPassword);

            btnToggleAccount = Ui.Button("Deaktivieren", 418, 108, 112, 36, "secondary");
            btnToggleAccount.Click += delegate { ToggleSelectedAccount(); };
            page.Controls.Add(btnToggleAccount);

            btnExportBundle = Ui.Button("Kontodatei exportieren (JSON)", 0, 150, 206, 36, "soft");
            btnExportBundle.Click += delegate { ExportAccountsBundle(); };
            page.Controls.Add(btnExportBundle);

            btnExportCsv = Ui.Button("Zugangsdaten-CSV exportieren", 214, 150, 196, 36, "soft");
            btnExportCsv.Click += delegate { ExportCredentialsCsv(); };
            page.Controls.Add(btnExportCsv);

            btnImportUsage = Ui.Button("Nutzungsdaten importieren (Backup)", 418, 150, 226, 36, "soft");
            btnImportUsage.Click += delegate { ImportUsageBackup(); };
            page.Controls.Add(btnImportUsage);

            btnDeleteAccount = Ui.Button("Konto löschen", 652, 150, 120, 36, "danger");
            btnDeleteAccount.Click += delegate { DeleteSelectedAccount(); };
            page.Controls.Add(btnDeleteAccount);

            lvAccounts = new ListView();
            Ui.StyleList(lvAccounts);
            lvAccounts.Columns.Add("Benutzername", 122);
            lvAccounts.Columns.Add("Anzeigename", 150);
            lvAccounts.Columns.Add("E-Mail", 190);
            lvAccounts.Columns.Add("Rolle", 70);
            lvAccounts.Columns.Add("Status", 86);
            lvAccounts.Columns.Add("Passwort geändert", 132);
            lvAccounts.Columns.Add("Nutzung (M/N/T)", 110);
            lvAccounts.ShowItemToolTips = true;
            lvAccounts.HeaderStyle = ColumnHeaderStyle.Clickable;
            lvAccounts.ColumnClick += LvAccounts_ColumnClick;
            lvAccounts.SelectedIndexChanged += delegate { UpdateAccountButtons(); };
            lvAccounts.DoubleClick += delegate { EditSelectedAccount(); };
            lvAccounts.KeyDown += delegate(object s, KeyEventArgs e)
            {
                if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; EditSelectedAccount(); }
            };

            ctxAccounts = new ContextMenuStrip();
            ctxEdit = new ToolStripMenuItem("Bearbeiten");
            ctxEdit.Click += delegate { EditSelectedAccount(); };
            ctxReset = new ToolStripMenuItem("Passwort zurücksetzen");
            ctxReset.Click += delegate { ResetSelectedPassword(); };
            ctxToggle = new ToolStripMenuItem("Deaktivieren");
            ctxToggle.Click += delegate { ToggleSelectedAccount(); };
            ctxDelete = new ToolStripMenuItem("Konto löschen");
            ctxDelete.Click += delegate { DeleteSelectedAccount(); };
            ctxAccounts.Items.Add(ctxEdit);
            ctxAccounts.Items.Add(ctxReset);
            ctxAccounts.Items.Add(ctxToggle);
            ctxAccounts.Items.Add(new ToolStripSeparator());
            ctxAccounts.Items.Add(ctxDelete);
            ctxAccounts.Opening += delegate(object s, System.ComponentModel.CancelEventArgs e)
            {
                AdminAccount a = SelectedAccount();
                if (a == null) { e.Cancel = true; return; }
                ctxToggle.Text = a.IsActive ? "Deaktivieren" : "Aktivieren";
            };
            lvAccounts.ContextMenuStrip = ctxAccounts;
            lvAccounts.MouseDown += delegate(object s, MouseEventArgs e)
            {
                if (e.Button == MouseButtons.Right)
                {
                    ListViewHitTestInfo hit = lvAccounts.HitTest(e.Location);
                    if (hit.Item != null)
                    {
                        lvAccounts.FocusedItem = hit.Item;
                        hit.Item.Selected = true;
                    }
                }
            };
            page.Controls.Add(lvAccounts);

            lblAccountsEmpty = Ui.Label("", 0, 0, 100, 100, Ui.F(10f, false), Ui.Muted, ContentAlignment.MiddleCenter);
            lblAccountsEmpty.BackColor = Color.White;
            lblAccountsEmpty.Visible = false;
            page.Controls.Add(lblAccountsEmpty);

            lblAccountsHint = Ui.Label("Doppelklick = Bearbeiten · „Deaktiviert“ sperrt die Anmeldung in der App · Die App übernimmt Änderungen nach dem Kontodatei-Export.", 0, 0, 100, 20, Ui.F(8.4f, false), Ui.Muted, ContentAlignment.MiddleLeft);
            page.Controls.Add(lblAccountsHint);

            page.Resize += delegate { LayoutAccounts(); };
            return page;
        }

        private void LayoutAccounts()
        {
            if (pages == null || pages[1] == null || lvAccounts == null) return;
            Panel page = pages[1];
            int W = page.ClientSize.Width, H = page.ClientSize.Height;
            if (W <= 0 || H <= 0) return;
            lblAccountsCount.Location = new Point(Math.Max(0, W - Ui.S(290)), Ui.S(6));
            lblAccountsCount.Size = new Size(Ui.S(290), Ui.S(24));
            if (txtSearchAccounts != null) { txtSearchAccounts.Location = new Point(0, Ui.S(68)); txtSearchAccounts.Size = new Size(Ui.S(200), Ui.S(34)); }
            if (cmbFilterAccounts != null) { cmbFilterAccounts.Location = new Point(Ui.S(206), Ui.S(70)); cmbFilterAccounts.Size = new Size(Ui.S(150), Ui.S(30)); }
            if (lblAccountsDirty != null) { lblAccountsDirty.Location = new Point(Ui.S(364), Ui.S(72)); lblAccountsDirty.Size = new Size(Math.Max(Ui.S(120), W - Ui.S(364)), Ui.S(28)); }
            int hintH = Ui.S(20);
            int listY = Ui.S(196);
            int listH = Math.Max(Ui.S(80), H - listY - hintH - Ui.S(6));
            lvAccounts.Location = new Point(0, listY);
            lvAccounts.Size = new Size(W, listH);
            int fixedW = Ui.S(122 + 152 + 70 + 86 + 134 + 110); // ohne E-Mail-Spalte
            lvAccounts.Columns[2].Width = Math.Max(Ui.S(110), W - fixedW - 4);
            lblAccountsEmpty.Location = new Point(0, listY + Ui.S(34));
            lblAccountsEmpty.Size = new Size(W, Math.Max(Ui.S(40), listH - Ui.S(34)));
            lblAccountsHint.Location = new Point(0, H - hintH);
            lblAccountsHint.Size = new Size(W, hintH);
            if (lblAccountsEmpty.Visible) lblAccountsEmpty.BringToFront();
        }

        private string SelectedAccountId()
        {
            if (lvAccounts == null || lvAccounts.SelectedItems.Count == 0) return null;
            return lvAccounts.SelectedItems[0].Tag as string;
        }

        private AdminAccount SelectedAccount()
        {
            string id = SelectedAccountId();
            return id == null ? null : store.FindById(id);
        }

        private void RefreshAccounts()
        {
            RefreshAccountsList();
        }

        private void LvAccounts_ColumnClick(object sender, ColumnClickEventArgs e)
        {
            if (e.Column == accountSortColumn) accountSortAsc = !accountSortAsc;
            else { accountSortColumn = e.Column; accountSortAsc = true; }
            UpdateAccountSortIndicators();
            RefreshAccountsList();
        }

        private void UpdateAccountSortIndicators()
        {
            if (lvAccounts == null) return;
            string[] names = new string[] { "Benutzername", "Anzeigename", "E-Mail", "Rolle", "Status", "Passwort geändert", "Nutzung (M/N/T)" };
            for (int i = 0; i < lvAccounts.Columns.Count && i < names.Length; i++)
            {
                string n = names[i];
                if (i == accountSortColumn) n += accountSortAsc ? " ▲" : " ▼";
                lvAccounts.Columns[i].Text = n;
            }
        }

        private int CompareAccounts(AdminAccount a, AdminAccount b)
        {
            int r = 0;
            switch (accountSortColumn)
            {
                case 1: r = StringComparer.CurrentCultureIgnoreCase.Compare(a.DisplayName ?? "", b.DisplayName ?? ""); break;
                case 2: r = StringComparer.CurrentCultureIgnoreCase.Compare(a.Email ?? "", b.Email ?? ""); break;
                case 3: r = StringComparer.CurrentCultureIgnoreCase.Compare(a.Role ?? "", b.Role ?? ""); break;
                case 4: r = StringComparer.CurrentCultureIgnoreCase.Compare(a.Status ?? "", b.Status ?? ""); break;
                case 5: r = StringComparer.Ordinal.Compare(a.PasswordChangedAt ?? "", b.PasswordChangedAt ?? ""); break;
                case 6:
                    UsageRecord ua = store.UsageFor(a); UsageRecord ub = store.UsageFor(b);
                    int ta = ua == null ? -1 : ua.Total; int tb = ub == null ? -1 : ub.Total;
                    r = ta.CompareTo(tb); break;
                default: r = StringComparer.CurrentCultureIgnoreCase.Compare(a.Username ?? "", b.Username ?? ""); break;
            }
            if (r == 0) r = StringComparer.CurrentCultureIgnoreCase.Compare(a.Username ?? "", b.Username ?? "");
            return accountSortAsc ? r : -r;
        }

        private void RefreshAccountsList()
        {
            if (lvAccounts == null) return;
            string selId = SelectedAccountId();
            string q = txtSearchAccounts.Text == null ? "" : txtSearchAccounts.Text.Trim().ToLowerInvariant();
            string filter = (cmbFilterAccounts != null && cmbFilterAccounts.SelectedItem != null) ? cmbFilterAccounts.SelectedItem.ToString() : "Alle Konten";
            lvAccounts.BeginUpdate();
            lvAccounts.Items.Clear();
            int shown = 0;
            List<AdminAccount> items = store.Data.Accounts.ToList();
            items.Sort(CompareAccounts);
            foreach (AdminAccount a in items)
            {
                bool matchesFilter = true;
                if (filter == "Nur aktive") matchesFilter = a.IsActive;
                else if (filter == "Deaktivierte") matchesFilter = !a.IsActive;
                else if (filter == "Nur Admins") matchesFilter = a.Role == "admin";
                if (!matchesFilter) continue;
                if (q.Length > 0 && !( (a.Username ?? "").ToLowerInvariant().Contains(q) || (a.DisplayName ?? "").ToLowerInvariant().Contains(q) || (a.Email ?? "").ToLowerInvariant().Contains(q) )) continue;
                UsageRecord u = store.UsageFor(a);
                ListViewItem it = new ListViewItem(a.Username);
                it.SubItems.Add(a.DisplayName);
                it.SubItems.Add(a.Email.Length > 0 ? a.Email : "–");
                it.SubItems.Add(a.Role == "admin" ? "Admin" : "Benutzer");
                it.SubItems.Add(a.IsActive ? "Aktiv" : "Deaktiviert");
                it.SubItems.Add(AdminStore.DisplayDate(a.PasswordChangedAt));
                it.SubItems.Add(u == null ? "–" : (u.Markings + " / " + u.Notes + " / " + u.Events));
                it.Tag = a.Id;
                it.ForeColor = a.IsActive ? Ui.TextCol : Ui.Muted;
                it.ToolTipText = a.Username + " · erstellt " + AdminStore.DisplayDate(a.CreatedAt)
                    + (u != null ? " · Nutzung importiert " + AdminStore.DisplayDate(u.ImportedAt) : " · keine Nutzungsdaten importiert");
                lvAccounts.Items.Add(it);
                shown++;
                if (selId != null && a.Id == selId)
                {
                    it.Selected = true;
                    it.Focused = true;
                }
            }
            lvAccounts.EndUpdate();
            UpdateAccountSortIndicators();

            int total = store.Data.Accounts.Count;
            int active = store.Data.Accounts.Count(x => x.IsActive);
            lblAccountsCount.Text = total + (total == 1 ? " Konto" : " Konten") + " · " + active + " aktiv · " + (total - active) + " deaktiviert";
            if (lblAccountsDirty != null)
            {
                bool dirty = store != null && store.Data != null && store.Data.AccountsDirty && store.Data.Accounts.Count > 0;
                if (dirty)
                {
                    string since = string.IsNullOrEmpty(store.Data.LastAccountsExportAt) ? "noch nie exportiert" : "letzter Export: " + AdminStore.DisplayDate(store.Data.LastAccountsExportAt);
                    lblAccountsDirty.Text = "Änderungen noch nicht als Kontodatei exportiert (" + since + ").";
                }
                else
                {
                    lblAccountsDirty.Text = "";
                }
            }
            lblAccountsEmpty.Visible = shown == 0;
            lblAccountsEmpty.Text = total == 0
                ? "Noch keine Konten.\n\nLege mit „+ Neues Konto“ das erste Konto an."
                : "Keine Konten gefunden.\n\nPasse Suche/Filter an oder lege ein neues Konto an.";
            if (lblAccountsEmpty.Visible) lblAccountsEmpty.BringToFront();
            UpdateAccountButtons();
        }

        private void UpdateAccountButtons()
        {
            if (btnEditAccount == null) return;
            AdminAccount a = SelectedAccount();
            bool has = a != null;
            btnEditAccount.Enabled = has;
            btnResetPassword.Enabled = has;
            btnToggleAccount.Enabled = has;
            btnDeleteAccount.Enabled = has;
            btnToggleAccount.Text = has && !a.IsActive ? "Aktivieren" : "Deaktivieren";
            if (ctxToggle != null) ctxToggle.Text = has && !a.IsActive ? "Aktivieren" : "Deaktivieren";
        }

        private void ShowError(string title, Exception ex)
        {
            MessageBox.Show(this, ex.Message, title, MessageBoxButtons.OK, MessageBoxIcon.Error);
        }

        private void NewAccount()
        {
            using (AccountDialog dlg = new AccountDialog(store, null))
            {
                if (dlg.ShowDialog(this) != DialogResult.OK || dlg.ResultAccount == null) return;
                AdminAccount acc = dlg.ResultAccount;
                sessionPasswords[acc.Username.ToLowerInvariant()] = dlg.PlainPassword;
                RefreshAccountsList();
                SetStatus("Konto „" + acc.Username + "“ erstellt.", Ui.Success);
                MessageBox.Show(this,
                    "Konto „" + acc.Username + "“ wurde erstellt.\n\nStartpasswort: " + dlg.PlainPassword
                    + "\n\nWichtig: Das Passwort wird nur als Hash gespeichert. Teile es jetzt mit oder exportiere die Zugangsdaten-CSV – im Klartext erscheint es nur in dieser Sitzung.",
                    "Konto erstellt", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
        }

        private void EditSelectedAccount()
        {
            AdminAccount a = SelectedAccount();
            if (a == null) return;
            using (AccountDialog dlg = new AccountDialog(store, a))
            {
                if (dlg.ShowDialog(this) != DialogResult.OK) return;
                RefreshAccountsList();
                SetStatus("Konto „" + a.Username + "“ aktualisiert.", Ui.Success);
            }
        }

        private void ToggleSelectedAccount()
        {
            AdminAccount a = SelectedAccount();
            if (a == null) return;
            bool deactivate = a.IsActive;
            if (deactivate)
            {
                DialogResult r = MessageBox.Show(this,
                    "Konto „" + a.Username + "“ deaktivieren?\n\nDie Anmeldung in der App wird nach dem nächsten Kontodatei-Export gesperrt. Die Daten des Kontos bleiben erhalten und sind nach erneuter Aktivierung wieder zugänglich.",
                    "Konto deaktivieren", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2);
                if (r != DialogResult.Yes) return;
            }
            try
            {
                store.SetStatus(a.Id, deactivate ? "disabled" : "active");
                RefreshAccountsList();
                SetStatus("Konto „" + a.Username + "“ " + (deactivate ? "deaktiviert" : "aktiviert") + ".", Ui.Success);
            }
            catch (Exception ex) { ShowError("Status ändern", ex); }
        }

        private void ResetSelectedPassword()
        {
            AdminAccount a = SelectedAccount();
            if (a == null) return;
            using (PasswordDialog dlg = new PasswordDialog(store, a))
            {
                if (dlg.ShowDialog(this) != DialogResult.OK) return;
                sessionPasswords[a.Username.ToLowerInvariant()] = dlg.NewPassword;
                RefreshAccountsList();
                SetStatus("Neues Passwort für „" + a.Username + "“ gespeichert.", Ui.Success);
                MessageBox.Show(this,
                    "Neues Passwort für „" + a.Username + "“:\n\n" + dlg.NewPassword
                    + "\n\nEs wird nur als Hash gespeichert, gilt nach dem nächsten Kontodatei-Export in der App und erscheint nur in dieser Sitzung in der CSV.",
                    "Passwort zurückgesetzt", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
        }

        private void DeleteSelectedAccount()
        {
            AdminAccount a = SelectedAccount();
            if (a == null) return;
            DialogResult r = MessageBox.Show(this,
                "Konto „" + a.Username + "“ endgültig löschen?\n\nDas Konto und zugehörige importierte Nutzungsdaten werden aus der Admin-Datei entfernt. In der App werden Konten, die nicht mehr in der Kontodatei stehen, beim nächsten Import deaktiviert.",
                "Konto löschen", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
            if (r != DialogResult.Yes) return;
            try
            {
                store.DeleteAccount(a.Id);
                sessionPasswords.Remove(a.Username.ToLowerInvariant());
                RefreshAccountsList();
                SetStatus("Konto „" + a.Username + "“ gelöscht.", Ui.Success);
            }
            catch (Exception ex) { ShowError("Konto löschen", ex); }
        }

        private void ExportAccountsBundle()
        {
            if (store.Data.Accounts.Count == 0)
            {
                MessageBox.Show(this, "Es gibt noch keine Konten zum Exportieren.", "Kontodatei exportieren", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            using (SaveFileDialog dlg = new SaveFileDialog())
            {
                dlg.Title = "Kontodatei exportieren";
                dlg.Filter = "Kalender-Kontodatei (*.json)|*.json|Alle Dateien (*.*)|*.*";
                dlg.FileName = "kalender-accounts.json";
                dlg.DefaultExt = "json";
                dlg.AddExtension = true;
                dlg.OverwritePrompt = true;
                try { dlg.InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments); } catch (Exception) { }
                if (dlg.ShowDialog(this) != DialogResult.OK) return;
                try
                {
                    store.ExportAccountsBundle(dlg.FileName);
                    RefreshAccountsList();
                    SetStatus("Kontodatei exportiert: " + dlg.FileName, Ui.Success);
                    MessageBox.Show(this,
                        "Kontodatei exportiert (" + store.Data.Accounts.Count + " Konten):\n" + dlg.FileName
                        + "\n\nImport in der App: Einstellungen → Konten & Daten → Kontodatei importieren."
                        + "\n\nHinweis: Konten, die nicht in der Datei stehen, werden in der App deaktiviert. Status und Passwort-Hashes werden übernommen.",
                        "Kontodatei exportiert", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                catch (Exception ex) { ShowError("Kontodatei exportieren", ex); }
            }
        }

        private void ExportCredentialsCsv()
        {
            if (store.Data.Accounts.Count == 0)
            {
                MessageBox.Show(this, "Es gibt noch keine Konten für den CSV-Export.", "Zugangsdaten-CSV exportieren", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            using (SaveFileDialog dlg = new SaveFileDialog())
            {
                dlg.Title = "Zugangsdaten-CSV exportieren";
                dlg.Filter = "CSV-Datei (Semikolon, Excel) (*.csv)|*.csv|Alle Dateien (*.*)|*.*";
                dlg.FileName = "kalender-zugangsdaten.csv";
                dlg.DefaultExt = "csv";
                dlg.AddExtension = true;
                dlg.OverwritePrompt = true;
                try { dlg.InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments); } catch (Exception) { }
                if (dlg.ShowDialog(this) != DialogResult.OK) return;
                try
                {
                    store.ExportCredentialsCsv(dlg.FileName, sessionPasswords);
                    int fresh = store.Data.Accounts.Count(a => sessionPasswords.ContainsKey(a.Username.ToLowerInvariant()) && !string.IsNullOrEmpty(sessionPasswords[a.Username.ToLowerInvariant()]));
                    RefreshAccountsList();
                    SetStatus("Zugangsdaten-CSV exportiert: " + dlg.FileName, Ui.Success);
                    MessageBox.Show(this,
                        "Zugangsdaten-CSV exportiert (" + store.Data.Accounts.Count + " Konten, " + fresh + " neue Passwörter aus dieser Sitzung):\n" + dlg.FileName
                        + "\n\nDie CSV ist UTF-8 mit BOM und Semikolon-getrennt (für Excel). Sie enthält Passwort-Hashes und – nur für in dieser Sitzung erzeugte Passwörter – Klartext in der Spalte „passwort_neu“."
                        + "\n\nSicher aufbewahren und nach der Weitergabe löschen!",
                        "Zugangsdaten-CSV exportiert", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                catch (Exception ex) { ShowError("Zugangsdaten-CSV exportieren", ex); }
            }
        }

        private void ImportUsageBackup()
        {
            using (OpenFileDialog dlg = new OpenFileDialog())
            {
                dlg.Title = "Nutzungsdaten importieren (Backup der App)";
                dlg.Filter = "Kalender-Backup (*.json)|*.json|Alle Dateien (*.*)|*.*";
                dlg.CheckFileExists = true;
                dlg.Multiselect = true;
                try { dlg.InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments); } catch (Exception) { }
                if (dlg.ShowDialog(this) != DialogResult.OK) return;
                int ok = 0;
                List<string> lines = new List<string>();
                foreach (string fileName in dlg.FileNames)
                {
                    try
                    {
                        FileInfo fi = new FileInfo(fileName);
                        if (fi.Length > 6 * 1024 * 1024)
                        {
                            lines.Add("- " + Path.GetFileName(fileName) + ": zu groß (max. 6 MB).");
                            continue;
                        }
                        string text = File.ReadAllText(fileName, Encoding.UTF8);
                        UsageRecord rec = store.ImportUsageBackup(text);
                        ok++;
                        bool known = store.FindByUsername(rec.Username) != null;
                        lines.Add("- " + Path.GetFileName(fileName) + ": " + rec.Username + " (" + rec.Markings + " Markierungen, " + rec.Notes + " Notizen, " + rec.Events + " Termine)" + (known ? "" : " [kein lokales Konto]"));
                    }
                    catch (Exception ex)
                    {
                        string msg = ex.Message;
                        if (msg == null || msg.Trim().Length == 0) msg = ex.GetType().Name;
                        lines.Add("- " + Path.GetFileName(fileName) + ": " + msg);
                    }
                }
                RefreshAccountsList();
                SetStatus(ok + " Nutzungs-Backup(s) importiert.", ok > 0 ? Ui.Success : Ui.Muted);
                MessageBox.Show(this,
                    "Nutzungs-Backups importiert: " + ok + " von " + dlg.FileNames.Length + "\n\n" + string.Join("\n", lines.ToArray()),
                    "Nutzungsdaten importiert", MessageBoxButtons.OK, ok > 0 ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
            }
        }

        // ------------------------------------------------------------ Seite: QR-Code

        private Panel BuildQrPage()
        {
            Panel page = new Panel();
            page.Controls.Add(Ui.Title("QR-Code für den APK-Download", 0, 0, 600));
            page.Controls.Add(Ui.Subtitle("Scannen öffnet den Download-Link zur KalenderV1.1-APK. Der QR-Code wird lokal erzeugt (Byte-Modus, Fehlerkorrektur M) – ohne Internetverbindung.", 0, 36, 860, 22));

            cardQr = Ui.NewCard(0, 72, 404, 452);
            picQr = new PictureBox();
            picQr.Location = new Point(32, 22);
            picQr.Size = new Size(340, 340);
            picQr.BackColor = Color.White;
            picQr.SizeMode = PictureBoxSizeMode.CenterImage;
            cardQr.Controls.Add(picQr);
            lblQrInfo = Ui.Label("", 20, 376, 364, 60, Ui.F(8.6f, false), Ui.Muted, ContentAlignment.TopCenter);
            cardQr.Controls.Add(lblQrInfo);
            page.Controls.Add(cardQr);

            const int x = 428;
            page.Controls.Add(Ui.Label("Download-URL (APK)", x, 78, 300, 18, Ui.F(9f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            txtQrUrl = Ui.Input(x, 100, 400, 34, false);
            txtQrUrl.Font = Ui.F(9.6f, false);
            txtQrUrl.KeyDown += delegate(object s, KeyEventArgs e)
            {
                if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; ApplyQrUrl(); }
            };
            page.Controls.Add(txtQrUrl);
            lblQrErr = Ui.Label("", x, 140, 400, 38, Ui.F(8.8f, false), Ui.Danger, ContentAlignment.TopLeft);
            page.Controls.Add(lblQrErr);

            btnQrApply = Ui.Button("QR-Code aktualisieren", x, 184, 176, 38, "primary");
            btnQrApply.Click += delegate { ApplyQrUrl(); };
            page.Controls.Add(btnQrApply);
            btnQrReset = Ui.Button("Standard-URL", x + 184, 184, 136, 38, "secondary");
            btnQrReset.Click += delegate { ResetQrUrl(); };
            page.Controls.Add(btnQrReset);

            btnQrSave = Ui.Button("Als PNG speichern", x, 230, 176, 38, "soft");
            btnQrSave.Click += delegate { SaveQrPng(); };
            page.Controls.Add(btnQrSave);
            btnQrCopy = Ui.Button("Link kopieren", x + 184, 230, 136, 38, "secondary");
            btnQrCopy.Click += delegate { CopyQrUrl(); };
            page.Controls.Add(btnQrCopy);

            btnQrOpen = Ui.Button("Im Browser öffnen", x, 276, 176, 38, "secondary");
            btnQrOpen.Click += delegate { OpenQrUrl(); };
            page.Controls.Add(btnQrOpen);
            btnQrRepo = Ui.Button("Projektseite öffnen", x + 184, 276, 148, 38, "secondary");
            btnQrRepo.Click += delegate { OpenExternal(store.Data.RepoUrl, "Projektseite"); };
            page.Controls.Add(btnQrRepo);

            cardQrHint = Ui.NewCard(x, 332, 400, 192);
            cardQrHint.Controls.Add(Ui.Label("Hinweise", 18, 12, 300, 22, Ui.F(11.5f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            Label hint = Ui.Label("• Standard ist der Link auf das neueste GitHub-Release (KalenderV1.1.apk).\n• Eigene Download-Quelle: URL ändern und „QR-Code aktualisieren“ klicken (max. 213 Bytes, nur ASCII).\n• „Als PNG speichern“ erzeugt ein druckfähiges Bild (12 Pixel pro Modul, 4 Module Ruhezone).\n• Der Link wird lokal in der Admin-Datei gespeichert; die App selbst braucht kein Internet.", 18, 38, 364, 146, Ui.F(8.5f, false), Ui.Muted, ContentAlignment.TopLeft);
            hint.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Bottom;
            cardQrHint.Controls.Add(hint);
            page.Controls.Add(cardQrHint);

            page.Resize += delegate { LayoutQr(); };
            return page;
        }

        private void LayoutQr()
        {
            if (pages == null || pages[2] == null || cardQrHint == null) return;
            Panel page = pages[2];
            int W = page.ClientSize.Width, H = page.ClientSize.Height;
            if (W <= 0 || H <= 0) return;
            const int designX = 428;
            int x = Ui.S(designX);
            // QR-Karte (linke Spalte) an die verfuegbare Hoehe anpassen, damit sie auch auf
            // kleinen Bildschirmen (z. B. 1366x768 oder 150 %-Skalierung) nicht abgeschnitten wird.
            int top = Ui.S(72);
            int avail = Math.Max(Ui.S(240), H - top);
            int cardW = Ui.S(404);
            int box = Math.Min(Ui.S(340), avail - Ui.S(112));
            if (box < Ui.S(150)) box = Math.Max(Ui.S(96), avail - Ui.S(96));
            int cardH = avail;
            if (box >= Ui.S(340))
            {
                box = Ui.S(340);
                cardH = Math.Min(avail, Ui.S(452));
            }
            cardQr.Location = new Point(0, top);
            cardQr.Size = new Size(cardW, cardH);
            picQr.Size = new Size(box, box);
            picQr.Location = new Point(Ui.S(32) + Math.Max(0, (cardW - Ui.S(64) - box) / 2), Ui.S(22));
            lblQrInfo.Location = new Point(Ui.S(20), picQr.Bottom + Ui.S(10));
            lblQrInfo.Size = new Size(cardW - Ui.S(40), Math.Max(Ui.S(40), cardH - picQr.Bottom - Ui.S(14)));

            int rightW = Math.Max(Ui.S(260), W - x);
            txtQrUrl.Location = new Point(x, Ui.S(100));
            txtQrUrl.Width = rightW;
            lblQrErr.Location = new Point(x, Ui.S(140));
            lblQrErr.Width = rightW;
            cardQrHint.Location = new Point(x, Ui.S(332));
            cardQrHint.Width = rightW;
            cardQrHint.Height = Math.Max(Ui.S(120), H - cardQrHint.Top - Ui.S(2));
        }

        private void RefreshQr()
        {
            if (txtQrUrl == null) return;
            txtQrUrl.Text = store.Data.ApkUrl;
            lblQrErr.Text = "";
            RenderQrImage();
        }

        private void ClearQrImage()
        {
            if (picQr.Image != null)
            {
                Image old = picQr.Image;
                picQr.Image = null;
                old.Dispose();
            }
        }

        private void RenderQrImage()
        {
            string url = store.Data.ApkUrl;
            try
            {
                QrCode.QrResult qr = QrCode.Encode(url);
                int total = qr.Size + 8;
                int box = picQr.Width > 0 ? picQr.Width : 340;
                int scale = Math.Max(2, box / total);
                ClearQrImage();
                picQr.Image = QrCode.Render(url, scale);
                int bytes = Encoding.UTF8.GetByteCount(url);
                lblQrInfo.Text = "Version " + qr.Version + " · " + qr.Size + " × " + qr.Size + " Module · " + bytes + " Bytes\nMaske " + qr.Mask + " · Fehlerkorrektur-Level M · Vorschau " + (total * scale) + " px";
                lblQrErr.Text = "";
            }
            catch (Exception ex)
            {
                ClearQrImage();
                lblQrInfo.Text = "";
                lblQrErr.Text = ex.Message;
            }
        }

        private void ApplyQrUrl()
        {
            try
            {
                store.SetApkUrl(txtQrUrl.Text);
                txtQrUrl.Text = store.Data.ApkUrl;
                lblQrErr.Text = "";
                RenderQrImage();
                SetStatus("QR-Code aktualisiert für: " + store.Data.ApkUrl, Ui.Success);
            }
            catch (AdminStoreException ex)
            {
                lblQrErr.Text = ex.Message;
            }
            catch (Exception ex)
            {
                lblQrErr.Text = "Unerwarteter Fehler: " + ex.Message;
            }
        }

        private void ResetQrUrl()
        {
            txtQrUrl.Text = AdminStore.DefaultApkUrl;
            ApplyQrUrl();
        }

        private void CopyQrUrl()
        {
            try
            {
                Clipboard.SetText(store.Data.ApkUrl);
                SetStatus("Download-Link in die Zwischenablage kopiert.", Ui.Success);
            }
            catch (Exception ex)
            {
                lblQrErr.Text = "Kopieren nicht möglich: " + ex.Message;
            }
        }

        private void OpenExternalUrl(string url, out string error)
        {
            error = null;
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(url);
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                error = ex.Message;
            }
        }

        private void OpenExternal(string url, string what)
        {
            string err;
            OpenExternalUrl(url, out err);
            if (err != null) lblQrErr.Text = what + " konnte nicht geöffnet werden: " + err;
        }

        private void OpenQrUrl()
        {
            OpenExternal(store.Data.ApkUrl, "Link");
        }

        private void SaveQrPng()
        {
            try
            {
                QrCode.QrResult qr = QrCode.Encode(store.Data.ApkUrl);
                using (SaveFileDialog dlg = new SaveFileDialog())
                {
                    dlg.Title = "QR-Code als PNG speichern";
                    dlg.Filter = "PNG-Bild (*.png)|*.png|Alle Dateien (*.*)|*.*";
                    dlg.FileName = "kalender-apk-qr.png";
                    dlg.DefaultExt = "png";
                    dlg.AddExtension = true;
                    dlg.OverwritePrompt = true;
                    try { dlg.InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments); } catch (Exception) { }
                    if (dlg.ShowDialog(this) != DialogResult.OK) return;
                    using (Bitmap bmp = QrCode.Render(store.Data.ApkUrl, 12))
                    {
                        bmp.Save(dlg.FileName, ImageFormat.Png);
                    }
                    store.Log("QR-Code gespeichert", dlg.FileName + " (Version " + qr.Version + ", " + qr.Size + " × " + qr.Size + " Module)");
                    store.Save();
                    SetStatus("QR-Code als PNG gespeichert: " + dlg.FileName, Ui.Success);
                    MessageBox.Show(this, "QR-Code gespeichert:\n" + dlg.FileName + "\n\n" + qr.Size + " × " + qr.Size + " Module (Version " + qr.Version + "), 12 Pixel pro Modul, 4 Module Ruhezone.", "QR-Code", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
            }
            catch (Exception ex)
            {
                lblQrErr.Text = "Speichern fehlgeschlagen: " + ex.Message;
            }
        }
    }
}
