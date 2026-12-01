import { describe, expect, it } from "vitest";
import { androidVersionCode, buildLatestJson } from "./make-release-manifest.mjs";

describe("Lite release manifest", () => {
  it("points the Windows update at the Lite channel only", () => {
    const latest = buildLatestJson({
      version: "1.0.1",
      notes: "x",
      pubDate: "2026-12-01T00:00:00.000Z",
      installerName: "Piteco Lite_1.0.1_x64-setup.exe",
      signature: "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXk=",
    });
    const url = latest.platforms["windows-x86_64"].url;
    expect(url.startsWith("https://github.com/PedroLuis-Ape/piteco-lite/releases/download/v1.0.1/")).toBe(true);
    expect(url).not.toContain("piteco-releases");
    expect(url).toContain("Piteco%20Lite_1.0.1_x64-setup.exe");
  });

  it("refuses an unsigned installer and a malformed version", () => {
    expect(() => buildLatestJson({ version: "1.0.1", notes: "", pubDate: "", installerName: "a.exe", signature: "" })).toThrow();
    expect(() => buildLatestJson({ version: "0.1.4-rc.85", notes: "", pubDate: "", installerName: "a.exe", signature: "x".repeat(60) })).toThrow();
  });

  it("derives the Android versionCode the way Tauri does, always growing", () => {
    expect(androidVersionCode("1.0.0")).toBe(1_000_000);
    expect(androidVersionCode("1.0.1")).toBeGreaterThan(androidVersionCode("1.0.0"));
    expect(androidVersionCode("1.1.0")).toBeGreaterThan(androidVersionCode("1.0.99"));
  });
});
