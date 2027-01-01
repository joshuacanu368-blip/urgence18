# Fabrique l'appli Android « URGENCE 18 Radio » (URGENCE18-Radio.apk) sans Android Studio ni Gradle,
# avec les outils du SDK Android déjà installé sur ce PC.
# Usage : powershell -ExecutionPolicy Bypass -File android-radio\build.ps1 -VersionCode 1 -VersionName 1.0
param([int]$VersionCode = 1, [string]$VersionName = '1.0', [switch]$Test)  # -Test : toujours la copie intégrée (essais avant publication), jamais livrée
$ErrorActionPreference = 'Stop'
$P = $PSScriptRoot
$ROOT = Split-Path $P -Parent
$SDK = "$env:LOCALAPPDATA\Android\Sdk"
$BT = "$SDK\build-tools\35.0.0"
$JAR = "$SDK\platforms\android-35\android.jar"
$JDK = 'C:\Program Files\Android\Android Studio\jbr'
$env:JAVA_HOME = $JDK
$O = "$P\build"
if (Test-Path $O) { Remove-Item $O -Recurse -Force }
New-Item -ItemType Directory "$O\gen", "$O\classes", "$O\dex", "$O\assets" -Force | Out-Null

function Invoke-Step($exe, $arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "Échec : $exe" }
}

# ---------- Copie de la radio du site dans l'appli (pour qu'elle marche aussi sans Internet) ----------
# adresse sur le site  <->  fichier du projet : urgence18/app/radio/… = radio/…  ;  urgence18/v3/… = v3/…
function Get-RepoPath($site) {
    if ($site -like 'urgence18/app/radio/*') { return Join-Path $ROOT ('radio/' + $site.Substring(20)) }
    if ($site -like 'urgence18/v3/*') { return Join-Path $ROOT ('v3/' + $site.Substring(13)) }
    throw "Fichier inattendu : $site"
}
function Resolve-Site($from, $rel) {
    $parts = [System.Collections.Generic.List[string]]($from.Split('/'))
    $parts.RemoveAt($parts.Count - 1)
    foreach ($x in $rel.Split('/')) { if ($x -eq '..') { $parts.RemoveAt($parts.Count - 1) } elseif ($x -ne '.') { $parts.Add($x) } }
    return ($parts -join '/')
}
$todo = [System.Collections.Generic.Queue[string]]::new(); $seen = @{}
Get-ChildItem "$ROOT\radio" -File | ForEach-Object { $todo.Enqueue("urgence18/app/radio/$($_.Name)") }
while ($todo.Count) {
    $site = $todo.Dequeue(); if ($seen[$site]) { continue }; $seen[$site] = $true
    $src = Get-RepoPath $site
    if (-not (Test-Path $src)) { throw "Manque : $src" }
    $dst = "$O\assets\site\$site"; New-Item -ItemType Directory (Split-Path $dst) -Force | Out-Null; Copy-Item $src $dst
    if ($site -like '*.js') {
        $txt = [IO.File]::ReadAllText($src)
        foreach ($m in [regex]::Matches($txt, "(?:from\s+|import\(\s*)'(\.{1,2}/[^']+)'")) { $todo.Enqueue((Resolve-Site $site $m.Groups[1].Value)) }
    }
}
Set-Content "$O\gen\Config.java" "package fr.urgence18.radio;`nfinal class Config { static final boolean TEST = $(if ($Test) { 'true' } else { 'false' }); }" -Encoding ascii
Write-Output ("Radio copiée dans l'appli : " + $seen.Count + ' fichiers')

Invoke-Step "$BT\aapt2.exe" @('compile', '--dir', "$P\res", '-o', "$O\res.zip")
Invoke-Step "$BT\aapt2.exe" @('link', '-o', "$O\base.apk", '-I', $JAR, '--manifest', "$P\AndroidManifest.xml",
    '--java', "$O\gen", '--min-sdk-version', '24', '--target-sdk-version', '34',
    '--version-code', "$VersionCode", '--version-name', $VersionName, "$O\res.zip")
$src = @(Get-ChildItem "$P\src", "$O\gen" -Recurse -Filter *.java | ForEach-Object FullName)
Invoke-Step "$JDK\bin\javac.exe" (@('-source', '11', '-target', '11', '-encoding', 'UTF-8', '-nowarn', '-Xlint:-options', '-cp', $JAR, '-d', "$O\classes") + $src)
$cls = @(Get-ChildItem "$O\classes" -Recurse -Filter *.class | ForEach-Object FullName)
Invoke-Step "$BT\d8.bat" (@('--release', '--min-api', '24', '--lib', $JAR, '--output', "$O\dex") + $cls)

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
Copy-Item "$O\base.apk" "$O\unsigned.apk"
$z = [System.IO.Compression.ZipFile]::Open("$O\unsigned.apk", 'Update')
[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z, "$O\dex\classes.dex", 'classes.dex', 'Optimal') | Out-Null
# fichiers de la radio : ajoutés ici avec des « / » (aapt2 sous Windows mettrait des « \ » que Android ne retrouve pas)
foreach ($f in Get-ChildItem "$O\assets" -Recurse -File) { $n = 'assets/' + $f.FullName.Substring("$O\assets\".Length).Replace('\', '/'); [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z, $f.FullName, $n, 'Optimal') | Out-Null }
$z.Dispose()
Invoke-Step "$BT\zipalign.exe" @('-p', '-f', '4', "$O\unsigned.apk", "$O\aligned.apk")

# Signature : la clé d'URGENCE 18 (android\urgence18.keystore, jamais publiée) — toujours la même, sinon Android refuse la mise à jour
$props = @{}
foreach ($l in Get-Content "$ROOT\android\keystore.properties") { if ($l -match '^\s*([^#=]+?)\s*=\s*(.*)$') { $props[$Matches[1]] = $Matches[2].Trim() } }
$KS = Join-Path "$ROOT\android" $props['storeFile']
$env:U18_KS_PASS = $props['storePassword']; $env:U18_KEY_PASS = $props['keyPassword']
$OUT = if ($Test) { "$O\URGENCE18-Radio-TEST.apk" } else { "$P\URGENCE18-Radio.apk" }
try {
    Invoke-Step "$BT\apksigner.bat" @('sign', '--ks', $KS, '--ks-key-alias', $props['keyAlias'], '--ks-pass', 'env:U18_KS_PASS', '--key-pass', 'env:U18_KEY_PASS', '--out', $OUT, "$O\aligned.apk")
} finally { Remove-Item Env:U18_KS_PASS, Env:U18_KEY_PASS -ErrorAction SilentlyContinue }
Invoke-Step "$BT\apksigner.bat" @('verify', $OUT)
Write-Output ("APK prêt : $OUT (" + [math]::Round((Get-Item $OUT).Length / 1KB) + " Ko)")
