// Fails when a built Lite package carries anything of the owner's private infrastructure (gate G5).
//
//   node scripts/lite/scan-package.mjs <dir> [more dirs]
//
// Every file is read as bytes and searched in UTF-8 and UTF-16LE, so compiled binaries are covered too. Only the
// marker, its reason and the file are printed, never the surrounding text. E-mail addresses are reported by count
// and file only.
import { promises as fs } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { findEmails, findForbiddenMarkers, localPathMarkers } from "./forbidden-markers.mjs";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const CHUNK_BYTES = 64 * 1024 * 1024;
const OVERLAP_BYTES = 4096;
const TEXT = /\.(html?|m?js|cjs|css|json|txt|map|svg|webmanifest|xml|md|toml|ya?ml|conf|nsh|nsi|properties|kts|gradle|pro)$/i;

async function walk(directory) {
  if (!(await fs.stat(directory)).isDirectory()) return [directory];
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

/**
 * `localPaths` adds the build machine's home folder and this checkout to the markers. They are reported by label
 * only, so the account name never reaches a log or a report.
 */
export async function scanPackage(directories, { localPaths = true } = {}) {
  const extra = localPaths ? localPathMarkers(os.homedir(), repositoryRoot).map((entry) => ({ ...entry, label: "pasta local da máquina de build" })) : [];
  const findings = [];
  let scanned = 0;
  for (const directory of directories) {
    for (const file of await walk(directory)) {
      const bytes = await fs.readFile(file);
      scanned += 1;
      const relative = (path.relative(directory, file) || path.basename(file)).replaceAll("\\", "/");
      const seen = new Set();
      // Large files (installers, models) are read in even-sized blocks that overlap, so a name on a block boundary
      // is still found; a JavaScript string cannot hold a whole 600 MB installer.
      for (let start = 0; start < bytes.length; start += CHUNK_BYTES) {
        const chunk = bytes.subarray(start, Math.min(bytes.length, start + CHUNK_BYTES + OVERLAP_BYTES));
        const views = [chunk.toString("latin1")];
        // UTF-16 text inside a binary may start on an even or an odd byte: read both alignments. Each slice has an
        // even length: Node 24 ends the process without an error when it decodes an odd-length UTF-16 slice.
        if (!TEXT.test(file)) {
          const even = (offset) => chunk.subarray(offset, offset + ((chunk.length - offset) & ~1));
          views.push(even(0).toString("utf16le"), even(1).toString("utf16le"));
        }
        for (const view of views) {
          for (const hit of findForbiddenMarkers(view, extra)) {
            const marker = hit.label ?? hit.marker;
            if (seen.has(hit.why)) continue;
            seen.add(hit.why);
            findings.push({ file: relative, marker, why: hit.why, count: hit.count, ...(hit.severity === "aviso" ? { severity: "aviso" } : {}) });
          }
        }
      }
      // The licence notices of the components carry their authors' addresses, and must be kept as they are.
      if (TEXT.test(file) && !/^LICENCAS-DE-TERCEIROS\b/.test(path.basename(file))) {
        const emails = findEmails(bytes.toString("utf8"));
        if (emails.length > 0) findings.push({ file: relative, marker: "e-mail", why: "endereço de e-mail", count: emails.length });
      }
    }
  }
  return { scanned, findings };
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const directories = process.argv.slice(2);
  if (directories.length === 0) {
    console.error("usage: node scripts/lite/scan-package.mjs <dir> [more dirs]");
    process.exit(2);
  }
  const { scanned, findings } = await scanPackage(directories);
  console.log(JSON.stringify({ scannedFiles: scanned, findings }, null, 2));
  // Warnings are reported but do not fail the scan.
  process.exit(findings.some((finding) => finding.severity !== "aviso") ? 1 : 0);
}
