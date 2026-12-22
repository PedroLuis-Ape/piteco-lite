/**
 * The public documentation (oss-docs/) must never teach something the importer does not do. Every fenced block marked
 * ```text import-valid or ```text import-invalid is read by the real parser:
 *  - import-valid: no invalid line; if an `<!-- expect ... -->` comment sits right above, each line "front | back" is
 *    compared with what the parser stored.
 *  - import-invalid: every line is refused; if an `<!-- errors ... -->` comment sits right above, each line holds the
 *    exact message the parser gives for the matching line.
 * The English file and its Portuguese twin must carry the same number of checked blocks.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseSimpleCards } from "../import/parseSimpleCards";

const DOCS_ROOT = path.resolve(process.cwd(), ".");
const OPEN = /^```text import-(valid|invalid)(?: kind=(csv|tsv|txt))?\s*$/;

interface Block {
  file: string;
  startLine: number;
  type: "valid" | "invalid";
  kind?: "csv" | "tsv" | "txt";
  body: string;
  expect: string[] | null;
  errors: string[] | null;
}

function markdownFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...markdownFiles(full));
    else if (name.endsWith(".md")) out.push(full);
  }
  return out;
}

/** Reads `<!-- label` ... `-->` ending right above `endLine` (0-based index of the fence line). */
function commentAbove(lines: string[], fenceIndex: number, label: "expect" | "errors"): string[] | null {
  let end = fenceIndex - 1;
  if (end < 0 || lines[end].trim() !== "-->") return null;
  let start = end - 1;
  while (start >= 0 && !lines[start].startsWith("<!--")) start--;
  if (start < 0 || lines[start].trim() !== `<!-- ${label}`) return null;
  return lines.slice(start + 1, end).map((l) => l.replace(/\r$/, ""));
}

function extractBlocks(file: string): Block[] {
  const lines = readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const match = OPEN.exec(lines[i]);
    if (!match) continue;
    const body: string[] = [];
    let j = i + 1;
    while (j < lines.length && !lines[j].startsWith("```")) body.push(lines[j++]);
    expect(j, `unclosed block at ${file}:${i + 1}`).toBeLessThan(lines.length);
    blocks.push({
      file,
      startLine: i + 1,
      type: match[1] as "valid" | "invalid",
      kind: match[2] as Block["kind"],
      body: body.join("\n"),
      expect: commentAbove(lines, i, "expect"),
      errors: commentAbove(lines, i, "errors"),
    });
    i = j;
  }
  return blocks;
}

const files = markdownFiles(DOCS_ROOT);
const allBlocks = files.flatMap(extractBlocks);
const rel = (file: string) => path.relative(DOCS_ROOT, file).replace(/\\/g, "/");

describe("documentation examples are checked by the real importer", () => {
  it("finds the documentation and its examples", () => {
    expect(files.length).toBeGreaterThan(10);
    expect(allBlocks.filter((b) => b.type === "valid").length).toBeGreaterThan(5);
    expect(allBlocks.filter((b) => b.type === "invalid").length).toBeGreaterThan(3);
  });

  for (const block of allBlocks) {
    it(`${rel(block.file)}:${block.startLine} (${block.type})`, () => {
      const result = parseSimpleCards(block.body, block.kind ? { kind: block.kind } : {});
      if (block.type === "valid") {
        const bad = result.entries.filter((e) => e.error);
        expect(bad.map((e) => `${e.line}: ${e.raw} -> ${e.error}`)).toEqual([]);
        expect(result.entries.length).toBeGreaterThan(0);
        if (block.expect) {
          const expected = block.expect.map((l) => l.split(" | ") as [string, string]);
          expect(result.entries.map((e) => [e.left, e.right])).toEqual(expected);
        }
      } else {
        expect(result.entries.length).toBeGreaterThan(0);
        const good = result.entries.filter((e) => !e.error);
        expect(good.map((e) => `${e.line}: ${e.raw}`)).toEqual([]);
        if (block.errors) expect(result.entries.map((e) => e.error)).toEqual(block.errors);
      }
    });
  }

  it("keeps the single file for AI assistants up to date", () => {
    const run = spawnSync(process.execPath, ["scripts/lite/make-llms-full.mjs", "--check"], { encoding: "utf8" });
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
  });

  it("keeps the English and Portuguese documents in step", () => {
    const count = (file: string, type: "valid" | "invalid") => allBlocks.filter((b) => b.file === file && b.type === type).length;
    const pairs: Array<[string, string]> = [];
    for (const file of files) {
      const r = rel(file);
      if (r === "README.pt-BR.md") pairs.push([path.join(DOCS_ROOT, "README.md"), file]);
      if (r.startsWith("docs/pt-BR/")) pairs.push([path.join(DOCS_ROOT, "docs", path.basename(file)), file]);
    }
    expect(pairs.length).toBeGreaterThan(8);
    for (const [en, pt] of pairs) {
      expect(count(pt, "valid"), `valid blocks of ${rel(pt)}`).toBe(count(en, "valid"));
      expect(count(pt, "invalid"), `invalid blocks of ${rel(pt)}`).toBe(count(en, "invalid"));
    }
  });
});
