using System;
using System.Windows.Forms;

namespace KalenderAdmin
{
    internal static class Program
    {
        /// <summary>
        /// Einstiegspunkt.
        ///   KalenderAdmin.exe                      -> Oberflaeche (Store unter %APPDATA%\KalenderV1.0Admin\admin-store.json)
        ///   KalenderAdmin.exe --store &lt;datei&gt;      -> Oberflaeche mit eigener Store-Datei
        ///   KalenderAdmin.exe --selftest &lt;ordner&gt; -> Headless-Selbsttest, schreibt selftest-result.json + QR-PNGs
        /// </summary>
        [STAThread]
        private static int Main(string[] args)
        {
            string storePath = null;
            string selftestDir = null;
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (a == "--store" && i + 1 < args.Length) storePath = args[++i];
                else if (a == "--selftest" && i + 1 < args.Length) selftestDir = args[++i];
            }
            if (selftestDir != null) return SelfTest.Run(selftestDir);
            if (string.IsNullOrEmpty(storePath)) storePath = AdminStore.DefaultStorePath();

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            // DPI-Faktor der Anzeige bestimmen (Prozess ist system-DPI-aware, siehe app.manifest).
            // Die Oberflaechen skalieren ihre Elemente damit einmalig selbst (Ui.S / Scale in OnLoad).
            try
            {
                using (System.Drawing.Graphics g = System.Drawing.Graphics.FromHwnd(IntPtr.Zero))
                {
                    Ui.Scale = Math.Max(1f, Math.Min(4f, g.DpiX / 96f));
                }
            }
            catch (Exception)
            {
                Ui.Scale = 1f;
            }

            AdminStore store;
            try
            {
                store = AdminStore.Load(storePath);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Die Admin-Datei konnte nicht geladen werden:\n\n" + ex.Message + "\n\nPfad: " + storePath
                    + "\n\nBitte die Datei sichern oder umbenennen und die Anwendung erneut starten.",
                    "KalenderV1.1 Admin", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
            Application.Run(new MainForm(store));
            return 0;
        }
    }
}
