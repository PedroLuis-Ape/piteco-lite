import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scanPackage } from "./scan-package.mjs";

// The scratch folder lives next to the repository, never in the system temp folder.
const made = [];
function folder() {
  const dir = mkdtempSync(path.join(process.cwd(), ".scan-package-test-"));
  made.push(dir);
  return dir;
}
afterEach(() => {
  while (made.length > 0) rmSync(made.pop(), { recursive: true, force: true });
});

describe("Lite package scan", () => {
  it("passes a clean package", async () => {
    const dir = folder();
    writeFileSync(path.join(dir, "index.js"), "console.log('ok'); const local = 'local@piteco.local';");
    expect((await scanPackage([dir])).findings).toEqual([]);
  });

  it("finds a private project name in text, in any case", async () => {
    const dir = folder();
    writeFileSync(path.join(dir, "app.js"), "fetch('https://exampleprojectref000.supabase.co')");
    const markers = (await scanPackage([dir])).findings.map((finding) => finding.marker);
    expect(markers).toEqual(expect.arrayContaining(["supabase.co"]));
  });

  it("finds a marker written as UTF-16 inside a binary", async () => {
    const dir = folder();
    writeFileSync(path.join(dir, "app.exe"), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from("D:\\Piteco-Data", "utf16le")]));
    expect((await scanPackage([dir])).findings.map((finding) => finding.marker)).toContain("piteco-data");
  });

  it("reports a real e-mail address without printing it", async () => {
    const dir = folder();
    writeFileSync(path.join(dir, "page.html"), "<p>someone@example.org</p>");
    const findings = (await scanPackage([dir])).findings;
    expect(findings).toEqual([{ file: "page.html", marker: "e-mail", why: "endereço de e-mail", count: 1 }]);
  });
});
