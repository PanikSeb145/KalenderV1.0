# KalenderV1.0 - JVM-Backendtests (BackendTest) kompilieren und ausfuehren.
#
# Voraussetzungen:
#   - JDK 17 oder neuer im PATH (getestet mit JDK 25); SQLite-Treiber sqlite-jdbc 3.46.1.3
#     und slf4j-api/slf4j-nop 2.0.16 (Maven Central) im Ordner -LibDir.
#
# Beispiel:
#   powershell -ExecutionPolicy Bypass -File scripts\run_backend_tests.ps1 -LibDir C:\temp\kalender-libs
param(
    [string]$LibDir = '',
    [string]$OutDir = ''
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if (-not $LibDir) { $LibDir = Join-Path $repo 'tests\lib' }
if (-not $OutDir) { $OutDir = Join-Path $env:TEMP 'kalender-backend-test' }

$jars = @('sqlite-jdbc-3.46.1.3.jar', 'slf4j-api-2.0.16.jar', 'slf4j-nop-2.0.16.jar')
foreach ($j in $jars) {
    if (-not (Test-Path (Join-Path $LibDir $j))) {
        throw "JAR fehlt: $(Join-Path $LibDir $j) - bitte sqlite-jdbc 3.46.1.3, slf4j-api 2.0.16 und slf4j-nop 2.0.16 von Maven Central nach $LibDir legen oder -LibDir angeben."
    }
}
if (Test-Path $OutDir) { Remove-Item $OutDir -Recurse -Force }
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

$cp = ((@($jars | ForEach-Object { Join-Path $LibDir $_ })) + $OutDir) -join ';'
$sources = @()
$sources += Get-ChildItem (Join-Path $repo 'core\src') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$sources += Get-ChildItem (Join-Path $repo 'tools\src') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$sources += Get-ChildItem (Join-Path $repo 'tests\java') -Recurse -Filter *.java | ForEach-Object { $_.FullName }

Write-Host "Kompiliere $($sources.Count) Java-Dateien nach $OutDir ..."
& javac -encoding UTF-8 -d $OutDir -cp $cp @sources
if ($LASTEXITCODE -ne 0) { throw "javac fehlgeschlagen (Exitcode $LASTEXITCODE)" }

$log = Join-Path $OutDir 'backend-test.log'
$javaArgs = @('--enable-native-access=ALL-UNNAMED', '-Dfile.encoding=UTF-8', '-Duser.timezone=Europe/Berlin', '-cp', $cp, 'com.kalender.tests.BackendTest', $OutDir)
& java @javaArgs 2>&1 | Tee-Object -FilePath $log
$code = $LASTEXITCODE
Write-Host "Log: $log"
exit $code
