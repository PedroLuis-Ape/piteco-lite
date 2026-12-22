// "Criar flashcards" on the real migrations (in-memory SQLite): nothing exists before the first saved card, a failed
// save leaves nothing behind, and the same list is used afterwards. Synthetic data only.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SqliteHarness } from "@/local/testing/sqliteHarness";

const bridge = vi.hoisted(() => ({ current: null as SqliteHarness | null }));
vi.mock("@tauri-apps/plugin-sql", () => ({
  default: { load: async () => bridge.current!.connection() },
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: Record<string, unknown>) => bridge.current!.invoke(command, args),
}));

import { resetLocalDatabaseConnection } from "@/local/database";
import { listImportDestinations } from "../import/importQueries";
import { FIRST_LIST_TITLE, initialDestination, NEXT_LIST_TITLE, saveQuickCard } from "./quickList";

const OWNER = "local-admin";
let h: SqliteHarness;

const rows = (sql: string) => h.select(sql) as Array<Record<string, unknown>>;
const library = () => rows(
  `SELECT f.title AS folder, l.title AS list, l.lang_a, l.lang_b, c.term, c.translation, c.hint
     FROM folders f LEFT JOIN lists l ON l.folder_id = f.id LEFT JOIN flashcards c ON c.list_id = l.id ORDER BY c.rowid`,
);
const start = async (remembered: string | null = null) => initialDestination(await listImportDestinations(OWNER), remembered);

beforeEach(() => {
  h = new SqliteHarness(":memory:");
  bridge.current = h;
  resetLocalDatabaseConnection();
  (globalThis as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
  h.execute("INSERT INTO institutions (id, owner_id, name, study_kind, lang_a, lang_b) VALUES ('i1', $1, 'Minha biblioteca', 'language', 'en', 'pt')", [OWNER]);
});

describe("the list of quick creation", () => {
  it("creates nothing until a card is saved, then the folder, the list and the card together", async () => {
    const destination = await start();
    expect(destination).toMatchObject({ listId: null, folderId: null, listTitle: FIRST_LIST_TITLE, folderTitle: "Minhas listas", langA: "en", langB: "pt" });
    expect(library()).toEqual([]);

    const after = await saveQuickCard(OWNER, "i1", destination, { term: "I like tea", translation: "Eu gosto de chá", hint: "bebida" });
    expect(after.listId).toBeTruthy();
    expect(library()).toEqual([
      { folder: "Minhas listas", list: FIRST_LIST_TITLE, lang_a: "en", lang_b: "pt-BR", term: "I like tea", translation: "Eu gosto de chá", hint: "bebida" },
    ]);
  });

  it("keeps using the same list, in this visit and in the next one", async () => {
    const first = await saveQuickCard(OWNER, "i1", await start(), { term: "one", translation: "um" });
    await saveQuickCard(OWNER, "i1", first, { term: "two", translation: "dois" });
    const next = await start(first.listId);
    expect(next).toMatchObject({ listId: first.listId, folderId: first.folderId, cardCount: 2 });
    // Without the remembered id the default list is found by its name.
    expect((await start()).listId).toBe(first.listId);
    expect(rows("SELECT id FROM folders")).toHaveLength(1);
    expect(rows("SELECT id FROM lists")).toHaveLength(1);
  });

  it("leaves no empty folder or list when the card cannot be stored", async () => {
    h.execute("CREATE TRIGGER no_cards BEFORE INSERT ON flashcards BEGIN SELECT RAISE(ABORT, 'disk full'); END", []);
    await expect(saveQuickCard(OWNER, "i1", await start(), { term: "one", translation: "um" })).rejects.toThrow();
    expect(library()).toEqual([]);
    h.execute("DROP TRIGGER no_cards", []);
    await saveQuickCard(OWNER, "i1", await start(), { term: "one", translation: "um" });
    expect(library()).toHaveLength(1);
  });

  it("reuses the folder Minhas listas and does not call a later list the first one", async () => {
    h.execute("INSERT INTO folders (id, owner_id, title, institution_id) VALUES ('f1', $1, 'Minhas listas', 'i1')", [OWNER]);
    h.execute("INSERT INTO lists (id, owner_id, folder_id, title, institution_id, lang_a, lang_b) VALUES ('l1', $1, 'f1', 'Viagens', 'i1', 'fr', 'pt')", [OWNER]);
    const destination = await start();
    expect(destination).toMatchObject({ listId: null, folderId: "f1", listTitle: NEXT_LIST_TITLE });
    await saveQuickCard(OWNER, "i1", destination, { term: "one", translation: "um" });
    expect(rows("SELECT id FROM folders")).toHaveLength(1);
  });

  it("explains that the chosen list was deleted instead of writing into it", async () => {
    const saved = await saveQuickCard(OWNER, "i1", await start(), { term: "one", translation: "um" });
    h.execute("UPDATE lists SET deleted_at = datetime('now') WHERE id = $1", [saved.listId]);
    await expect(saveQuickCard(OWNER, "i1", saved, { term: "two", translation: "dois" })).rejects.toThrow("não existe mais");
    expect(rows("SELECT id FROM flashcards")).toHaveLength(1);
  });
});
