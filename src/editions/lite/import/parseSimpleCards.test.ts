import { describe, expect, it } from "vitest";
import { countEntries, parseSideLine, parseSimpleCards, reparseEntry } from "./parseSimpleCards";

const pairs = (text: string, options = {}) =>
  parseSimpleCards(text, options).entries.map((e) => (e.error ? `ERRO:${e.error}` : `${e.left}|${e.right}`));

describe("canonical line", () => {
  it("splits on ' / ' and trims", () => {
    expect(pairs("  hello   /   olá  ")).toEqual(["hello|olá"]);
  });

  it("one line is one card, blank lines are ignored and not counted", () => {
    const r = parseSimpleCards("a / b\n\n   \nc / d\n");
    expect(r.entries).toHaveLength(2);
    expect(countEntries(r.entries)).toEqual({ valid: 2, invalid: 0 });
  });

  it("does not split slashes without surrounding spaces", () => {
    expect(pairs("and/or / e/ou")).toEqual(["and/or|e/ou"]);
    expect(pairs("he/she / ele/ela")).toEqual(["he/she|ele/ela"]);
    expect(pairs("https://example.com/a/b / site de exemplo")).toEqual(["https://example.com/a/b|site de exemplo"]);
  });

  it("a line with only unspaced slashes is invalid, never guessed", () => {
    const [e] = parseSimpleCards("and/or").entries;
    expect(e.error).toMatch(/barra com espaço/);
  });

  it("more than one ' / ' is ambiguous", () => {
    const [e] = parseSimpleCards("a / b / c").entries;
    expect(e.error).toBe("Mais de uma barra com espaços: deixe só uma.");
  });

  it("empty sides are invalid", () => {
    expect(parseSimpleCards("hello /  ").entries[0].error).toMatch(/Falta/);
    expect(parseSimpleCards(" / olá").entries[0].error).toMatch(/Falta/);
  });

  it("handles BOM, CRLF and accents", () => {
    const r = parseSimpleCards("﻿coração / heart\r\nação / action\r\n");
    expect(r.entries.map((e) => [e.left, e.right])).toEqual([["coração", "heart"], ["ação", "action"]]);
    expect(r.entries.map((e) => e.line)).toEqual([1, 2]);
  });

  it("keeps the line number across blank lines", () => {
    const r = parseSimpleCards("a / b\n\nbad\nc / d");
    expect(r.entries.map((e) => e.line)).toEqual([1, 3, 4]);
    expect(r.entries[1].error).not.toBeNull();
  });

  it("reparse of an edited line clears the error", () => {
    const [bad] = parseSimpleCards("only one side").entries;
    const fixed = reparseEntry(bad, "only one side / só um lado");
    expect(fixed.error).toBeNull();
    expect(fixed.right).toBe("só um lado");
    expect(fixed.id).toBe(bad.id);
  });
});

describe("legacy formats accepted when unambiguous", () => {
  it("tab, pipe, arrow and dashes", () => {
    expect(pairs("cat\tgato")).toEqual(["cat|gato"]);
    expect(pairs("cat | gato")).toEqual(["cat|gato"]);
    expect(pairs("cat => gato")).toEqual(["cat|gato"]);
    expect(pairs("cat — gato")).toEqual(["cat|gato"]);
    expect(pairs("cat – gato")).toEqual(["cat|gato"]);
  });

  it("a plain hyphen is text, not a separator", () => {
    expect(parseSimpleCards("self-care - cuidado").entries[0].error).not.toBeNull();
  });

  it("two pipes are ambiguous", () => {
    expect(parseSimpleCards("a | b | c").entries[0].error).toMatch(/Mais de um/);
  });

  it("strips numbering, bullets and bold that AIs add", () => {
    expect(pairs("1. cat / gato\n2) dog / cachorro\n- bird / pássaro\n**fish** / peixe")).toEqual([
      "cat|gato", "dog|cachorro", "bird|pássaro", "fish|peixe",
    ]);
  });

  it("ignores code fences and says so", () => {
    const r = parseSimpleCards("```\ncat / gato\n```");
    expect(r.entries).toHaveLength(1);
    expect(r.warnings.join(" ")).toMatch(/```/);
  });

  it("skips a header line and says so", () => {
    const r = parseSimpleCards("Inglês / Português\ncat / gato");
    expect(r.entries).toHaveLength(1);
    expect(r.hadHeader).toBe(true);
    expect(r.suggestedList).toEqual({ langA: "en", langB: "pt" });
  });
});

describe("CSV", () => {
  it("reads quoted fields with commas and doubled quotes", () => {
    const csv = 'front,back\n"Hello, world","Olá, mundo"\n"He said ""hi""","Ele disse ""oi"""\n';
    const r = parseSimpleCards(csv, { kind: "csv" });
    expect(r.entries.map((e) => [e.left, e.right])).toEqual([["Hello, world", "Olá, mundo"], ['He said "hi"', 'Ele disse "oi"']]);
    expect(r.hadHeader).toBe(true);
  });

  it("detects the semicolon delimiter", () => {
    const r = parseSimpleCards("frente;verso\nmaçã;apple\nlaranja;orange", { kind: "csv" });
    expect(r.entries.map((e) => [e.left, e.right])).toEqual([["maçã", "apple"], ["laranja", "orange"]]);
  });

  it("reads TSV", () => {
    const r = parseSimpleCards("term\ttranslation\ncat\tgato", { kind: "tsv" });
    expect(r.entries.map((e) => [e.left, e.right])).toEqual([["cat", "gato"]]);
  });

  it("header with verso before frente maps the columns by name", () => {
    const r = parseSimpleCards("verso,frente\ngato,cat", { kind: "csv" });
    expect(r.entries[0]).toMatchObject({ left: "cat", right: "gato" });
  });

  it("language names as header suggest the list languages", () => {
    const r = parseSimpleCards("Inglês,Português\ncat,gato", { kind: "csv" });
    expect(r.suggestedList).toEqual({ langA: "en", langB: "pt" });
    expect(r.entries).toHaveLength(1);
  });

  it("works with a BOM and CRLF", () => {
    const r = parseSimpleCards("﻿front,back\r\ncoração,heart\r\n", { fileName: "x.csv" });
    expect(r.entries.map((e) => [e.left, e.right])).toEqual([["coração", "heart"]]);
  });

  it("a quoted cell may hold a line break", () => {
    const r = parseSimpleCards('front,back\n"line one\nline two",texto\nnext,próximo', { kind: "csv" });
    expect(r.entries).toHaveLength(2);
    expect(r.entries[0].left).toBe("line one\nline two");
    expect(r.entries[1].line).toBe(4);
  });

  it("extra columns are ignored with a warning", () => {
    const r = parseSimpleCards("front,back,notes\ncat,gato,pet\n", { kind: "csv" });
    expect(r.entries[0]).toMatchObject({ left: "cat", right: "gato" });
    expect(r.warnings.join(" ")).toMatch(/notes/);
  });

  it("a row with an empty cell is invalid, not dropped", () => {
    const r = parseSimpleCards("front,back\ncat,\ndog,cachorro", { kind: "csv" });
    expect(r.entries.map((e) => !!e.error)).toEqual([true, false]);
  });

  it("an unclosed quote is reported", () => {
    const r = parseSimpleCards('front,back\n"cat,gato', { kind: "csv" });
    expect(r.entries.at(-1)?.error).toMatch(/aspas/);
  });

  it("a .csv written as 'front / back' lines keeps commas inside the text", () => {
    const r = parseSimpleCards("Hello, world / Olá, mundo\nbye / tchau", { fileName: "lista.csv" });
    expect(r.entries.map((e) => [e.left, e.right])).toEqual([["Hello, world", "Olá, mundo"], ["bye", "tchau"]]);
  });

  it("pasted CSV is detected by its header", () => {
    const r = parseSimpleCards("front,back\ncat,gato");
    expect(r.format).toBe("csv");
    expect(r.entries).toHaveLength(1);
  });

  it("pasted text with commas but no header stays plain lines", () => {
    const r = parseSimpleCards("Hello, world / Olá, mundo");
    expect(r.format).toBe("lines");
    expect(r.entries[0].left).toBe("Hello, world");
  });
});

describe("size", () => {
  it("reads 5,000 lines quickly and keeps every one", () => {
    const lines = Array.from({ length: 5000 }, (_, i) => `word ${i} / palavra ${i}`);
    lines[100] = "no separator here";
    lines[200] = "a / b / c";
    const started = performance.now();
    const r = parseSimpleCards(lines.join("\n"));
    const elapsed = performance.now() - started;
    expect(r.entries).toHaveLength(5000);
    expect(countEntries(r.entries)).toEqual({ valid: 4998, invalid: 2 });
    expect(elapsed).toBeLessThan(1000);
  });

  it("reads a 5,000-row CSV", () => {
    const rows = ["front,back", ...Array.from({ length: 5000 }, (_, i) => `"w${i}, x","p${i}"`)];
    const r = parseSimpleCards(rows.join("\r\n"), { kind: "csv" });
    expect(r.entries).toHaveLength(5000);
    expect(r.entries[4999].left).toBe("w4999, x");
  });
});

describe("parseSideLine", () => {
  it("rejects very long sides", () => {
    expect(parseSideLine(`${"x".repeat(5001)} / y`).error).toMatch(/muito longo/);
  });
});
