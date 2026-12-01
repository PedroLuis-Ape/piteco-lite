// The importer's writer on the real migrations (in-memory SQLite): totals, one transaction per batch,
// a retry that never duplicates, and 5,000 lines. Synthetic data only.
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
import { findDuplicates, toStoredCard } from "./duplicates";
import { cardIdFor, ImportRunError, runImport } from "./importRunner";
import { listExistingPairs, listImportDestinations } from "./importQueries";
import { parseSimpleCards } from "./parseSimpleCards";

const OWNER = "local-admin";
const ATTEMPT = "11111111-2222-4333-8444-555555555555";
let h: SqliteHarness;

const count = (where = "1 = 1") =>
  Number((h.select(`SELECT COUNT(*) AS n FROM flashcards WHERE deleted_at IS NULL AND ${where}`) as Array<{ n: number }>)[0].n);

const cardsFrom = (text: string, swapped = false) =>
  parseSimpleCards(text).entries.filter((e) => !e.error).map((e) => {
    const c = toStoredCard(e, swapped);
    return { key: c.id, front: c.front, back: c.back };
  });

beforeEach(() => {
  h = new SqliteHarness(":memory:");
  bridge.current = h;
  resetLocalDatabaseConnection();
  (globalThis as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
  h.execute("INSERT INTO institutions (id, owner_id, name, study_kind, lang_a, lang_b) VALUES ('i1', $1, 'Minha biblioteca', 'language', 'en', 'pt')", [OWNER]);
  h.execute("INSERT INTO folders (id, owner_id, title, institution_id) VALUES ('f1', $1, 'Viagens', 'i1')", [OWNER]);
  h.execute("INSERT INTO lists (id, owner_id, folder_id, title, institution_id, lang_a, lang_b) VALUES ('l1', $1, 'f1', 'Aeroporto', 'i1', 'en', 'pt')", [OWNER]);
});

describe("runImport", () => {
  it("writes the cards with the chosen orientation and reports the totals", async () => {
    const progress: number[] = [];
    const result = await runImport({
      ownerId: OWNER, listId: "l1", attemptId: ATTEMPT,
      cards: cardsFrom("casa / house\ncarro / car", true),
      onProgress: (done) => progress.push(done),
    });
    expect(result).toEqual({ imported: 2, alreadySaved: 0 });
    expect(progress.at(-1)).toBe(2);
    const rows = h.select("SELECT term, translation FROM flashcards WHERE list_id = 'l1' ORDER BY rowid") as Array<{ term: string; translation: string }>;
    expect(rows).toEqual([{ term: "house", translation: "casa" }, { term: "car", translation: "carro" }]);
  });

  it("running the same attempt again writes nothing twice", async () => {
    const cards = cardsFrom("a / b\nc / d\ne / f");
    await runImport({ ownerId: OWNER, listId: "l1", attemptId: ATTEMPT, cards });
    const again = await runImport({ ownerId: OWNER, listId: "l1", attemptId: ATTEMPT, cards });
    expect(again).toEqual({ imported: 3, alreadySaved: 3 });
    expect(count("list_id = 'l1'")).toBe(3);
  });

  it("a failed batch rolls back as a whole; the retry writes only what is missing", async () => {
    const cards = Array.from({ length: 10 }, (_, i) => ({ key: i, front: `w${i}`, back: `p${i}` }));
    const broken = cards.map((c) => (c.key === 7 ? { ...c, front: "" } : c));
    let error: unknown;
    try {
      await runImport({ ownerId: OWNER, listId: "l1", attemptId: ATTEMPT, cards: broken, batchSize: 4 });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ImportRunError);
    // batches [0-3] and [4-7]: the first committed, the second (it holds the bad card) rolled back entirely.
    expect((error as ImportRunError).saved).toBe(4);
    expect(count("list_id = 'l1'")).toBe(4);

    const retry = await runImport({ ownerId: OWNER, listId: "l1", attemptId: ATTEMPT, cards, batchSize: 4 });
    expect(retry).toEqual({ imported: 10, alreadySaved: 4 });
    expect(count("list_id = 'l1'")).toBe(10);
    const ids = h.select("SELECT id FROM flashcards WHERE list_id = 'l1'") as Array<{ id: string }>;
    expect(new Set(ids.map((r) => r.id)).size).toBe(10);
  });

  it("card ids are valid UUIDs and differ per attempt", () => {
    const id = cardIdFor(ATTEMPT, 4999);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(cardIdFor(ATTEMPT, 1)).not.toBe(cardIdFor("99999999-2222-4333-8444-555555555555", 1));
  });

  it("imports 5,000 lines in batches with progress and no card lost", async () => {
    const text = Array.from({ length: 5000 }, (_, i) => `word ${i} / palavra ${i}`).join("\n");
    const cards = cardsFrom(text);
    const progress: Array<[number, number]> = [];
    const result = await runImport({ ownerId: OWNER, listId: "l1", attemptId: ATTEMPT, cards, onProgress: (d, t) => progress.push([d, t]) });
    expect(result.imported).toBe(5000);
    expect(count("list_id = 'l1'")).toBe(5000);
    expect(progress.length).toBeGreaterThan(5);
    expect(progress.at(-1)).toEqual([5000, 5000]);
  }, 60_000);
});

describe("against the list", () => {
  it("reads the destinations and the cards already in a list", async () => {
    await runImport({ ownerId: OWNER, listId: "l1", attemptId: ATTEMPT, cards: cardsFrom("house / casa") });
    const { lists, folders } = await listImportDestinations(OWNER);
    expect(lists).toMatchObject([{ id: "l1", title: "Aeroporto", folderTitle: "Viagens", langA: "en", langB: "pt" }]);
    expect(folders).toMatchObject([{ id: "f1", title: "Viagens" }]);
    const existing = await listExistingPairs(OWNER, "l1");
    expect(existing).toEqual([{ term: "house", translation: "casa" }]);
  });

  it("a second paste of the same cards is all duplicates, so confirming again imports nothing new", async () => {
    const text = "house / casa\ncar / carro";
    await runImport({ ownerId: OWNER, listId: "l1", attemptId: ATTEMPT, cards: cardsFrom(text) });
    const existing = await listExistingPairs(OWNER, "l1");
    const stored = parseSimpleCards(text).entries.map((e) => toStoredCard(e, false));
    const report = findDuplicates(stored, existing);
    expect(report.duplicates.size).toBe(2);
    expect([...report.duplicates.values()]).toEqual(["list", "list"]);
  });
});
