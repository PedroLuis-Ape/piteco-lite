// The importer's writer on the real migrations (in-memory SQLite): totals, one transaction per batch,
// a retry that never duplicates, whole lessons in several lists, and 5,000 lines. Synthetic data only.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SqliteHarness } from "@/local/testing/sqliteHarness";

const bridge = vi.hoisted(() => ({ current: null as SqliteHarness | null }));
vi.mock("@tauri-apps/plugin-sql", () => ({
  default: { load: async () => bridge.current!.connection() },
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: Record<string, unknown>) => bridge.current!.invoke(command, args),
}));

import { resolveEffectiveListSettings } from "@/features/study/lib/resolveStudySides";
import { resetLocalDatabaseConnection } from "@/local/database";
import { toStoredCard } from "./duplicates";
import { buildImportPlan, checkGlossary, NO_CHOICES, resolveGroups, type ImportPlan, type PlannedCard } from "./importPlan";
import { cardIdFor, ImportRunError, runImport, type RunImportOptions } from "./importRunner";
import { listExistingCards, listImportDestinations } from "./importQueries";
import { LESSON_TEMPLATE_CSV } from "./lessonTemplate";
import { parseSimpleCards } from "./parseSimpleCards";

const LESSON_CSV = LESSON_TEMPLATE_CSV.replace(/\r\n/g, "\n");
const OWNER = "local-admin";
const ATTEMPT = "11111111-2222-4333-8444-555555555555";
let h: SqliteHarness;

const count = (where = "1 = 1") =>
  Number((h.select(`SELECT COUNT(*) AS n FROM flashcards WHERE deleted_at IS NULL AND ${where}`) as Array<{ n: number }>)[0].n);

const cardsFrom = (text: string, swapped = false) =>
  parseSimpleCards(text).entries.filter((e) => !e.error).map((e) => {
    const c = toStoredCard(e, swapped);
    return { key: c.id, front: c.front, back: c.back, hints: [] };
  });

/** Cards for the list that already exists. */
const importInto = (listId: string, cards: PlannedCard[], more: Partial<RunImportOptions> = {}) =>
  runImport({
    ownerId: OWNER, institutionId: "i1", attemptId: ATTEMPT,
    destinations: [{ key: "l", folderKey: "viagens", folderId: "f1", folderTitle: "Viagens", listId, listTitle: "Aeroporto", langA: "en", langB: "pt", setLanguages: false, cards, completions: [] }],
    ...more,
  });

/** What the screen does with a file: reads it, compares it with the library and plans it. */
async function planFor(csv: string): Promise<ImportPlan> {
  const { entries } = parseSimpleCards(csv, { kind: "csv" });
  const library = await listImportDestinations(OWNER);
  const groups = resolveGroups(entries, {
    library, fallback: { folderId: null, folderTitle: "Minhas listas", listTitle: "Aula" },
    defaultLanguages: { langA: "en", langB: "pt" }, swapped: false, choices: NO_CHOICES,
  });
  const cards = new Map(await Promise.all(groups.filter((g) => g.listId).map(async (g) => [g.listId!, await listExistingCards(OWNER, g.listId!)] as const)));
  return buildImportPlan(groups, checkGlossary(entries, {}).pairs, (id) => cards.get(id) ?? [], { skipDuplicates: true, completeGlossary: true });
}

const runPlan = (plan: ImportPlan, more: Partial<RunImportOptions> = {}) =>
  runImport({ ownerId: OWNER, institutionId: "i1", attemptId: ATTEMPT, destinations: plan.destinations, ...more });

/** The library as the student sees it, without ids. */
const snapshot = () => h.select(
  `SELECT f.title AS folder, l.title AS list, l.lang_a, l.lang_b, c.term, c.translation, c.word_hints_json
     FROM flashcards c JOIN lists l ON l.id = c.list_id JOIN folders f ON f.id = l.folder_id
    WHERE c.deleted_at IS NULL AND l.deleted_at IS NULL AND f.deleted_at IS NULL
    ORDER BY f.title, l.title, c.rowid`,
);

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
    const result = await importInto("l1", cardsFrom("casa / house\ncarro / car", true), { onProgress: (done) => progress.push(done) });
    expect(result).toMatchObject({ imported: 2, alreadySaved: 0, lists: [{ listId: "l1", saved: 2, total: 2 }] });
    expect(progress.at(-1)).toBe(2);
    const rows = h.select("SELECT term, translation FROM flashcards WHERE list_id = 'l1' ORDER BY rowid") as Array<{ term: string; translation: string }>;
    expect(rows).toEqual([{ term: "house", translation: "casa" }, { term: "car", translation: "carro" }]);
  });

  it("running the same attempt again writes nothing twice", async () => {
    const cards = cardsFrom("a / b\nc / d\ne / f");
    await importInto("l1", cards);
    const again = await importInto("l1", cards);
    expect(again).toMatchObject({ imported: 3, alreadySaved: 3 });
    expect(count("list_id = 'l1'")).toBe(3);
  });

  it("a failed batch rolls back as a whole; the retry writes only what is missing", async () => {
    const cards = Array.from({ length: 10 }, (_, i) => ({ key: i, front: `w${i}`, back: `p${i}`, hints: [] }));
    const broken = cards.map((c) => (c.key === 7 ? { ...c, front: "" } : c));
    let error: unknown;
    try {
      await importInto("l1", broken, { batchSize: 4 });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ImportRunError);
    // batches [0-3] and [4-7]: the first committed, the second (it holds the bad card) rolled back entirely.
    expect((error as ImportRunError).saved).toBe(4);
    expect(count("list_id = 'l1'")).toBe(4);

    const retry = await importInto("l1", cards, { batchSize: 4 });
    expect(retry).toMatchObject({ imported: 10, alreadySaved: 4 });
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
    const result = await importInto("l1", cards, { onProgress: (d, t) => progress.push([d, t]) });
    expect(result.imported).toBe(5000);
    expect(count("list_id = 'l1'")).toBe(5000);
    expect(progress.length).toBeGreaterThan(5);
    expect(progress.at(-1)).toEqual([5000, 5000]);
  }, 60_000);
});

describe("a whole lesson", () => {
  it("writes the reference CSV: 2 folders, 3 lists, 3 cards, 4 meanings", async () => {
    const plan = await planFor(LESSON_CSV);
    const result = await runPlan(plan);
    expect(result).toMatchObject({ imported: 3, glossaryLinks: 4 });
    expect(result.lists.map((l) => [l.folderTitle, l.listTitle, l.saved])).toEqual([["Inglês A1", "Saudações", 1], ["Inglês A1", "Alimentos", 1], ["Revisão", "Semana 1", 1]]);
    const rows = snapshot() as Array<Record<string, string>>;
    expect(rows.map((r) => [r.folder, r.list, r.lang_a, r.lang_b, r.term, r.translation])).toEqual([
      ["Inglês A1", "Alimentos", "en", "pt-BR", "An apple", "Uma maçã"],
      ["Inglês A1", "Saudações", "en", "pt-BR", "Good morning", "Bom dia"],
      ["Revisão", "Semana 1", "en", "pt-BR", "Good morning", "Bom dia"],
    ]);
    expect(rows.map((r) => JSON.parse(r.word_hints_json).map((hint: { text: string; translation: string; side: string }) => `${hint.side}:${hint.text}=${hint.translation}`))).toEqual([
      ["A:apple=maçã"], ["A:good=bom", "A:morning=manhã"], ["A:morning=manhã"],
    ]);
    expect(h.integrity()).toEqual({ integrity: "ok", foreignKeyViolations: 0 });
  });

  it("an en/pt list keeps its languages inside a folder of another language", async () => {
    h.execute("UPDATE folders SET lang_a = 'fr', lang_b = 'pt' WHERE id = 'f1'");
    await runPlan(await planFor("Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso\nViagens;Hotel;key;chave;en;pt"));
    const [row] = h.select("SELECT l.lang_a, l.lang_b, f.lang_a AS folder_a, f.lang_b AS folder_b FROM lists l JOIN folders f ON f.id = l.folder_id WHERE l.title = 'Hotel'") as Array<Record<string, string>>;
    const effective = resolveEffectiveListSettings({ lang_a: row.lang_a, lang_b: row.lang_b }, { lang_a: row.folder_a, lang_b: row.folder_b });
    expect([effective.langA, effective.langB]).toEqual(["en", "pt-BR"]);
  });

  it("importing the same file again writes nothing", async () => {
    await runPlan(await planFor(LESSON_CSV));
    const before = snapshot();
    const again = await planFor(LESSON_CSV);
    expect(again.totals).toMatchObject({ newFolders: 0, newLists: 0, cards: 0, glossaryLinks: 0, duplicates: 3 });
    const result = await runPlan(again, { attemptId: "99999999-2222-4333-8444-555555555555" });
    expect(result).toMatchObject({ imported: 0, glossaryLinks: 0, lists: [] });
    expect(snapshot()).toEqual(before);
    expect(h.count("folders")).toBe(3);
  });

  it("completes the glossary of a card the student already has, without touching the rest", async () => {
    await runPlan(await planFor(LESSON_CSV));
    const id = (h.select("SELECT c.id FROM flashcards c JOIN lists l ON l.id = c.list_id WHERE l.title = 'Semana 1'") as Array<{ id: string }>)[0].id;
    const mine = [{ text: "morning", translation: "de manhã (eu)", side: "A", startIndex: 5, endIndex: 12 }];
    h.execute("UPDATE flashcards SET word_hints_json = $1, hint = 'minha dica' WHERE id = $2", [JSON.stringify(mine), id]);
    const plan = await planFor(LESSON_CSV.replace(/morning = manhã$/, "morning = manhã | good = bom"));
    expect(plan.totals).toMatchObject({ cards: 0, completedLinks: 1, keptStudentText: 1 });
    const attemptId = "99999999-2222-4333-8444-555555555555";
    await runPlan(plan, { attemptId });
    await runPlan(plan, { attemptId });
    const card = (h.select("SELECT term, hint, word_hints_json FROM flashcards WHERE id = $1", [id]) as Array<Record<string, string>>)[0];
    expect(card).toMatchObject({ term: "Good morning", hint: "minha dica" });
    expect(JSON.parse(card.word_hints_json)).toMatchObject([mine[0], { text: "good", translation: "bom", side: "A" }]);
    expect(JSON.parse(card.word_hints_json)).toHaveLength(2);
  });

  it("a card edited between the plan and the write keeps the student's meanings", async () => {
    await runPlan(await planFor(LESSON_CSV.replace(/;[^;\n]*=.*$/gm, ";")));
    const plan = await planFor(LESSON_CSV);
    expect(plan.totals).toMatchObject({ cards: 0, completedLinks: 4 });
    h.execute("UPDATE flashcards SET word_hints_json = $1 WHERE term = 'An apple'", [JSON.stringify([{ text: "apple", translation: "minha maçã" }])]);
    await runPlan(plan, { attemptId: "99999999-2222-4333-8444-555555555555" });
    const apple = (h.select("SELECT word_hints_json FROM flashcards WHERE term = 'An apple'") as Array<{ word_hints_json: string }>)[0];
    expect(JSON.parse(apple.word_hints_json)).toEqual([{ text: "apple", translation: "minha maçã" }]);
  });

  it("changes the languages of an existing list only when the plan says so", async () => {
    const card = (key: number): PlannedCard => ({ key, front: `f${key}`, back: `b${key}`, hints: [] });
    const base = { key: "l", folderKey: "viagens", folderId: "f1", folderTitle: "Viagens", listId: "l1", listTitle: "Aeroporto", langA: "fr", langB: "pt", completions: [] };
    await runImport({ ownerId: OWNER, institutionId: "i1", attemptId: ATTEMPT, destinations: [{ ...base, setLanguages: false, cards: [card(0)] }] });
    expect(h.count("lists", "id = 'l1' AND lang_a = 'en'")).toBe(1);
    await runImport({ ownerId: OWNER, institutionId: "i1", attemptId: ATTEMPT, destinations: [{ ...base, setLanguages: true, cards: [card(1)] }] });
    expect(h.count("lists", "id = 'l1' AND lang_a = 'fr' AND lang_b = 'pt'")).toBe(1);
  });
});

describe("interrupted lesson", () => {
  /** 620 cards in 3 lists of 2 new folders, each with its meaning; the first list alone needs two batches. */
  const bigLesson = () => {
    const rows = ["Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário"];
    for (let i = 0; i < 620; i++) {
      const [folder, list] = i < 400 ? ["Curso", "Aula 1"] : i < 500 ? ["Curso", "Aula 2"] : ["Extra", "Aula 1"];
      rows.push(`${folder};${list};word ${i};palavra ${i};en;pt;word = palavra`);
    }
    return rows.join("\n");
  };

  /** Makes the n-th write transaction of the run fail when it commits, like a full disk would. */
  const failAtTransaction = (nth: number) => {
    const real = h.invoke.bind(h);
    let begun = 0;
    h.invoke = async (command, args) => {
      if (command === "local_tx_begin") begun++;
      if (command === "local_tx_commit" && begun === nth) {
        await real("local_tx_rollback", args);
        throw new Error("database or disk is full");
      }
      if (command === "local_tx_rollback" && begun === nth) return null;
      return real(command, args);
    };
    return () => { h.invoke = real; };
  };

  const cleanRun = async () => {
    const used = h;
    h = new SqliteHarness(":memory:");
    bridge.current = h;
    resetLocalDatabaseConnection();
    h.execute("INSERT INTO institutions (id, owner_id, name, study_kind, lang_a, lang_b) VALUES ('i1', $1, 'Minha biblioteca', 'language', 'en', 'pt')", [OWNER]);
    await runPlan(await planFor(bigLesson()));
    const clean = snapshot();
    h = used;
    bridge.current = h;
    resetLocalDatabaseConnection();
    return clean;
  };

  it.each([1, 2, 3, 4])("fails at batch %i: says what was saved, leaves nothing empty, and the retry equals a clean run", async (nth) => {
    const plan = await planFor(bigLesson());
    const restore = failAtTransaction(nth);
    const error = await runPlan(plan).catch((e) => e);
    restore();
    expect(error).toBeInstanceOf(ImportRunError);
    // Batches: 250 + 150 (Curso › Aula 1), 100 (Curso › Aula 2), 120 (Extra › Aula 1).
    const saved = [0, 250, 400, 500][nth - 1];
    expect((error as ImportRunError).saved).toBe(saved);
    expect((error as ImportRunError).lists.map((l) => l.saved)).toEqual([[0, 0, 0], [250, 0, 0], [400, 0, 0], [400, 100, 0]][nth - 1]);
    expect(count()).toBe(saved);
    expect(h.count("lists", "id <> 'l1' AND NOT EXISTS (SELECT 1 FROM flashcards c WHERE c.list_id = lists.id)")).toBe(0);
    expect(h.count("folders", "id <> 'f1' AND NOT EXISTS (SELECT 1 FROM lists l WHERE l.folder_id = folders.id)")).toBe(0);

    const result = await runPlan(plan);
    expect(result).toMatchObject({ imported: 620, alreadySaved: saved, glossaryLinks: 620 });
    expect(snapshot()).toEqual(await cleanRun());
    expect(h.integrity()).toEqual({ integrity: "ok", foreignKeyViolations: 0 });
  });

  it("the app closed after the first batch: choosing the file again completes the lesson", async () => {
    const restore = failAtTransaction(2);
    await runPlan(await planFor(bigLesson())).catch(() => undefined);
    restore();
    const again = await planFor(bigLesson());
    expect(again.totals).toMatchObject({ newFolders: 1, newLists: 2, cards: 370, duplicates: 250, glossaryLinks: 370 });
    await runPlan(again, { attemptId: "99999999-2222-4333-8444-555555555555" });
    expect(snapshot()).toEqual(await cleanRun());
  });
});

describe("against the library", () => {
  it("reads the destinations and the cards already in a list", async () => {
    await importInto("l1", cardsFrom("house / casa"));
    const { lists, folders } = await listImportDestinations(OWNER);
    expect(lists).toMatchObject([{ id: "l1", title: "Aeroporto", folderTitle: "Viagens", langA: "en", langB: "pt", cardCount: 1 }]);
    expect(folders).toEqual([{ id: "f1", title: "Viagens", parentTitle: null, listCount: 1 }]);
    expect(await listExistingCards(OWNER, "l1")).toEqual([{ id: cardIdFor(ATTEMPT, 0), term: "house", translation: "casa", wordHintsJson: null }]);
  });
});
