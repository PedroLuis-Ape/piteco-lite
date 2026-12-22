// Files the Personal app exports must import safely into the Lite: front/back and list languages are kept,
// what the Lite has no place for is listed in a warning and dropped, and nothing is rewritten at the source.
import { describe, expect, it } from "vitest";
import { SPECIAL_CSV_HEADER_LINE, serializeSpecialCsvRecord, type SpecialCsvRecord } from "@/features/special-import/lib/csvContract";
import { parseSimpleCards } from "./parseSimpleCards";

describe("Personal plain-text export", () => {
  const exported = [
    "=== PASTA: Viagens ===",
    "",
    "--- LISTA: Aeroporto ---",
    "check-in / fazer o check-in",
    "[CAMADAS: bank]",
    "bank / banco",
    "bank / margem",
    "",
    "--- LISTA: Hotel ---",
    "(lista vazia)",
    "key card / cartão-chave",
  ].join("\n");

  it("keeps every card in its folder and list, drops the markers and warns about what changed", () => {
    const r = parseSimpleCards(exported);
    expect(r.format).toBe("personal-text");
    expect(r.entries.map((e) => `${e.left}|${e.right}`)).toEqual([
      "check-in|fazer o check-in", "bank|banco", "bank|margem", "key card|cartão-chave",
    ]);
    expect(r.entries.every((e) => !e.error)).toBe(true);
    expect(r.structured).toBe(true);
    expect(r.entries.map((e) => `${e.folder} › ${e.list}`)).toEqual([
      "Viagens › Aeroporto", "Viagens › Aeroporto", "Viagens › Aeroporto", "Viagens › Hotel",
    ]);
    expect(r.warnings.join(" ")).toMatch(/camadas/);
    expect(r.suggestedList?.title).toBe("Aeroporto");
  });

  it("reads the legacy === CARDS === form", () => {
    const r = parseSimpleCards("=== CARDS ===\ncat / gato\ndog / cachorro");
    expect(r.entries).toHaveLength(2);
  });
});

describe("Personal JSON export (app-piteco-super-import)", () => {
  const pkg = {
    schema: "app-piteco-super-import",
    version: "2.0",
    package: {
      name: "Viagens",
      folders: [{
        name: "Viagens",
        lists: [{
          name: "Aeroporto",
          front_language: "en",
          back_language: "pt-BR",
          primary_side: "a",
          study_type: "language",
          glossary: [{ term: "gate", translation: "portão", side: "A" }],
          cards: [
            { type: "normal", front: "boarding pass", back: "cartão de embarque", hint: "dica", word_hints: [{ side: "A", text: "boarding" }], image_a: "https://x/y.png" },
            { type: "normal", front: "luggage", back: "bagagem" },
            { type: "layered", group_title: "bank", layers: [{ front: "bank", back: "banco", detailed_explanation: "texto" }, { front: "bank", back: "margem" }] },
          ],
        }],
      }],
    },
  };

  it("imports front/back and the list languages, and lists the unsupported fields", () => {
    const original = JSON.stringify(pkg);
    const r = parseSimpleCards(original);
    expect(r.format).toBe("personal-json");
    expect(r.entries.map((e) => `${e.left}|${e.right}`)).toEqual([
      "boarding pass|cartão de embarque", "luggage|bagagem", "bank|banco", "bank|margem",
    ]);
    expect(r.suggestedList).toEqual({ title: "Aeroporto", langA: "en", langB: "pt-BR" });
    const warnings = r.warnings.join(" | ");
    expect(warnings).toMatch(/dicas/);
    expect(warnings).toMatch(/destaques de palavras/);
    expect(warnings).toMatch(/imagens/);
    expect(warnings).toMatch(/explicações detalhadas/);
    expect(warnings).toMatch(/glossário/);
    expect(warnings).toMatch(/camadas/);
    // The highlight has no translation, so it cannot be a meaning; it is listed as left out, not invented.
    expect(r.entries[0].glossary).toBeUndefined();
    // The source text is never rewritten.
    expect(JSON.stringify(pkg)).toBe(original);
  });

  it("keeps the folder, the list, the languages and the meanings of each card", () => {
    const card = { type: "normal", front: "I give up", back: "Eu desisto", word_hints: [{ side: "A", text: "give up", translation: "desistir", note: "phrasal verb" }, { side: "B", text: "desisto", translation: "give up" }] };
    const data = { ...pkg, package: { ...pkg.package, folders: [{ name: "Viagens", lists: [{ ...pkg.package.folders[0].lists[0], cards: [card] }] }] } };
    const [entry] = parseSimpleCards(JSON.stringify(data)).entries;
    expect(entry).toMatchObject({ folder: "Viagens", list: "Aeroporto", langLeft: "en", langRight: "pt-BR" });
    expect(entry.glossary).toMatchObject([
      { of: "left", text: "give up", translation: "desistir", note: "phrasal verb", error: null },
      { of: "right", text: "desisto", translation: "give up", error: null },
    ]);
  });

  it("a JSON that is not a Piteco export is refused with a clear line, not guessed", () => {
    const r = parseSimpleCards('{"hello": "world"}', { kind: "json" });
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].error).toMatch(/não é uma exportação/);
  });

  it("an empty side in the file is an invalid entry", () => {
    const bad = { ...pkg, package: { ...pkg.package, folders: [{ name: "P", lists: [{ ...pkg.package.folders[0].lists[0], cards: [{ type: "normal", front: "x", back: "" }] }] }] } };
    const r = parseSimpleCards(JSON.stringify(bad));
    expect(r.entries[0].error).toMatch(/Falta/);
  });
});

describe("Personal special-cards CSV", () => {
  it("term/translation become the sides; the advanced columns are ignored with a warning", () => {
    const record = {
      format: "ape-special-cards", schema_version: "1", export_id: "e1", card_ref: "c1", flashcard_id: "f1",
      term: "I'd rather go, if you don't mind", translation: "Prefiro ir, se não se importa",
      focus_text: "I'd rather", focus_tag: "grammar", focus_note: "nota", detailed_explanation: "", usage_notes: "", common_mistakes: "",
      example_1_en: "", example_1_pt: "", example_2_en: "", example_2_pt: "",
    } as unknown as SpecialCsvRecord;
    const csv = [SPECIAL_CSV_HEADER_LINE, serializeSpecialCsvRecord(record)].join("\r\n");
    const r = parseSimpleCards(csv, { kind: "csv" });
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ left: "I'd rather go, if you don't mind", right: "Prefiro ir, se não se importa", error: null });
    expect(r.warnings.join(" ")).toMatch(/focus_text/);
    expect(r.warnings.join(" ")).toMatch(/ignoradas/);
  });

  it("the global CSV (folder_name, list_name, front, back) keeps the folder and the list", () => {
    const csv = '"folder_name","list_name","front","back"\n"Viagens","Aeroporto","luggage","bagagem"';
    const r = parseSimpleCards(csv, { kind: "csv" });
    expect(r.entries[0]).toMatchObject({ left: "luggage", right: "bagagem", folder: "Viagens", list: "Aeroporto" });
    expect(r.structured).toBe(true);
    expect(r.suggestedList?.title).toBe("Aeroporto");
    expect(r.warnings.join(" ")).not.toMatch(/ignoradas/);
  });
});
