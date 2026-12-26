# KalenderV1.0 Admin - automatisierter GUI-Smoke-Test ueber Win32-Nachrichten (ohne externe Tools).
#
# Getestet wird die echte KalenderAdmin.exe: Ersteinrichtung, Seitenwechsel, Konto anlegen,
# Passwort zuruecksetzen, QR-Code-Seite, Aktivitaetsprotokoll, Abmelden und Anmelden.
# Nur ASCII im Skript (PowerShell 5.1 liest BOM-lose Dateien sonst als ANSI); Umlaute per [char].
#
# Aufruf:
#   powershell -ExecutionPolicy Bypass -File tests\admin\gui-smoke.ps1 -Exe <KalenderAdmin.exe> -Store <store.json> -OutDir <ordner> -Fresh
#   powershell -ExecutionPolicy Bypass -File tests\admin\gui-smoke.ps1 -Exe <KalenderAdmin.exe> -Store <gefuellter-store.json> -OutDir <ordner>
param(
    [Parameter(Mandatory = $true)][string]$Exe,
    [Parameter(Mandatory = $true)][string]$Store,
    [Parameter(Mandatory = $true)][string]$OutDir,
    [string]$AdminPassword = 'Admin-Passwort-2026!',
    [string]$NewUser = 'test.konto',
    [string]$NewPassword = 'Test-Passwort-2026!',
    [switch]$Fresh
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class W {
    public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, string lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, StringBuilder lParam);
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();

    public static string Text(IntPtr h) { StringBuilder sb = new StringBuilder(1024); GetWindowText(h, sb, sb.Capacity); return sb.ToString(); }
    public static string Cls(IntPtr h) { StringBuilder sb = new StringBuilder(256); GetClassName(h, sb, sb.Capacity); return sb.ToString(); }
    public static List<IntPtr> TopWindows(uint pid) {
        List<IntPtr> list = new List<IntPtr>();
        EnumWindows(delegate(IntPtr h, IntPtr l) { uint p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h)) list.Add(h); return true; }, IntPtr.Zero);
        return list;
    }
    public static List<IntPtr> Children(IntPtr parent) {
        List<IntPtr> list = new List<IntPtr>();
        EnumChildWindows(parent, delegate(IntPtr h, IntPtr l) { list.Add(h); return true; }, IntPtr.Zero);
        return list;
    }
    public static RECT Rect(IntPtr h) { RECT r; GetWindowRect(h, out r); return r; }
    public static void SetText(IntPtr h, string text) { SendMessage(h, 0x000C, IntPtr.Zero, text); }
    public static string GetText(IntPtr h) { StringBuilder sb = new StringBuilder(1024); SendMessage(h, 0x000D, (IntPtr)sb.Capacity, sb); return sb.ToString(); }
    public static void Click(IntPtr h) { PostMessage(h, 0x00F5, IntPtr.Zero, IntPtr.Zero); }   // BM_CLICK
    public static void ClickAt(int x, int y) {
        SetCursorPos(x, y);
        mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero);
        mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
    }
}
"@

try { [void][W]::SetProcessDPIAware() } catch {}
$umlA = [string][char]0x00E4; $umlU = [string][char]0x00DC; $umlUe = [string][char]0x00FC
$navAktivitaet = 'Aktivit' + $umlA + 't'
$navUebersicht = $umlU + 'bersicht'
$resetPwText = 'Passwort zur' + $umlUe + 'cksetzen'

$script:pass = 0; $script:fail = 0; $script:results = @()
function Check([string]$name, [bool]$ok, [string]$detail = '') {
    if ($ok) { $script:pass++ } else { $script:fail++ }
    $script:results += [pscustomobject]@{ name = $name; ok = $ok; detail = $detail }
    Write-Host ("{0}  {1}{2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $name, $(if ($detail) { ' - ' + $detail } else { '' }))
}

function Save-Shot([IntPtr]$h, [string]$file) {
    [void][W]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 3)   # HWND_TOPMOST, Position/Groesse unveraendert
    [void][W]::SetForegroundWindow($h)
    Start-Sleep -Milliseconds 400
    $r = [W]::Rect($h)
    $w = $r.Right - $r.Left; $hh = $r.Bottom - $r.Top
    $bmp = New-Object System.Drawing.Bitmap($w, $hh)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $hh)))
    $g.Dispose()
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
}

function Get-Children([IntPtr]$parent, [string]$classPattern) {
    $list = @()
    foreach ($c in [W]::Children($parent)) {
        if ([W]::Cls($c) -match $classPattern) { $list += $c }
    }
    return $list
}

function Find-Button([IntPtr]$parent, [string]$text, [switch]$Contains) {
    foreach ($c in (Get-Children $parent '\.BUTTON\.')) {
        $t = ([W]::Text($c)).Trim().Replace('&', '')   # Beschleunigerzeichen von MessageBox-Buttons entfernen (&Ja -> Ja)
        if (($Contains -and $t.Contains($text)) -or (-not $Contains -and $t -eq $text)) { return $c }
    }
    return [IntPtr]::Zero
}

function Click-Button([IntPtr]$parent, [string]$text, [switch]$Contains) {
    $b = Find-Button $parent $text -Contains:$Contains
    if ($b -eq [IntPtr]::Zero) { throw "Button '$text' nicht gefunden." }
    [W]::Click($b)
    Start-Sleep -Milliseconds 350
}

function Get-Edits([IntPtr]$parent) {
    $list = @()
    foreach ($c in (Get-Children $parent '\.EDIT\.')) { if ([W]::IsWindowVisible($c)) { $list += $c } }
    return $list
}

function Has-Text([IntPtr]$parent, [string]$needle) {
    foreach ($c in (Get-Children $parent '\.STATIC\.')) {
        if (([W]::Text($c)).Contains($needle)) { return $true }
    }
    return $false
}

function Wait-Window([uint32]$procId, [string]$title, [int]$timeoutMs = 8000) {
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ($sw.ElapsedMilliseconds -lt $timeoutMs) {
        foreach ($h in [W]::TopWindows($procId)) { if ([W]::Text($h) -eq $title) { return $h } }
        Start-Sleep -Milliseconds 120
    }
    return [IntPtr]::Zero
}

# Wartet auf ein Dialog-/MessageBox-Fenster (nicht das Hauptfenster) und klickt dort einen der Buttons.
function Close-Dialog([uint32]$procId, [IntPtr]$mainHwnd, [string[]]$buttonNames, [int]$timeoutMs = 6000) {
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ($sw.ElapsedMilliseconds -lt $timeoutMs) {
        foreach ($h in [W]::TopWindows($procId)) {
            if ($h -eq $mainHwnd) { continue }
            $cls = [W]::Cls($h)
            # Standard-MessageBoxen (#32770) zuerst per WM_COMMAND mit der Dialog-ID bedienen
            # (IDOK=1, IDCANCEL=2, IDYES=6, IDNO=7). Ihr BM_CLICK auf die DirectUI-Buttons wird ignoriert.
            if ($cls -eq '#32770') {
                foreach ($n in $buttonNames) {
                    $ids = @()
                    if ($n -eq 'OK') { $ids = @(1, 6, 2) } elseif ($n -eq 'Ja' -or $n -eq 'Yes') { $ids = @(6) } elseif ($n -eq 'Nein' -or $n -eq 'No') { $ids = @(7) } elseif ($n -eq 'Abbrechen' -or $n -eq 'Cancel') { $ids = @(2) }
                    if ($ids.Count -eq 0) { continue }
                    $title = [W]::Text($h)
                    # Mehrfach senden: unmittelbar nach dem Oeffnen befindet sich die MessageBox evtl. noch in
                    # der Initialisierung. Fuer reine OK-Boxen schliesst auf diesem Windows IDYES/IDCANCEL
                    # zuverlaessig (IDOK wird von der TaskDialog-MessageBox ignoriert), daher IDs durchprobieren.
                    foreach ($id in $ids) {
                        for ($try = 0; $try -lt 4; $try++) {
                            [void][W]::PostMessage($h, 0x0111, [IntPtr]$id, [IntPtr]::Zero)
                            Start-Sleep -Milliseconds 320
                            if (-not ([W]::TopWindows($procId) -contains $h)) { return $title }
                        }
                    }
                    return $title
                }
                continue
            }
            foreach ($n in $buttonNames) {
                $b = Find-Button $h $n
                if ($b -ne [IntPtr]::Zero) {
                    $title = [W]::Text($h)
                    [W]::Click($b)
                    Start-Sleep -Milliseconds 150
                    # Warten, bis das Fenster wirklich geschlossen ist (max. 2 s)
                    $sw2 = [System.Diagnostics.Stopwatch]::StartNew()
                    while ($sw2.ElapsedMilliseconds -lt 2000) {
                        if (-not ([W]::TopWindows($procId) -contains $h)) { break }
                        Start-Sleep -Milliseconds 100
                    }
                    return $title
                }
            }
        }
        Start-Sleep -Milliseconds 120
    }
    return $null
}

# Klickt mit der echten Maus in eine Zeile einer ListView (WinForms-ListView).
function Select-Row([IntPtr]$lv, [int]$rowIndex) {
    $header = [W]::SendMessage($lv, 0x101F, [IntPtr]::Zero, [IntPtr]::Zero)   # LVM_GETHEADER
    $rh = [W]::Rect($header); $rl = [W]::Rect($lv)
    $dpi = [W]::GetDpiForWindow($lv)
    $rowH = [int][math]::Round(32 * $dpi / 96.0)
    $x = $rl.Left + [int](60 * $dpi / 96.0)
    $y = $rh.Bottom + [int](($rowIndex + 0.5) * $rowH)
    if ($env:KALENDER_GUI_DEBUG -eq '1') {
        $pt = New-Object W+POINT; $pt.X = $x; $pt.Y = $y
        $hit = [W]::WindowFromPoint($pt); $fg = [W]::GetForegroundWindow()
        Write-Host ("  [Select-Row] lv={0},{1} {2}x{3} headerBottom={4} rowH={5} click=({6},{7}) hitClass={8} hitText='{9}' fg={10}" -f $rl.Left, $rl.Top, ($rl.Right - $rl.Left), ($rl.Bottom - $rl.Top), $rh.Bottom, $rowH, $x, $y, [W]::Cls($hit), [W]::Text($hit), $fg)
    }
    [W]::ClickAt($x, $y)
    Start-Sleep -Milliseconds 450
}

if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }
if ($Fresh -and (Test-Path $Store)) { Remove-Item $Store -Force }

$p = Start-Process -FilePath $Exe -ArgumentList @('--store', $Store) -PassThru
try {
    $main = Wait-Window ([uint32]$p.Id) 'KalenderV1.0 Admin' 10000
    if ($main -eq [IntPtr]::Zero) { throw 'Hauptfenster ist nicht erschienen.' }
    Start-Sleep -Milliseconds 1300
    $r = [W]::Rect($main)
    $wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    $dpi = [W]::GetDpiForWindow($main)
    Check 'Fenster erscheint und passt in den Bildschirmbereich' ($r.Left -ge $wa.Left - 1 -and $r.Top -ge $wa.Top - 1 -and $r.Right -le $wa.Right + 1 -and $r.Bottom -le $wa.Bottom + 1) ("DPI=$dpi, Fenster=$($r.Left),$($r.Top) $($r.Right - $r.Left)x$($r.Bottom - $r.Top), Arbeitsbereich=$($wa.Width)x$($wa.Height)")

    if ($Fresh) {
        # ---------- Ersteinrichtung
        Save-Shot $main (Join-Path $OutDir '01-ersteinrichtung.png')
        $edits = Get-Edits $main
        Check 'Ersteinrichtung zeigt zwei Passwortfelder' ($edits.Count -eq 2) ("Edit-Felder: $($edits.Count)")
        if ($edits.Count -lt 2) { throw 'Passwortfelder nicht gefunden.' }
        [W]::SetText($edits[0], $AdminPassword)
        [W]::SetText($edits[1], $AdminPassword)
        Start-Sleep -Milliseconds 200
        Click-Button $main 'Admin-Passwort festlegen'
        Start-Sleep -Milliseconds 1300
        Check 'Admin-Passwort festgelegt, Uebersicht erscheint' (Has-Text $main 'Konten gesamt') ''
        Save-Shot $main (Join-Path $OutDir '02-uebersicht-leer.png')

        # ---------- Navigation: Konten (leer)
        Click-Button $main 'Konten' -Contains
        Start-Sleep -Milliseconds 900
        Check 'Seite Konten mit Leerzustand' (Has-Text $main 'Noch keine Konten') ''
        Save-Shot $main (Join-Path $OutDir '03-konten-leer.png')

        # ---------- Konto anlegen
        Click-Button $main '+ Neues Konto'
        $dlg = Wait-Window ([uint32]$p.Id) 'Neues Konto' 6000
        Check 'Dialog Neues Konto oeffnet' ($dlg -ne [IntPtr]::Zero) ''
        if ($dlg -ne [IntPtr]::Zero) {
            $edits = Get-Edits $dlg
            Check 'Dialog hat vier Eingabefelder' ($edits.Count -ge 4) ("Edit-Felder: $($edits.Count)")
            if ($edits.Count -ge 4) {
                [W]::SetText($edits[0], $NewUser)
                [W]::SetText($edits[1], 'Test Konto')
                [W]::SetText($edits[2], 'test.konto@example.de')
                Click-Button $dlg 'Generieren'
                Start-Sleep -Milliseconds 300
                $genPw = [W]::GetText($edits[3])
                Check 'Passwort-Generator fuellt das Feld' ($genPw.Length -eq 16) ("Laenge: $($genPw.Length)")
                [W]::SetText($edits[3], $NewPassword)
                Start-Sleep -Milliseconds 200
                Save-Shot $dlg (Join-Path $OutDir '04-dialog-neues-konto.png')
                Click-Button $dlg 'Konto anlegen'
                $title = Close-Dialog ([uint32]$p.Id) $main @('OK') 6000
                Check 'Konto-erstellt-Meldung erscheint' ($title -ne $null) ("Dialog: $title")
            }
        }
        Start-Sleep -Milliseconds 500
        $lv = (Get-Children $main 'SysListView32' | Where-Object { [W]::IsWindowVisible($_) } | Select-Object -First 1)
        $count = if ($lv) { [int][W]::SendMessage($lv, 0x1004, [IntPtr]::Zero, [IntPtr]::Zero) } else { -1 }   # LVM_GETITEMCOUNT
        Check 'Neues Konto erscheint in der Kontenliste' ($count -eq 1) ("Zeilen: $count")
        Save-Shot $main (Join-Path $OutDir '05-konten-mit-konto.png')

        # ---------- Passwort zuruecksetzen (erste Zeile auswaehlen)
        if ($lv) { Select-Row $lv 0 }
        $btnReset = Find-Button $main $resetPwText
        Check 'Zeilenauswahl aktiviert die Aktionsbuttons' ($btnReset -ne [IntPtr]::Zero -and [W]::IsWindowEnabled($btnReset)) ''
        Click-Button $main $resetPwText
        $dlg = Wait-Window ([uint32]$p.Id) $resetPwText 5000
        Check 'Dialog Passwort zuruecksetzen oeffnet' ($dlg -ne [IntPtr]::Zero) ''
        if ($dlg -ne [IntPtr]::Zero) {
            $edits = Get-Edits $dlg
            $pw = if ($edits.Count -ge 1) { [W]::GetText($edits[0]) } else { '' }
            Check 'Dialog schlaegt ein neues Passwort vor' ($pw.Length -eq 16) ("Laenge: $($pw.Length)")
            Save-Shot $dlg (Join-Path $OutDir '06-dialog-passwort-zuruecksetzen.png')
            Click-Button $dlg 'Passwort speichern'
            $title = Close-Dialog ([uint32]$p.Id) $main @('OK') 6000
            Check 'Passwort zuruecksetzen wird gespeichert' ($title -ne $null) ("Dialog: $title")
        }

        # ---------- QR-Code, Aktivitaet, Uebersicht
        Click-Button $main 'QR-Code' -Contains
        Start-Sleep -Milliseconds 1000
        Check 'QR-Seite zeigt URL-Feld' (Has-Text $main 'Download-URL (APK)') ''
        Save-Shot $main (Join-Path $OutDir '07-qr-code.png')

        Click-Button $main $navAktivitaet -Contains
        Start-Sleep -Milliseconds 900
        Check 'Aktivitaetsseite zeigt Protokoll' ((Find-Button $main 'Protokoll leeren') -ne [IntPtr]::Zero) ''
        Save-Shot $main (Join-Path $OutDir '08-aktivitaet.png')

        Click-Button $main $navUebersicht -Contains
        Start-Sleep -Milliseconds 900
        Save-Shot $main (Join-Path $OutDir '09-uebersicht.png')

        # ---------- Abmelden und wieder anmelden
        Click-Button $main 'Abmelden'
        $title = Close-Dialog ([uint32]$p.Id) $main @('Ja', 'Yes') 6000
        Check 'Abmelde-Bestaetigung erscheint' ($title -ne $null) ("Dialog: $title")
        Start-Sleep -Milliseconds 800
        Check 'Anmeldeseite erscheint nach Abmeldung' (Has-Text $main 'Admin-Anmeldung') ''
        Save-Shot $main (Join-Path $OutDir '10-anmeldung.png')
        $edits = Get-Edits $main
        if ($edits.Count -ge 1) {
            [W]::SetText($edits[0], 'falsches-passwort')
            Click-Button $main 'Anmelden'
            Start-Sleep -Milliseconds 700
            Check 'Falsches Admin-Passwort wird abgelehnt' (Has-Text $main 'Falsches Passwort') ''
            [W]::SetText($edits[0], $AdminPassword)
            Click-Button $main 'Anmelden'
            Start-Sleep -Milliseconds 1100
            Check 'Anmeldung mit richtigem Passwort klappt' (Has-Text $main 'Konten gesamt') ''
        }
    }
    else {
        # ---------- Angemeldeter Modus mit vorbereitetem Store
        Save-Shot $main (Join-Path $OutDir 'admin-01-anmeldung.png')
        $edits = Get-Edits $main
        Check 'Anmeldeseite mit Passwortfeld' ($edits.Count -ge 1) ''
        [W]::SetText($edits[0], $AdminPassword)
        Click-Button $main 'Anmelden'
        Start-Sleep -Milliseconds 1400
        Check 'Anmeldung klappt, Uebersicht erscheint' (Has-Text $main 'Konten gesamt') ''
        Save-Shot $main (Join-Path $OutDir 'admin-02-uebersicht.png')

        Click-Button $main 'Konten' -Contains
        Start-Sleep -Milliseconds 900
        $lv = (Get-Children $main 'SysListView32' | Where-Object { [W]::IsWindowVisible($_) } | Select-Object -First 1)
        $rows = if ($lv) { [int][W]::SendMessage($lv, 0x1004, [IntPtr]::Zero, [IntPtr]::Zero) } else { -1 }
        Check 'Kontenliste ist gefuellt' ($rows -ge 5) ("Zeilen: $rows")
        Save-Shot $main (Join-Path $OutDir 'admin-03-konten.png')

        # Konto bearbeiten (Zeile 0 = anna, alphabetisch)
        if ($lv) { Select-Row $lv 0 }
        Click-Button $main 'Bearbeiten'
        $dlg = Wait-Window ([uint32]$p.Id) 'Konto bearbeiten' 5000
        Check 'Dialog Konto bearbeiten oeffnet' ($dlg -ne [IntPtr]::Zero) ''
        if ($dlg -ne [IntPtr]::Zero) {
            Save-Shot $dlg (Join-Path $OutDir 'admin-04-dialog-konto-bearbeiten.png')
            Click-Button $dlg 'Abbrechen'
            Start-Sleep -Milliseconds 400
        }
        Click-Button $main $resetPwText
        $dlg = Wait-Window ([uint32]$p.Id) $resetPwText 5000
        Check 'Dialog Passwort zuruecksetzen oeffnet' ($dlg -ne [IntPtr]::Zero) ''
        if ($dlg -ne [IntPtr]::Zero) {
            Save-Shot $dlg (Join-Path $OutDir 'admin-05-dialog-passwort-zuruecksetzen.png')
            Click-Button $dlg 'Abbrechen'
            Start-Sleep -Milliseconds 400
        }

        Click-Button $main '+ Neues Konto'
        $dlg = Wait-Window ([uint32]$p.Id) 'Neues Konto' 5000
        if ($dlg -ne [IntPtr]::Zero) {
            $edits = Get-Edits $dlg
            if ($edits.Count -ge 4) {
                [W]::SetText($edits[0], 'mara')
                [W]::SetText($edits[1], 'Mara Meyer')
                [W]::SetText($edits[2], 'mara.meyer@example.de')
                Click-Button $dlg 'Generieren'
            }
            Start-Sleep -Milliseconds 300
            Save-Shot $dlg (Join-Path $OutDir 'admin-06-dialog-neues-konto.png')
            Click-Button $dlg 'Abbrechen'
            Start-Sleep -Milliseconds 400
        }

        Click-Button $main 'QR-Code' -Contains
        Start-Sleep -Milliseconds 1100
        Save-Shot $main (Join-Path $OutDir 'admin-07-qr-code.png')

        Click-Button $main $navAktivitaet -Contains
        Start-Sleep -Milliseconds 900
        Save-Shot $main (Join-Path $OutDir 'admin-08-aktivitaet.png')

        Click-Button $main $navUebersicht -Contains
        Start-Sleep -Milliseconds 900
        Save-Shot $main (Join-Path $OutDir 'admin-09-uebersicht.png')
    }
}
catch {
    Check 'Unerwarteter Fehler' $false ($_.Exception.Message + ' @ ' + $_.InvocationInfo.ScriptLineNumber)
}
finally {
    if ($p -and -not $p.HasExited) {
        # Offene Dialoge/MessageBoxen zuerst schliessen, dann das Hauptfenster
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        while ($sw.ElapsedMilliseconds -lt 1500) {
            $open = @([W]::TopWindows([uint32]$p.Id) | Where-Object { $_ -ne $main })
            if ($open.Count -eq 0) { break }
            foreach ($h in $open) { [void][W]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) }   # WM_CLOSE
            Start-Sleep -Milliseconds 150
        }
        [void]$p.CloseMainWindow()
        if (-not $p.WaitForExit(3000)) { $p.Kill() }
    }
}
Write-Host ''
Write-Host ("Ergebnis GUI-Smoke: {0} bestanden, {1} fehlgeschlagen" -f $script:pass, $script:fail)
try { $script:results | ConvertTo-Json -Depth 4 | Out-File (Join-Path $OutDir 'gui-smoke-result.json') -Encoding utf8 } catch {}
if ($script:fail -gt 0) { exit 1 } else { exit 0 }
