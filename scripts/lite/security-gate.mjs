// Security gate of the Piteco Lite (docs/piteco-lite/AUDITORIA-SEGURANCA-PITECO-LITE.md, section 8.2; checkpoint C4).
//
//   node scripts/lite/security-gate.mjs --out <folder> [--windows-installer <setup.exe>] [--windows-app <app.exe>]
//        [--windows-resources <folder>] [--aab <file.aab>] [--apk <file.apk>] [--frontend <dist folder>]
//
// Runs on the real artifacts, after the build and before anything is published. Each check ends PASS, FAIL,
// NOT_RUN (a tool is missing) or PENDING (planned for a later checkpoint). The verdict is APROVADO only when every
// check passes; one FAIL makes it BLOQUEADO; otherwise INCOMPLETO. Nothing is ever published by this script.
// Secret values are never printed: only the kind of finding, a count and the file.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { scanPackage } from "./scan-package.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ANDROID_SDK = process.env.ANDROID_HOME || "D:\\Piteco-Build\\android-sdk";
const BUILD_TOOLS = path.join(ANDROID_SDK, "build-tools", "37.0.0");
const WINDOWS_TAR = "C:\\Windows\\System32\\tar.exe";

/** Android permissions the Lite may request. INTERNET is required by the WebView to load the app's own pages. */
export const ALLOWED_ANDROID_PERMISSIONS = Object.freeze([
  "android.permission.INTERNET",
  "org.apeeducation.piteco.lite.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
]);

/** Patterns of real secrets (not public identifiers) looked for in the repository. */
export const SECRET_PATTERNS = Object.freeze({
  "chave privada": /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  "token pessoal do Supabase": /\bsbp_[A-Za-z0-9]{20,}/,
  "chave secreta do Supabase": /\bsb_secret_[A-Za-z0-9_-]{20,}/,
  "token do GitHub": /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/,
  "token do Hugging Face": /\bhf_[A-Za-z0-9]{30,}/,
  "chave da AWS": /\bAKIA[0-9A-Z]{16}\b/,
  "chave de API do Google": /\bAIza[0-9A-Za-z_-]{35}\b/,
  "chave secreta de pagamento": /\bsk_live_[0-9A-Za-z]{20,}/,
});

/** A JWT whose payload says role service_role is a server secret. */
export function hasServiceRoleJwt(text) {
  for (const match of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g)) {
    try {
      const payload = JSON.parse(Buffer.from(match[1], "base64url").toString("utf8"));
      if (payload?.role === "service_role") return true;
    } catch {
      /* not a JWT */
    }
  }
  return false;
}

function arg(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, ...options });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "", error: result.error };
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function check(id, title, status, detail) {
  return { id, title, status, detail };
}

function extract(archive, into) {
  rmSync(into, { recursive: true, force: true });
  mkdirSync(into, { recursive: true });
  const result = run(WINDOWS_TAR, ["-xf", archive, "-C", into]);
  if (result.status !== 0) throw new Error(`não foi possível abrir ${path.basename(archive)}`);
  return into;
}

// G1 — known vulnerabilities (high or critical) in the npm packages that ship inside the Lite. Advisories of build
// tools and server packages that never enter the package are listed apart, for the record.
function gateNpmAudit(shippedPackages) {
  const title = "Pacotes npm do Lite sem vulnerabilidade alta ou crítica";
  const result = run(process.platform === "win32" ? "npm.cmd" : "npm", ["audit", "--omit=dev", "--json"], { shell: process.platform === "win32" });
  let advisories;
  try {
    advisories = JSON.parse(result.stdout).vulnerabilities ?? {};
  } catch {
    return check("G1", title, "NOT_RUN", "npm audit não respondeu (rede?)");
  }
  const serious = Object.entries(advisories).filter(([, info]) => info.severity === "high" || info.severity === "critical");
  const describe = ([name, info]) => ({
    pacote: name,
    gravidade: info.severity,
    alertas: info.via.filter((via) => typeof via !== "string").map((via) => via.url ?? via.title),
    correcao: info.fixAvailable === true ? "disponível" : info.fixAvailable ? `${info.fixAvailable.name}@${info.fixAvailable.version}${info.fixAvailable.isSemVerMajor ? " (versão principal nova)" : ""}` : "sem correção",
  });
  if (!shippedPackages) {
    return check("G1", title, serious.length === 0 ? "PASS" : "FAIL", { observacao: "lista do pacote indisponível: todos os alertas contam", alertas: serious.map(describe) });
  }
  const shipped = serious.filter(([name]) => shippedPackages.includes(name));
  return check("G1", title, shipped.length === 0 ? "PASS" : "FAIL", {
    noPacoteDoLite: shipped.map(describe),
    foraDoPacote: serious.filter(([name]) => !shippedPackages.includes(name)).map(([name, info]) => `${name} (${info.severity})`),
  });
}

// G2 — known vulnerabilities in the Rust crates.
function gateCargoAudit() {
  const probe = run("cargo", ["audit", "--version"]);
  if (probe.status !== 0) {
    return check("G2", "Crates Rust sem vulnerabilidade conhecida", "NOT_RUN", "cargo-audit não está instalado (instalar só com aprovação do dono)");
  }
  const result = run("cargo", ["audit", "--json"], { cwd: path.join(root, "src-tauri") });
  try {
    const found = JSON.parse(result.stdout).vulnerabilities?.count ?? 0;
    return check("G2", "Crates Rust sem vulnerabilidade conhecida", found === 0 ? "PASS" : "FAIL", { vulnerabilities: found });
  } catch {
    return check("G2", "Crates Rust sem vulnerabilidade conhecida", "NOT_RUN", "cargo audit não respondeu");
  }
}

// G3 — licences of what ships: npm production packages, Lite crates, the voice model.
const REVIEW_LICENSE = /\b(A?GPL|SSPL|BUSL|CC-BY-NC|Commons-Clause)\b/i;
function gateLicenses(modelInPackage) {
  const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8"));
  const npm = new Map();
  for (const [key, info] of Object.entries(lock.packages ?? {})) {
    if (!key || info.dev || info.devOptional) continue;
    const license = String(info.license ?? "SEM LICENÇA DECLARADA");
    npm.set(license, (npm.get(license) ?? 0) + 1);
  }
  const crates = new Map();
  const metadata = run("cargo", ["metadata", "--format-version", "1", "--no-default-features", "--features", "lite", "--locked"], {
    cwd: path.join(root, "src-tauri"),
  });
  let cratesNote = null;
  try {
    const parsed = JSON.parse(metadata.stdout);
    const used = new Set(parsed.resolve.nodes.map((node) => node.id));
    for (const pkg of parsed.packages) {
      if (!used.has(pkg.id) || pkg.source === null) continue;
      const license = pkg.license ?? "SEM LICENÇA DECLARADA";
      crates.set(license, (crates.get(license) ?? 0) + 1);
    }
  } catch {
    cratesNote = "cargo metadata não respondeu";
  }
  const review = [...npm.keys(), ...crates.keys()].filter((license) => REVIEW_LICENSE.test(license) && !/LGPL/i.test(license) && !/\bOR\b/.test(license));
  const undeclared = (npm.get("SEM LICENÇA DECLARADA") ?? 0) + (crates.get("SEM LICENÇA DECLARADA") ?? 0);
  const detail = {
    npmProducao: Object.fromEntries([...npm].sort((a, b) => b[1] - a[1])),
    cratesLite: Object.fromEntries([...crates].sort((a, b) => b[1] - a[1])),
    revisar: review,
    semLicencaDeclarada: undeclared,
    modeloDeVoz: modelInPackage
      ? "Supertonic 3: pesos OpenRAIL-M, código MIT. A cópia da licença e os termos de uso com o Anexo A entram no C7."
      : "modelo não incluído neste pacote",
    observacao: cratesNote,
  };
  if (review.length > 0) return check("G3", "Licenças compatíveis com distribuição", "FAIL", detail);
  return check("G3", "Licenças compatíveis com distribuição", modelInPackage ? "PENDING" : "PASS", detail);
}

// G4 — real secrets in the tracked files.
function gateRepositorySecrets() {
  const files = run("git", ["ls-files", "-z"]).stdout.split("\0").filter(Boolean);
  const findings = {};
  for (const file of files) {
    const full = path.join(root, file);
    let text;
    try {
      if (statSync(full).size > 4 * 1024 * 1024) continue;
      text = readFileSync(full, "utf8");
    } catch {
      continue;
    }
    const kinds = Object.entries(SECRET_PATTERNS).filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
    if (hasServiceRoleJwt(text)) kinds.push("JWT de serviço do Supabase");
    for (const kind of kinds) (findings[kind] ??= []).push(file);
  }
  // Pattern definitions in the scanners themselves are not secrets.
  const SCANNERS = new Set(["scripts/lite/security-gate.mjs", "scripts/windows-qa/scan-artifacts.mjs", "scripts/lite/security-gate.test.mjs"]);
  for (const kind of Object.keys(findings)) {
    findings[kind] = findings[kind].filter((file) => !SCANNERS.has(file));
    if (findings[kind].length === 0) delete findings[kind];
  }
  const count = Object.values(findings).reduce((total, list) => total + list.length, 0);
  return check("G4", "Nenhum segredo real nos arquivos do repositório", count === 0 ? "PASS" : "FAIL", { arquivos: files.length, achados: findings });
}

// G5 — the owner's infrastructure in the packages.
async function gatePackages(targets) {
  const results = {};
  let failed = false;
  for (const [label, folder] of targets) {
    const { scanned, findings } = await scanPackage([folder]);
    results[label] = {
      arquivos: scanned,
      achados: findings.filter((finding) => finding.severity !== "aviso"),
      avisos: findings.filter((finding) => finding.severity === "aviso"),
    };
    if (results[label].achados.length > 0) failed = true;
  }
  if (Object.keys(results).length === 0) return check("G5", "Pacotes sem nada da infraestrutura do dono", "NOT_RUN", "nenhum pacote informado");
  return check("G5", "Pacotes sem nada da infraestrutura do dono", failed ? "FAIL" : "PASS", results);
}

// G6 — Android manifest: identity, permissions, no debugging, no deep link, no clear-text traffic.
function gateAndroidManifest(apk, aabDir) {
  const detail = {};
  const problems = [];
  if (apk) {
    const badging = run(path.join(BUILD_TOOLS, "aapt2.exe"), ["dump", "badging", apk]).stdout;
    const xml = run(path.join(BUILD_TOOLS, "aapt2.exe"), ["dump", "xmltree", "--file", "AndroidManifest.xml", apk]).stdout;
    const pkg = badging.match(/package: name='([^']+)'/)?.[1];
    const permissions = [...badging.matchAll(/uses-permission: name='([^']+)'/g)].map((match) => match[1]);
    detail.apk = {
      pacote: pkg,
      versao: badging.match(/versionName='([^']+)'/)?.[1],
      targetSdk: badging.match(/targetSdkVersion:'(\d+)'/)?.[1],
      permissoes: permissions,
      depuravel: /application-debuggable/.test(badging),
      deepLinkPiteco: /android:scheme[^\n]*"piteco"/.test(xml),
      trafegoSemCriptografia: /usesCleartextTraffic[^\n]*=\s*(?:\(type 0x12\)0xffffffff|true)/.test(xml),
    };
    if (pkg !== "org.apeeducation.piteco.lite") problems.push(`pacote ${pkg}`);
    for (const permission of permissions) if (!ALLOWED_ANDROID_PERMISSIONS.includes(permission)) problems.push(`permissão ${permission}`);
    if (detail.apk.depuravel) problems.push("APK depurável");
    if (detail.apk.deepLinkPiteco) problems.push("deep link piteco://");
    if (detail.apk.trafegoSemCriptografia) problems.push("tráfego sem criptografia liberado");
  }
  if (aabDir) {
    const manifest = path.join(aabDir, "base", "manifest", "AndroidManifest.xml");
    if (!existsSync(manifest)) {
      problems.push("AAB sem manifesto base");
    } else {
      const text = readFileSync(manifest, "latin1");
      detail.aab = {
        pacoteLite: text.includes("org.apeeducation.piteco.lite"),
        pedeInstalarPacotes: text.includes("REQUEST_INSTALL_PACKAGES"),
        depuravel: /debuggable/.test(text),
        // A link that a page or another app can open needs the BROWSABLE category; the Lite has none.
        deepLinkPiteco: text.includes("android.intent.category.BROWSABLE"),
      };
      if (!detail.aab.pacoteLite) problems.push("AAB sem o pacote do Lite");
      if (detail.aab.pedeInstalarPacotes) problems.push("AAB pede REQUEST_INSTALL_PACKAGES");
      if (detail.aab.depuravel) problems.push("AAB depurável");
      if (detail.aab.deepLinkPiteco) problems.push("AAB com deep link piteco://");
    }
    const pack = path.join(aabDir, "tts_supertonic", "manifest", "AndroidManifest.xml");
    detail.pacoteDeVoz = existsSync(pack)
      ? { presente: true, entregaNaInstalacao: readFileSync(pack, "latin1").includes("install-time") }
      : { presente: false };
    if (!detail.pacoteDeVoz.presente || !detail.pacoteDeVoz.entregaNaInstalacao) problems.push("pacote de voz install-time ausente");
  }
  if (!apk && !aabDir) return check("G6", "Manifesto Android conforme", "NOT_RUN", "nenhum pacote Android informado");
  detail.problemas = problems;
  return check("G6", "Manifesto Android conforme", problems.length === 0 ? "PASS" : "FAIL", detail);
}

// G7 — the Lite configuration contracts.
function gateConfiguration() {
  const result = run(process.platform === "win32" ? "npx.cmd" : "npx", ["vitest", "run", "src/editions"], { shell: process.platform === "win32" });
  const summary = (result.stdout + result.stderr).replace(/\x1b\[[0-9;]*m/g, "").match(/Tests\s+[^\n]+/)?.[0]?.trim();
  return check("G7", "Contratos da configuração do Lite", result.status === 0 ? "PASS" : "FAIL", summary ?? "vitest não respondeu");
}

// G8 — release binaries: no debug sections, signatures recorded.
function gateBinaries({ apk, aabDir, apkDir, windowsApp, windowsInstaller }) {
  const detail = {};
  const problems = [];
  for (const [label, dir] of [["apk", apkDir], ["aab", aabDir]]) {
    if (!dir) continue;
    const libraries = run(WINDOWS_TAR, ["-tf", label === "apk" ? apk : arg("--aab")]).stdout.split(/\r?\n/).filter((entry) => entry.endsWith(".so"));
    detail[label] = {};
    for (const library of libraries) {
      const bytes = readFileSync(path.join(dir, library));
      // Real ELF sections, not text: Rust's symbol readers carry ".debug_info" as a plain string.
      const sections = elfSectionNames(bytes);
      const debug = sections ? sections.filter((name) => name.startsWith(".debug")) : ["(não é ELF de 64 bits)"];
      detail[label][library] = { bytes: bytes.length, secoesDeDepuracao: debug };
      if (debug.length > 0) problems.push(`${label}: ${library} com seções de depuração`);
    }
  }
  if (apk) {
    const verify = run(path.join(BUILD_TOOLS, "apksigner.bat"), ["verify", "--print-certs", apk], { shell: true });
    detail.assinaturaApk = verify.status === 0 ? "assinado (certificado de teste local; a chave de upload é do dono)" : "não assinado";
  }
  if (windowsApp) {
    const bytes = readFileSync(windowsApp);
    const pdb = bytes.toString("latin1").match(/RSDS[\s\S]{20}([^\0]{1,260}\.pdb)/)?.[1] ?? null;
    detail.windowsApp = { bytes: bytes.length, caminhoPdb: pdb };
    if (pdb && /[\\/]/.test(pdb)) problems.push("o executável Windows grava o caminho completo do PDB");
  }
  if (windowsInstaller) {
    const signature = run("powershell.exe", ["-NoProfile", "-Command", `(Get-AuthenticodeSignature -LiteralPath '${windowsInstaller}').Status`]).stdout.trim();
    detail.assinaturaInstaladorWindows = signature || "desconhecida";
  }
  detail.problemas = problems;
  if (Object.keys(detail).length === 1) return check("G8", "Binários de release sem depuração", "NOT_RUN", "nenhum binário informado");
  return check("G8", "Binários de release sem depuração", problems.length === 0 ? "PASS" : "FAIL", detail);
}

/** Section names of a 64-bit little-endian ELF file, or null when it is not one. */
export function elfSectionNames(bytes) {
  if (bytes.length < 64 || bytes.readUInt32BE(0) !== 0x7f454c46 || bytes[4] !== 2 || bytes[5] !== 1) return null;
  const sectionTable = Number(bytes.readBigUInt64LE(0x28));
  const entrySize = bytes.readUInt16LE(0x3a);
  const count = bytes.readUInt16LE(0x3c);
  const namesIndex = bytes.readUInt16LE(0x3e);
  const offsetOf = (index) => sectionTable + index * entrySize;
  const namesBase = Number(bytes.readBigUInt64LE(offsetOf(namesIndex) + 0x18));
  const names = [];
  for (let index = 0; index < count; index += 1) {
    const start = namesBase + bytes.readUInt32LE(offsetOf(index));
    names.push(bytes.subarray(start, bytes.indexOf(0, start)).toString("latin1"));
  }
  return names;
}

function verdict(checks) {
  if (checks.some((item) => item.status === "FAIL")) return "BLOQUEADO";
  if (checks.every((item) => item.status === "PASS")) return "APROVADO";
  return "INCOMPLETO";
}

function markdown(report) {
  const lines = [
    `# Relatório de segurança — Piteco Lite ${report.version}`,
    "",
    `- **Veredito:** ${report.verdict}`,
    `- **Commit:** ${report.commit}${report.treeClean ? "" : " (com alterações não commitadas)"}`,
    `- **Gerado em:** ${report.generatedAt}`,
    "",
    "| Verificação | Resultado |",
    "| --- | --- |",
    ...report.checks.map((item) => `| ${item.id} — ${item.title} | ${item.status} |`),
    "",
    "## Artefatos",
    "",
    "| Arquivo | Bytes | SHA-256 |",
    "| --- | --- | --- |",
    ...report.artifacts.map((item) => `| ${item.name} | ${item.bytes} | \`${item.sha256}\` |`),
    "",
    "Pendências (G9 rede em execução, G10 isolamento com o Personal, G11 importador) ficam nos checkpoints C5–C9.",
    "Os detalhes de cada verificação estão no JSON ao lado.",
    "",
  ];
  return lines.join("\n");
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const out = path.resolve(arg("--out") ?? path.join(root, "lite-security-report"));
  mkdirSync(out, { recursive: true });
  const work = path.join(out, "_extraido");
  const windowsInstaller = arg("--windows-installer");
  const windowsApp = arg("--windows-app");
  const windowsResources = arg("--windows-resources");
  const aab = arg("--aab");
  const apk = arg("--apk");
  let frontend = arg("--frontend");
  let shippedPackages;
  // The Lite frontend is rebuilt and checked here (zero forbidden items, Lite pages only), and its list of npm
  // packages feeds G1.
  if (!process.argv.includes("--skip-frontend")) {
    const frontendOut = path.join(out, "_frontend");
    const web = run(process.execPath, [path.join(root, "scripts", "lite", "check-web.mjs"), frontendOut]);
    if (web.status !== 0) console.error("[lite] the frontend check failed; see G5");
    frontend = frontendOut;
    try {
      shippedPackages = JSON.parse(readFileSync(`${frontendOut}-report.json`, "utf8")).packages;
    } catch {
      shippedPackages = undefined;
    }
  }

  const aabDir = aab ? extract(aab, path.join(work, "aab")) : undefined;
  const apkDir = apk ? extract(apk, path.join(work, "apk")) : undefined;
  const targets = [
    ["frontend", frontend],
    ["instalador Windows (bytes do arquivo; o conteúdo comprimido não é aberto)", windowsInstaller],
    ["executável Windows", windowsApp],
    ["recursos Windows", windowsResources],
    ["AAB", aabDir],
    ["APK", apkDir],
  ].filter(([, target]) => target && existsSync(target));
  const modelInPackage = Boolean(aabDir || windowsResources);

  const checks = [
    gateNpmAudit(shippedPackages),
    gateCargoAudit(),
    gateLicenses(modelInPackage),
    gateRepositorySecrets(),
    await gatePackages(targets),
    gateAndroidManifest(apk, aabDir),
    gateConfiguration(),
    gateBinaries({ apk, aabDir, apkDir, windowsApp, windowsInstaller }),
  ];
  const artifacts = [windowsInstaller, windowsApp, aab, apk]
    .filter((file) => file && existsSync(file))
    .map((file) => ({ name: path.basename(file), bytes: statSync(file).size, sha256: sha256(file) }));
  const packageJson = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const report = {
    edition: "lite",
    version: packageJson.version,
    commit: run("git", ["rev-parse", "HEAD"]).stdout.trim(),
    treeClean: run("git", ["status", "--porcelain", "--untracked-files=no"]).stdout.trim() === "",
    generatedAt: new Date().toISOString(),
    verdict: verdict(checks),
    checks,
    artifacts,
  };
  rmSync(work, { recursive: true, force: true });
  rmSync(path.join(out, "_frontend"), { recursive: true, force: true });
  writeFileSync(path.join(out, "SECURITY-REPORT.json"), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(path.join(out, "SECURITY-REPORT.md"), markdown(report));
  console.log(`[lite] veredito: ${report.verdict}`);
  for (const item of checks) console.log(`  ${item.id} ${item.status.padEnd(8)} ${item.title}`);
  console.log(`[lite] relatório em ${out}`);
  process.exit(report.verdict === "BLOQUEADO" ? 1 : 0);
}
