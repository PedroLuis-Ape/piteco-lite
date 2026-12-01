[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$Notes = '',
  [string]$OutRoot = (Join-Path $PSScriptRoot '..\..\release'),
  [string]$KeysRoot = $env:PITECO_LITE_KEYS_ROOT,
  [string]$CargoTargetDir = (Join-Path $PSScriptRoot '..\..\target'),
  [string]$TtsModelRoot = $env:PITECO_TTS_MODEL_DIR,
  # TEST mode: test keys from the test keys folder\lite-test-keys, output marked TESTE. Never published to students.
  [switch]$Test,
  # TEST only: an update server on this computer (http://127.0.0.1:<port>/latest.json) for the N -> N+1 test.
  [string]$LocalUpdateEndpoint = '',
  [switch]$SkipAndroid
)
# Builds one Piteco Lite release, signed, with its manifests (docs/piteco-lite/RELEASE-LITE.md). It does NOT publish:
# publishing is scripts/lite/publish-lite.ps1, run after the checks in the release checklist.
#
#   1. checks the version is newer and identical in tauri.lite.conf.json;
#   2. Windows: frontend + Rust (release, lite) + NSIS installer, signed for the updater (minisign) with the Lite key;
#   3. Android: unsigned APK, then signed with the Lite keystore (apksigner asks for the password);
#   4. latest.json, SHA256SUMS.txt, release.json; SBOM + OSV audit; package scan.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Push-Location $repoRoot
try {
  if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Versão inválida: $Version (use 1.0.1)" }
  if ($LocalUpdateEndpoint -and -not $Test) { throw 'Servidor local de atualização só existe em build de TESTE.' }
  if ($SkipAndroid -and -not $Test) { throw 'Um release para alunos sempre inclui o Android.' }
  $config = Get-Content -Raw -LiteralPath 'src-tauri\tauri.lite.conf.json' | ConvertFrom-Json
  if ($config.version -ne $Version) { throw "tauri.lite.conf.json tem a versão $($config.version); mude para $Version antes do release." }
  $dirty = git status --porcelain -- src scripts src-tauri package.json package-lock.json
  if ($dirty -and -not $Test) { throw "Há mudanças não commitadas; o release sai só de um commit limpo.`n$dirty" }
  $commit = (git rev-parse HEAD).Trim()

  if ($Test) {
    $keys = $env:PITECO_LITE_TEST_KEYS
    $updaterKey = Join-Path $keys 'updater-test.key'
    $keystore = Join-Path $keys 'android-test.jks'
    $out = Join-Path $OutRoot "TESTE-$Version"
  } else {
    $updaterKey = Join-Path $KeysRoot 'updater\piteco-lite-updater.key'
    $keystore = Join-Path $KeysRoot 'android\piteco-lite-release.jks'
    $out = Join-Path $OutRoot $Version
  }
  if ($LocalUpdateEndpoint) { $out = "$out-local" }
  foreach ($file in @($updaterKey, "$updaterKey.pub", $keystore)) { if (-not (Test-Path -LiteralPath $file)) { throw "Falta $file" } }
  if (Test-Path -LiteralPath $out) { throw "$out já existe; não sobrescrevo um release." }
  New-Item -ItemType Directory -Force -Path $out | Out-Null

  # Windows. The updater private key is read from the file; its password (release key) is asked here and passed
  # only to this process's environment.
  $env:CARGO_TARGET_DIR = $CargoTargetDir
  $env:PITECO_TTS_MODEL_DIR = $TtsModelRoot
  $env:PITECO_TTS_REQUIRED = '1'
  $env:PITECO_LITE_UPDATER_PUBKEY_FILE = "$updaterKey.pub"
  if ($Test) { $env:PITECO_LITE_QA_DEVTOOLS = '1' } else { Remove-Item Env:PITECO_LITE_QA_DEVTOOLS -ErrorAction SilentlyContinue }
  if ($LocalUpdateEndpoint) {
    $env:PITECO_LITE_UPDATE_ENDPOINT = $LocalUpdateEndpoint
    $env:PITECO_LITE_TEST_LOCAL_UPDATES = '1'
  }
  # The Lite Vite plugin lists the npm packages that really ship (input of the SBOM).
  $env:PITECO_LITE_MARKER_REPORT = Join-Path $out 'frontend-report.json'
  $env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content -Raw -LiteralPath $updaterKey).Trim()
  if ($Test) {
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ''
  } else {
    $protected = Join-Path (Split-Path $updaterKey) 'password.dpapi'
    $secure = if (Test-Path -LiteralPath $protected) { Get-Content -LiteralPath $protected | ConvertTo-SecureString } else { Read-Host 'Senha da chave do updater do Piteco Lite' -AsSecureString }
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  }
  try {
    & node scripts/lite/tauri-lite.mjs build
    if ($LASTEXITCODE -ne 0) { throw 'Build Windows falhou' }
  } finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY, Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue
  }
  $nsis = Join-Path $CargoTargetDir 'release\bundle\nsis'
  $setup = Get-ChildItem -LiteralPath $nsis -Filter "*_${Version}_x64-setup.exe" | Select-Object -First 1
  if (-not $setup) { throw "Instalador $Version não encontrado em $nsis" }
  # A build for students must not carry the QA debugging port.
  $exe = Join-Path $CargoTargetDir 'release\piteco-lite.exe'
  $hasPort = & node -e "process.stdout.write(String(require('fs').readFileSync(process.argv[1]).includes('remote-debugging-port')))" $exe
  if (-not $Test -and $hasPort -eq 'true') { throw 'O binário de release tem a porta de depuração; build recusado.' }
  $setupName = "Piteco-Lite_${Version}_x64-setup.exe"
  Copy-Item -LiteralPath $setup.FullName -Destination (Join-Path $out $setupName)
  Copy-Item -LiteralPath "$($setup.FullName).sig" -Destination (Join-Path $out "$setupName.sig")

  # Android.
  if (-not $SkipAndroid) {
  & powershell -NoProfile -ExecutionPolicy Bypass -File scripts\lite\build-android-lite.ps1 -Distribution apk -CargoTargetDir $CargoTargetDir -TtsModelRoot $TtsModelRoot -LogPath (Join-Path $out 'android-build.log')
  if ($LASTEXITCODE -ne 0) { throw 'Build Android falhou' }
  $unsigned = Get-ChildItem -LiteralPath 'src-tauri\gen\android\app\build\outputs\apk' -Recurse -Filter '*release*.apk' | Select-Object -First 1
  if (-not $unsigned) { throw 'APK não encontrado' }
  $apkName = "Piteco-Lite-$Version.apk"
  $signArgs = @('-UnsignedApk', $unsigned.FullName, '-OutputApk', (Join-Path $out $apkName), '-Keystore', $keystore)
  if ($Test) { $signArgs += @('-TestPasswordEnv', 'PITECO_LITE_TEST_KS_PASS') }
  elseif (Test-Path -LiteralPath (Join-Path (Split-Path $keystore) 'password.dpapi')) { $signArgs += @('-ProtectedPasswordFile', (Join-Path (Split-Path $keystore) 'password.dpapi')) }
  & powershell -NoProfile -ExecutionPolicy Bypass -File scripts\lite\sign-android-lite.ps1 @signArgs
  if ($LASTEXITCODE -ne 0) { throw 'Assinatura do APK falhou' }
  }

  # Manifests, SBOM, audit.
  $notesText = if ($Notes) { $Notes } else { "Piteco Lite $Version" }
  & node scripts/lite/make-release-manifest.mjs --dir $out --version $Version --notes $notesText
  if ($LASTEXITCODE -ne 0) { throw 'Manifesto falhou' }
  & node scripts/lite/sbom-audit.mjs --frontend-report (Join-Path $out 'frontend-report.json') --out (Join-Path $out 'sbom')
  $auditCode = $LASTEXITCODE
  Set-Content -LiteralPath (Join-Path $out 'COMMIT.txt') -Value $commit
  Write-Host "Release $Version pronto em $out (commit $commit). Auditoria OSV: código $auditCode (0 = sem alerta grave)."
} finally {
  Pop-Location
}
