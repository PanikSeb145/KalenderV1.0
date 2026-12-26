# KalenderV1.0 - UI-Tests (Playwright/Edge gegen DesktopServer) und Screenshot-Erstellung.
#
# Voraussetzungen:
#   - JDK 17+ im PATH, Microsoft Edge, Node.js 18+
#   - Java-JARs (sqlite-jdbc 3.46.1.3, slf4j-api/slf4j-nop 2.0.16) in -LibDir
#   - npm-Pakete playwright-core, jsqr, pngjs in -NodeModules (z. B. npm install --prefix C:\temp\kv-ui playwright-core jsqr pngjs)
#
# Ablauf:
#   1. e2e.js          (Phase 1, frische Datenbank, 55 Pruefungen)
#   2. e2e-restart.js  (Phase 2 nach Server-Neustart auf derselben Datenbank, 7 Pruefungen)
#   3. screenshots.js  (Demo-Daten + Screenshots, mit -SkipScreenshots ueberspringbar)
#
# Beispiel:
#   powershell -ExecutionPolicy Bypass -File scripts\run_ui_tests.ps1 -LibDir C:\temp\kalender-libs -NodeModules C:\temp\kv-ui\node_modules -OutDir C:\temp\kalender-ui-test
param(
    [string]$LibDir = '',
    [string]$NodeModules = '',
    [string]$OutDir = '',
    [int]$Port = 17322,
    [switch]$SkipScreenshots
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if (-not $LibDir) { $LibDir = Join-Path $repo 'tests\lib' }
if (-not $OutDir) { $OutDir = Join-Path $env:TEMP 'kalender-ui-test' }

$jars = @('sqlite-jdbc-3.46.1.3.jar', 'slf4j-api-2.0.16.jar', 'slf4j-nop-2.0.16.jar')
foreach ($j in $jars) {
    if (-not (Test-Path (Join-Path $LibDir $j))) { throw "JAR fehlt: $(Join-Path $LibDir $j) (siehe Kopfkommentar)." }
}
if ($NodeModules) { $env:NODE_PATH = $NodeModules }
if (-not $env:NODE_PATH) { throw 'Bitte -NodeModules angeben (Ordner mit playwright-core, jsqr, pngjs) oder NODE_PATH setzen.' }

if (Test-Path $OutDir) { Remove-Item $OutDir -Recurse -Force }
$classes = Join-Path $OutDir 'classes'
$runDir = Join-Path $OutDir 'run'
$shots = Join-Path $OutDir 'shots'
$screens = Join-Path $OutDir 'screenshots'
New-Item -ItemType Directory -Path $classes, $runDir, $shots, $screens -Force | Out-Null

# --- Serverklassen kompilieren (core + tools)
$cp = ((@($jars | ForEach-Object { Join-Path $LibDir $_ })) + $classes) -join ';'
$sources = @()
$sources += Get-ChildItem (Join-Path $repo 'core\src') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$sources += Get-ChildItem (Join-Path $repo 'tools\src') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
Write-Host "Kompiliere Server ($($sources.Count) Java-Dateien) ..."
& javac -encoding UTF-8 -d $classes -cp $cp @sources
if ($LASTEXITCODE -ne 0) { throw "javac fehlgeschlagen (Exitcode $LASTEXITCODE)" }

$webDir = Join-Path $repo 'app\assets\www'
$fixture = Join-Path $repo 'tests\fixtures\accounts-demo.json'
$node = (Get-Command node).Source

function Start-Server([int]$p, [string]$db, [string]$tag) {
    $out = Join-Path $runDir "$tag-out.log"; $err = Join-Path $runDir "$tag-err.log"
    $proc = Start-Process -FilePath 'java' -ArgumentList @('--enable-native-access=ALL-UNNAMED', '-Dfile.encoding=UTF-8', '-Duser.timezone=Europe/Berlin', '-cp', $cp, 'com.kalender.tools.DesktopServer', [string]$p, $db, $webDir, '1.0.0') -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WindowStyle Hidden
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $ready = $false
    while ($sw.ElapsedMilliseconds -lt 15000) {
        try {
            $client = New-Object System.Net.Sockets.TcpClient
            $client.Connect('127.0.0.1', $p)
            $client.Close()
            $ready = $true
            break
        } catch { Start-Sleep -Milliseconds 200 }
    }
    if (-not $ready) { try { $proc.Kill() } catch {}; throw "DesktopServer auf Port $p ist nicht gestartet (siehe $err)." }
    return $proc
}

function Stop-Server($proc) {
    if ($proc -and -not $proc.HasExited) {
        try { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } catch {}
        Start-Sleep -Milliseconds 400
    }
}

$base = "http://127.0.0.1:$Port"
$exitCode = 0
$server = $null
try {
    # --- Phase 1: frische Datenbank
    $db1 = Join-Path $runDir 'e2e.db'
    $server = Start-Server $Port $db1 'phase1'
    Write-Host ''
    Write-Host '== Phase 1: e2e.js'
    & $node (Join-Path $repo 'tests\ui\e2e.js') $base $fixture (Join-Path $runDir 'e2e-state.json') $shots 2>&1 | Tee-Object -FilePath (Join-Path $runDir 'e2e-phase1.log') | Select-Object -Last 6
    if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
    Stop-Server $server; $server = $null

    # --- Phase 2: Neustart auf derselben Datenbank
    $server = Start-Server $Port $db1 'phase2'
    Write-Host ''
    Write-Host '== Phase 2: e2e-restart.js (Neustart-Persistenz)'
    & $node (Join-Path $repo 'tests\ui\e2e-restart.js') $base (Join-Path $runDir 'e2e-state.json') (Join-Path $runDir 'backup-anna.json') $shots 2>&1 | Tee-Object -FilePath (Join-Path $runDir 'e2e-phase2.log') | Select-Object -Last 12
    if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
    Stop-Server $server; $server = $null

    # --- Screenshots mit frischer Datenbank
    if (-not $SkipScreenshots) {
        $db2 = Join-Path $runDir 'shots.db'
        $server = Start-Server $Port $db2 'screens'
        Write-Host ''
        Write-Host '== Screenshots: screenshots.js'
        & $node (Join-Path $repo 'tests\ui\screenshots.js') $base $screens $fixture 2>&1 | Tee-Object -FilePath (Join-Path $runDir 'screenshots.log') | Select-Object -Last 16
        if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
        Stop-Server $server; $server = $null
    }
}
finally {
    Stop-Server $server
}
Write-Host ''
Write-Host "Ergebnisse, Logs und Screenshots: $OutDir"
exit $exitCode
