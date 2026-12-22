[CmdletBinding()]
param(
  [string]$AndroidSdkRoot = $env:ANDROID_HOME,
  [string]$JavaHome = $env:JAVA_HOME,
  [string]$CargoTargetDir = (Join-Path $PSScriptRoot '..\..\target'),
  [string]$GradleUserHome = $env:GRADLE_USER_HOME,
  [string]$TtsModelRoot = $env:PITECO_TTS_MODEL_DIR,
  [string]$LogPath = (Join-Path $PSScriptRoot '..\..\target\android-lite.log'),
  # apk: the file students install by hand (voice inside the base APK, as in the Personal app).
  # aab: the Google Play bundle (voice in an install-time asset pack). Play updates it, so it never opens the APK page.
  [ValidateSet('apk', 'aab')][string]$Distribution = 'apk'
)
# Builds the Piteco Lite for Android (docs/piteco-lite/RELEASE-LITE.md). The output is UNSIGNED: signing with the
# Lite release keystore (or the test keystore) is a separate step (scripts/lite/sign-android-lite.ps1), so this
# script never touches a key. The app reads the voice through the same AssetManager streaming loader the Personal
# app uses.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$androidRoot = Join-Path $repoRoot 'src-tauri\gen\android'
$mainRoot = Join-Path $androidRoot 'app\src\main'
$manifestPath = Join-Path $mainRoot 'AndroidManifest.xml'
$ttsClientPath = Join-Path $mainRoot 'java\org\apeeducation\piteco\lite\generated\RustWebViewClient.kt'
$packRoot = Join-Path $androidRoot 'tts_supertonic'
$packAssets = Join-Path $packRoot 'src\main\assets\supertonic-3'
$rustLibrary = Join-Path $CargoTargetDir 'aarch64-linux-android\release\libpiteco_lib.so'
$jniDirectory = Join-Path $mainRoot 'jniLibs\arm64-v8a'
$ttsRequired = @(
  'onnx/duration_predictor.onnx', 'onnx/text_encoder.onnx', 'onnx/tts.json', 'onnx/unicode_indexer.json',
  'onnx/vector_estimator.onnx', 'onnx/vocoder.onnx',
  'voice_styles/M1.json', 'voice_styles/M2.json', 'voice_styles/M3.json', 'voice_styles/M4.json', 'voice_styles/M5.json',
  'voice_styles/F1.json', 'voice_styles/F2.json', 'voice_styles/F3.json', 'voice_styles/F4.json', 'voice_styles/F5.json'
)

function Log([string]$text) { Add-Content -LiteralPath $LogPath -Value $text -Encoding utf8 }
function Run-Logged([string]$label, [scriptblock]$block) {
  Log "--- $label ---"
  $output = @(& $block 2>&1 | ForEach-Object { $_.ToString() })
  $code = $LASTEXITCODE
  Log ($output -join [Environment]::NewLine)
  return @{ Code = $code; Text = ($output -join [Environment]::NewLine) }
}

New-Item -ItemType Directory -Path (Split-Path -Parent $LogPath) -Force | Out-Null
Set-Content -LiteralPath $LogPath -Value "Piteco Lite Android build $(Get-Date -Format o)" -Encoding utf8
if (-not (Test-Path -LiteralPath $manifestPath)) { throw "Android project missing: run tauri android init with the Lite config first ($androidRoot)" }
$missing = @($ttsRequired | Where-Object { -not (Test-Path -LiteralPath (Join-Path $TtsModelRoot $_) -PathType Leaf) })
if ($missing.Count -gt 0) { throw "Supertonic model incomplete at ${TtsModelRoot}: $($missing -join ', ')" }

$env:JAVA_HOME = $JavaHome
$env:ANDROID_HOME = $AndroidSdkRoot
$env:ANDROID_SDK_ROOT = $AndroidSdkRoot
$env:NDK_HOME = Join-Path $AndroidSdkRoot 'ndk\27.0.12077973'
$env:GRADLE_USER_HOME = $GradleUserHome
$env:CARGO_TARGET_DIR = $CargoTargetDir
$env:PITECO_ANDROID_BUILD = '1'
$env:PITECO_ANDROID_TTS_STREAMING = '1'
$env:PITECO_TTS_MODEL_DIR = $TtsModelRoot
$env:PITECO_TTS_REQUIRED = '1'
$env:VITE_PITECO_TTS_ASSET_BASE = '/tts/supertonic-3'
$env:VITE_PITECO_LITE_CHANNEL = if ($Distribution -eq 'aab') { 'play' } else { '' }
$env:PATH = (Join-Path $JavaHome 'bin') + ';' + (Join-Path $AndroidSdkRoot 'platform-tools') + ';' + $env:PATH

Push-Location $repoRoot
try {
  # 1. Frontend (Lite, scanned), Rust library (release, lite feature) and the generated Kotlin sources.
  $kind = if ($Distribution -eq 'apk') { '--apk' } else { '--aab' }
  $tauri = Run-Logged 'tauri android build' { & node scripts/lite/tauri-lite.mjs android build $kind --target aarch64 --ci }
  if (-not (Test-Path -LiteralPath $rustLibrary)) { throw "The ARM64 Lite library was not built. See $LogPath" }
  if (-not (Test-Path -LiteralPath $ttsClientPath)) { throw "Generated WebView client missing: $ttsClientPath" }

  # 2. Voice model. APK: inside the base module's assets (an APK built by assemble does not carry asset packs, and a
  #    sideloaded APK has no size limit). AAB: in an install-time asset pack, so the base stays under Play's limit.
  $mainVoice = Join-Path $mainRoot 'assets\supertonic-3'
  $settingsPath = Join-Path $androidRoot 'settings.gradle'
  $appGradlePath = Join-Path $androidRoot 'app\build.gradle.kts'
  $settings = [IO.File]::ReadAllText($settingsPath)
  $appGradle = [IO.File]::ReadAllText($appGradlePath)
  if ($Distribution -eq 'apk') {
    Remove-Item -LiteralPath $packAssets -Recurse -Force -ErrorAction SilentlyContinue
    $voiceTarget = $mainVoice
    $settings = [regex]::Replace($settings, "(?m)^include ':tts_supertonic'\r?\n", '')
    $appGradle = [regex]::Replace($appGradle, '(?m)^\s*assetPacks\.add\(":tts_supertonic"\)\r?\n', '')
  } else {
    Remove-Item -LiteralPath $mainVoice -Recurse -Force -ErrorAction SilentlyContinue
    $voiceTarget = $packAssets
    $packGradle = @'
plugins {
    id("com.android.asset-pack")
}

// Supertonic voice model of the Piteco Lite: delivered by Google Play together with the app (install-time).
assetPack {
    packName.set("tts_supertonic")
    dynamicDelivery {
        deliveryType.set("install-time")
    }
}
'@
    [IO.File]::WriteAllText((Join-Path $packRoot 'build.gradle.kts'), $packGradle, [Text.UTF8Encoding]::new($false))
    if ($settings -notmatch "include ':tts_supertonic'") { $settings = $settings.Replace("include ':app'", "include ':app'`ninclude ':tts_supertonic'") }
    if ($appGradle -notmatch 'assetPacks') { $appGradle = [regex]::Replace($appGradle, '(?m)^android \{', "android {`n    assetPacks.add("":tts_supertonic"")", 1) }
  }
  [IO.File]::WriteAllText($settingsPath, $settings, [Text.UTF8Encoding]::new($false))
  [IO.File]::WriteAllText($appGradlePath, $appGradle, [Text.UTF8Encoding]::new($false))
  foreach ($relative in $ttsRequired) {
    $destination = Join-Path $voiceTarget ($relative.Replace('/', '\'))
    New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $TtsModelRoot $relative) -Destination $destination -Force
  }
  # The voice licence travels with the voice (OpenRAIL-M, paragraph 4.b).
  Copy-Item -LiteralPath (Join-Path $repoRoot 'src-tauri\resources\tts\LICENSE-supertonic-3.txt') -Destination (Join-Path $voiceTarget 'LICENSE-supertonic-3.txt') -Force

  # 3. Same streaming loader as the Personal app (scripts/android/prepare-android-project.ps1): /tts/ requests are
  #    served from the AssetManager, which also sees install-time asset packs.
  $client = [IO.File]::ReadAllText($ttsClientPath)
  $nl = if ($client.Contains("`r`n")) { "`r`n" } else { "`n" }
  $client = [regex]::Replace($client, '(?m)^\s*\{\{class-extension\}\}\r?\n', '')
  $client = $client.Replace('class RustWebViewClient(webView: RustWebView, context: Context):', 'class RustWebViewClient(webView: RustWebView, private val context: Context):')
  if (-not $client.Contains('import android.util.Log')) {
    $client = $client.Replace("import android.os.Looper$nl", "import android.os.Looper${nl}import android.content.res.AssetManager${nl}import android.util.Log${nl}import java.io.ByteArrayInputStream${nl}")
  }
  $loader = @'
    private fun isPitecoTtsRequest(uri: Uri): Boolean =
        uri.host == "tauri.localhost" && (uri.path?.startsWith("/tts/") == true)

    private fun openPitecoTtsAsset(uri: Uri): WebResourceResponse? {
        val requestPath = uri.path ?: return null
        val assetPath = requestPath.removePrefix("/tts/")
        if (assetPath.isBlank() || assetPath.contains("..")) return null
        return try {
            val input = context.assets.open(assetPath, AssetManager.ACCESS_STREAMING)
            WebResourceResponse("application/octet-stream", null, input).apply {
                responseHeaders = mapOf("Cache-Control" to "public, max-age=31536000")
            }
        } catch (error: Exception) {
            Log.e("PitecoTts", "asset open failed $assetPath", error)
            null
        }
    }

    private fun missingTtsResponse(): WebResourceResponse =
        WebResourceResponse("text/plain", "utf-8", 404, "Not Found", mapOf("Cache-Control" to "no-store"),
            ByteArrayInputStream("Piteco TTS asset missing".toByteArray()))
'@.Replace("`n", $nl)
  if (-not $client.Contains('private fun openPitecoTtsAsset')) {
    $client = $client.Replace("    private var pendingUrlRedirect: String? = null$nl", "    private var pendingUrlRedirect: String? = null$nl$loader")
  }
  $intercept = @'
        lastInterceptedUrl = request.url
        if (isPitecoTtsRequest(request.url)) {
            val response = openPitecoTtsAsset(request.url)
            if (response != null) return response
            Log.e("PitecoTts", "missing ${request.url.path}")
            return missingTtsResponse()
        }

'@.Replace("`n", $nl)
  if (-not $client.Contains('if (isPitecoTtsRequest(request.url))')) {
    $client = $client.Replace("        lastInterceptedUrl = request.url$nl", $intercept)
  }
  if (-not $client.Contains('private fun openPitecoTtsAsset') -or -not $client.Contains('if (isPitecoTtsRequest(request.url))')) {
    throw 'The generated WebView client changed shape; the voice loader could not be applied.'
  }
  [IO.File]::WriteAllText($ttsClientPath, $client, [Text.UTF8Encoding]::new($false))

  # 4. Manifest: no Android TV launcher entry (as in the Personal app).
  $manifest = [IO.File]::ReadAllText($manifestPath)
  $manifest = [regex]::Replace($manifest, '(?m)^\s*<!-- AndroidTV support -->\r?\n', '')
  $manifest = [regex]::Replace($manifest, '(?m)^\s*<uses-feature\s+android:name="android\.software\.leanback"[^>]*/>\r?\n?', '')
  $manifest = [regex]::Replace($manifest, '(?m)^\s*<category\s+android:name="android\.intent\.category\.LEANBACK_LAUNCHER"\s*/>\r?\n?', '')
  # Privacy: the library never leaves the phone through Android's automatic cloud backup.
  if ($manifest -notmatch 'android:allowBackup=') {
    $manifest = [regex]::Replace($manifest, '(?m)^(\s*<application)', ('$1' + [Environment]::NewLine + '        android:allowBackup="false"' + [Environment]::NewLine + '        android:fullBackupContent="false"'), 1)
  }
  if ($manifest -notmatch 'android:roundIcon=') {
    $manifest = [regex]::Replace($manifest, '(?m)^(\s*android:icon="[^"]+")', ('$1' + [Environment]::NewLine + '        android:roundIcon="@mipmap/ic_launcher_round"'), 1)
  }
  [IO.File]::WriteAllText($manifestPath, $manifest, [Text.UTF8Encoding]::new($false))

  # 5. Icons from the locked official logo (the generated project starts with Tauri's default icon). Generated in a
  #    scratch folder so the tracked src-tauri/icons never change; then the adaptive-icon fix of the Personal app:
  #    the whole logo inside the safe zone, on the logo's own blue.
  $logo = Join-Path $repoRoot 'src-tauri\icons\official\piteco-logo-oficial.png'
  if ((Get-FileHash -LiteralPath $logo -Algorithm SHA256).Hash.ToLowerInvariant() -ne '8490b51ad37b30b9aa8b0617bd531da1cbf3315879d8b14892e49e6a3bd06b9d') {
    throw 'The icon source is not the official Piteco logo; nothing was changed.'
  }
  $iconScratch = Join-Path (Split-Path -Parent $LogPath) 'lite-android-icons'
  Remove-Item -LiteralPath $iconScratch -Recurse -Force -ErrorAction SilentlyContinue
  $icons = Run-Logged 'tauri icon' { & npx.cmd tauri icon $logo --output $iconScratch }
  if ($icons.Code -ne 0) { throw "Icon generation failed. See $LogPath" }
  $res = Join-Path $mainRoot 'res'
  Copy-Item -Path (Join-Path $iconScratch 'android\*') -Destination $res -Recurse -Force
  Add-Type -AssemblyName System.Drawing
  $logoImage = [System.Drawing.Image]::FromFile($logo)
  try {
    foreach ($mipmap in Get-ChildItem -LiteralPath $res -Directory -Filter 'mipmap-*') {
      $foreground = Join-Path $mipmap.FullName 'ic_launcher_foreground.png'
      if (-not (Test-Path -LiteralPath $foreground -PathType Leaf)) { continue }
      $existing = [System.Drawing.Image]::FromFile($foreground); $size = $existing.Width; $existing.Dispose()
      $canvas = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
      $graphics = [System.Drawing.Graphics]::FromImage($canvas)
      try {
        $graphics.Clear([System.Drawing.Color]::Transparent)
        $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $inner = [int][Math]::Round($size * 0.60); $offset = [int][Math]::Floor(($size - $inner) / 2)
        $graphics.DrawImage($logoImage, $offset, $offset, $inner, $inner)
      } finally { $graphics.Dispose() }
      $canvas.Save($foreground, [System.Drawing.Imaging.ImageFormat]::Png); $canvas.Dispose()
    }
  } finally { $logoImage.Dispose() }
  [IO.File]::WriteAllText((Join-Path $res 'values\ic_launcher_background.xml'), "<?xml version=`"1.0`" encoding=`"utf-8`"?>`n<resources>`n  <color name=`"ic_launcher_background`">#0082FB</color>`n</resources>", [Text.UTF8Encoding]::new($false))
  Remove-Item -LiteralPath $iconScratch -Recurse -Force -ErrorAction SilentlyContinue

  # 6. Package with the library built above (Windows cannot always create the symlink Tauri uses).
  New-Item -ItemType Directory -Path $jniDirectory -Force | Out-Null
  Copy-Item -LiteralPath $rustLibrary -Destination (Join-Path $jniDirectory 'libpiteco_lib.so') -Force
  Push-Location $androidRoot
  try {
    if ($Distribution -eq 'apk') {
      $gradle = Run-Logged 'gradle :app:assembleArm64Release' { & .\gradlew.bat ':app:assembleArm64Release' '-x' ':app:rustBuildArm64Release' '--no-daemon' }
    } else {
      $gradle = Run-Logged 'gradle :app:bundleArm64Release' { & .\gradlew.bat ':app:bundleArm64Release' '-x' ':app:rustBuildArm64Release' '--no-daemon' }
    }
  } finally {
    Pop-Location
  }
  if ($gradle.Code -ne 0) { throw "Gradle failed. See $LogPath" }

  $aab = Get-ChildItem -LiteralPath (Join-Path $androidRoot 'app\build\outputs\bundle') -Recurse -Filter *.aab | Select-Object -First 1
  $apk = Get-ChildItem -LiteralPath (Join-Path $androidRoot 'app\build\outputs\apk') -Recurse -Filter *.apk | Select-Object -First 1
  [ordered]@{
    aab = if ($aab) { $aab.FullName } else { $null }
    aabBytes = if ($aab) { $aab.Length } else { $null }
    apk = if ($apk) { $apk.FullName } else { $null }
    apkBytes = if ($apk) { $apk.Length } else { $null }
    tauriExitCode = $tauri.Code
    log = $LogPath
  } | ConvertTo-Json
} finally {
  Pop-Location
}
