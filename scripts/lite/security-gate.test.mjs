import { describe, expect, it } from "vitest";
import { ALLOWED_ANDROID_PERMISSIONS, SECRET_PATTERNS, elfSectionNames, hasServiceRoleJwt } from "./security-gate.mjs";
import { localPathMarkers } from "./forbidden-markers.mjs";

// Fake values built at run time, so this file never holds anything that looks like a real secret.
const fakeJwt = (payload) =>
  [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify(payload)).toString("base64url"),
    "x".repeat(43),
  ].join(".");

describe("Lite security gate", () => {
  it("tells a server secret JWT from a public anon key", () => {
    expect(hasServiceRoleJwt(`key = "${fakeJwt({ iss: "supabase", role: "service_role" })}"`)).toBe(true);
    expect(hasServiceRoleJwt(`key = "${fakeJwt({ iss: "supabase", role: "anon" })}"`)).toBe(false);
  });

  it("recognises private keys and personal tokens", () => {
    const sample = {
      "chave privada": ["-----BEGIN", "RSA PRIVATE KEY-----"].join(" "),
      "token pessoal do Supabase": `sbp_${"a".repeat(40)}`,
      "token do GitHub": `ghp_${"b".repeat(36)}`,
    };
    for (const [kind, value] of Object.entries(sample)) expect(SECRET_PATTERNS[kind].test(value), kind).toBe(true);
    expect(Object.values(SECRET_PATTERNS).some((pattern) => pattern.test("sb_publishable_example"))).toBe(false);
  });

  it("allows the WebView's INTERNET permission and never the self-install one", () => {
    expect(ALLOWED_ANDROID_PERMISSIONS).toContain("android.permission.INTERNET");
    expect(ALLOWED_ANDROID_PERMISSIONS).not.toContain("android.permission.REQUEST_INSTALL_PACKAGES");
  });

  it("reads real ELF section names, not text that looks like one", () => {
    const elf = (sectionNames) => {
      const names = Buffer.from(["", ...sectionNames, ""].join(String.fromCharCode(0)), "latin1");
      const headers = 64;
      const table = headers + names.length;
      const buffer = Buffer.alloc(table + 64 * (sectionNames.length + 1));
      buffer.writeUInt32BE(0x7f454c46, 0);
      buffer[4] = 2;
      buffer[5] = 1;
      buffer.writeBigUInt64LE(BigInt(table), 0x28);
      buffer.writeUInt16LE(64, 0x3a);
      buffer.writeUInt16LE(sectionNames.length + 1, 0x3c);
      buffer.writeUInt16LE(sectionNames.length, 0x3e);
      names.copy(buffer, headers);
      let offset = 1;
      sectionNames.forEach((name, index) => {
        buffer.writeUInt32LE(offset, table + 64 * index);
        offset += name.length + 1;
      });
      buffer.writeUInt32LE(offset - sectionNames.at(-1).length - 1, table + 64 * sectionNames.length);
      buffer.writeBigUInt64LE(BigInt(headers), table + 64 * sectionNames.length + 0x18);
      return buffer;
    };
    expect(elfSectionNames(elf([".text", ".rodata", ".shstrtab"]))).toEqual([".text", ".rodata", ".shstrtab", ".shstrtab"]);
    expect(elfSectionNames(Buffer.from("not an elf file, only .debug_info as text"))).toBeNull();
  });

  it("blocks the home folder and only warns about the checkout path", () => {
    const markers = localPathMarkers(["C:", "Users", "someone"].join("\\"), ["D:", "work", "repo"].join("\\"));
    expect(markers.filter((entry) => entry.marker.startsWith("c:")).every((entry) => entry.severity === "bloqueia")).toBe(true);
    expect(markers.filter((entry) => entry.marker.startsWith("d:")).every((entry) => entry.severity === "aviso")).toBe(true);
  });
});
