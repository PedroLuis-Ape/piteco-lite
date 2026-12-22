// Builds the Lite frontend and fails when it carries anything private (checkpoint C3, gate G5 on the frontend).
//
//   node scripts/lite/check-web.mjs [outDir]
//
// 1. vite build with PITECO_EDITION=lite (desktop mode) into outDir (default: dist-lite-check, ignored by Git);
// 2. scan-package over the output: zero forbidden markers, zero real e-mail addresses;
// 3. every page module in the bundle must belong to the Lite (LITE_PAGE_MODULES).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { scanPackage } from "./scan-package.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const outDir = path.resolve(root, process.argv[2] ?? "dist-lite-check");
// Next to the output, never in the system temp folder.
const report = `${outDir}-report.json`;

/** Page modules the Lite may contain: its screens and what they import from src/pages. */
export const LITE_PAGE_MODULES = Object.freeze([
  "src/pages/Collection.tsx",
  "src/pages/Doubts.tsx",
  "src/pages/Folder.tsx",
  "src/pages/FolderWithExport.tsx",
  "src/pages/FolderWorkspace.tsx",
  "src/pages/Folders.tsx",
  "src/pages/GamesHub.tsx",
  "src/pages/GlobalImport.tsx",
  "src/pages/Glossary.tsx",
  "src/pages/Guide.tsx",
  "src/pages/Index.tsx",
  "src/pages/KeyboardShortcuts.tsx",
  "src/pages/ListDetail.tsx",
  "src/pages/LocalBackup.tsx",
  "src/pages/MixedStudy.tsx",
  "src/pages/PerformanceSettings.tsx",
  "src/pages/ProfileSettings.tsx",
  "src/pages/SoundSettings.tsx",
  "src/pages/Study.tsx",
  "src/pages/SuperGlobalImport.tsx",
  "src/pages/TermCheck.tsx",
  "src/pages/Trash.tsx",
  "src/pages/VoiceSettings.tsx",
  "src/pages/WordLookup.tsx",
  "src/pages/folderNavigation.ts",
]);

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const build = spawnSync("npx", ["vite", "build", "--outDir", outDir, "--emptyOutDir"], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      PITECO_EDITION: "lite",
      TAURI_ENV_PLATFORM: process.env.TAURI_ENV_PLATFORM || "windows",
      PITECO_LITE_MARKER_REPORT: report,
    },
  });
  if (build.status !== 0) {
    console.error(`[lite] vite build exited with ${build.status ?? build.error?.message}`);
    process.exit(build.status ?? 1);
  }

  const { scanned, findings } = await scanPackage([outDir]);
  // The report stays next to the output: the security gate reads the packages that ship (G1).
  const { pages } = JSON.parse(readFileSync(report, "utf8"));
  const extraPages = pages.filter((page) => !LITE_PAGE_MODULES.includes(page));
  console.log(JSON.stringify({ outDir: path.relative(root, outDir), scannedFiles: scanned, findings, extraPages }, null, 2));
  if (findings.length > 0 || extraPages.length > 0) {
    console.error("[lite] the Lite frontend carries something it must not; nothing was published");
    process.exit(1);
  }
  console.log("[lite] frontend clean");
}
