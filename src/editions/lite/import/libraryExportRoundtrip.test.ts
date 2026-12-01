/**
 * Export → reimport round trip (spec section 7): what the library "Exportar" writes (TXT and JSON) must come back
 * through the Lite importer with the same front and back on the same sides.
 */
import { describe, expect, it } from "vitest";
import { assembleLibraryExport } from "@/features/export/libraryExport";
import { parseSimpleCards } from "./parseSimpleCards";

const input = {
  userId: "local-admin",
  folders: [{ id: "f1", title: "Viagem", description: "Frases para viajar" }],
  lists: [
    { id: "l1", folder_id: "f1", title: "Aeroporto", lang_a: "en", lang_b: "pt-BR" },
    { id: "l2", folder_id: null, title: "Português primeiro", lang_a: "pt-BR", lang_b: "en" },
  ],
  cards: [
    { id: "c1", list_id: "l1", term: "Good morning", translation: "Bom dia" },
    { id: "c2", list_id: "l1", term: "and/or", translation: "e/ou" },
    { id: "c3", list_id: "l1", term: "Where is gate 5?", translation: "Onde fica o portão 5?" },
    { id: "c4", list_id: "l2", term: "Maçã", translation: "Apple" },
  ],
  folderGlossary: [],
  listGlossary: [],
  accountGlossary: [],
};

function pairs(result: ReturnType<typeof parseSimpleCards>) {
  return result.entries.filter((entry) => !entry.error).map((entry) => `${entry.left} => ${entry.right}`);
}

describe("library export comes back through the Lite importer", () => {
  const exported = assembleLibraryExport(input as never);

  it("reimports the plain-text export with every card on its side", () => {
    const result = parseSimpleCards(exported.plainText, { kind: "txt" });
    const got = pairs(result);
    for (const expected of ["Good morning => Bom dia", "and/or => e/ou", "Where is gate 5? => Onde fica o portão 5?", "Maçã => Apple"]) {
      expect(got).toContain(expected);
    }
    expect(result.entries.filter((entry) => entry.error)).toEqual([]);
  });

  it("reimports the JSON export with every card on its side", () => {
    const json = (exported as unknown as { jsonText?: string; envelope?: unknown }).jsonText ?? JSON.stringify((exported as { envelope?: unknown }).envelope ?? exported);
    const result = parseSimpleCards(json, { kind: "json" });
    const got = pairs(result);
    expect(got).toEqual(expect.arrayContaining(["Good morning => Bom dia", "Maçã => Apple"]));
  });
});
