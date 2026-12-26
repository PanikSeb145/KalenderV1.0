using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Text;

namespace KalenderAdmin
{
    /// <summary>
    /// Eigenstaendiger QR-Code-Generator (Byte-Modus, Fehlerkorrektur-Level M, Versionen 1–10,
    /// max. 213 Bytes). Keine externen Bibliotheken; Algorithmus nach ISO/IEC 18004.
    /// Geeignet fuer die APK-Download-URL (Standard-URL benoetigt Version 8).
    /// </summary>
    public static class QrCode
    {
        private const int MinVersion = 1, MaxVersion = 10;
        // Level M: EC-Codewoerter pro Block und Blockanzahl je Version (Index = Version).
        private static readonly int[] EccPerBlockM = { 0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26 };
        private static readonly int[] NumBlocksM = { 0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5 };

        public sealed class QrResult
        {
            public int Version;
            public int Size;
            public int Mask;
            public byte[] Codewords;
            public bool[,] Modules; // [x, y]
        }

        public static QrResult Encode(string text)
        {
            byte[] dataBytes = Encoding.UTF8.GetBytes(text ?? "");
            int version = -1;
            int dataCw = 0;
            for (int v = MinVersion; v <= MaxVersion; v++)
            {
                int cw = DataCodewords(v);
                int countBits = v <= 9 ? 8 : 16;
                long needBits = 4 + countBits + (long)dataBytes.Length * 8;
                if (dataBytes.Length < (1 << countBits) && needBits <= (long)cw * 8)
                {
                    version = v;
                    dataCw = cw;
                    break;
                }
            }
            if (version < 0)
                throw new ArgumentException("Die URL ist zu lang fuer den QR-Code (max. " + ByteCapacity(10) + " Bytes).");

            // 1) Bitstrom: Modus (Byte = 0100), Laenge, Daten, Terminator, Padding
            int countBitsLen = version <= 9 ? 8 : 16;
            int capacityBits = dataCw * 8;
            List<bool> bits = new List<bool>();
            AppendBits(bits, 0x4, 4);
            AppendBits(bits, dataBytes.Length, countBitsLen);
            foreach (byte b in dataBytes) AppendBits(bits, b, 8);
            int term = Math.Min(4, capacityBits - bits.Count);
            for (int i = 0; i < term; i++) bits.Add(false);
            while (bits.Count % 8 != 0) bits.Add(false);
            byte[] data = new byte[dataCw];
            for (int i = 0; i < bits.Count / 8; i++)
            {
                int val = 0;
                for (int j = 0; j < 8; j++) if (bits[i * 8 + j]) val |= 1 << (7 - j);
                data[i] = (byte)val;
            }
            bool useEc = true;
            for (int i = bits.Count / 8; i < dataCw; i++)
            {
                data[i] = useEc ? (byte)0xEC : (byte)0x11;
                useEc = !useEc;
            }

            // 2) Fehlerkorrektur (Reed-Solomon) und Verschraenkung der Bloecke
            byte[] allCw = Interleave(data, version);

            // 3) Matrix aufbauen
            int size = version * 4 + 17;
            bool[,] modules = new bool[size, size];
            bool[,] isFunction = new bool[size, size];
            DrawFunctionPatterns(modules, isFunction, version, size);
            DrawCodewords(modules, isFunction, allCw, size);

            int bestMask = 0, bestScore = int.MaxValue;
            for (int m = 0; m < 8; m++)
            {
                ApplyMask(modules, isFunction, m, size);
                DrawFormatBits(modules, isFunction, m, size);
                int score = Penalty(modules, size);
                if (score < bestScore) { bestScore = score; bestMask = m; }
                ApplyMask(modules, isFunction, m, size); // rueckgaengig machen
            }
            ApplyMask(modules, isFunction, bestMask, size);
            DrawFormatBits(modules, isFunction, bestMask, size);

            QrResult res = new QrResult();
            res.Version = version;
            res.Size = size;
            res.Mask = bestMask;
            res.Codewords = allCw;
            res.Modules = modules;
            return res;
        }

        public static int ByteCapacity(int version)
        {
            int countBits = version <= 9 ? 8 : 16;
            int dataCw = DataCodewords(version);
            return (dataCw * 8 - 4 - countBits) / 8;
        }

        /// <summary>Rendert den QR-Code als PNG-taugliches Bitmap (dunkle Module #0B1220 auf Weiss).</summary>
        public static Bitmap Render(string text, int scale, int quietZone = 4)
        {
            QrResult qr = Encode(text);
            if (scale < 1) scale = 1;
            int full = qr.Size + quietZone * 2;
            Bitmap bmp = new Bitmap(full * scale, full * scale, PixelFormat.Format24bppRgb);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.Clear(Color.White);
                using (Brush dark = new SolidBrush(Color.FromArgb(0x0B, 0x12, 0x20)))
                {
                    for (int y = 0; y < qr.Size; y++)
                    {
                        for (int x = 0; x < qr.Size; x++)
                        {
                            if (qr.Modules[x, y])
                                g.FillRectangle(dark, (x + quietZone) * scale, (y + quietZone) * scale, scale, scale);
                        }
                    }
                }
            }
            return bmp;
        }

        // ------------------------------------------------------------ Kapazitaet / Tabellen

        private static int NumRawDataModules(int ver)
        {
            int result = (16 * ver + 128) * ver + 64;
            if (ver >= 2)
            {
                int numAlign = ver / 7 + 2;
                result -= (25 * numAlign - 10) * numAlign - 55;
                if (ver >= 7) result -= 36;
            }
            return result;
        }

        private static int TotalCodewords(int ver) { return NumRawDataModules(ver) / 8; }

        private static int DataCodewords(int ver)
        {
            return TotalCodewords(ver) - EccPerBlockM[ver] * NumBlocksM[ver];
        }

        private static int[] AlignmentPositions(int ver)
        {
            if (ver == 1) return new int[0];
            int numAlign = ver / 7 + 2;
            int step = (ver * 4 + numAlign * 2 + 1) / (numAlign * 2 - 2) * 2;
            List<int> result = new List<int>();
            result.Add(6);
            for (int pos = ver * 4 + 10; result.Count < numAlign; pos -= step) result.Insert(1, pos);
            return result.ToArray();
        }

        private static void AppendBits(List<bool> bits, int value, int len)
        {
            for (int i = len - 1; i >= 0; i--) bits.Add(((value >> i) & 1) != 0);
        }

        private static bool GetBit(int value, int i) { return ((value >> i) & 1) != 0; }

        // ------------------------------------------------------------ Reed-Solomon (GF(256), 0x11D)

        private static byte[] RsDivisor(int degree)
        {
            byte[] result = new byte[degree];
            result[degree - 1] = 1;
            byte root = 1;
            for (int i = 0; i < degree; i++)
            {
                for (int j = 0; j < degree; j++)
                {
                    result[j] = GfMul(result[j], root);
                    if (j + 1 < degree) result[j] ^= result[j + 1];
                }
                root = GfMul(root, 2);
            }
            return result;
        }

        private static byte[] RsRemainder(byte[] data, byte[] divisor)
        {
            byte[] result = new byte[divisor.Length];
            foreach (byte b in data)
            {
                int factor = (b ^ result[0]) & 0xFF;
                Array.Copy(result, 1, result, 0, result.Length - 1);
                result[result.Length - 1] = 0;
                for (int i = 0; i < divisor.Length; i++) result[i] ^= GfMul(divisor[i], (byte)factor);
            }
            return result;
        }

        private static byte GfMul(byte x, byte y)
        {
            int z = 0;
            for (int i = 7; i >= 0; i--)
            {
                z = ((z << 1) ^ ((z >> 7) * 0x11D)) & 0x1FF;
                z ^= ((y >> i) & 1) * x;
            }
            return (byte)(z & 0xFF);
        }

        private static byte[] Interleave(byte[] data, int ver)
        {
            int numBlocks = NumBlocksM[ver];
            int eccLen = EccPerBlockM[ver];
            int totalCw = TotalCodewords(ver);
            byte[] divisor = RsDivisor(eccLen);
            int numShortBlocks = numBlocks - data.Length % numBlocks;
            int shortBlockLen = data.Length / numBlocks;

            List<byte[]> dataBlocks = new List<byte[]>();
            List<byte[]> eccBlocks = new List<byte[]>();
            int offset = 0;
            for (int b = 0; b < numBlocks; b++)
            {
                int len = shortBlockLen + (b < numShortBlocks ? 0 : 1);
                byte[] block = new byte[len];
                Array.Copy(data, offset, block, 0, len);
                offset += len;
                dataBlocks.Add(block);
                eccBlocks.Add(RsRemainder(block, divisor));
            }
            byte[] result = new byte[totalCw];
            int k = 0;
            for (int i = 0; i <= shortBlockLen; i++)
            {
                for (int b = 0; b < numBlocks; b++)
                {
                    if (i < dataBlocks[b].Length) result[k++] = dataBlocks[b][i];
                }
            }
            for (int i = 0; i < eccLen; i++)
            {
                for (int b = 0; b < numBlocks; b++) result[k++] = eccBlocks[b][i];
            }
            if (k != totalCw) throw new InvalidOperationException("QR-Interleaving fehlgeschlagen.");
            return result;
        }

        // ------------------------------------------------------------ Matrix

        private static void SetFunction(bool[,] modules, bool[,] isFunction, int x, int y, bool dark)
        {
            int size = modules.GetLength(0);
            if (x < 0 || y < 0 || x >= size || y >= size) return;
            modules[x, y] = dark;
            isFunction[x, y] = true;
        }

        private static void DrawFunctionPatterns(bool[,] modules, bool[,] isFunction, int ver, int size)
        {
            // Taktmuster
            for (int i = 0; i < size; i++)
            {
                SetFunction(modules, isFunction, i, 6, i % 2 == 0);
                SetFunction(modules, isFunction, 6, i, i % 2 == 0);
            }
            // Suchmuster mit Trennlinien (3,3), (size-4,3), (3,size-4)
            int[][] centers = new int[][] { new int[] { 3, 3 }, new int[] { size - 4, 3 }, new int[] { 3, size - 4 } };
            foreach (int[] c in centers)
            {
                for (int dy = -4; dy <= 4; dy++)
                {
                    for (int dx = -4; dx <= 4; dx++)
                    {
                        int dist = Math.Max(Math.Abs(dx), Math.Abs(dy));
                        SetFunction(modules, isFunction, c[0] + dx, c[1] + dy, dist != 2 && dist != 4);
                    }
                }
            }
            // Ausrichtungsmuster
            int[] align = AlignmentPositions(ver);
            for (int i = 0; i < align.Length; i++)
            {
                for (int j = 0; j < align.Length; j++)
                {
                    if ((i == 0 && j == 0) || (i == 0 && j == align.Length - 1) || (i == align.Length - 1 && j == 0)) continue;
                    for (int dy = -2; dy <= 2; dy++)
                    {
                        for (int dx = -2; dx <= 2; dx++)
                        {
                            SetFunction(modules, isFunction, align[i] + dx, align[j] + dy, Math.Max(Math.Abs(dx), Math.Abs(dy)) != 1);
                        }
                    }
                }
            }
            // Format-Bereiche reservieren (Maske 0 als Platzhalter) + Versionsinfo
            DrawFormatBits(modules, isFunction, 0, size);
            if (ver >= 7)
            {
                int rem = ver;
                for (int i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
                int bits = (ver << 12) | rem;
                for (int i = 0; i < 18; i++)
                {
                    bool bit = GetBit(bits, i);
                    int a = size - 11 + i % 3;
                    int b = i / 3;
                    SetFunction(modules, isFunction, a, b, bit);
                    SetFunction(modules, isFunction, b, a, bit);
                }
            }
        }

        private static void DrawFormatBits(bool[,] modules, bool[,] isFunction, int mask, int size)
        {
            // Fehlerkorrektur-Level M hat die Formatbits 00.
            int data = mask;
            int rem = data;
            for (int i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
            int bits = ((data << 10) | rem) ^ 0x5412;

            for (int i = 0; i <= 5; i++) SetFunction(modules, isFunction, 8, i, GetBit(bits, i));
            SetFunction(modules, isFunction, 8, 7, GetBit(bits, 6));
            SetFunction(modules, isFunction, 8, 8, GetBit(bits, 7));
            SetFunction(modules, isFunction, 7, 8, GetBit(bits, 8));
            for (int i = 9; i < 15; i++) SetFunction(modules, isFunction, 14 - i, 8, GetBit(bits, i));

            for (int i = 0; i < 8; i++) SetFunction(modules, isFunction, size - 1 - i, 8, GetBit(bits, i));
            for (int i = 8; i < 15; i++) SetFunction(modules, isFunction, 8, size - 15 + i, GetBit(bits, i));
            SetFunction(modules, isFunction, 8, size - 8, true); // dunkles Modul
        }

        private static void DrawCodewords(bool[,] modules, bool[,] isFunction, byte[] codewords, int size)
        {
            int i = 0;
            int totalBits = codewords.Length * 8;
            for (int right = size - 1; right >= 1; right -= 2)
            {
                if (right == 6) right = 5;
                for (int vert = 0; vert < size; vert++)
                {
                    for (int j = 0; j < 2; j++)
                    {
                        int x = right - j;
                        bool upward = ((right + 1) & 2) == 0;
                        int y = upward ? size - 1 - vert : vert;
                        if (!isFunction[x, y] && i < totalBits)
                        {
                            modules[x, y] = GetBit(codewords[i >> 3], 7 - (i & 7));
                            i++;
                        }
                    }
                }
            }
        }

        private static void ApplyMask(bool[,] modules, bool[,] isFunction, int mask, int size)
        {
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    if (!isFunction[x, y] && MaskBit(mask, x, y)) modules[x, y] = !modules[x, y];
                }
            }
        }

        private static bool MaskBit(int mask, int x, int y)
        {
            switch (mask)
            {
                case 0: return (x + y) % 2 == 0;
                case 1: return y % 2 == 0;
                case 2: return x % 3 == 0;
                case 3: return (x + y) % 3 == 0;
                case 4: return (x / 3 + y / 2) % 2 == 0;
                case 5: return (x * y) % 2 + (x * y) % 3 == 0;
                case 6: return ((x * y) % 2 + (x * y) % 3) % 2 == 0;
                case 7: return ((x + y) % 2 + (x * y) % 3) % 2 == 0;
                default: return false;
            }
        }

        // ------------------------------------------------------------ Maskenbewertung (ISO 18004)

        private static int Penalty(bool[,] modules, int size)
        {
            int result = 0;
            for (int y = 0; y < size; y++)
            {
                bool runColor = false;
                int run = 0;
                int[] hist = new int[7];
                for (int x = 0; x < size; x++)
                {
                    if (modules[x, y] == runColor)
                    {
                        run++;
                        if (run == 5) result += 3; else if (run > 5) result += 1;
                    }
                    else
                    {
                        AddHistory(run, hist, size);
                        if (!runColor) result += CountPatterns(hist) * 40;
                        runColor = modules[x, y];
                        run = 1;
                    }
                }
                result += TerminateAndCount(runColor, run, hist, size) * 40;
            }
            for (int x = 0; x < size; x++)
            {
                bool runColor = false;
                int run = 0;
                int[] hist = new int[7];
                for (int y = 0; y < size; y++)
                {
                    if (modules[x, y] == runColor)
                    {
                        run++;
                        if (run == 5) result += 3; else if (run > 5) result += 1;
                    }
                    else
                    {
                        AddHistory(run, hist, size);
                        if (!runColor) result += CountPatterns(hist) * 40;
                        runColor = modules[x, y];
                        run = 1;
                    }
                }
                result += TerminateAndCount(runColor, run, hist, size) * 40;
            }
            for (int y = 0; y < size - 1; y++)
            {
                for (int x = 0; x < size - 1; x++)
                {
                    bool c = modules[x, y];
                    if (c == modules[x + 1, y] && c == modules[x, y + 1] && c == modules[x + 1, y + 1]) result += 3;
                }
            }
            int dark = 0;
            for (int y = 0; y < size; y++) for (int x = 0; x < size; x++) if (modules[x, y]) dark++;
            int total = size * size;
            int k = Math.Abs(dark * 20 - total * 10) / total;
            result += k * 10;
            return result;
        }

        private static int CountPatterns(int[] h)
        {
            int n = h[1];
            bool core = n > 0 && h[2] == n && h[3] == n * 3 && h[4] == n && h[5] == n;
            return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
        }

        private static void AddHistory(int run, int[] h, int size)
        {
            if (h[0] == 0) run += size;
            Array.Copy(h, 0, h, 1, 6);
            h[0] = run;
        }

        private static int TerminateAndCount(bool runColor, int run, int[] h, int size)
        {
            if (runColor)
            {
                AddHistory(run, h, size);
                run = 0;
            }
            run += size;
            AddHistory(run, h, size);
            return CountPatterns(h);
        }
    }
}
