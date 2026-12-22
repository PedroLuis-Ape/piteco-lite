import { describe, expect, it } from "vitest";
import { formatGlossaryPairs, glossaryPairProblem, parseGlossaryCell } from "./glossarySyntax";

const read = (cell: string) => parseGlossaryCell(cell, "left").map((p) => p.error ?? `${p.text}→${p.translation}`);

describe("glossary cell", () => {
  it("reads several pairs and trims them", () => {
    expect(read("good = bom | morning = manhã")).toEqual(["good→bom", "morning→manhã"]);
    expect(read("give up=desistir")).toEqual(["give up→desistir"]);
  });

  it("only the first free = divides; the others belong to the translation", () => {
    expect(read("E = mc² = energia")).toEqual(["E→mc² = energia"]);
  });

  it("\\| \\= and \\\\ are the characters themselves", () => {
    expect(read(String.raw`a\=b = igual | c\|d = barra | e\\f = invertida`)).toEqual(["a=b→igual", "c|d→barra", String.raw`e\f→invertida`]);
  });

  it("a backslash before another character stays in the text", () => {
    expect(read(String.raw`C:\temp = pasta`)).toEqual([String.raw`C:\temp→pasta`]);
    expect(read("fim = barra\\")).toEqual(["fim→barra\\"]);
  });

  it("an empty piece is not a pair", () => {
    expect(read("good = bom |")).toEqual(["good→bom"]);
    expect(read(" | ")).toEqual([]);
  });

  it("a broken pair comes back with its reason, next to the good ones", () => {
    expect(read("good bom | morning = manhã | = manhã | night =")).toEqual([
      "Falta o sinal de igual. Escreva assim: palavra = tradução.",
      "morning→manhã",
      "Falta a palavra antes do sinal de igual.",
      "Falta a tradução depois do sinal de igual.",
    ]);
  });

  it("writing and reading again gives the same pairs", () => {
    const pairs = [{ text: "a|b", translation: "c=d" }, { text: String.raw`x\y`, translation: "z" }];
    expect(parseGlossaryCell(formatGlossaryPairs(pairs), "left")).toMatchObject(pairs);
  });
});

describe("a pair that would never show", () => {
  const [pair] = parseGlossaryCell("good = bom", "left");
  const [back] = parseGlossaryCell("dia = day", "right");

  it("is reported when the word is not in its side of the card", () => {
    expect(glossaryPairProblem(pair, { left: "Good morning", right: "Bom dia" })).toBeNull();
    expect(glossaryPairProblem(pair, { left: "Goodbye", right: "good" })).toBe('"good" não aparece na frente deste card.');
    expect(glossaryPairProblem(back, { left: "Good morning", right: "Bom dia" })).toBeNull();
    expect(glossaryPairProblem(back, { left: "dia", right: "Boa noite" })).toBe('"dia" não aparece no verso deste card.');
  });
});
