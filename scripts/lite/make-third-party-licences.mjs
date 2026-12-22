// The licence texts and copyright notices of every component inside the Piteco Lite, in one file shown by the app
// (Ajustes › Privacidade e licenças). MIT, BSD, ISC and Apache-2.0 ask for them in every copy that is given away.
//
//   node scripts/lite/make-third-party-licences.mjs --frontend-report <dist-report.json>
//
// Same component list as the SBOM (sbom-audit.mjs): the crates of the Lite edition and the npm packages of its bundle.
// Run it again when a dependency changes; LiteAbout.test.ts fails while the file is out of date.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { cargoTreePackages, npmComponents } from "./sbom-audit.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const LICENCES_FILE = path.join(root, "src", "editions", "lite", "legal", "LICENCAS-DE-TERCEIROS.txt");
const TARGETS = ["x86_64-pc-windows-msvc", "aarch64-linux-android"];
const LICENCE_NAME = /^(licen[cs]e|copying|copyright|notice|unlicense)([-._].*)?$/i;

const clean = (text) => text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();

function textsIn(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && LICENCE_NAME.test(entry.name))
    .map((entry) => clean(readFileSync(path.join(folder, entry.name), "utf8")))
    .filter(Boolean);
}

/** Components with the same text share one copy of it. */
export function renderLicences(components) {
  const byText = new Map();
  for (const component of components) {
    for (const text of new Set(component.texts)) byText.set(text, [...(byText.get(text) ?? []), component.id]);
  }
  const line = "=".repeat(78);
  const parts = [
    "PITECO LITE - LICENÇAS DE TERCEIROS / THIRD-PARTY LICENCES",
    "",
    "O Piteco Lite usa os componentes abaixo. Cada um continua sob a própria licença, com os avisos de quem o fez.",
    "Piteco Lite includes the components below. Each one stays under its own licence, with its authors' notices.",
    "",
    `Componentes / Components (${components.length})`,
    ...components.map((component) => `- ${component.id} (${component.license ?? "ver texto / see text"})`),
  ];
  for (const [text, ids] of byText) parts.push("", line, ids.join("\n"), line, "", text);
  return `${parts.join("\n")}\n`;
}

function crates() {
  const shipped = new Set(TARGETS.flatMap((target) => [...cargoTreePackages(target)]));
  const metadata = JSON.parse(
    execFileSync("cargo", ["metadata", "--manifest-path", "src-tauri/Cargo.toml", "--format-version", "1", "--no-default-features", "--features", "lite"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
    }),
  );
  return metadata.packages
    .filter((pkg) => pkg.source && shipped.has(`${pkg.name}@${pkg.version}`))
    .map((pkg) => ({
      id: `${pkg.name}@${pkg.version}`,
      license: pkg.license ?? pkg.license_file,
      texts: textsIn(path.dirname(pkg.manifest_path)),
    }));
}

function packages(frontendReport) {
  return npmComponents(frontendReport).map(({ name, version, license }) => ({
    id: `${name}@${version}`,
    license,
    texts: textsIn(path.join(root, "node_modules", name)),
  }));
}

/** Packages published without their licence file: the text of the project they come from, kept in licence-texts/. */
const UPSTREAM = [
  [/^@radix-ui\//, "radix-ui.txt"],
  [/^next-themes@/, "next-themes.txt"],
  [/^onnxruntime-web@/, "onnxruntime.txt"],
  [/^react-remove-scroll-bar@/, "react-remove-scroll-bar.txt"],
  [/^alloc-stdlib@/, "rust-alloc-no-stdlib.txt"],
  [/^crc-catalog@/, "crc-catalog.txt"],
  [/^jni-sys-macros@/, "jni-sys.txt"],
  [/^ndk(-context|-sys)?@/, "rust-ndk.txt"],
  [/^selectors@/, "mpl-2.0.txt"],
  [/^webview2-com(-macros|-sys)?@/, "webview2-rs.txt"],
];

const stored = (file) => clean(readFileSync(path.join(root, "scripts", "lite", "licence-texts", file), "utf8"));

function withUpstream(component) {
  if (component.texts.length > 0) return component;
  const match = UPSTREAM.find(([name]) => name.test(component.id));
  return match ? { ...component, texts: [stored(match[1])] } : component;
}

/** What is inside the app without being a package of its own. */
function others() {
  const font = (folder) => clean(readFileSync(path.join(root, "src", "assets", "fonts", folder, "OFL.txt"), "utf8"));
  return [
    { id: "Supertonic (código do sintetizador / synthesizer code, adapted)", license: "MIT", texts: [stored("supertonic-code.txt")] },
    { id: "Baloo 2 (fonte / font)", license: "OFL-1.1", texts: [font("baloo-2")] },
    { id: "Nunito (fonte / font)", license: "OFL-1.1", texts: [font("nunito")] },
    { id: "shadcn/ui (componentes adaptados / adapted components)", license: "MIT", texts: [stored("shadcn-ui.txt")] },
    { id: "Tailwind CSS", license: "MIT", texts: textsIn(path.join(root, "node_modules", "tailwindcss")) },
    { id: "Microsoft WebView2 Loader (Windows)", license: "BSD-3-Clause", texts: [stored("webview2-loader.txt")] },
    { id: "AndroidX, Material Components, Kotlin (Android)", license: "Apache-2.0", texts: [stored("apache-2.0.txt")] },
    { id: "ONNX Runtime: componentes incluídos / included components", license: "ver texto / see text", texts: [stored("onnxruntime-third-party.txt")] },
  ];
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const report = process.argv[process.argv.indexOf("--frontend-report") + 1];
  if (!process.argv.includes("--frontend-report") || !report) throw new Error("falta --frontend-report <dist-report.json>");
  const byId = (a, b) => (a.id.toLowerCase() < b.id.toLowerCase() ? -1 : 1);
  const all = [...others(), ...packages(path.resolve(report)).sort(byId), ...crates().sort(byId)].map(withUpstream);
  const missing = all.filter((component) => component.texts.length === 0).map((component) => component.id);
  if (missing.length > 0) throw new Error(`sem texto de licença (acrescente em UPSTREAM): ${missing.join(", ")}`);
  writeFileSync(LICENCES_FILE, renderLicences(all));
  console.log(`[licences] ${all.length} componentes -> ${path.relative(root, LICENCES_FILE)}`);
}
