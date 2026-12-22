# Building from source

[Português](pt-BR/BUILDING.md) | English

For developers. If you only want to use the app, download it from the [release page](https://github.com/PedroLuis-Ape/piteco-lite/releases/latest).

Piteco Lite is a **Tauri 2** application with a **React + TypeScript + Vite** frontend and a Rust backend, for Windows and Android.

## Prerequisites

| Tool | For | Notes |
| --- | --- | --- |
| Node.js 20 or newer, with npm | everything | The Tauri CLI comes from npm (`@tauri-apps/cli`), so there is nothing to install globally. |
| Rust (stable) | everything | Install with rustup. Add the Android target for the APK: `rustup target add aarch64-linux-android`. |
| Windows build tools | Windows build | Visual Studio Build Tools with the C++ workload, and the WebView2 runtime (present on Windows 10/11). |
| Android SDK and NDK, JDK 21 | APK only | Set `ANDROID_HOME` / `ANDROID_SDK_ROOT`, `NDK_HOME` and `JAVA_HOME`. The APK is built for `aarch64` (arm64-v8a). Minimum Android API 24. |
| The Supertonic 3 model files | voice | See below. They are not in the repository. |

## Get the code and run it

```bash
npm ci
npm run tauri:dev:lite
```

`npm run tauri:dev:lite` runs `node scripts/lite/tauri-lite.mjs dev`: it starts the Lite frontend (`PITECO_EDITION=lite`) and
the Rust app in development mode. Without the voice model, the app starts but reports that the voice is unavailable.

Frontend only, in a browser (no native features): `npm run dev:lite`.

## The voice model (Supertonic 3)

The model weights are **not** in Git, and they are under their own licence (BigScience OpenRAIL-M, see
[THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)). Get the pinned revision:

- Repository: `supertone-oss-archive/supertonic-3` on Hugging Face (`https://huggingface.co/supertone-oss-archive/supertonic-3`)
- Revision: `aafc6e32416a594460b32413efc49d7fe4ce6d46`

Put the files in a folder with this layout:

```text
supertonic-3/
  onnx/{duration_predictor,text_encoder,tts,unicode_indexer,vector_estimator,vocoder}.*
  voice_styles/M1.json .. M5.json, F1.json .. F5.json
```

Then point the build to it before running or building:

```powershell
$env:PITECO_TTS_MODEL_DIR = "C:\path\to\supertonic-3"
$env:PITECO_TTS_REQUIRED = "1"   # fail the build if the model is missing
```

The build stages the model into the app resources. Verify the files against the revision above before you use them.

## Tests

```bash
npx vitest run src/editions
npx tsc --noEmit -p tsconfig.app.json
```

`src/editions/lite/help/docsExamples.test.ts` checks every `import-valid` / `import-invalid` example of the documentation against the real importer.

## Release build (Windows)

```powershell
$env:PITECO_LITE_UPDATER_PUBKEY_FILE = "C:\path\to\piteco-lite-updater.key.pub"
node scripts/lite/tauri-lite.mjs build
```

`PITECO_LITE_UPDATER_PUBKEY_FILE` names the **public** minisign key (`.pub`, produced by `tauri signer generate`) that the built app trusts to verify
updates. Without it the Windows build stops, because an updater without a key cannot start. The installer is NSIS, per user.

### Microsoft Store package

`node scripts/lite/build-store-package.mjs --exe-dir <target>\release --out <new folder> --identity <file.json>` packs the same program as an MSIX. The
identity file holds `name`, `publisher` and `publisherDisplayName`, as shown in Partner Center. It needs the Windows SDK. The package is not signed: the
Store signs it. Inside a package the app does not load its own updater (`src-tauri/src/lite_channel.rs`).

## Release build (Android)

```bash
node scripts/lite/tauri-lite.mjs android build --apk --target aarch64
```

The output is an **unsigned** APK. Sign it with `apksigner` and your own keystore. The repository includes helper scripts in
`scripts/lite/` (`build-android-lite.ps1`, `sign-android-lite.ps1`) that use maintainer-specific folders: read them and adapt the
paths. Android accepts updates only from APKs signed with the same key, so keep your keystore safe.

## Official binaries and your own builds

- The official installers and APKs are signed with the **maintainer's keys, which are never in this repository** and are never given to
  contributors. A build you make yourself is signed with **your** key. It works, but it is a different app for the updater: it does
  not receive the official updates, and the official app will not install over it (or the reverse) on Android.
- To publish your own fork, generate your own updater key pair and Android keystore, and point `PITECO_LITE_UPDATER_PUBKEY_FILE` to your
  public key. Change the update channel address in `src/editions/lite/update/liteUpdate.ts` and the updater endpoint in `src-tauri/tauri.lite.conf.json`.
  Please also choose a different app name or identifier, so that people do not confuse your build with the official one.

## Reproducibility notes

- Use `npm ci` (not `npm install`) so the versions come from `package-lock.json`. `Cargo.lock` pins the Rust crates.
- Keep the model at the pinned revision.
- The build removes the paths of the build machine from the binary (`--remap-path-prefix`), so the package does not leak your folders.
- Bit-for-bit identical installers are not guaranteed (compilers and timestamps differ). Compare the dependency list instead: each release publishes an SBOM
  (CycloneDX) listing every component.
- Every release is published with `SHA256SUMS.txt`, `latest.json` and the SBOM.
