[CmdletBinding()]
param([string]$KeysRoot = $env:PITECO_LITE_KEYS_ROOT)
# Shows, on THIS console only, the two release passwords so the owner can store them in a password manager.
# Only the Windows account that created them can decrypt them (DPAPI). Close the window afterwards.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
foreach ($name in @('updater', 'android')) {
  $file = Join-Path $KeysRoot "$name\password.dpapi"
  $secure = Get-Content -LiteralPath $file | ConvertTo-SecureString
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  Write-Host ("Senha {0}: {1}" -f $name, $plain)
}
