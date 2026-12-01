// Runs the Tauri CLI for the Lite edition (docs/piteco-lite/PLANO-DIRETOR-PITECO-LITE.md, C2 and C4).
//
//   node scripts/lite/tauri-lite.mjs dev
//   node scripts/lite/tauri-lite.mjs build [--debug] [--no-bundle] [other tauri build options]
//   node scripts/lite/tauri-lite.mjs android build [--aab] [--apk] [--target aarch64] [other options]
//
// It sets PITECO_EDITION=lite for the frontend, merges src-tauri/tauri.lite.conf.json over the Personal
// configuration and compiles the Rust crate with only the `lite` feature. A plain `npm run tauri:build` still
// produces the Personal app.
//
// The compiler records the folders it built from inside the binary (panic messages, debug info, the PDB path). For
// the public package those become neutral names: the developer's home folder (which holds the account name) and
// this checkout never appear in it. scripts/lite/scan-package.mjs checks that.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const android = argv[0] === "android";
const [command, ...rest] = android ? argv.slice(1) : argv;
if (!(android ? command === "build" : command === "dev" || command === "build")) {
  console.error("usage: node scripts/lite/tauri-lite.mjs <dev|build|android build> [tauri options]");
  process.exit(2);
}

const separator = rest.indexOf("--");
const tauriOptions = separator === -1 ? rest : rest.slice(0, separator);
const cargoOptions = separator === -1 ? [] : rest.slice(separator + 1);
// The updater's public key is not secret, but the build must use the key of the channel it publishes to: the
// release key for students, a test key for the N -> N+1 test. PITECO_LITE_UPDATER_PUBKEY_FILE names the .pub file
// written by `tauri signer generate`. Without it the Windows build stops, because an updater with no key would not
// start; Android needs no key (it never installs updates by itself).
function updaterOverride() {
  const file = process.env.PITECO_LITE_UPDATER_PUBKEY_FILE?.trim();
  if (!file) return null;
  const pubkey = readFileSync(file, "utf8").trim();
  if (!/^[A-Za-z0-9+/=]{40,}$/.test(pubkey)) throw new Error(`${file} não parece uma chave pública do updater`);
  const endpoint = process.env.PITECO_LITE_UPDATE_ENDPOINT?.trim();
  // TEST builds only (the N -> N+1 test on this computer): an update server on 127.0.0.1 over plain HTTP. The
  // signature check is the same; release-lite.ps1 never sets this for a build that goes to students.
  const localTest = process.env.PITECO_LITE_TEST_LOCAL_UPDATES === "1" && /^http:\/\/127\.0\.0\.1:\d+\//.test(endpoint ?? "");
  if (endpoint && !endpoint.startsWith("https://") && !localTest) throw new Error("PITECO_LITE_UPDATE_ENDPOINT precisa ser https://");
  return {
    plugins: {
      updater: { pubkey, ...(endpoint ? { endpoints: [endpoint] } : {}), ...(localTest ? { dangerousInsecureTransportProtocol: true } : {}) },
    },
  };
}

function writeOverride(value) {
  const dir = path.join(root, "src-tauri", "target-lite-config");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "updater.override.json");
  writeFileSync(file, `${JSON.stringify(value, null, 2)}
`);
  return file;
}

const override = updaterOverride();
if (!android && !override && command === "build") {
  console.error("Defina PITECO_LITE_UPDATER_PUBKEY_FILE (chave pública do updater do Lite) antes do build Windows.");
  process.exit(2);
}
const args = [
  "tauri",
  ...(android ? ["android"] : []),
  command,
  "--config",
  path.join("src-tauri", "tauri.lite.conf.json"),
  ...(override ? ["--config", writeOverride(override)] : []),
  "--features",
  // TEST builds may add the QA DevTools port (release-lite.ps1 -Test); a build for students never does.
  process.env.PITECO_LITE_QA_DEVTOOLS === "1" ? "lite,lite-qa-devtools" : "lite",
  ...tauriOptions,
  "--",
  "--no-default-features",
  ...cargoOptions,
];

export function neutralPathFlags(home = os.homedir(), checkout = root) {
  const cargoHome = process.env.CARGO_HOME || path.join(home, ".cargo");
  const rustupHome = process.env.RUSTUP_HOME || path.join(home, ".rustup");
  return [
    `--remap-path-prefix=${cargoHome}=/cargo`,
    `--remap-path-prefix=${rustupHome}=/rustup`,
    `--remap-path-prefix=${checkout}=/piteco`,
    `--remap-path-prefix=${home}=/home`,
  ];
}

// cargo-mobile2 0.22.5 (Tauri's Android builder) overwrites CARGO_TARGET_<android triple>_RUSTFLAGS with exactly
// these link arguments (src/android/target.rs, DotCargoTarget). RUSTFLAGS outranks that variable, so the Android
// build passes the same three arguments plus the neutral paths. With --target, RUSTFLAGS reaches only the app's
// target code, not build scripts.
export const CARGO_MOBILE_ANDROID_LINK_FLAGS = Object.freeze(["-Clink-arg=-landroid", "-Clink-arg=-llog", "-Clink-arg=-lOpenSLES"]);

const flags = neutralPathFlags().join(" ");
const env = {
  ...process.env,
  PITECO_EDITION: "lite",
  ...(android
    ? { RUSTFLAGS: `${flags} ${CARGO_MOBILE_ANDROID_LINK_FLAGS.join(" ")}` }
    : { CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUSTFLAGS: `${flags} -C link-arg=/PDBALTPATH:%_PDB%` }),
};

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const result = spawnSync("npx", args, { cwd: root, stdio: "inherit", shell: process.platform === "win32", env });
  process.exit(result.status ?? 1);
}
