using System;
using System.Drawing;
using System.Windows.Forms;

namespace KalenderAdmin
{
    internal class BaseDialog : Form
    {
        protected BaseDialog(string title, int w, int h)
        {
            Text = title;
            ClientSize = new Size(w, h);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.CenterParent;
            BackColor = Ui.Bg;
            Font = Ui.F(9.5f, false);
            KeyPreview = true;
            AutoScaleMode = AutoScaleMode.None;
        }

        private bool dpiApplied;

        protected override void OnLoad(EventArgs e)
        {
            if (!dpiApplied)
            {
                dpiApplied = true;
                if (Ui.Scale != 1f) Scale(new SizeF(Ui.Scale, Ui.Scale));
            }
            base.OnLoad(e);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Escape)
            {
                DialogResult = DialogResult.Cancel;
                Close();
            }
            base.OnKeyDown(e);
        }

        protected Label AddLabel(string text, int x, int y, int w, int h, Font font, Color color)
        {
            Label l = Ui.Label(text, x, y, w, h, font, color, ContentAlignment.TopLeft);
            Controls.Add(l);
            return l;
        }

        protected Button AddButton(string text, int x, int y, int w, int h, string kind)
        {
            Button b = Ui.Button(text, x, y, w, h, kind);
            Controls.Add(b);
            return b;
        }
    }

    /// <summary>Dialog: Konto anlegen oder bearbeiten.</summary>
    internal sealed class AccountDialog : BaseDialog
    {
        private readonly AdminStore store;
        private readonly AdminAccount existing;
        private readonly bool isNew;

        private readonly TextBox txtUsername = Ui.Input(28, 80, 424, 32, false);
        private readonly TextBox txtDisplayName = Ui.Input(28, 160, 424, 32, false);
        private readonly TextBox txtEmail = Ui.Input(28, 220, 424, 32, false);
        private readonly ComboBox cmbRole = new ComboBox();
        private readonly CheckBox chkActive = new CheckBox();
        private readonly TextBox txtPassword = Ui.Input(28, 342, 296, 32, false);
        private readonly Button btnGen;
        private readonly Label lblPwHint;
        private readonly Label lblErr;
        private readonly Button btnOk;

        public AdminAccount ResultAccount;
        public string PlainPassword = "";

        public AccountDialog(AdminStore store, AdminAccount existing) : base(existing == null ? "Neues Konto" : "Konto bearbeiten", 480, existing == null ? 524 : 476)
        {
            this.store = store;
            this.existing = existing;
            this.isNew = existing == null;

            AddLabel(isNew ? "Neues Konto" : "Konto bearbeiten", 28, 20, 424, 30, Ui.F(15f, true), Ui.TextCol);
            AddLabel("Benutzername *", 28, 60, 424, 18, Ui.F(9f, true), Ui.TextCol);
            Controls.Add(txtUsername);
            AddLabel(isNew ? "3–24 Zeichen: Buchstaben, Zahlen, Punkt, Unterstrich, Bindestrich." : "Der Benutzername kann später nicht geändert werden.", 28, 114, 424, 18, Ui.F(8.2f, false), Ui.Muted);
            AddLabel("Anzeigename (optional)", 28, 140, 424, 18, Ui.F(9f, true), Ui.TextCol);
            Controls.Add(txtDisplayName);
            AddLabel("E-Mail (optional)", 28, 200, 424, 18, Ui.F(9f, true), Ui.TextCol);
            Controls.Add(txtEmail);

            AddLabel("Rolle", 28, 260, 200, 18, Ui.F(9f, true), Ui.TextCol);
            cmbRole.Location = new Point(28, 280);
            cmbRole.Size = new Size(200, 30);
            cmbRole.DropDownStyle = ComboBoxStyle.DropDownList;
            cmbRole.FlatStyle = FlatStyle.Flat;
            cmbRole.Font = Ui.F(10f, false);
            cmbRole.BackColor = Color.White;
            cmbRole.ForeColor = Ui.TextCol;
            cmbRole.Items.Add("Benutzer");
            cmbRole.Items.Add("Admin");
            cmbRole.SelectedIndex = 0;
            Controls.Add(cmbRole);

            int errY;
            if (isNew)
            {
                AddLabel("Startpasswort *", 28, 322, 296, 18, Ui.F(9f, true), Ui.TextCol);
                txtPassword.MaxLength = 128;
                Controls.Add(txtPassword);
                btnGen = AddButton("Generieren", 332, 341, 120, 34, "soft");
                btnGen.Click += delegate
                {
                    txtPassword.Text = AdminCrypto.GeneratePassword(16);
                    txtPassword.Focus();
                    txtPassword.SelectAll();
                };
                lblPwHint = AddLabel("Mind. 8 Zeichen · „Generieren“ erzeugt ein sicheres Passwort.", 28, 380, 424, 20, Ui.F(8.4f, false), Ui.Muted);
                txtPassword.TextChanged += delegate
                {
                    string pw = txtPassword.Text;
                    lblPwHint.Text = pw.Length == 0 ? "Mind. 8 Zeichen · „Generieren“ erzeugt ein sicheres Passwort."
                        : "Stärke: " + AdminCrypto.DescribePassword(pw) + " · wird nur als PBKDF2-Hash gespeichert.";
                };
                errY = 408;
            }
            else
            {
                chkActive.Text = "Konto aktiv (Anmeldung erlaubt)";
                chkActive.Location = new Point(248, 281);
                chkActive.Size = new Size(208, 28);
                chkActive.Font = Ui.F(9.5f, false);
                chkActive.ForeColor = Ui.TextCol;
                chkActive.BackColor = Color.Transparent;
                Controls.Add(chkActive);
                AddLabel("Passwort: wird nur als PBKDF2-Hash gespeichert. Zum Ändern auf der Konten-Seite „Passwort zurücksetzen“ verwenden.", 28, 324, 424, 40, Ui.F(8.6f, false), Ui.Muted);
                errY = 368;
            }

            lblErr = AddLabel("", 28, errY, 424, 36, Ui.F(8.8f, false), Ui.Danger);
            int btnY = errY + 44;
            btnOk = AddButton(isNew ? "Konto anlegen" : "Änderungen speichern", 28, btnY, 196, 40, "primary");
            Button btnCancel = AddButton("Abbrechen", 232, btnY, 120, 40, "secondary");
            btnOk.Click += delegate { SaveAccount(); };
            btnCancel.Click += delegate { DialogResult = DialogResult.Cancel; Close(); };
            Ui.WireEnter(this, btnOk);

            if (!isNew)
            {
                txtUsername.Text = existing.Username;
                txtUsername.ReadOnly = true;
                txtUsername.BackColor = Ui.Bg;
                txtUsername.TabStop = false;
                txtDisplayName.Text = existing.DisplayName;
                txtEmail.Text = existing.Email;
                cmbRole.SelectedIndex = existing.Role == "admin" ? 1 : 0;
                chkActive.Checked = existing.IsActive;
            }
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            if (isNew) txtUsername.Focus(); else txtDisplayName.Focus();
        }

        private void SaveAccount()
        {
            string role = cmbRole.SelectedIndex == 1 ? "admin" : "user";
            try
            {
                if (isNew)
                {
                    string pw = txtPassword.Text;
                    AdminAccount created = store.CreateAccount(txtUsername.Text, txtDisplayName.Text, txtEmail.Text, role, pw);
                    ResultAccount = created;
                    PlainPassword = pw;
                }
                else
                {
                    store.UpdateAccount(existing.Id, txtDisplayName.Text, txtEmail.Text, role);
                    store.SetStatus(existing.Id, chkActive.Checked ? "active" : "disabled");
                    ResultAccount = store.FindById(existing.Id);
                }
                DialogResult = DialogResult.OK;
                Close();
            }
            catch (AdminStoreException ex)
            {
                lblErr.Text = ex.Message;
            }
            catch (Exception ex)
            {
                lblErr.Text = "Unerwarteter Fehler: " + ex.Message;
            }
        }
    }

    /// <summary>Dialog: Neues Passwort fuer ein Konto erzeugen und setzen.</summary>
    internal sealed class PasswordDialog : BaseDialog
    {
        private readonly AdminStore store;
        private readonly AdminAccount account;
        private readonly TextBox txtPw = Ui.Input(28, 82, 424, 40, false);
        private readonly Label lblStrength;
        private readonly Label lblMsg;
        private readonly Button btnGen;
        private readonly Button btnCopy;
        private readonly Button btnSave;

        public string NewPassword = "";

        public PasswordDialog(AdminStore store, AdminAccount account) : base("Passwort zurücksetzen", 480, 376)
        {
            this.store = store;
            this.account = account;
            AddLabel("Passwort zurücksetzen", 28, 20, 424, 30, Ui.F(15f, true), Ui.TextCol);
            AddLabel("Konto: " + account.Username + " (" + account.DisplayName + ")", 28, 52, 424, 20, Ui.F(9f, false), Ui.Muted);
            txtPw.Font = new Font("Consolas", 15f, FontStyle.Bold);
            txtPw.MaxLength = 128;
            txtPw.Text = AdminCrypto.GeneratePassword(16);
            Controls.Add(txtPw);
            lblStrength = AddLabel("", 28, 128, 424, 20, Ui.F(8.5f, false), Ui.Muted);
            btnGen = AddButton("Neu generieren", 28, 158, 150, 36, "soft");
            btnCopy = AddButton("Kopieren", 186, 158, 110, 36, "secondary");
            AddLabel("Das Passwort wird nur als PBKDF2-Hash gespeichert. Es ist nach dem Schließen dieses Dialogs nicht mehr sichtbar – jetzt kopieren oder notieren. Klartext erscheint nur in der CSV dieser Sitzung.", 28, 206, 424, 46, Ui.F(8.5f, false), Ui.Muted);
            lblMsg = AddLabel("", 28, 254, 424, 34, Ui.F(8.8f, false), Ui.Danger);
            btnSave = AddButton("Passwort speichern", 28, 302, 200, 40, "primary");
            Button btnCancel = AddButton("Abbrechen", 236, 302, 120, 40, "secondary");

            txtPw.TextChanged += delegate
            {
                lblStrength.Text = "Stärke: " + AdminCrypto.DescribePassword(txtPw.Text) + " · Länge: " + txtPw.Text.Length + " Zeichen";
            };
            lblStrength.Text = "Stärke: " + AdminCrypto.DescribePassword(txtPw.Text) + " · Länge: " + txtPw.Text.Length + " Zeichen";
            btnGen.Click += delegate
            {
                txtPw.Text = AdminCrypto.GeneratePassword(16);
                lblMsg.ForeColor = Ui.Muted;
                lblMsg.Text = "Neues Passwort erzeugt.";
                txtPw.Focus();
                txtPw.SelectAll();
            };
            btnCopy.Click += delegate
            {
                try
                {
                    Clipboard.SetText(txtPw.Text);
                    lblMsg.ForeColor = Ui.Success;
                    lblMsg.Text = "In die Zwischenablage kopiert.";
                }
                catch (Exception ex)
                {
                    lblMsg.ForeColor = Ui.Danger;
                    lblMsg.Text = "Kopieren nicht möglich: " + ex.Message;
                }
            };
            btnSave.Click += delegate
            {
                try
                {
                    store.ResetPassword(account.Id, txtPw.Text);
                    NewPassword = txtPw.Text;
                    DialogResult = DialogResult.OK;
                    Close();
                }
                catch (AdminStoreException ex)
                {
                    lblMsg.ForeColor = Ui.Danger;
                    lblMsg.Text = ex.Message;
                }
            };
            btnCancel.Click += delegate { DialogResult = DialogResult.Cancel; Close(); };
            Ui.WireEnter(this, btnSave);
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            txtPw.Focus();
            txtPw.SelectAll();
        }
    }

    /// <summary>Dialog: Lokales Admin-Passwort aendern.</summary>
    internal sealed class ChangeAdminDialog : BaseDialog
    {
        private readonly AdminStore store;
        private readonly TextBox txtCurrent = Ui.Input(28, 116, 404, 32, true);
        private readonly TextBox txtNew = Ui.Input(28, 178, 404, 32, true);
        private readonly TextBox txtRepeat = Ui.Input(28, 240, 404, 32, true);
        private readonly Label lblErr;
        private readonly Button btnOk;

        public ChangeAdminDialog(AdminStore store) : base("Admin-Passwort ändern", 460, 384)
        {
            this.store = store;
            AddLabel("Admin-Passwort ändern", 28, 20, 404, 30, Ui.F(15f, true), Ui.TextCol);
            AddLabel("Das lokale Admin-Passwort schützt diese Verwaltung auf diesem PC. Es wird als PBKDF2-Hash gespeichert.", 28, 52, 404, 36, Ui.F(8.6f, false), Ui.Muted);
            AddLabel("Aktuelles Admin-Passwort", 28, 96, 404, 18, Ui.F(9f, true), Ui.TextCol);
            Controls.Add(txtCurrent);
            AddLabel("Neues Admin-Passwort (mind. 8 Zeichen)", 28, 158, 404, 18, Ui.F(9f, true), Ui.TextCol);
            Controls.Add(txtNew);
            AddLabel("Neues Passwort wiederholen", 28, 220, 404, 18, Ui.F(9f, true), Ui.TextCol);
            Controls.Add(txtRepeat);
            lblErr = AddLabel("", 28, 278, 404, 30, Ui.F(8.8f, false), Ui.Danger);
            btnOk = AddButton("Passwort ändern", 28, 316, 190, 40, "primary");
            Button btnCancel = AddButton("Abbrechen", 228, 316, 120, 40, "secondary");
            btnOk.Click += delegate
            {
                if (txtNew.Text != txtRepeat.Text)
                {
                    lblErr.Text = "Die neuen Passwörter stimmen nicht überein.";
                    return;
                }
                try
                {
                    store.ChangeAdminPassword(txtCurrent.Text, txtNew.Text);
                    DialogResult = DialogResult.OK;
                    Close();
                }
                catch (AdminStoreException ex)
                {
                    lblErr.Text = ex.Message;
                }
            };
            btnCancel.Click += delegate { DialogResult = DialogResult.Cancel; Close(); };
            Ui.WireEnter(this, btnOk);
        }
    }
}
