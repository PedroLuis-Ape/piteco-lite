[CmdletBinding()]
param(
  [string]$KeysRoot = $env:PITECO_LITE_KEYS_ROOT,
  [string]$JavaHome = $env:JAVA_HOME
)
# Creates the two RELEASE identities of the Piteco Lite, once, on the owner's computer (docs/piteco-lite/RELEASE-LITE.md):
#
#   1. the Tauri updater key (minisign): signs every Windows update; its public key goes into tauri.lite.conf.json;
#   2. the Android release keystore: signs every Lite APK. Android only installs an update signed with the same key,
#      so this file and its password must never be lost.
#
# The passwords are typed by the owner directly into the generators (tauri signer / keytool); this script never
# receives, prints or stores them. It never overwrites an existing key. Keep KeysRoot out of every Git repository and
# make an offline copy (pen drive) of the whole folder plus the passwords in a password manager.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$full = [IO.Path]::GetFullPath($KeysRoot)
if ($full.StartsWith([IO.Path]::GetFullPath($repoRoot), [StringComparison]::OrdinalIgnoreCase)) { throw "KeysRoot não pode ficar dentro do repositório: $full" }
New-Item -ItemType Directory -Force -Path $full | Out-Null

$updaterKey = Join-Path $full 'updater\piteco-lite-updater.key'
$keystore = Join-Path $full 'android\piteco-lite-release.jks'

if (Test-Path -LiteralPath $updaterKey) {
  Write-Host "Chave do updater já existe, nada foi alterado: $updaterKey"
} else {
  New-Item -ItemType Directory -Force -Path (Split-Path $updaterKey) | Out-Null
  Write-Host 'Gerando a chave do updater do Piteco Lite. Digite uma senha forte quando o gerador pedir.'
  Push-Location $repoRoot
  try { & npx tauri signer generate -w $updaterKey } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0) { throw 'tauri signer generate falhou' }
}

if (Test-Path -LiteralPath $keystore) {
  Write-Host "Keystore Android já existe, nada foi alterado: $keystore"
} else {
  New-Item -ItemType Directory -Force -Path (Split-Path $keystore) | Out-Null
  Write-Host 'Gerando a keystore Android do Piteco Lite (RSA 4096, 30 anos). Digite uma senha forte quando o keytool pedir.'
  & (Join-Path $JavaHome 'bin\keytool.exe') -genkeypair -v -keystore $keystore -storetype PKCS12 -alias piteco-lite `
    -keyalg RSA -keysize 4096 -validity 10950 -dname 'CN=Piteco Lite, O=APE Education, C=BR'
  if ($LASTEXITCODE -ne 0) { throw 'keytool falhou' }
}

# Public fingerprints only: these go into the release notes so anyone can check a download.
Write-Host ''
Write-Host 'Chave pública do updater (vai para src-tauri/tauri.lite.conf.json, plugins.updater.pubkey):'
Get-Content -LiteralPath "$updaterKey.pub"
Write-Host ''
Write-Host 'Impressão digital do certificado Android (pública):'
& (Join-Path $JavaHome 'bin\keytool.exe') -list -v -keystore $keystore -alias piteco-lite | Select-String 'SHA256:'
Write-Host ''
Write-Host "Agora copie a pasta $full para um pen drive guardado e as duas senhas para um gerenciador de senhas."
