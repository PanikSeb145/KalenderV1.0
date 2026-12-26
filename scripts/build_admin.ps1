# KalenderV1.0 Admin (Windows-Desktop) ohne Visual Studio bauen
#
# Voraussetzungen:
#   - .NET Framework 4.8 (csc.exe unter C:\Windows\Microsoft.NET\Framework64\v4.0.30319)
#   - optional: admin\app.ico fuer das Programmicon (sonst ohne Icon)
#
# Beispiel:
#   powershell -ExecutionPolicy Bypass -File scripts\build_admin.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\build_admin.ps1 -OutFile C:\temp\KalenderAdmin.exe
param(
    [string]$OutFile = '',
    [string]$Csc = ''
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if (-not $OutFile) { $OutFile = Join-Path $repo 'releases\KalenderAdmin.exe' }

if (-not $Csc) {
    $candidates = @(
        'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe',
        'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe'
    )
    $Csc = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $Csc -or -not (Test-Path $Csc)) { throw '.NET Framework 4.x csc.exe nicht gefunden. Bitte -Csc angeben.' }

$adminDir = Join-Path $repo 'admin'
$sources = Get-ChildItem $adminDir -Filter *.cs | Sort-Object Name | ForEach-Object { $_.FullName }
if ($sources.Count -eq 0) { throw "Keine C#-Quellen unter $adminDir gefunden." }

$outDir = Split-Path -Parent $OutFile
if ($outDir -and -not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
if (Test-Path $OutFile) { Remove-Item $OutFile -Force }

$cscArgs = @(
    '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/codepage:65001', '/utf8output',
    '/warn:4',
    ('/out:' + $OutFile),
    ('/win32manifest:' + (Join-Path $adminDir 'app.manifest')),
    '/reference:System.dll',
    '/reference:System.Core.dll',
    '/reference:System.Drawing.dll',
    '/reference:System.Windows.Forms.dll'
)
$ico = Join-Path $adminDir 'app.ico'
if (Test-Path $ico) { $cscArgs += ('/win32icon:' + $ico) }
$cscArgs += $sources

Write-Host "C#-Compiler: $Csc"
Write-Host "Quellen:     $($sources.Count) Dateien in $adminDir"
& $Csc @cscArgs
if ($LASTEXITCODE -ne 0) { throw "csc.exe fehlgeschlagen (Exitcode $LASTEXITCODE)" }

$fi = Get-Item $OutFile
$hash = (Get-FileHash $OutFile -Algorithm SHA256).Hash
Write-Host ''
Write-Host "EXE erstellt: $($fi.FullName)"
Write-Host "Groesse:      $([math]::Round($fi.Length / 1KB, 1)) KB"
Write-Host "SHA-256:      $hash"
