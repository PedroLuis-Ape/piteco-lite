// Writes the files that describe one Piteco Lite release (docs/piteco-lite/RELEASE-LITE.md):
//
//   latest.json   the Tauri updater manifest read by the Windows app (version, notes, URL and minisign signature)
//   SHA256SUMS.txt the SHA-256 of every file students may download, to publish next to them
//   release.json  version, versionCode, sizes and hashes, kept with the local release folder
//
//   node scripts/lite/make-release-manifest.mjs --dir <release folder> --version 1.0.1 --notes "texto"
//
// The release folder must contain the signed NSIS installer (Piteco-Lite_<v>_x64-setup.exe), its .sig (written by
// the Tauri build with the Lite updater key) and the signed APK (Piteco-Lite-<v>.apk). The download URLs point at the
// Lite channel only: GitHub release v<version> of PedroLuis-Ape/piteco-lite.
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

export const LITE_REPO = "PedroLuis-Ape/piteco-lite";

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

export function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file).on("data", (chunk) => hash.update(chunk)).on("end", () => resolve(hash.digest("hex"))).on("error", reject);
  });
}

/** Tauri computes the Android versionCode as major*1000000 + minor*1000 + patch. */
export function androidVersionCode(version) {
  const [major, minor, patch] = version.split(/[.-]/).map(Number);
  return major * 1_000_000 + minor * 1_000 + patch;
}

export function buildLatestJson({ version, notes, pubDate, installerName, signature }) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`versão inválida: ${version}`);
  if (!signature || signature.length < 40) throw new Error("assinatura do instalador ausente");
  return {
    version,
    notes,
    pub_date: pubDate,
    platforms: {
      "windows-x86_64": {
        signature,
        url: `https://github.com/${LITE_REPO}/releases/download/v${version}/${encodeURIComponent(installerName)}`,
      },
    },
  };
}

async function main() {
  const dir = path.resolve(arg("dir", ""));
  const version = arg("version", "");
  const notes = arg("notes", `Piteco Lite ${version}`);
  if (!dir || !existsSync(dir)) throw new Error("--dir não existe");
  const files = readdirSync(dir);
  const installer = files.find((name) => name.endsWith("-setup.exe") && name.includes(version));
  const apk = files.find((name) => name.endsWith(".apk") && name.includes(version));
  if (!installer) throw new Error(`instalador ${version} não encontrado em ${dir}`);
  if (!files.includes(`${installer}.sig`)) throw new Error(`${installer}.sig não encontrado (build sem a chave do updater?)`);
  const signature = readFileSync(path.join(dir, `${installer}.sig`), "utf8").trim();
  const latest = buildLatestJson({ version, notes, pubDate: new Date().toISOString(), installerName: installer, signature });
  writeFileSync(path.join(dir, "latest.json"), `${JSON.stringify(latest, null, 2)}\n`);

  const published = [installer, `${installer}.sig`, ...(apk ? [apk] : []), "latest.json"];
  const entries = [];
  for (const name of published) {
    const file = path.join(dir, name);
    entries.push({ name, bytes: statSync(file).size, sha256: await sha256File(file) });
  }
  writeFileSync(path.join(dir, "SHA256SUMS.txt"), entries.map((entry) => `${entry.sha256}  ${entry.name}`).join("\n") + "\n");
  writeFileSync(
    path.join(dir, "release.json"),
    `${JSON.stringify({ product: "Piteco Lite", version, androidVersionCode: androidVersionCode(version), repo: LITE_REPO, files: entries }, null, 2)}\n`,
  );
  console.log(`[lite] latest.json, SHA256SUMS.txt e release.json escritos em ${dir}`);
  for (const entry of entries) console.log(`${entry.sha256}  ${entry.name}  (${entry.bytes} bytes)`);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
if (invokedDirectly) {
  main().catch((error) => {
    console.error(`[lite] ${error.message}`);
    process.exit(1);
  });
}
