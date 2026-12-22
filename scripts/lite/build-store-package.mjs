// Builds the Microsoft Store package (MSIX) of the Piteco Lite (docs/piteco-lite/MICROSOFT-STORE.md).
//
//   node scripts/lite/build-store-package.mjs --exe-dir <cargo target>\release --out <folder> [--identity <file.json>]
//
// The program is the same one the direct installer carries: `node scripts/lite/tauri-lite.mjs build` first. Inside a
// package it notices by itself that the Store installed it and drops its own updater (src-tauri/src/lite_channel.rs).
//
// The Store signs the package after the review, so nothing is signed here. The three identity values come from
// Partner Center (Product identity) and are not secret; they must match exactly or the upload is refused.
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const IDENTITY_FILE = path.join(root, "scripts", "lite", "store-identity.json");

const escapeXml = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function checkIdentity(identity) {
  for (const key of ["name", "publisher", "publisherDisplayName"]) {
    if (typeof identity?.[key] !== "string" || !identity[key].trim()) throw new Error(`identidade da Store sem "${key}"`);
  }
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(identity.name)) throw new Error(`Name inválido: ${identity.name}`);
  if (!/^CN=/.test(identity.publisher)) throw new Error("Publisher precisa começar com CN=");
  return identity;
}

/** The Store keeps the fourth number for itself: it must be 0. */
export function storeVersion(version) {
  if (!/^[1-9]\d*\.\d+\.\d+$/.test(version)) throw new Error(`versão inválida para a Store: ${version}`);
  return `${version}.0`;
}

export function buildManifest({ identity, version, description }) {
  checkIdentity(identity);
  return `<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity Name="${escapeXml(identity.name)}" Publisher="${escapeXml(identity.publisher)}" Version="${storeVersion(version)}" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>Piteco Lite</DisplayName>
    <PublisherDisplayName>${escapeXml(identity.publisherDisplayName)}</PublisherDisplayName>
    <Description>${escapeXml(description)}</Description>
    <Logo>Assets\\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="pt-BR" />
  </Resources>
  <Applications>
    <Application Id="PitecoLite" Executable="piteco-lite.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="Piteco Lite" Description="${escapeXml(description)}" BackgroundColor="transparent" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png">
        <uap:DefaultTile Square71x71Logo="Assets\\Square71x71Logo.png" Square310x310Logo="Assets\\Square310x310Logo.png" Wide310x150Logo="Assets\\Wide310x150Logo.png" />
      </uap:VisualElements>
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
`;
}

/** The images of the package, all from the icons the Lite already has (src-tauri/icons and store-assets). */
export const ASSETS = Object.freeze({
  "StoreLogo.png": "src-tauri/icons/StoreLogo.png",
  "Square44x44Logo.png": "src-tauri/icons/Square44x44Logo.png",
  "Square71x71Logo.png": "src-tauri/icons/Square71x71Logo.png",
  "Square150x150Logo.png": "src-tauri/icons/Square150x150Logo.png",
  "Square310x310Logo.png": "src-tauri/icons/Square310x310Logo.png",
  "Wide310x150Logo.png": "src-tauri/store-assets/Wide310x150Logo.png",
  // Without these two Windows draws a colored plate behind the icon on the taskbar and in the Start menu list.
  "Square44x44Logo.targetsize-44_altform-unplated.png": "src-tauri/icons/Square44x44Logo.png",
  "Square44x44Logo.targetsize-256_altform-unplated.png": "src-tauri/icons/128x128@2x.png",
});

function sdkTool(name) {
  const kits = path.join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "Windows Kits", "10", "bin");
  const versions = readdirSync(kits).filter((entry) => /^10\./.test(entry) && existsSync(path.join(kits, entry, "x64", name))).sort();
  if (!versions.length) throw new Error(`${name} não encontrado em ${kits}`);
  return path.join(kits, versions.at(-1), "x64", name);
}

function run(tool, args, cwd) {
  const result = spawnSync(sdkTool(tool), args, { cwd, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${tool} falhou (${result.status})`);
}

function main() {
  const arg = (name, fallback) => {
    const index = process.argv.indexOf(`--${name}`);
    return index === -1 ? fallback : process.argv[index + 1];
  };
  const exeDir = path.resolve(arg("exe-dir", ""));
  const out = path.resolve(arg("out", ""));
  const identity = checkIdentity(JSON.parse(readFileSync(arg("identity", IDENTITY_FILE), "utf8")));
  const config = JSON.parse(readFileSync(path.join(root, "src-tauri", "tauri.lite.conf.json"), "utf8"));
  const exe = path.join(exeDir, "piteco-lite.exe");
  const voice = path.join(exeDir, "resources", "tts");
  for (const needed of [exe, path.join(voice, "supertonic-3")]) if (!existsSync(needed)) throw new Error(`Falta ${needed}`);
  if (readFileSync(exe).includes("remote-debugging-port") && !process.argv.includes("--test")) throw new Error("O programa tem a porta de depuração; não vai para a Store.");
  const layout = path.join(out, "layout");
  if (existsSync(out)) throw new Error(`${out} já existe; não sobrescrevo um pacote.`);
  mkdirSync(path.join(layout, "Assets"), { recursive: true });
  copyFileSync(exe, path.join(layout, "piteco-lite.exe"));
  cpSync(voice, path.join(layout, "resources", "tts"), { recursive: true });
  for (const [name, source] of Object.entries(ASSETS)) copyFileSync(path.join(root, source), path.join(layout, "Assets", name));
  writeFileSync(path.join(layout, "AppxManifest.xml"), buildManifest({ identity, version: config.version, description: config.bundle.shortDescription }));
  const priConfig = path.join(out, "priconfig.xml");
  run("makepri.exe", ["createconfig", "/cf", priConfig, "/dq", "pt-BR", "/pv", "10.0.0", "/o"], out);
  run("makepri.exe", ["new", "/pr", layout, "/cf", priConfig, "/mn", path.join(layout, "AppxManifest.xml"), "/of", path.join(layout, "resources.pri"), "/o"], out);
  const file = path.join(out, `Piteco-Lite_${config.version}_x64.msix`);
  run("makeappx.exe", ["pack", "/d", layout, "/p", file, "/o"], out);
  console.log(`[store] ${file}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
