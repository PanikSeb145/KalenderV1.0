using System;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace KalenderAdmin
{
    /// <summary>
    /// Passwort-Hashing und Passwort-Generator der Admin-Anwendung.
    ///
    /// Exakt dasselbe Format wie die Kalender-App (com.kalender.core.Crypto):
    ///   pbkdf2-sha256$&lt;iterationen&gt;$&lt;salt-base64&gt;$&lt;hash-base64&gt;
    /// mit PBKDF2-HMAC-SHA256, 16 Byte Salt, 32 Byte Key und 210.000 Iterationen.
    /// Klartextpasswoerter werden niemals gespeichert.
    /// </summary>
    public static class AdminCrypto
    {
        public const string Algorithm = "pbkdf2-sha256";
        public const int DefaultIterations = 210000;
        public const int SaltBytes = 16;
        public const int HashBytes = 32;
        public const int MinIterations = 1000;
        public const int MaxIterations = 2000000;
        public const int MinPasswordLength = 8;

        private static readonly RNGCryptoServiceProvider Rng = new RNGCryptoServiceProvider();

        public static byte[] RandomBytes(int count)
        {
            if (count < 0) throw new ArgumentOutOfRangeException("count");
            byte[] b = new byte[count];
            lock (Rng) { Rng.GetBytes(b); }
            return b;
        }

        /// <summary>Erzeugt einen neuen Passwort-Hash im Format der App.</summary>
        public static string Hash(string password)
        {
            return Hash(password, DefaultIterations);
        }

        public static string Hash(string password, int iterations)
        {
            if (password == null) password = "";
            byte[] salt = RandomBytes(SaltBytes);
            byte[] key = Derive(password, salt, iterations, HashBytes);
            return Algorithm + "$" + iterations.ToString(CultureInfo.InvariantCulture) + "$"
                + Convert.ToBase64String(salt) + "$" + Convert.ToBase64String(key);
        }

        public static byte[] Derive(string password, byte[] salt, int iterations, int length)
        {
            using (Rfc2898DeriveBytes kdf = new Rfc2898DeriveBytes(password ?? "", salt, iterations, HashAlgorithmName.SHA256))
            {
                return kdf.GetBytes(length);
            }
        }

        /// <summary>Prueft ein Passwort gegen einen gespeicherten Hash (konstante Laufzeit beim Vergleich).</summary>
        public static bool Verify(string password, string stored)
        {
            string[] parts = ParseHash(stored);
            if (parts == null) return false;
            int iterations;
            if (!int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out iterations)) return false;
            if (iterations < MinIterations || iterations > MaxIterations) return false;
            byte[] salt, expected;
            try
            {
                salt = Convert.FromBase64String(parts[2]);
                expected = Convert.FromBase64String(parts[3]);
            }
            catch (FormatException) { return false; }
            if (salt.Length < 8 || salt.Length > 64 || expected.Length < 16 || expected.Length > 64) return false;
            byte[] actual = Derive(password ?? "", salt, iterations, expected.Length);
            return FixedTimeEquals(actual, expected);
        }

        public static bool IsSupportedHash(string stored)
        {
            string[] parts = ParseHash(stored);
            if (parts == null) return false;
            int iterations;
            if (!int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out iterations)) return false;
            if (iterations < MinIterations || iterations > MaxIterations) return false;
            try
            {
                byte[] salt = Convert.FromBase64String(parts[2]);
                byte[] hash = Convert.FromBase64String(parts[3]);
                return salt.Length >= 8 && salt.Length <= 64 && hash.Length >= 16 && hash.Length <= 64;
            }
            catch (FormatException) { return false; }
        }

        private static string[] ParseHash(string stored)
        {
            if (string.IsNullOrEmpty(stored)) return null;
            string[] parts = stored.Trim().Split('$');
            if (parts.Length != 4) return null;
            if (parts[0] != Algorithm) return null;
            return parts;
        }

        private static bool FixedTimeEquals(byte[] a, byte[] b)
        {
            if (a == null || b == null || a.Length != b.Length) return false;
            int diff = 0;
            for (int i = 0; i < a.Length; i++) diff |= a[i] ^ b[i];
            return diff == 0;
        }

        // ------------------------------------------------------------ Passwort-Generator

        private const string Upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";   // ohne I, O
        private const string Lower = "abcdefghijkmnopqrstuvwxyz";  // ohne l
        private const string Digits = "23456789";
        private const string Symbols = "!$%&*?+-=#@";

        /// <summary>Erzeugt ein kryptografisch zufaelliges Passwort (Standard: 16 Zeichen, alle Zeichenklassen).</summary>
        public static string GeneratePassword(int length = 16)
        {
            if (length < 8) length = 8;
            string all = Upper + Lower + Digits + Symbols;
            StringBuilder sb = new StringBuilder();
            // Mindestens je ein Zeichen aus jeder Klasse ...
            sb.Append(Upper[RandomInt(Upper.Length)]);
            sb.Append(Lower[RandomInt(Lower.Length)]);
            sb.Append(Digits[RandomInt(Digits.Length)]);
            sb.Append(Symbols[RandomInt(Symbols.Length)]);
            while (sb.Length < length) sb.Append(all[RandomInt(all.Length)]);
            // ... und anschliessend mischen (Fisher-Yates).
            char[] arr = sb.ToString().ToCharArray();
            for (int i = arr.Length - 1; i > 0; i--)
            {
                int j = RandomInt(i + 1);
                char t = arr[i]; arr[i] = arr[j]; arr[j] = t;
            }
            return new string(arr);
        }

        private static int RandomInt(int max)
        {
            if (max <= 1) return 0;
            // Rejection-Sampling, damit jede Zahl exakt gleich wahrscheinlich ist.
            long range = 1L << 32;
            long limit = range - (range % max);
            byte[] buf = new byte[4];
            while (true)
            {
                lock (Rng) { Rng.GetBytes(buf); }
                long v = (long)BitConverter.ToUInt32(buf, 0);
                if (v < limit) return (int)(v % (uint)max);
            }
        }

        public static bool IsPasswordAcceptable(string password)
        {
            return password != null && password.Length >= MinPasswordLength;
        }

        public static string DescribePassword(string password)
        {
            if (password == null) password = "";
            if (password.Length < MinPasswordLength) return "Zu kurz – mindestens " + MinPasswordLength + " Zeichen.";
            bool upper = false, lower = false, digit = false, symbol = false;
            foreach (char c in password)
            {
                if (char.IsUpper(c)) upper = true;
                else if (char.IsLower(c)) lower = true;
                else if (char.IsDigit(c)) digit = true;
                else symbol = true;
            }
            int classes = (upper ? 1 : 0) + (lower ? 1 : 0) + (digit ? 1 : 0) + (symbol ? 1 : 0);
            int score = (password.Length >= 12 ? 2 : 1) + (password.Length >= 16 ? 1 : 0) + classes;
            if (score >= 6) return "Stark";
            if (score >= 4) return "Gut";
            return "Okay";
        }
    }
}
