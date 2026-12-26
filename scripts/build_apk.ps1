# KalenderV1.0 – Android-APK ohne Gradle bauen (nur Android SDK + JDK)
#
# Voraussetzungen:
#   - JDK 11 oder neuer im PATH (getestet mit JDK 25)
#   - Android SDK mit build-tools (aapt2, d8, zipalign, apksigner) und platforms/android-35
#     (Pfad ueber -SdkRoot, ANDROID_HOME oder ANDROID_SDK_ROOT)
#
# Ablauf: aapt2 compile/link -> javac (core + app + R.java gegen android.jar) -> d8 -> APK -> zipalign -> apksigner
# Alle Zwischendateien landen ausschliesslich im Arbeitsverzeichnis (-WorkDir).
#
# Beispiel:
#   powershell -ExecutionPolicy Bypass -File scripts\build_apk.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\build_apk.ps1 -WorkDir C:\temp\kalender-build -OutFile C:\temp\KalenderV1.0.apk
param(
    [string]$SdkRoot = '',
    [string]$WorkDir = '',
    [string]$OutFile = '',
    [string]$Keystore = '',
    [string]$StorePass = 'android',
    [string]$KeyAlias = 'kalender'
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot

if (-not $SdkRoot) {
    if ($env:ANDROID_HOME) { $SdkRoot = $env:ANDROID_HOME }
    elseif ($env:ANDROID_SDK_ROOT) { $SdkRoot = $env:ANDROID_SDK_ROOT }
    elseif (Test-Path 'C:\Users\Sebastian\Android\sdk') { $SdkRoot = 'C:\Users\Sebastian\Android\sdk' }
    else { throw 'Android SDK nicht gefunden. Bitte -SdkRoot angeben.' }
}
if (-not $WorkDir) { $WorkDir = Join-Path $env:TEMP 'kalender-v1.0-build' }
if (-not $OutFile) { $OutFile = Join-Path $repo 'releases\KalenderV1.0.apk' }
if (-not $Keystore) { $Keystore = Join-Path $WorkDir 'kalender-release.keystore' }

$btRoot = Join-Path $SdkRoot 'build-tools'
$bt = Get-ChildItem $btRoot -Directory -ErrorAction SilentlyContinue |
    Where-Object { (Test-Path (Join-Path $_.FullName 'aapt2.exe')) -and (Test-Path (Join-Path $_.FullName 'd8.bat')) -and (Test-Path (Join-Path $_.FullName 'apksigner.bat')) -and (Test-Path (Join-Path $_.FullName 'zipalign.exe')) } |
    Sort-Object { try { [version]$_.Name } catch { [version]'0.0' } } -Descending |
    Select-Object -First 1
if (-not $bt) { throw "Android build-tools (aapt2, d8, zipalign, apksigner) nicht gefunden unter $btRoot" }
$btDir = $bt.FullName

$plat = Get-ChildItem (Join-Path $SdkRoot 'platforms') -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path (Join-Path $_.FullName 'android.jar') } |
    Sort-Object Name -Descending |
    Select-Object -First 1
if (-not $plat) { throw "Keine Android-Plattform (android.jar) gefunden unter $SdkRoot\platforms" }
$androidJar = Join-Path $plat.FullName 'android.jar'

$aapt2 = Join-Path $btDir 'aapt2.exe'
$zipalign = Join-Path $btDir 'zipalign.exe'
$d8 = Join-Path $btDir 'd8.bat'
$apksigner = Join-Path $btDir 'apksigner.bat'

Write-Host "SDK:          $SdkRoot"
Write-Host "Build-Tools:  $($bt.Name)"
Write-Host "Plattform:    $($plat.Name)"
Write-Host "Arbeitsordner: $WorkDir"

$genDir = Join-Path $WorkDir 'gen'
$classesDir = Join-Path $WorkDir 'classes'
$dexDir = Join-Path $WorkDir 'dex'
foreach ($d in @($genDir, $classesDir, $dexDir)) { if (Test-Path $d) { Remove-Item $d -Recurse -Force } }
foreach ($f in @('res.zip', 'base.apk', 'aligned.apk', 'classes.jar', 'sources.txt')) {
    $p = Join-Path $WorkDir $f
    if (Test-Path $p) { Remove-Item $p -Force }
}
New-Item -ItemType Directory -Path $WorkDir -Force | Out-Null
New-Item -ItemType Directory -Path $genDir, $classesDir, $dexDir -Force | Out-Null

function Invoke-Native {
    param([string]$Label, [scriptblock]$Block)
    $global:LASTEXITCODE = 0
    & $Block
    if ($LASTEXITCODE -ne 0) { throw "$Label fehlgeschlagen (Exitcode $LASTEXITCODE)" }
}

# 1) Ressourcen kompilieren
Invoke-Native 'aapt2 compile' { & $aapt2 compile --dir (Join-Path $repo 'app\res') -o (Join-Path $WorkDir 'res.zip') }

# 2) Manifest + Ressourcen + Assets linken (erzeugt Basis-APK und R.java)
Invoke-Native 'aapt2 link' {
    & $aapt2 link -o (Join-Path $WorkDir 'base.apk') `
        -I $androidJar `
        --manifest (Join-Path $repo 'app\AndroidManifest.xml') `
        -R (Join-Path $WorkDir 'res.zip') `
        --java $genDir `
        -A (Join-Path $repo 'app\assets') `
        --min-sdk-version 26 --target-sdk-version 35 `
        --version-code 1 --version-name 1.0.0 `
        --auto-add-overlay
}

# 3) Java-Quellen (Backend-Kern + Android-Schale + R.java) gegen android.jar uebersetzen
$sources = @()
$sources += Get-ChildItem (Join-Path $repo 'core\src') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$sources += Get-ChildItem (Join-Path $repo 'app\src') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$sources += Get-ChildItem $genDir -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$sources | ForEach-Object { '"' + ($_ -replace '\\', '/') + '"' } | Set-Content -Path (Join-Path $WorkDir 'sources.txt') -Encoding ASCII
Invoke-Native 'javac' {
    & javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath $androidJar -d $classesDir "@$(Join-Path $WorkDir 'sources.txt')"
}

# 4) Klassen zu DEX umwandeln (d8)
Invoke-Native 'jar (Klassen archivieren)' { & jar cf (Join-Path $WorkDir 'classes.jar') -C $classesDir . }
Invoke-Native 'd8' { & $d8 --release --min-api 26 --lib $androidJar --output $dexDir (Join-Path $WorkDir 'classes.jar') }
if (-not (Test-Path (Join-Path $dexDir 'classes.dex'))) { throw 'd8 hat keine classes.dex erzeugt.' }

# 5) classes.dex in die Basis-APK aufnehmen
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open((Join-Path $WorkDir 'base.apk'), [System.IO.Compression.ZipArchiveMode]::Update)
try {
    $entry = $zip.GetEntry('classes.dex')
    if ($entry) { $entry.Delete() }
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $dexDir 'classes.dex'), 'classes.dex', [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
} finally {
    $zip.Dispose()
}

# 6) Ausrichten und signieren
Invoke-Native 'zipalign' { & $zipalign -f -p 4 (Join-Path $WorkDir 'base.apk') (Join-Path $WorkDir 'aligned.apk') }

if (-not (Test-Path $Keystore)) {
    Write-Host 'Keystore nicht gefunden – erzeuge selbstsignierten Schlüssel ...'
    Invoke-Native 'keytool' {
        & keytool -genkeypair -keystore $Keystore -storepass $StorePass -keypass $StorePass -alias $KeyAlias `
            -keyalg RSA -keysize 2048 -validity 10000 `
            -dname 'CN=KalenderV1.0, OU=Offline-Kalender, O=KalenderV1.0, C=DE'
    }
}

$outDir = Split-Path -Parent $OutFile
if ($outDir -and -not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
if (Test-Path $OutFile) { Remove-Item $OutFile -Force }
Invoke-Native 'apksigner sign' {
    & $apksigner sign --ks $Keystore --ks-key-alias $KeyAlias --ks-pass "pass:$StorePass" --key-pass "pass:$StorePass" --out $OutFile (Join-Path $WorkDir 'aligned.apk')
}
Invoke-Native 'apksigner verify' { & $apksigner verify --verbose --print-certs $OutFile }

$fi = Get-Item $OutFile
$hash = (Get-FileHash $OutFile -Algorithm SHA256).Hash
Write-Host ''
Write-Host "APK erstellt: $($fi.FullName)"
Write-Host "Groesse:      $([math]::Round($fi.Length / 1KB, 1)) KB"
Write-Host "SHA-256:      $hash"
