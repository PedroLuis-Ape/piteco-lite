import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (file: string) => readFileSync(path.resolve(process.cwd(), file), "utf8");
const licences = read("src/editions/lite/legal/LICENCAS-DE-TERCEIROS.txt");
const listed = [...licences.matchAll(/^- (\S+)@(\S+) \(/gm)].map(([, name, version]) => ({ name, version }));

describe("licences shown by the Lite", () => {
  it("credits Supertone for the voice model and for the code that runs it", () => {
    expect(read("src/editions/lite/LiteAbout.tsx")).toContain("Copyright (c) 2026 Supertone Inc.");
    expect(read("src/editions/lite/legal/LICENSE-supertonic-3.txt")).toContain("Open RAIL-M License");
    expect(licences).toContain("Copyright (c) 2025 Supertone Inc.");
  });

  // When this fails: node scripts/lite/make-third-party-licences.mjs --frontend-report <report of the Lite build>
  it("lists the versions the project really uses", () => {
    const npm = JSON.parse(read("package-lock.json")).packages as Record<string, { version?: string }>;
    const cargo = new Set([...read("src-tauri/Cargo.lock").matchAll(/name = "([^"]+)"\r?\nversion = "([^"]+)"/g)].map(([, name, version]) => `${name}@${version}`));
    const outdated = listed.filter(({ name, version }) => npm[`node_modules/${name}`]?.version !== version && !cargo.has(`${name}@${version}`));
    expect(listed.length).toBeGreaterThan(300);
    expect(outdated).toEqual([]);
  });
});
