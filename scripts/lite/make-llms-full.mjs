#!/usr/bin/env node
/**
 * Regenerates oss-docs/llms-full.txt: the English documentation in one file, for AI assistants.
 * The list of files and their order come from the "Contents:" line of the file itself.
 *
 *   node scripts/lite/make-llms-full.mjs           rewrites the file
 *   node scripts/lite/make-llms-full.mjs --check   only says whether it is up to date
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// In the public repository the documents are at the root.
const root = [path.join(here, "../../oss-docs"), path.join(here, "../..")].find((dir) => fs.existsSync(path.join(dir, "llms-full.txt")));
if (!root) throw new Error("llms-full.txt not found");

const target = path.join(root, "llms-full.txt");
const current = fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n");
const contents = /^Contents: (.+)$/m.exec(current);
if (!contents) throw new Error('llms-full.txt has no "Contents:" line');
const sources = contents[1].replace(/\.$/, "").split(", ");
const intro = current.slice(0, contents.index + contents[0].length);

/** The checked blocks are comments, which an assistant may skip; here they become visible lists. */
function visible(text) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/^(\[Português[^\]]*\]\([^)]*\) \| English|English \| \[Português[^\]]*\]\([^)]*\))\n/m, "")
    .replace(/^<!-- expect\n([\s\S]*?)\n-->$/gm, (_, rows) => `Stored as front | back:\n${rows.split("\n").map((row) => `- ${row}`).join("\n")}\n`)
    .replace(/^<!-- errors\n([\s\S]*?)\n-->$/gm, (_, rows) => `The app answers, line by line:\n${rows.split("\n").map((row, i) => `${i + 1}. ${row}`).join("\n")}\n`)
    .trimEnd();
}

const next = `${[`${intro}\n`, ...sources.map((file) => `Source file: ${file}\n\n${visible(fs.readFileSync(path.join(root, file), "utf8"))}`)].join("\n\n\n---\n\n")}\n`;

if (process.argv.includes("--check")) {
  if (next !== current) {
    console.error("llms-full.txt is out of date: run node scripts/lite/make-llms-full.mjs");
    process.exit(1);
  }
  console.log("llms-full.txt is up to date.");
} else {
  fs.writeFileSync(target, next);
  console.log(`llms-full.txt written from ${sources.length} files.`);
}
