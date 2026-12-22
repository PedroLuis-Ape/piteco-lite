[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$UnsignedApk,
  [Parameter(Mandatory = $true)][string]$OutputApk,
  [string]$Keystore = '$env:PITECO_LITE_KEYS_ROOT\android\piteco-lite-release.jks',
  [string]$Alias = 'piteco-lite',
  # Only for the TEST keystore (folder lite-test-keys): the name of an environment variable holding its password. A release
  # signature never uses this: apksigner asks the owner for the password on the console.
  [string]$TestPasswordEnv = '',
  # Release: the keystore password stored with Windows DPAPI by create-lite-release-keys-protected.ps1.
  [string]$ProtectedPasswordFile = '',
  [string]$AndroidSdkRoot = $env:ANDROID_HOME,
  [string]$JavaHome = $env:JAVA_HOME
)
# Aligns and signs a Piteco Lite APK (APK Signature Scheme v2 + v3), then verifies the signature and prints the
# certificate fingerprint. Android installs an update over the Lite only when this fingerprint is the same as the
# installed one, so every release must use the same keystore. A Google Play bundle (.aab) is signed with jarsigner
# instead: that signature only proves to the Play Console who uploaded it.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Keystore)) { throw "Keystore não encontrada: $Keystore (rode scripts/lite/prepare-lite-signing-keys.ps1)" }
if ($TestPasswordEnv -and ($Keystore -notmatch 'lite-test-keys')) { throw 'Senha por variável só é aceita para a keystore de TESTE (pasta lite-test-keys).' }
$buildTools = Get-ChildItem -LiteralPath (Join-Path $AndroidSdkRoot 'build-tools') -Directory | Sort-Object { [version]($_.Name -replace '[^0-9.].*$', '') } | Select-Object -Last 1
if (-not $buildTools) { throw 'Android build-tools não encontrado.' }
$zipalign = Join-Path $buildTools.FullName 'zipalign.exe'
$apksigner = Join-Path $buildTools.FullName 'apksigner.bat'
$env:JAVA_HOME = $JavaHome
$env:PATH = (Join-Path $JavaHome 'bin') + ';' + $env:PATH

$bundle = $OutputApk -like '*.aab'
$aligned = "$OutputApk.aligned"
Remove-Item -LiteralPath $aligned, $OutputApk -Force -ErrorAction SilentlyContinue
if (-not $bundle) {
& $zipalign -P 16 -f 4 $UnsignedApk $aligned
if ($LASTEXITCODE -ne 0) { throw 'zipalign falhou' }
}

$signArgs = @('sign', '--ks', $Keystore, '--ks-key-alias', $Alias, '--v1-signing-enabled', 'false', '--v2-signing-enabled', 'true', '--v3-signing-enabled', 'true', '--out', $OutputApk)
if ($TestPasswordEnv) { $signArgs += @('--ks-pass', "env:$TestPasswordEnv") }
elseif ($ProtectedPasswordFile) {
  $secure = Get-Content -LiteralPath $ProtectedPasswordFile | ConvertTo-SecureString
  $env:PITECO_LITE_KS_PASS_RUNTIME = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  $signArgs += @('--ks-pass', 'env:PITECO_LITE_KS_PASS_RUNTIME')
}
if ($bundle) {
  $storePass = if ($TestPasswordEnv) { $TestPasswordEnv } elseif ($ProtectedPasswordFile) { 'PITECO_LITE_KS_PASS_RUNTIME' } else { throw 'Para assinar o AAB, informe -ProtectedPasswordFile.' }
  & jarsigner -keystore $Keystore '-storepass:env' $storePass -signedjar $OutputApk $UnsignedApk $Alias | Out-Null
} else {
  & $apksigner @signArgs $aligned
}
$signExit = $LASTEXITCODE
Remove-Item Env:PITECO_LITE_KS_PASS_RUNTIME -ErrorAction SilentlyContinue
if ($signExit -ne 0) { throw 'A assinatura falhou' }
Remove-Item -LiteralPath $aligned -Force -ErrorAction SilentlyContinue

if ($bundle) {
  $verify = & jarsigner -verify $OutputApk 2>&1
  if ($LASTEXITCODE -ne 0 -or "$verify" -notmatch 'jar verified') { throw "jarsigner -verify falhou: $verify" }
  & keytool -printcert -jarfile $OutputApk | Select-String -Pattern 'SHA256:' | ForEach-Object { $_.Line }
  return
}
$verify = & $apksigner verify --verbose --print-certs $OutputApk 2>&1
if ($LASTEXITCODE -ne 0) { throw "apksigner verify falhou: $verify" }
$verify | Select-String -Pattern 'Verified using v2 scheme|Verified using v3 scheme|certificate SHA-256 digest|certificate DN' | ForEach-Object { $_.Line }
