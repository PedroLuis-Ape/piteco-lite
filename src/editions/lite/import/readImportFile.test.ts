import { describe, expect, it } from "vitest";
import { decodeImportBytes } from "./readImportFile";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe("the text of a file", () => {
  it("UTF-8, with or without BOM", () => {
    expect(decodeImportBytes(utf8("maçã"))).toEqual({ text: "maçã", guessedEncoding: false });
    expect(decodeImportBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("maçã")])).text.replace("\ufeff", "")).toBe("maçã");
  });

  it("the Windows encoding of Excel keeps the accents and says it was a guess", () => {
    expect(decodeImportBytes(new Uint8Array([0x6d, 0x61, 0xe7, 0xe3]))).toEqual({ text: "maçã", guessedEncoding: true });
  });

  it("UTF-16, the \"Texto Unicode\" of Excel", () => {
    expect(decodeImportBytes(new Uint8Array([0xff, 0xfe, 0xe7, 0x00, 0xe3, 0x00])).text).toBe("çã");
  });

  it("a spreadsheet or a binary file is refused with what to do", () => {
    expect(() => decodeImportBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14]))).toThrow(/salve como CSV/);
    expect(() => decodeImportBytes(new Uint8Array([0x89, 0x50, 0x00, 0x01]))).toThrow(/não é de texto/);
  });
});
