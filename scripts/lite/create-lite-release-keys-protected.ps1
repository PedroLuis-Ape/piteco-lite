[CmdletBinding()]
param(
  [string]$KeysRoot = $env:PITECO_LITE_KEYS_ROOT,
  [string]$JavaHome = $env:JAVA_HOME
)
# Creates the two RELEASE identities of the Piteco Lite without anyone typing a password: each password is random
# (32 characters), never printed, and stored only encrypted with Windows DPAPI for the current Windows user
# (password.dpapi next to each key). release-lite.ps1 decrypts them in memory when signing.
#
# IMPORTANT: DPAPI ties the passwords to this Windows account. Copy the passwords to a password manager with
# scripts/lite/show-lite-key-passwords.ps1 and keep an offline copy of the whole KeysRoot folder: without the Android
# keystore and its password, students could not update over the installed Lite.
# It never overwrites an existing key (prepare-lite-signing-keys.ps1 is the alternative with typed passwords).
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$full = [IO.Path]::GetFullPath($KeysRoot)
if ($full.StartsWith([IO.Path]::GetFullPath($repoRoot), [StringComparison]::OrdinalIgnoreCase)) { throw "KeysRoot não pode ficar dentro do repositório: $full" }

function New-RandomPassword {
  $alphabet = [char[]]'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
}
function Save-Protected([string]$path, [string]$secret) {
  ConvertTo-SecureString -String $secret -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $path -Encoding ascii
}

$updaterDir = Join-Path $full 'updater'
$androidDir = Join-Path $full 'android'
$updaterKey = Join-Path $updaterDir 'piteco-lite-updater.key'
$keystore = Join-Path $androidDir 'piteco-lite-release.jks'
New-Item -ItemType Directory -Force -Path $updaterDir, $androidDir | Out-Null

if (Test-Path -LiteralPath $updaterKey) {
  Write-Host "Chave do updater já existe, nada foi alterado."
} else {
  $p1 = New-RandomPassword
  Save-Protected (Join-Path $updaterDir 'password.dpapi') $p1
  Push-Location $repoRoot
  try { & npx tauri signer generate --ci -p $p1 -w $updaterKey | Out-Null } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath "$updaterKey.pub")) { throw 'tauri signer generate falhou' }
  $p1 = $null
}

if (Test-Path -LiteralPath $keystore) {
  Write-Host "Keystore Android já existe, nada foi alterado."
} else {
  $p2 = New-RandomPassword
  Save-Protected (Join-Path $androidDir 'password.dpapi') $p2
  # keytool reports progress on stderr; that is not an error.
  $ErrorActionPreference = 'Continue'
  & (Join-Path $JavaHome 'bin\keytool.exe') -genkeypair -keystore $keystore -storetype PKCS12 -alias piteco-lite `
    -keyalg RSA -keysize 4096 -validity 10950 -dname 'CN=Piteco Lite, O=APE Education, C=BR' -storepass $p2 -keypass $p2 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'keytool falhou' }
  $ErrorActionPreference = 'Stop'
  $env:PITECO_LITE_KS_TMP = $p2
  $fingerprint = & (Join-Path $JavaHome 'bin\keytool.exe') -list -v -keystore $keystore -alias piteco-lite -storepass:env PITECO_LITE_KS_TMP 2>$null | Select-String 'SHA256:'
  Remove-Item Env:PITECO_LITE_KS_TMP
  $p2 = $null
  Set-Content -LiteralPath (Join-Path $androidDir 'certificate-sha256.txt') -Value ($fingerprint.Line.Trim())
}

Write-Host "Chave pública do updater: $updaterKey.pub"
Write-Host "Impressão digital Android: $(Get-Content (Join-Path $androidDir 'certificate-sha256.txt'))"
