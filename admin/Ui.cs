using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace KalenderAdmin
{
    /// <summary>Gemeinsame Gestaltungselemente der Admin-Oberflaeche (Farben, Buttons, Karten).</summary>
    internal static class Ui
    {
        /// <summary>DPI-Faktor (1.0 = 96 DPI / 100 %, 1.5 = 144 DPI / 150 %). Wird in Program.Main gesetzt.</summary>
        public static float Scale = 1f;

        /// <summary>Skaliert einen Design-Pixelwert (96 DPI) auf die aktuelle Bildschirm-DPI.</summary>
        public static int S(int px)
        {
            return (int)Math.Round(px * Scale);
        }

        public static readonly Color Bg = Color.FromArgb(0xF3, 0xF4, 0xF9);
        public static readonly Color Card = Color.White;
        public static readonly Color Border = Color.FromArgb(0xE2, 0xE6, 0xF0);
        public static readonly Color TextCol = Color.FromArgb(0x11, 0x18, 0x27);
        public static readonly Color Muted = Color.FromArgb(0x6B, 0x72, 0x80);
        public static readonly Color Accent = Color.FromArgb(0x4F, 0x6B, 0xED);
        public static readonly Color AccentDark = Color.FromArgb(0x3B, 0x55, 0xD9);
        public static readonly Color AccentSoft = Color.FromArgb(0xEE, 0xF1, 0xFF);
        public static readonly Color Danger = Color.FromArgb(0xDC, 0x26, 0x26);
        public static readonly Color DangerSoft = Color.FromArgb(0xFE, 0xF2, 0xF2);
        public static readonly Color Success = Color.FromArgb(0x16, 0xA3, 0x4A);
        public static readonly Color Warn = Color.FromArgb(0xD9, 0x77, 0x06);
        public static readonly Color Sidebar = Color.FromArgb(0x1B, 0x20, 0x30);
        public static readonly Color SidebarHover = Color.FromArgb(0x2A, 0x31, 0x47);
        public static readonly Color SidebarText = Color.FromArgb(0xC7, 0xCE, 0xE0);
        public static readonly Color SidebarMuted = Color.FromArgb(0x8A, 0x93, 0xAD);

        public static Font F(float size, bool bold)
        {
            return new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Point);
        }

        public static GraphicsPath RoundedPath(Rectangle r, int radius)
        {
            GraphicsPath path = new GraphicsPath();
            int d = Math.Max(1, S(radius) * 2);
            if (d > r.Width) d = r.Width;
            if (d > r.Height) d = r.Height;
            path.AddArc(r.X, r.Y, d, d, 180, 90);
            path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        public static CardPanel NewCard(int x, int y, int w, int h)
        {
            CardPanel c = new CardPanel();
            c.Location = new Point(x, y);
            c.Size = new Size(w, h);
            c.Radius = 12;
            return c;
        }

        public static Label Label(string text, int x, int y, int w, int h, Font font, Color color, ContentAlignment align)
        {
            Label l = new Label();
            l.Text = text;
            l.Location = new Point(x, y);
            l.Size = new Size(w, h);
            l.Font = font;
            l.ForeColor = color;
            l.BackColor = Color.Transparent;
            l.TextAlign = align;
            l.AutoEllipsis = false;
            l.UseMnemonic = false;   // "&" woertlich anzeigen (z. B. "Konten & Daten")
            return l;
        }

        public static Label Title(string text, int x, int y, int w)
        {
            return Label(text, x, y, w, 34, F(18f, true), TextCol, ContentAlignment.MiddleLeft);
        }

        public static Label Subtitle(string text, int x, int y, int w, int h)
        {
            Label l = Label(text, x, y, w, h, F(9.5f, false), Muted, ContentAlignment.TopLeft);
            return l;
        }

        public static TextBox Input(int x, int y, int w, int h, bool password)
        {
            TextBox t = new TextBox();
            t.Location = new Point(x, y);
            t.Size = new Size(w, h);
            t.Font = F(10.5f, false);
            t.BorderStyle = BorderStyle.FixedSingle;
            t.BackColor = Color.White;
            t.ForeColor = TextCol;
            t.AutoSize = false;
            t.UseSystemPasswordChar = password;
            return t;
        }

        public static Button Button(string text, int x, int y, int w, int h, string kind)
        {
            Button b = new Button();
            b.Text = text;
            b.Location = new Point(x, y);
            b.Size = new Size(w, h);
            b.FlatStyle = FlatStyle.Flat;
            b.UseVisualStyleBackColor = false;
            b.Cursor = Cursors.Hand;
            b.Font = F(9.5f, kind == "primary" || kind == "danger");
            b.TabStop = true;
            Color hover;
            if (kind == "primary")
            {
                b.BackColor = Accent; b.ForeColor = Color.White; hover = AccentDark;
                b.FlatAppearance.BorderSize = 0;
            }
            else if (kind == "danger")
            {
                b.BackColor = Color.White; b.ForeColor = Danger; hover = DangerSoft;
                b.FlatAppearance.BorderSize = 1; b.FlatAppearance.BorderColor = Color.FromArgb(0xFC, 0xA5, 0xA5);
            }
            else if (kind == "soft")
            {
                b.BackColor = AccentSoft; b.ForeColor = Accent; hover = Color.FromArgb(0xDF, 0xE5, 0xFF);
                b.FlatAppearance.BorderSize = 0;
            }
            else
            {
                b.BackColor = Color.White; b.ForeColor = TextCol; hover = Color.FromArgb(0xF3, 0xF5, 0xFA);
                b.FlatAppearance.BorderSize = 1; b.FlatAppearance.BorderColor = Color.FromArgb(0xCF, 0xD6, 0xE6);
            }
            Color normal = b.BackColor;
            b.MouseEnter += delegate { if (b.Enabled) b.BackColor = hover; };
            b.MouseLeave += delegate { b.BackColor = normal; };
            b.EnabledChanged += delegate { b.BackColor = b.Enabled ? normal : Color.FromArgb(0xE9, 0xEC, 0xF3); b.ForeColor = b.Enabled ? (kind == "primary" ? Color.White : (kind == "danger" ? Danger : (kind == "soft" ? Accent : TextCol))) : Color.FromArgb(0x9A, 0xA2, 0xB5); };
            return b;
        }

        public static void StyleList(ListView lv)
        {
            lv.View = View.Details;
            lv.FullRowSelect = true;
            lv.HideSelection = false;
            lv.MultiSelect = false;
            lv.BorderStyle = BorderStyle.FixedSingle;
            lv.HeaderStyle = ColumnHeaderStyle.Nonclickable;
            lv.Font = F(9.5f, false);
            lv.BackColor = Color.White;
            lv.ForeColor = TextCol;
            lv.GridLines = false;
            lv.OwnerDraw = false;
            // Zeilenhoehe ueber eine leere Bildliste (30 Design-Pixel, mit DPI skaliert)
            ImageList il = new ImageList();
            il.ImageSize = new Size(1, Math.Max(28, S(32)));
            lv.SmallImageList = il;
        }

        public static void WireEnter(Control root, Button defaultButton)
        {
            foreach (Control c in root.Controls)
            {
                if (c is TextBox)
                {
                    c.KeyDown += delegate(object s, KeyEventArgs e)
                    {
                        if (e.KeyCode == Keys.Enter && defaultButton.Enabled)
                        {
                            e.SuppressKeyPress = true;
                            defaultButton.PerformClick();
                        }
                    };
                }
                if (c.HasChildren) WireEnter(c, defaultButton);
            }
        }

        public static string Shorten(string text, int max)
        {
            if (text == null) return "";
            if (text.Length <= max) return text;
            return text.Substring(0, Math.Max(0, max - 1)) + "…";
        }
    }

    /// <summary>Weisse Karte mit abgerundeten Ecken und feiner Umrandung.</summary>
    internal sealed class CardPanel : Panel
    {
        public int Radius = 12;

        public CardPanel()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
            BackColor = Ui.Card;
        }

        protected override void OnResize(EventArgs eventargs)
        {
            base.OnResize(eventargs);
            UpdateRegion();
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            UpdateRegion();
        }

        private void UpdateRegion()
        {
            if (Width <= 0 || Height <= 0) return;
            using (GraphicsPath path = Ui.RoundedPath(new Rectangle(0, 0, Width, Height), Radius))
            {
                Region old = Region;
                Region = new Region(path);
                if (old != null) old.Dispose();
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using (GraphicsPath path = Ui.RoundedPath(new Rectangle(0, 0, Width - 1, Height - 1), Radius))
            using (Pen pen = new Pen(Ui.Border, 1f))
            {
                e.Graphics.DrawPath(pen, path);
            }
        }
    }
}
