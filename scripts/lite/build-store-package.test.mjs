import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ASSETS, buildManifest, checkIdentity, storeVersion } from "./build-store-package.mjs";

const identity = { name: "12345Example.PitecoLite", publisher: "CN=00000000-0000-0000-0000-000000000000", publisherDisplayName: "Editora & Cia" };

describe("Microsoft Store package", () => {
  it("writes the identity of Partner Center, escaped", () => {
    const xml = buildManifest({ identity, version: "1.1.0", description: "Flashcards <offline>" });
    expect(xml).toContain('Name="12345Example.PitecoLite" Publisher="CN=00000000-0000-0000-0000-000000000000" Version="1.1.0.0"');
    expect(xml).toContain("<PublisherDisplayName>Editora &amp; Cia</PublisherDisplayName>");
    expect(xml).toContain("Flashcards &lt;offline&gt;");
  });

  it("asks only for what a desktop program needs", () => {
    const xml = buildManifest({ identity, version: "1.1.0", description: "x" });
    expect(xml.match(/<(?:\w+:)?Capability /g)).toHaveLength(1);
    expect(xml).toContain('<rescap:Capability Name="runFullTrust" />');
  });

  it("refuses an identity or a version the Store would refuse", () => {
    expect(() => checkIdentity({ ...identity, publisher: "Pessoa" })).toThrow("CN=");
    expect(() => checkIdentity({ ...identity, name: "" })).toThrow("name");
    expect(() => storeVersion("1.1")).toThrow();
    expect(() => storeVersion("0.9.0")).toThrow();
    expect(storeVersion("1.1.0")).toBe("1.1.0.0");
  });

  it("every image of the package exists", () => {
    for (const file of Object.values(ASSETS)) expect(existsSync(file), file).toBe(true);
  });
});
