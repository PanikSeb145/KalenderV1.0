using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace KalenderAdmin
{
    /// <summary>Hauptfenster der KalenderV1.0-Admin-Anwendung (Teil 1: Rahmen, Anmeldung, Übersicht, Aktivität).</summary>
    public sealed partial class MainForm : Form
    {
        private const int HeaderH = 64;
        private const int StatusH = 28;
        private const int SidebarW = 212;

        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageW")]
        private static extern IntPtr SendMessageCue(IntPtr hWnd, int msg, IntPtr wParam, string lParam);

        private readonly AdminStore store;
        private readonly Dictionary<string, string> sessionPasswords = new Dictionary<string, string>();
        private bool dpiApplied;

        // Rahmen
        private Panel header, contentHost, statusBar;
        private Label lblHeaderSub, lblStatus;
        private Button btnLogout, btnChangeAdminPw;
        private Timer statusTimer;

        // Ersteinrichtung / Anmeldung
        private Panel setupPanel, loginPanel, shellPanel;
        private CardPanel setupCard, loginCard;
        private TextBox txtSetupPw, txtSetupPw2, txtLoginPw;
        private Label lblSetupErr, lblLoginErr, lblLoginHint;
        private Button btnSetup, btnLogin;
        private int loginFails;
        private DateTime loginBlockedUntil = DateTime.MinValue;
        private Timer loginTimer;

        // Shell
        private Panel sidebar, navIndicator, pageHost;
        private Button[] navButtons;
        private Label lblSidebarFooter;
        private Panel[] pages;
        private int currentPage = -1;

        // Uebersicht
        private Label lblOverviewSub;
        private CardPanel[] statCards;
        private Label[] statValues, statCaptions;
        private CardPanel cardUsage, cardActivityPreview, cardGuide;
        private ListView lvUsage;
        private Label lblUsageEmpty;
        private TextBox txtActivityPreview;

        // Aktivitaet
        private ListView lvActivity;
        private Button btnClearActivity;
        private Label lblActivityTitle, lblActivitySub;

        public MainForm(AdminStore store)
        {
            this.store = store;
            ClientSize = new Size(1140, 760);
            StartPosition = FormStartPosition.Manual;
            Text = "KalenderV1.1 Admin";
            BackColor = Ui.Bg;
            Font = Ui.F(9.5f, false);
            // DPI-Skalierung und Fenstergroesse werden in OnLoad manuell gesetzt (siehe ApplyDpiLayout),
            // damit die Oberflaeche auf 125/150/200-%-Displays genauso zuverlaessig skaliert wie bei 100 %.
            AutoScaleMode = AutoScaleMode.None;
            KeyPreview = true;

            BuildFrame();
            BuildSetupPanel();
            BuildLoginPanel();
            BuildShell();

            statusTimer = new Timer();
            statusTimer.Interval = 6500;
            statusTimer.Tick += delegate { statusTimer.Stop(); lblStatus.Text = ""; };

            loginTimer = new Timer();
            loginTimer.Interval = 500;
            loginTimer.Tick += delegate { UpdateLoginBlock(); };

            ShowAuth();
        }

        protected override void OnLoad(EventArgs e)
        {
            ApplyDpiLayout();
            base.OnLoad(e);
        }

        /// <summary>
        /// Skaliert alle Bedienelemente einmalig mit dem DPI-Faktor des Systems und passt das
        /// Fenster an den verfuegbaren Bildschirmbereich an (wichtig bei 125/150 % unter Windows).
        /// </summary>
        private void ApplyDpiLayout()
        {
            if (dpiApplied) return;
            dpiApplied = true;
            float s = Ui.Scale;
            if (s != 1f)
            {
                Scale(new SizeF(s, s));
                foreach (ListView lv in new ListView[] { lvUsage, lvAccounts, lvActivity })
                {
                    if (lv == null) continue;
                    foreach (ColumnHeader ch in lv.Columns) ch.Width = Ui.S(ch.Width);
                }
            }

            // Bildschirmbereich bestimmen (Schirm, auf dem das Fenster erscheint)
            Rectangle wa = Screen.PrimaryScreen.WorkingArea;
            Size nc = new Size(Width - ClientSize.Width, Height - ClientSize.Height);
            int minW = Ui.S(1020) + nc.Width;
            int minH = Ui.S(580) + nc.Height;
            MinimumSize = new Size(Math.Min(minW, wa.Width), Math.Min(minH, wa.Height));
            int w = Math.Min(Width, wa.Width - Ui.S(8));
            int h = Math.Min(Height, wa.Height - Ui.S(8));
            if (w < MinimumSize.Width) w = Math.Min(MinimumSize.Width, wa.Width);
            if (h < MinimumSize.Height) h = Math.Min(MinimumSize.Height, wa.Height);
            Size = new Size(w, h);
            Location = new Point(wa.X + Math.Max(0, (wa.Width - Width) / 2), wa.Y + Math.Max(0, (wa.Height - Height) / 2));

            LayoutHeader();
            LayoutOverview();
            LayoutAccounts();
            LayoutActivity();
            LayoutQr();
            if (navIndicator != null && currentPage >= 0)
                navIndicator.Location = new Point(Ui.S(5), Ui.S(102 + currentPage * 48 + 8));
            if (setupPanel != null)
            {
                CenterIn(setupPanel, setupCard);
                CenterIn(loginPanel, loginCard);
            }
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            try
            {
                if (txtSearchAccounts != null && txtSearchAccounts.IsHandleCreated)
                    SendMessageCue(txtSearchAccounts.Handle, 0x1501, IntPtr.Zero, "Suchen…");
            }
            catch (Exception) { }
            if (setupPanel.Visible) txtSetupPw.Focus();
            else if (loginPanel.Visible) txtLoginPw.Focus();
        }

        // ------------------------------------------------------------ Rahmen

        private void BuildFrame()
        {
            contentHost = new Panel();
            contentHost.Dock = DockStyle.Fill;
            contentHost.BackColor = Ui.Bg;

            statusBar = new Panel();
            statusBar.Dock = DockStyle.Bottom;
            statusBar.Height = StatusH;
            statusBar.BackColor = Color.FromArgb(0xEC, 0xEF, 0xF7);
            statusBar.Padding = new Padding(16, 0, 16, 0);
            statusBar.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen p = new Pen(Ui.Border)) e.Graphics.DrawLine(p, 0, 0, statusBar.Width, 0);
            };
            lblStatus = Ui.Label("", 16, 4, 600, 20, Ui.F(8.8f, false), Ui.Muted, ContentAlignment.MiddleLeft);
            lblStatus.Dock = DockStyle.Fill;
            lblStatus.AutoEllipsis = true;
            statusBar.Controls.Add(lblStatus);

            header = new Panel();
            header.Dock = DockStyle.Top;
            header.Height = HeaderH;
            header.BackColor = Color.White;
            header.Paint += delegate(object s, PaintEventArgs e)
            {
                using (Pen p = new Pen(Ui.Border)) e.Graphics.DrawLine(p, 0, header.Height - 1, header.Width, header.Height - 1);
            };

            // Wichtig: Reihenfolge fuer Docking (Fill zuerst hinzufuegen, dann Bottom/Top)
            Controls.Add(contentHost);
            Controls.Add(statusBar);
            Controls.Add(header);

            Panel logo = new Panel();
            logo.Location = new Point(20, 14);
            logo.Size = new Size(36, 36);
            logo.BackColor = Color.White;
            logo.Paint += delegate(object s, PaintEventArgs e)
            {
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                using (GraphicsPath path = Ui.RoundedPath(new Rectangle(0, 0, logo.Width - 1, logo.Height - 1), 9))
                using (SolidBrush fill = new SolidBrush(Ui.Accent))
                    e.Graphics.FillPath(fill, path);
                using (Font f = Ui.F(16f, true))
                using (SolidBrush text = new SolidBrush(Color.White))
                using (StringFormat sf = new StringFormat())
                {
                    sf.Alignment = StringAlignment.Center;
                    sf.LineAlignment = StringAlignment.Center;
                    e.Graphics.DrawString("K", f, text, new RectangleF(0, 0, logo.Width, logo.Height), sf);
                }
            };
            header.Controls.Add(logo);

            header.Controls.Add(Ui.Label("KalenderV1.1 Admin", 68, 9, 360, 27, Ui.F(14f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            lblHeaderSub = Ui.Label("Lokale Kontoverwaltung · offline", 69, 36, 480, 18, Ui.F(8.8f, false), Ui.Muted, ContentAlignment.MiddleLeft);
            header.Controls.Add(lblHeaderSub);

            btnChangeAdminPw = Ui.Button("Admin-Passwort ändern", 0, 15, 176, 34, "secondary");
            btnChangeAdminPw.Click += delegate { ChangeAdminPassword(); };
            header.Controls.Add(btnChangeAdminPw);

            btnLogout = Ui.Button("Abmelden", 0, 15, 96, 34, "secondary");
            btnLogout.Click += delegate { Logout(); };
            header.Controls.Add(btnLogout);

            header.Resize += delegate { LayoutHeader(); };
            LayoutHeader();
        }

        private void LayoutHeader()
        {
            if (btnChangeAdminPw == null) return;
            int w = header.ClientSize.Width;
            btnChangeAdminPw.Location = new Point(w - Ui.S(20) - btnChangeAdminPw.Width, Ui.S(15));
            btnLogout.Location = new Point(btnChangeAdminPw.Left - Ui.S(8) - btnLogout.Width, Ui.S(15));
        }

        private static void CenterIn(Panel host, Control ctl)
        {
            if (host == null || ctl == null) return;
            int x = Math.Max(0, (host.ClientSize.Width - ctl.Width) / 2);
            int y = Math.Max(0, (host.ClientSize.Height - ctl.Height) / 2);
            ctl.Location = new Point(x, y);
        }

        // ------------------------------------------------------------ Ersteinrichtung

        private void BuildSetupPanel()
        {
            setupPanel = new Panel();
            setupPanel.Dock = DockStyle.Fill;
            setupPanel.BackColor = Ui.Bg;

            setupCard = Ui.NewCard(0, 0, 500, 448);
            setupPanel.Controls.Add(setupCard);

            setupCard.Controls.Add(Ui.Label("Willkommen bei KalenderV1.1 Admin", 32, 28, 436, 30, Ui.F(16f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            setupCard.Controls.Add(Ui.Label("Richte zuerst das lokale Admin-Passwort ein. Es schützt die Kontoverwaltung auf diesem PC, wird als PBKDF2-Hash gespeichert und verlässt deinen Computer nie.", 32, 64, 436, 58, Ui.F(9.3f, false), Ui.Muted, ContentAlignment.TopLeft));
            setupCard.Controls.Add(Ui.Label("Admin-Passwort (mind. 8 Zeichen)", 32, 134, 436, 20, Ui.F(9f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            txtSetupPw = Ui.Input(32, 156, 436, 34, true);
            txtSetupPw.MaxLength = 128;
            setupCard.Controls.Add(txtSetupPw);
            setupCard.Controls.Add(Ui.Label("Passwort wiederholen", 32, 204, 436, 20, Ui.F(9f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            txtSetupPw2 = Ui.Input(32, 226, 436, 34, true);
            txtSetupPw2.MaxLength = 128;
            setupCard.Controls.Add(txtSetupPw2);
            setupCard.Controls.Add(Ui.Label("Tipp: Mindestens 12 Zeichen mit Groß-/Kleinbuchstaben, Zahlen und Sonderzeichen. Merke dir das Passwort gut – es kann nicht wiederhergestellt werden.", 32, 272, 436, 44, Ui.F(8.6f, false), Ui.Muted, ContentAlignment.TopLeft));
            lblSetupErr = Ui.Label("", 32, 318, 436, 38, Ui.F(8.8f, false), Ui.Danger, ContentAlignment.TopLeft);
            setupCard.Controls.Add(lblSetupErr);
            btnSetup = Ui.Button("Admin-Passwort festlegen", 32, 368, 436, 42, "primary");
            btnSetup.Click += delegate { DoSetup(); };
            setupCard.Controls.Add(btnSetup);
            Ui.WireEnter(setupCard, btnSetup);

            setupPanel.Resize += delegate { CenterIn(setupPanel, setupCard); };
            contentHost.Controls.Add(setupPanel);
        }

        private void DoSetup()
        {
            string a = txtSetupPw.Text, b = txtSetupPw2.Text;
            if (a.Length < AdminCrypto.MinPasswordLength)
            {
                lblSetupErr.Text = "Das Admin-Passwort muss mindestens " + AdminCrypto.MinPasswordLength + " Zeichen lang sein.";
                txtSetupPw.Focus();
                return;
            }
            if (a != b)
            {
                lblSetupErr.Text = "Die Passwörter stimmen nicht überein.";
                txtSetupPw2.Focus();
                txtSetupPw2.SelectAll();
                return;
            }
            try
            {
                store.SetupAdmin(a);
                txtSetupPw.Text = "";
                txtSetupPw2.Text = "";
                lblSetupErr.Text = "";
                EnterShell();
                SetStatus("Admin-Passwort eingerichtet. Willkommen in der Admin-Konsole!", Ui.Success);
            }
            catch (Exception ex)
            {
                lblSetupErr.Text = ex.Message;
            }
        }

        // ------------------------------------------------------------ Anmeldung

        private void BuildLoginPanel()
        {
            loginPanel = new Panel();
            loginPanel.Dock = DockStyle.Fill;
            loginPanel.BackColor = Ui.Bg;

            loginCard = Ui.NewCard(0, 0, 440, 372);
            loginPanel.Controls.Add(loginCard);

            loginCard.Controls.Add(Ui.Label("Admin-Anmeldung", 32, 28, 376, 30, Ui.F(16f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            loginCard.Controls.Add(Ui.Label("Gib das lokale Admin-Passwort ein, um Konten zu verwalten.", 32, 64, 376, 24, Ui.F(9.3f, false), Ui.Muted, ContentAlignment.MiddleLeft));
            loginCard.Controls.Add(Ui.Label("Admin-Passwort", 32, 108, 376, 20, Ui.F(9f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            txtLoginPw = Ui.Input(32, 130, 376, 34, true);
            txtLoginPw.MaxLength = 128;
            loginCard.Controls.Add(txtLoginPw);
            lblLoginErr = Ui.Label("", 32, 174, 376, 42, Ui.F(8.8f, false), Ui.Danger, ContentAlignment.TopLeft);
            loginCard.Controls.Add(lblLoginErr);
            btnLogin = Ui.Button("Anmelden", 32, 222, 376, 42, "primary");
            btnLogin.Click += delegate { DoLogin(); };
            loginCard.Controls.Add(btnLogin);
            lblLoginHint = Ui.Label("Das Passwort wird lokal als PBKDF2-Hash geprüft (210.000 Iterationen). Nach 5 Fehlversuchen ist die Anmeldung 30 Sekunden gesperrt.", 32, 278, 376, 56, Ui.F(8.4f, false), Ui.Muted, ContentAlignment.TopLeft);
            loginCard.Controls.Add(lblLoginHint);
            Ui.WireEnter(loginCard, btnLogin);

            loginPanel.Resize += delegate { CenterIn(loginPanel, loginCard); };
            contentHost.Controls.Add(loginPanel);
        }

        private void DoLogin()
        {
            if (loginTimer != null && loginTimer.Enabled) { UpdateLoginBlock(); return; }
            if (DateTime.UtcNow < loginBlockedUntil) { UpdateLoginBlock(); return; }
            string pw = txtLoginPw.Text;
            if (pw.Length == 0)
            {
                lblLoginErr.Text = "Bitte gib das Admin-Passwort ein.";
                return;
            }
            bool ok;
            try { ok = store.VerifyAdmin(pw); }
            catch (Exception) { ok = false; }
            if (ok)
            {
                loginFails = 0;
                txtLoginPw.Text = "";
                lblLoginErr.Text = "";
                btnLogin.Text = "Anmelden";
                EnterShell();
                SetStatus("Als Admin angemeldet. Änderungen werden sofort lokal gespeichert.", Ui.Success);
                return;
            }
            loginFails++;
            txtLoginPw.SelectAll();
            txtLoginPw.Focus();
            if (loginFails >= 5)
            {
                loginFails = 0;
                loginBlockedUntil = DateTime.UtcNow.AddSeconds(30);
                loginTimer.Start();
                UpdateLoginBlock();
            }
            else
            {
                int left = 5 - loginFails;
                lblLoginErr.Text = "Falsches Passwort. Noch " + left + " Versuch" + (left == 1 ? "" : "e") + ".";
            }
        }

        private void UpdateLoginBlock()
        {
            int sec = (int)Math.Ceiling((loginBlockedUntil - DateTime.UtcNow).TotalSeconds);
            if (sec <= 0)
            {
                loginTimer.Stop();
                loginBlockedUntil = DateTime.MinValue;
                btnLogin.Enabled = true;
                btnLogin.Text = "Anmelden";
                lblLoginErr.Text = "";
                return;
            }
            btnLogin.Enabled = false;
            btnLogin.Text = "Gesperrt (" + sec + " s)";
            lblLoginErr.Text = "Zu viele Fehlversuche. Bitte warte " + sec + " Sekunde" + (sec == 1 ? "" : "n") + ".";
        }

        private void ShowAuth()
        {
            shellPanel.Visible = false;
            btnLogout.Visible = false;
            btnChangeAdminPw.Visible = false;
            lblHeaderSub.Text = "Lokale Kontoverwaltung · offline";
            currentPage = -1;
            if (!store.IsAdminConfigured)
            {
                setupPanel.Visible = true;
                loginPanel.Visible = false;
                CenterIn(contentHost, setupCard);
                if (IsHandleCreated) txtSetupPw.Focus();
            }
            else
            {
                setupPanel.Visible = false;
                loginPanel.Visible = true;
                lblLoginErr.Text = "";
                CenterIn(contentHost, loginCard);
                if (IsHandleCreated) txtLoginPw.Focus();
            }
        }

        private void EnterShell()
        {
            setupPanel.Visible = false;
            loginPanel.Visible = false;
            shellPanel.Visible = true;
            btnLogout.Visible = true;
            btnChangeAdminPw.Visible = true;
            lblHeaderSub.Text = "Angemeldet als Admin · Änderungen werden lokal gespeichert";
            currentPage = -1;
            ShowPage(0);
        }

        private void Logout()
        {
            DialogResult r = MessageBox.Show(this,
                "Möchtest du dich abmelden?\n\nNeu erzeugte Passwörter dieser Sitzung werden aus dem Arbeitsspeicher entfernt und erscheinen in keinem weiteren CSV-Export.",
                "Abmelden", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2);
            if (r != DialogResult.Yes) return;
            sessionPasswords.Clear();
            if (loginTimer != null)
            {
                loginTimer.Stop();
                loginBlockedUntil = DateTime.MinValue;
            }
            loginFails = 0;
            btnLogin.Enabled = true;
            btnLogin.Text = "Anmelden";
            ShowAuth();
            SetStatus("Abgemeldet. Neue Passwörter dieser Sitzung wurden aus dem Arbeitsspeicher entfernt.", Ui.Muted);
        }

        private void ChangeAdminPassword()
        {
            using (ChangeAdminDialog dlg = new ChangeAdminDialog(store))
            {
                if (dlg.ShowDialog(this) == DialogResult.OK)
                {
                    SetStatus("Admin-Passwort geändert.", Ui.Success);
                    MessageBox.Show(this, "Das Admin-Passwort wurde geändert.", "Admin-Passwort", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
            }
        }

        private void SetStatus(string message, Color color)
        {
            if (lblStatus == null) return;
            lblStatus.Text = message ?? "";
            lblStatus.ForeColor = color;
            if (statusTimer != null)
            {
                statusTimer.Stop();
                if (!string.IsNullOrEmpty(message)) statusTimer.Start();
            }
        }

        // ------------------------------------------------------------ Shell (Seitenleiste + Seiten)

        private void BuildShell()
        {
            shellPanel = new Panel();
            shellPanel.Dock = DockStyle.Fill;
            shellPanel.BackColor = Ui.Bg;
            shellPanel.Visible = false;

            pageHost = new Panel();
            pageHost.Dock = DockStyle.Fill;
            pageHost.BackColor = Ui.Bg;
            pageHost.Padding = new Padding(24, 20, 24, 16);

            sidebar = new Panel();
            sidebar.Dock = DockStyle.Left;
            sidebar.Width = SidebarW;
            sidebar.BackColor = Ui.Sidebar;

            sidebar.Controls.Add(Ui.Label("KalenderV1.1", 22, 20, 180, 28, Ui.F(13f, true), Color.White, ContentAlignment.MiddleLeft));
            sidebar.Controls.Add(Ui.Label("ADMIN-KONSOLE", 23, 48, 180, 16, Ui.F(7.6f, true), Ui.SidebarMuted, ContentAlignment.MiddleLeft));
            Panel sep = new Panel();
            sep.Location = new Point(22, 82);
            sep.Size = new Size(168, 1);
            sep.BackColor = Color.FromArgb(0x33, 0x3B, 0x52);
            sidebar.Controls.Add(sep);

            string[] nav = new string[] { "Übersicht", "Konten", "QR-Code", "Aktivität" };
            navButtons = new Button[nav.Length];
            navIndicator = new Panel();
            navIndicator.Size = new Size(4, 26);
            navIndicator.BackColor = Ui.Accent;
            navIndicator.Visible = false;
            sidebar.Controls.Add(navIndicator);
            for (int i = 0; i < nav.Length; i++)
            {
                int idx = i;
                Button b = new Button();
                b.Text = "   " + nav[i];
                b.Location = new Point(10, 102 + i * 48);
                b.Size = new Size(192, 42);
                b.FlatStyle = FlatStyle.Flat;
                b.FlatAppearance.BorderSize = 0;
                b.BackColor = Ui.Sidebar;
                b.ForeColor = Ui.SidebarText;
                b.Font = Ui.F(10f, false);
                b.TextAlign = ContentAlignment.MiddleLeft;
                b.Cursor = Cursors.Hand;
                b.TabStop = true;
                b.TabIndex = 10 + i;
                b.Click += delegate { ShowPage(idx); };
                b.MouseEnter += delegate { if (currentPage != idx) b.BackColor = Ui.SidebarHover; };
                b.MouseLeave += delegate { if (currentPage != idx) b.BackColor = Ui.Sidebar; };
                navButtons[i] = b;
                sidebar.Controls.Add(b);
            }
            navIndicator.BringToFront();

            lblSidebarFooter = Ui.Label("Version 1.1.0\nDaten bleiben lokal auf diesem PC.", 22, 500, 180, 44, Ui.F(8f, false), Ui.SidebarMuted, ContentAlignment.BottomLeft);
            sidebar.Resize += delegate
            {
                lblSidebarFooter.Location = new Point(Ui.S(22), Math.Max(Ui.S(330), sidebar.ClientSize.Height - Ui.S(62)));
            };
            sidebar.Controls.Add(lblSidebarFooter);

            pages = new Panel[4];
            pages[0] = BuildOverviewPage();
            pages[1] = BuildAccountsPage();
            pages[2] = BuildQrPage();
            pages[3] = BuildActivityPage();
            for (int i = 0; i < pages.Length; i++)
            {
                pages[i].Dock = DockStyle.Fill;
                pages[i].BackColor = Ui.Bg;
                pages[i].Visible = false;
                pageHost.Controls.Add(pages[i]);
            }

            shellPanel.Controls.Add(pageHost);
            shellPanel.Controls.Add(sidebar);
            contentHost.Controls.Add(shellPanel);
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            if (store != null && currentPage >= 0)
            {
                if (keyData == (Keys.Control | Keys.D1)) { ShowPage(0); return true; }
                if (keyData == (Keys.Control | Keys.D2)) { ShowPage(1); return true; }
                if (keyData == (Keys.Control | Keys.D3)) { ShowPage(2); return true; }
                if (keyData == (Keys.Control | Keys.D4)) { ShowPage(3); return true; }
                if (keyData == Keys.F5) {
                    if (currentPage == 0) RefreshOverview();
                    else if (currentPage == 1) RefreshAccountsList();
                    else if (currentPage == 2) RefreshQr();
                    else if (currentPage == 3) RefreshActivity();
                    return true;
                }
                if (keyData == (Keys.Control | Keys.N) && currentPage == 1) { NewAccount(); return true; }
                if (keyData == (Keys.Control | Keys.F) && currentPage == 1 && txtSearchAccounts != null) { txtSearchAccounts.Focus(); txtSearchAccounts.SelectAll(); return true; }
            }
            return base.ProcessCmdKey(ref msg, keyData);
        }

        private void ShowPage(int page)
        {
            if (page < 0 || page >= pages.Length) return;
            currentPage = page;
            for (int i = 0; i < pages.Length; i++)
            {
                bool sel = i == page;
                pages[i].Visible = sel;
                Button b = navButtons[i];
                b.BackColor = sel ? Ui.SidebarHover : Ui.Sidebar;
                b.ForeColor = sel ? Color.White : Ui.SidebarText;
                b.Font = Ui.F(10f, sel);
            }
            navIndicator.Visible = true;
            navIndicator.Location = new Point(Ui.S(5), Ui.S(102 + page * 48 + 8));
            navIndicator.BringToFront();

            if (page == 0) RefreshOverview();
            else if (page == 1) RefreshAccounts();
            else if (page == 2) RefreshQr();
            else if (page == 3) RefreshActivity();
        }

        // ------------------------------------------------------------ Seite: Übersicht

        private Panel BuildOverviewPage()
        {
            Panel page = new Panel();
            page.Controls.Add(Ui.Title("Übersicht", 0, 0, 400));
            lblOverviewSub = Ui.Subtitle("Kennzahlen der Kontoverwaltung und importierte Nutzungsdaten aus der Kalender-App.", 0, 36, 760, 22);
            page.Controls.Add(lblOverviewSub);

            string[] caps = new string[] { "Konten gesamt", "Aktiv", "Deaktiviert", "Konten mit Nutzungsdaten" };
            statCards = new CardPanel[4];
            statValues = new Label[4];
            statCaptions = new Label[4];
            for (int i = 0; i < 4; i++)
            {
                CardPanel c = Ui.NewCard(0, 72, 200, 104);
                Label cap = Ui.Label(caps[i], 18, 14, 180, 18, Ui.F(8.8f, true), Ui.Muted, ContentAlignment.MiddleLeft);
                Label val = Ui.Label("0", 18, 38, 180, 46, Ui.F(24f, true), Ui.TextCol, ContentAlignment.MiddleLeft);
                c.Controls.Add(cap);
                c.Controls.Add(val);
                statCards[i] = c;
                statCaptions[i] = cap;
                statValues[i] = val;
                page.Controls.Add(c);
            }

            cardUsage = Ui.NewCard(0, 192, 480, 280);
            cardUsage.Controls.Add(Ui.Label("Nutzung nach Konto", 18, 14, 300, 22, Ui.F(11.5f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            cardUsage.Controls.Add(Ui.Label("Importierte Backups aus der App (Einstellungen → Daten & Backup).", 18, 36, 420, 18, Ui.F(8.4f, false), Ui.Muted, ContentAlignment.MiddleLeft));
            lvUsage = new ListView();
            Ui.StyleList(lvUsage);
            lvUsage.Columns.Add("Konto", 118);
            lvUsage.Columns.Add("Mark.", 42);
            lvUsage.Columns.Add("Notizen", 50);
            lvUsage.Columns.Add("Termine", 54);
            lvUsage.Columns.Add("Gesamt", 48);
            lvUsage.Columns.Add("Stand", 118);
            lvUsage.ShowItemToolTips = true;
            lvUsage.Location = new Point(14, 62);
            lvUsage.Size = new Size(452, 204);
            lvUsage.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Bottom;
            cardUsage.Controls.Add(lvUsage);
            lblUsageEmpty = Ui.Label("Noch keine Nutzungsdaten importiert.\n\nBackup in der App unter Einstellungen → Daten & Backup exportieren und auf der Seite „Konten“ über „Nutzungsdaten importieren (Backup)“ einlesen.", 14, 62, 452, 180, Ui.F(9f, false), Ui.Muted, ContentAlignment.MiddleCenter);
            lblUsageEmpty.BackColor = Color.White;
            lblUsageEmpty.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Bottom;
            cardUsage.Controls.Add(lblUsageEmpty);
            lblUsageEmpty.BringToFront();
            page.Controls.Add(cardUsage);

            cardActivityPreview = Ui.NewCard(496, 192, 340, 280);
            cardActivityPreview.Controls.Add(Ui.Label("Letzte Aktivitäten", 18, 14, 300, 22, Ui.F(11.5f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            txtActivityPreview = new TextBox();
            txtActivityPreview.Multiline = true;
            txtActivityPreview.ReadOnly = true;
            txtActivityPreview.BorderStyle = BorderStyle.None;
            txtActivityPreview.BackColor = Color.White;
            txtActivityPreview.ForeColor = Ui.TextCol;
            txtActivityPreview.Font = Ui.F(8.8f, false);
            txtActivityPreview.WordWrap = false;
            txtActivityPreview.ScrollBars = ScrollBars.Both;
            txtActivityPreview.Location = new Point(18, 46);
            txtActivityPreview.Size = new Size(304, 220);
            txtActivityPreview.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Bottom;
            txtActivityPreview.TabStop = false;
            cardActivityPreview.Controls.Add(txtActivityPreview);
            page.Controls.Add(cardActivityPreview);

            cardGuide = Ui.NewCard(0, 488, 836, 122);
            cardGuide.Controls.Add(Ui.Label("So funktioniert's", 18, 12, 300, 22, Ui.F(11.5f, true), Ui.TextCol, ContentAlignment.MiddleLeft));
            Label guide = Ui.Label("1  Konten anlegen, bearbeiten und Passwörter erzeugen → Seite „Konten“.\n2  „Kontodatei exportieren“ und in der App unter Einstellungen → Konten & Daten importieren.\n3  QR-Code mit dem Download-Link zur APK teilen → Seite „QR-Code“.\n4  Backup aus der App importieren → Nutzungsdaten erscheinen hier in der Übersicht.", 18, 38, 800, 80, Ui.F(9f, false), Ui.Muted, ContentAlignment.TopLeft);
            guide.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            cardGuide.Controls.Add(guide);
            page.Controls.Add(cardGuide);

            page.Resize += delegate { LayoutOverview(); };
            return page;
        }

        private void LayoutOverview()
        {
            if (pages == null || pages[0] == null) return;
            Panel page = pages[0];
            int W = page.ClientSize.Width, H = page.ClientSize.Height;
            if (W <= 0 || H <= 0 || statCards == null) return;
            int gap = Ui.S(14);
            int cw = (W - gap * 3) / 4;
            for (int i = 0; i < 4; i++)
            {
                statCards[i].Location = new Point(i * (cw + gap), Ui.S(72));
                statCards[i].Size = new Size(cw, Ui.S(104));
            }
            int top = Ui.S(192);
            int guideH = Ui.S(112);
            int guideY = H - guideH;
            int usageH = Math.Max(Ui.S(120), guideY - Ui.S(16) - top);
            int w1 = Math.Max(Ui.S(400), (int)(W * 0.56));
            if (w1 > W - Ui.S(260)) w1 = Math.Max(Ui.S(300), W - Ui.S(260));
            cardUsage.Location = new Point(0, top);
            cardUsage.Size = new Size(w1, usageH);
            cardActivityPreview.Location = new Point(w1 + Ui.S(16), top);
            cardActivityPreview.Size = new Size(W - w1 - Ui.S(16), usageH);
            cardGuide.Location = new Point(0, guideY);
            cardGuide.Size = new Size(W, guideH);
            lvUsage.Size = new Size(cardUsage.Width - Ui.S(28), cardUsage.Height - Ui.S(62 + 12));
            lblUsageEmpty.Size = lvUsage.Size;
            lblUsageEmpty.Location = lvUsage.Location;
            txtActivityPreview.Size = new Size(cardActivityPreview.Width - Ui.S(36), cardActivityPreview.Height - Ui.S(46 + 14));
        }

        private static string ActivityLine(ActivityEntry e, int max)
        {
            string full = e.Action + (string.IsNullOrEmpty(e.Detail) ? "" : ": " + e.Detail);
            return Ui.Shorten(full, max);
        }

        private void RefreshOverview()
        {
            if (statValues == null) return;
            int total = store.Data.Accounts.Count;
            int active = store.Data.Accounts.Count(a => a.IsActive);
            int disabled = total - active;
            int withUsage = store.Data.Accounts.Count(a => store.UsageFor(a) != null);
            statValues[0].Text = total.ToString();
            statValues[1].Text = active.ToString();
            statValues[1].ForeColor = active > 0 ? Ui.Success : Ui.TextCol;
            statValues[2].Text = disabled.ToString();
            statValues[2].ForeColor = disabled > 0 ? Ui.Warn : Ui.TextCol;
            statValues[3].Text = withUsage.ToString();

            lvUsage.BeginUpdate();
            lvUsage.Items.Clear();
            foreach (UsageRecord u in store.Data.Usage.Values.OrderByDescending(u => u.Total).ThenBy(u => u.Username, StringComparer.OrdinalIgnoreCase))
            {
                ListViewItem it = new ListViewItem(u.Username);
                it.SubItems.Add(u.Markings.ToString());
                it.SubItems.Add(u.Notes.ToString());
                it.SubItems.Add(u.Events.ToString());
                it.SubItems.Add(u.Total.ToString());
                it.SubItems.Add(AdminStore.DisplayDate(u.ImportedAt));
                bool known = store.FindByUsername(u.Username) != null;
                it.ForeColor = known ? Ui.TextCol : Ui.Muted;
                it.ToolTipText = (known ? "" : "Kein lokales Konto · ") + "Backup vom " + AdminStore.DisplayDate(u.ExportedAt)
                    + " · App " + (u.AppVersion.Length > 0 ? u.AppVersion : "?")
                    + " · Termine: " + u.AllDayEvents + " ganztägig, " + u.TimedEvents + " mit Uhrzeit";
                lvUsage.Items.Add(it);
            }
            lvUsage.EndUpdate();
            lblUsageEmpty.Visible = lvUsage.Items.Count == 0;
            if (lblUsageEmpty.Visible) lblUsageEmpty.BringToFront();

            StringBuilder sb = new StringBuilder();
            foreach (ActivityEntry e in store.Data.Activity.Take(14))
            {
                sb.Append(ShortDateTime(e.At)).Append("  ").AppendLine(ActivityLine(e, 60));
            }
            txtActivityPreview.Text = sb.Length == 0 ? "Noch keine Aktivitäten." : sb.ToString();
        }

        private static string ShortDateTime(string iso)
        {
            DateTime dt;
            if (!DateTime.TryParse(iso, System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out dt)) return iso ?? "";
            return dt.ToLocalTime().ToString("dd.MM. HH:mm", System.Globalization.CultureInfo.InvariantCulture);
        }

        // ------------------------------------------------------------ Seite: Aktivität

        private Panel BuildActivityPage()
        {
            Panel page = new Panel();
            lblActivityTitle = Ui.Title("Aktivitätsprotokoll", 0, 0, 400);
            lblActivitySub = Ui.Subtitle("Lokale Historie der Admin-Aktionen (neueste zuerst, maximal 300 Einträge).", 0, 36, 760, 22);
            btnClearActivity = Ui.Button("Protokoll leeren", 0, 2, 150, 34, "danger");
            btnClearActivity.Click += delegate { ClearActivity(); };
            lvActivity = new ListView();
            Ui.StyleList(lvActivity);
            lvActivity.Columns.Add("Zeitpunkt", 140);
            lvActivity.Columns.Add("Aktion", 210);
            lvActivity.Columns.Add("Details", 460);
            lvActivity.ShowItemToolTips = true;
            page.Controls.Add(lblActivityTitle);
            page.Controls.Add(lblActivitySub);
            page.Controls.Add(btnClearActivity);
            page.Controls.Add(lvActivity);
            page.Resize += delegate { LayoutActivity(); };
            return page;
        }

        private void LayoutActivity()
        {
            if (pages == null || pages[3] == null) return;
            Panel page = pages[3];
            int W = page.ClientSize.Width, H = page.ClientSize.Height;
            if (W <= 0 || H <= 0) return;
            btnClearActivity.Location = new Point(Math.Max(0, W - btnClearActivity.Width), Ui.S(2));
            lblActivityTitle.Width = Math.Max(Ui.S(100), W - btnClearActivity.Width - Ui.S(12));
            int listY = Ui.S(72);
            lvActivity.Location = new Point(0, listY);
            lvActivity.Size = new Size(W, Math.Max(Ui.S(80), H - listY));
            int cols = Ui.S(140) + Ui.S(210);
            lvActivity.Columns[2].Width = Math.Max(Ui.S(160), W - cols - 4);
        }

        private void RefreshActivity()
        {
            if (lvActivity == null) return;
            lvActivity.BeginUpdate();
            lvActivity.Items.Clear();
            foreach (ActivityEntry e in store.Data.Activity)
            {
                ListViewItem it = new ListViewItem(AdminStore.DisplayDate(e.At));
                it.SubItems.Add(e.Action);
                it.SubItems.Add(e.Detail);
                it.ToolTipText = e.Action + ": " + e.Detail;
                lvActivity.Items.Add(it);
            }
            lvActivity.EndUpdate();
        }

        private void ClearActivity()
        {
            if (store.Data.Activity.Count == 0)
            {
                MessageBox.Show(this, "Das Protokoll ist bereits leer.", "Aktivitätsprotokoll", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            DialogResult r = MessageBox.Show(this, "Das gesamte Aktivitätsprotokoll leeren?\n\nEs bleiben nur ein Hinweis auf das Leeren und alle folgenden Aktionen erhalten.", "Protokoll leeren", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
            if (r != DialogResult.Yes) return;
            store.ClearActivity();
            RefreshActivity();
            SetStatus("Aktivitätsprotokoll geleert.", Ui.Success);
        }
    }
}
