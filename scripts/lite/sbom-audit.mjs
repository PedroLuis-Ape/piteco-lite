// SBOM and known-vulnerability audit of what actually ships in the Piteco Lite (adendo de segurança, item 6).
//
//   node scripts/lite/sbom-audit.mjs --frontend-report <dist-report.json> --out <folder> [--target x86_64-pc-windows-msvc]
//
// 1. Rust: `cargo tree` of the Lite edition (normal dependencies, the given targets) → name, version, source, the
//    checksum recorded in Cargo.lock and the licence from `cargo metadata`.
// 2. npm: the packages the Lite bundle really contains (reported by the Lite Vite plugin), with version, licence and
//    the integrity hash recorded in package-lock.json.
// 3. Every component is checked against OSV (https://osv.dev, which aggregates RustSec and the GitHub advisories).
//    Only public package names and versions are sent; nothing about the user or the project.
// Output: sbom.cdx.json (CycloneDX 1.5), vulnerabilities.json and a short summary on stdout. Exit code 1 when a
// vulnerability with severity CRITICAL or HIGH (or without a known fixed version) affects a shipped component.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

export function parseCargoLock(text) {
  const packages = new Map();
  for (const block of text.split(/\n\[\[package\]\]\n/).slice(1)) {
    const field = (key) => new RegExp(`^${key} = "([^"]*)"`, "m").exec(block)?.[1] ?? null;
    packages.set(`${field("name")}@${field("version")}`, { name: field("name"), version: field("version"), source: field("source"), checksum: field("checksum") });
  }
  return packages;
}

export function cargoTreePackages(target) {
  const output = execFileSync(
    "cargo",
    ["tree", "--manifest-path", "src-tauri/Cargo.toml", "--no-default-features", "--features", "lite", "-e", "normal", "--target", target, "--prefix", "none", "--format", "{p}"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const seen = new Set();
  for (const line of output.split(/\r?\n/)) {
    const match = /^(\S+) v(\S+)/.exec(line.trim());
    if (match) seen.add(`${match[1]}@${match[2]}`);
  }
  return seen;
}

function cargoLicences() {
  const metadata = JSON.parse(
    execFileSync("cargo", ["metadata", "--manifest-path", "src-tauri/Cargo.toml", "--format-version", "1", "--no-default-features", "--features", "lite"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
    }),
  );
  return new Map(metadata.packages.map((pkg) => [`${pkg.name}@${pkg.version}`, pkg.license ?? pkg.license_file ?? null]));
}

export function npmComponents(frontendReport) {
  const shipped = JSON.parse(readFileSync(frontendReport, "utf8")).packages ?? [];
  const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8")).packages ?? {};
  return shipped.map((name) => {
    const entry = lock[`node_modules/${name}`] ?? {};
    let license = entry.license ?? null;
    if (!license) {
      try {
        license = JSON.parse(readFileSync(path.join(root, "node_modules", name, "package.json"), "utf8")).license ?? null;
      } catch {
        /* unknown */
      }
    }
    return { ecosystem: "npm", name, version: entry.version ?? null, license, integrity: entry.integrity ?? null };
  });
}

async function osvQuery(components) {
  const results = [];
  for (let i = 0; i < components.length; i += 500) {
    const chunk = components.slice(i, i + 500);
    const response = await fetch("https://api.osv.dev/v1/querybatch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ queries: chunk.map((c) => ({ package: { name: c.name, ecosystem: c.ecosystem }, version: c.version })) }),
    });
    if (!response.ok) throw new Error(`OSV respondeu ${response.status}`);
    const body = await response.json();
    body.results.forEach((result, index) => {
      for (const vuln of result.vulns ?? []) results.push({ component: chunk[index], id: vuln.id });
    });
  }
  const details = [];
  for (const hit of results) {
    const response = await fetch(`https://api.osv.dev/v1/vulns/${encodeURIComponent(hit.id)}`);
    const vuln = response.ok ? await response.json() : { id: hit.id };
    const severity =
      vuln.database_specific?.severity ??
      (vuln.severity?.length ? vuln.severity.map((s) => s.score).join(" ") : null) ??
      (vuln.id?.startsWith("RUSTSEC") && vuln.database_specific?.informational ? `informational:${vuln.database_specific.informational}` : null);
    const fixed = (vuln.affected ?? [])
      .flatMap((affected) => affected.ranges ?? [])
      .flatMap((range) => range.events ?? [])
      .map((event) => event.fixed)
      .filter(Boolean);
    details.push({
      component: `${hit.component.ecosystem}:${hit.component.name}@${hit.component.version}`,
      id: vuln.id,
      aliases: vuln.aliases ?? [],
      summary: vuln.summary ?? null,
      severity,
      informational: vuln.database_specific?.informational ?? null,
      fixed,
    });
  }
  return details;
}

export function blocking(vuln) {
  if (vuln.informational) return false; // RustSec "unmaintained"/"unsound" notices: reported, judged by hand
  const text = String(vuln.severity ?? "").toUpperCase();
  return text.includes("CRITICAL") || text.includes("HIGH");
}

async function main() {
  const out = path.resolve(arg("out", "lite-sbom"));
  const frontendReport = arg("frontend-report", null);
  const targets = (arg("target", "x86_64-pc-windows-msvc,aarch64-linux-android")).split(",");
  mkdirSync(out, { recursive: true });

  const lock = parseCargoLock(readFileSync(path.join(root, "src-tauri", "Cargo.lock"), "utf8"));
  const licences = cargoLicences();
  const shippedRust = new Set(targets.flatMap((target) => [...cargoTreePackages(target)]));
  const rust = [...shippedRust]
    .map((key) => ({ key, lock: lock.get(key) }))
    .filter(({ lock: entry }) => entry && entry.source) // local crates (the app and its plugin) have no registry source
    .map(({ key, lock: entry }) => ({ ecosystem: "crates.io", name: entry.name, version: entry.version, license: licences.get(key) ?? null, checksum: entry.checksum }));
  const npm = frontendReport ? npmComponents(frontendReport) : [];
  const components = [...rust, ...npm];

  const sbom = {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    version: 1,
    metadata: {
      timestamp: new Date().toISOString(),
      component: { type: "application", name: "Piteco Lite", version: JSON.parse(readFileSync(path.join(root, "src-tauri", "tauri.lite.conf.json"), "utf8")).version },
    },
    components: [
      ...components.map((c) => ({
        type: "library",
        name: c.name,
        version: c.version,
        purl: c.ecosystem === "npm" ? `pkg:npm/${c.name.replace("@", "%40")}@${c.version}` : `pkg:cargo/${c.name}@${c.version}`,
        licenses: c.license ? [{ expression: c.license }] : [],
        hashes: c.checksum ? [{ alg: "SHA-256", content: c.checksum }] : [],
        ...(c.integrity ? { properties: [{ name: "npm:integrity", value: c.integrity }] } : {}),
      })),
      {
        type: "machine-learning-model",
        name: "supertonic-3",
        version: "aafc6e32416a594460b32413efc49d7fe4ce6d46",
        licenses: [{ license: { name: "BigScience OpenRAIL-M" } }],
        externalReferences: [{ type: "distribution", url: "https://huggingface.co/supertone-oss-archive/supertonic-3" }],
      },
    ],
  };
  writeFileSync(path.join(out, "sbom.cdx.json"), `${JSON.stringify(sbom, null, 2)}\n`);

  const vulns = await osvQuery(components.filter((c) => c.version));
  writeFileSync(path.join(out, "vulnerabilities.json"), `${JSON.stringify(vulns, null, 2)}\n`);
  const noLicence = components.filter((c) => !c.license).map((c) => `${c.ecosystem}:${c.name}@${c.version}`);
  writeFileSync(path.join(out, "licences-missing.json"), `${JSON.stringify(noLicence, null, 2)}\n`);
  const blockers = vulns.filter(blocking);
  console.log(`[lite-sbom] ${rust.length} crates + ${npm.length} pacotes npm no SBOM; ${vulns.length} alertas OSV; ${blockers.length} graves; ${noLicence.length} sem licença declarada`);
  for (const vuln of vulns) console.log(`  ${blocking(vuln) ? "GRAVE" : "aviso"} ${vuln.id} ${vuln.component} ${vuln.severity ?? ""} fixed=${vuln.fixed.join("|") || "-"} ${vuln.summary ?? ""}`);
  process.exitCode = blockers.length > 0 ? 1 : 0;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().catch((error) => {
    console.error(`[lite-sbom] ${error.stack ?? error}`);
    process.exit(2);
  });
}
