// A CSV that brings the whole lesson: folders, lists, languages and glossary, from the text to the plan.
import { describe, expect, it } from "vitest";
import {
  buildImportPlan, checkGlossary, CREATE_NEW, NO_CHOICES, pairKey, resolveGroups, singleGroup,
  type ExistingCard, type Library, type PairFixes, type PlanChoices, type ResolveOptions,
} from "./importPlan";
import { LESSON_TEMPLATE_CSV, LESSON_TEMPLATE_FILE, lessonTemplateFileText } from "./lessonTemplate";
import { parseSimpleCards, type ParseOptions } from "./parseSimpleCards";

const LESSON_CSV = LESSON_TEMPLATE_CSV.replace(/\r\n/g, "\n");
const EMPTY: Library = { lists: [], folders: [] };
const folder = (id: string, title: string) => ({ id, title, parentTitle: null, listCount: 1 });
const list = (id: string, folderId: string, title: string, langA: string | null = "en", langB: string | null = "pt") =>
  ({ id, title, folderId, folderTitle: null, langA, langB, cardCount: 0 });

const resolveOptions = (over: Partial<ResolveOptions> = {}): ResolveOptions => ({
  library: EMPTY,
  fallback: { folderId: null, folderTitle: "Minhas listas", listTitle: "Aula 1" },
  defaultLanguages: { langA: "en", langB: "pt" },
  swapped: false,
  choices: NO_CHOICES,
  ...over,
});
const choices = (over: Partial<PlanChoices>): PlanChoices => ({ ...NO_CHOICES, ...over });

const groupsOf = (csv: string, over: Partial<ResolveOptions> = {}, parse: ParseOptions = { kind: "csv" }) =>
  resolveGroups(parseSimpleCards(csv, parse).entries, resolveOptions(over));

function planOf(csv: string, over: Partial<ResolveOptions> = {}, cards: Record<string, ExistingCard[]> = {}, extra: { fixes?: PairFixes; skipDuplicates?: boolean; completeGlossary?: boolean } = {}) {
  const { entries } = parseSimpleCards(csv, { kind: "csv" });
  const groups = resolveGroups(entries, resolveOptions(over));
  const glossary = checkGlossary(entries, extra.fixes ?? {});
  const plan = buildImportPlan(groups, glossary.pairs, (id) => cards[id] ?? [], {
    skipDuplicates: extra.skipDuplicates ?? true, completeGlossary: extra.completeGlossary ?? true,
  });
  return { groups, glossary, plan };
}

describe("reading the lesson", () => {
  it("each row carries its folder, list, languages and glossary", () => {
    const r = parseSimpleCards(LESSON_CSV, { kind: "csv" });
    expect(r.structured).toBe(true);
    expect(r.entries.every((e) => !e.error)).toBe(true);
    expect(r.entries[0]).toMatchObject({
      line: 2, left: "Good morning", right: "Bom dia", folder: "Inglês A1", list: "Saudações", langLeft: "en", langRight: "pt",
      glossary: [{ of: "left", text: "good", translation: "bom" }, { of: "left", text: "morning", translation: "manhã" }],
    });
    expect(r.warnings.join(" ")).not.toMatch(/ignoradas/);
  });

  it("the same lesson with BOM, CRLF, commas, tabs or quotes, as a file or pasted", () => {
    const summary = (text: string, options: ParseOptions) =>
      parseSimpleCards(text, options).entries.map((e) => [e.folder, e.list, e.left, e.right, e.glossary?.length]);
    const expected = summary(LESSON_CSV, { kind: "csv" });
    expect(expected).toHaveLength(3);
    expect(summary(`\ufeff${LESSON_CSV.replace(/\n/g, "\r\n")}`, { kind: "csv" })).toEqual(expected);
    expect(summary(LESSON_CSV.replace(/;/g, ","), { kind: "csv" })).toEqual(expected);
    expect(summary(LESSON_CSV.replace(/;/g, "\t"), { kind: "tsv" })).toEqual(expected);
    expect(summary(LESSON_CSV.split("\n").map((row) => row.split(";").map((c) => `"${c}"`).join(";")).join("\n"), { kind: "csv" })).toEqual(expected);
    expect(summary(LESSON_CSV, {})).toEqual(expected);
    expect(summary(LESSON_CSV, { fileName: "aula.txt" })).toEqual(expected);
    expect(summary(lessonTemplateFileText(), { fileName: LESSON_TEMPLATE_FILE })).toEqual(expected);
  });

  it("columns in any order, other names, and languages as the side names", () => {
    const r = parseSimpleCards("Glossary,Back,Front,List,Folder\nhouse = casa,Casa,House,Moradia,A1", { kind: "csv" });
    expect(r.entries[0]).toMatchObject({ left: "House", right: "Casa", folder: "A1", list: "Moradia", glossary: [{ text: "house" }] });
    const byLanguage = parseSimpleCards("Lista;Inglês;Português\nMoradia;House;Casa", { kind: "csv" });
    expect(byLanguage.entries).toHaveLength(1);
    expect(byLanguage.entries[0]).toMatchObject({ left: "House", right: "Casa", list: "Moradia", langLeft: "en", langRight: "pt" });
  });

  it("keeps quotes, line breaks and the delimiter inside a cell, and reads the glossary after the quotes", () => {
    const csv = 'Lista;Frente;Verso;Glossário\nFrases;"He said ""hi"";\nthen left";"Ele disse ""oi"";\ndepois saiu";"left = saiu; partiu | hi = oi"';
    const [entry] = parseSimpleCards(csv, { kind: "csv" }).entries;
    expect(entry.left).toBe('He said "hi";\nthen left');
    expect(entry.glossary).toMatchObject([{ text: "left", translation: "saiu; partiu" }, { text: "hi", translation: "oi" }]);
  });

  it("a header without Frente and Verso is one clear problem, not cards made of folder names", () => {
    const r = parseSimpleCards("Pasta;Lista;Coisa\nA;B;C", { kind: "csv" });
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ line: 1, onlyInFile: true, error: expect.stringMatching(/Frente e Verso/) });
  });

  it("an unquoted separator inside a text is reported instead of moving the columns", () => {
    const r = parseSimpleCards("Pasta;Lista;Frente;Verso;Glossário\nA1;L;Hello; you;Olá;hello = olá", { kind: "csv" });
    expect(r.entries[0]).toMatchObject({ line: 2, onlyInFile: true, error: expect.stringMatching(/aspas/) });
    expect(r.entries[0].glossary).toBeUndefined();
  });

  it("an AI answer inside a code block is read as the CSV it is, with the same line numbers", () => {
    const r = parseSimpleCards(`\`\`\`csv\n${LESSON_CSV}\n\`\`\``);
    expect(r.structured).toBe(true);
    expect(r.entries.map((e) => [e.line, e.list, e.error])).toEqual([[3, "Saudações", null], [4, "Alimentos", null], [5, "Semana 1", null]]);
  });

  it("a simple CSV is not a lesson", () => {
    expect(parseSimpleCards("Frente;Verso\nHouse;Casa", { kind: "csv" }).structured).toBe(false);
    expect(parseSimpleCards("Pasta;Lista;Frente;Verso\n;;House;Casa", { kind: "csv" }).structured).toBe(false);
  });
});

describe("the reference lesson", () => {
  it("makes 2 folders, 3 lists, 3 cards and 4 meanings, with nothing skipped", () => {
    const { plan, glossary } = planOf(LESSON_CSV);
    expect(plan.totals).toMatchObject({ folders: 2, newFolders: 2, lists: 3, newLists: 3, cards: 3, glossaryLinks: 4, duplicates: 0 });
    expect(glossary.issues).toEqual([]);
    expect(plan.destinations.map((d) => [d.folderTitle, d.listTitle, d.langA, d.langB, d.cards.map((c) => c.front)])).toEqual([
      ["Inglês A1", "Saudações", "en", "pt", ["Good morning"]],
      ["Inglês A1", "Alimentos", "en", "pt", ["An apple"]],
      ["Revisão", "Semana 1", "en", "pt", ["Good morning"]],
    ]);
  });

  it("the same file again brings no card and no meaning", () => {
    const { plan: first } = planOf(LESSON_CSV);
    const library: Library = {
      folders: [folder("f1", "Inglês A1"), folder("f2", "Revisão")],
      lists: [list("l1", "f1", "Saudações"), list("l2", "f1", "Alimentos"), list("l3", "f2", "Semana 1")],
    };
    const cards = Object.fromEntries(first.destinations.map((d, i) => [`l${i + 1}`, d.cards.map((c) => ({
      id: `c${c.key}`, term: c.front, translation: c.back, wordHintsJson: JSON.stringify(c.hints),
    }))]));
    const { plan } = planOf(LESSON_CSV, { library }, cards);
    expect(plan.totals).toMatchObject({ newFolders: 0, newLists: 0, cards: 0, glossaryLinks: 0, duplicates: 3 });
    expect(plan.destinations.every((d) => d.completions.length === 0)).toBe(true);
  });

  it("the sides stored inverted take the meanings with them", () => {
    const { plan } = planOf(LESSON_CSV, { swapped: true });
    const [first] = plan.destinations;
    expect(first).toMatchObject({ langA: "pt", langB: "en", cards: [{ front: "Bom dia", back: "Good morning" }] });
    expect(first.cards[0].hints.map((h) => [h.text, h.side])).toEqual([["good", "B"], ["morning", "B"]]);
  });
});

describe("which folder and list", () => {
  it("the same title in two folders is two lists, and names match without case or extra spaces", () => {
    const groups = groupsOf("Pasta;Lista;Frente;Verso\nA;Semana 1;a;b\nB;Semana 1;a;b\n a ;semana  1;c;d");
    expect(groups.map((g) => [g.folderTitle, g.listTitle, g.entries.length])).toEqual([["A", "Semana 1", 2], ["B", "Semana 1", 1]]);
  });

  it("rows without a folder go to the chosen destination or to Minhas listas; rows without a list use the suggestion", () => {
    const csv = "Pasta;Lista;Frente;Verso\n;Verbos;go;ir\nMinhas listas;Verbos;come;vir\n;;be;ser";
    expect(groupsOf(csv).map((g) => [g.folderTitle, g.listTitle, g.entries.length])).toEqual([["Minhas listas", "Verbos", 2], ["Minhas listas", "Aula 1", 1]]);
    const library: Library = { folders: [folder("f9", "Turma X")], lists: [list("l9", "f9", "Atual")] };
    const groups = groupsOf(csv, { library, fallback: { folderId: "f9", folderTitle: "Turma X", listId: "l9", listTitle: "Atual" } });
    expect(groups.map((g) => [g.folderId, g.listTitle, g.listId])).toEqual([["f9", "Verbos", null], [null, "Verbos", null], ["f9", "Atual", "l9"]]);
  });

  it("two folders with the title: asks, and follows the answer", () => {
    const library: Library = { folders: [folder("f1", "Inglês A1"), folder("f2", "Inglês A1")], lists: [list("l2", "f2", "Saudações")] };
    const [asked] = groupsOf(LESSON_CSV, { library });
    expect(asked.questions).toMatchObject([{ kind: "folder", options: [{ id: "f1" }, { id: "f2" }] }]);
    const picked = groupsOf(LESSON_CSV, { library, choices: choices({ folders: { [asked.folderKey]: "f2" } }) });
    expect(picked[0]).toMatchObject({ folderId: "f2", listId: "l2", questions: [] });
    expect(picked[1]).toMatchObject({ folderId: "f2", listId: null, questions: [] });
    const fresh = groupsOf(LESSON_CSV, { library, choices: choices({ folders: { [asked.folderKey]: CREATE_NEW } }) });
    expect(fresh[0]).toMatchObject({ folderId: null, listId: null, questions: [] });
  });

  it("two lists with the title in the folder: asks, and follows the answer", () => {
    const library: Library = { folders: [folder("f1", "Inglês A1")], lists: [list("l1", "f1", "Saudações"), list("l2", "f1", "saudações")] };
    const [asked] = groupsOf(LESSON_CSV, { library });
    expect(asked.questions).toMatchObject([{ kind: "list", options: [{ id: "l1" }, { id: "l2" }] }]);
    const [picked] = groupsOf(LESSON_CSV, { library, choices: choices({ lists: { [asked.key]: "l2" } }) });
    expect(picked).toMatchObject({ listId: "l2", questions: [] });
    const [fresh] = groupsOf(LESSON_CSV, { library, choices: choices({ lists: { [asked.key]: CREATE_NEW } }) });
    expect(fresh).toMatchObject({ folderId: "f1", listId: null, questions: [] });
  });
});

describe("languages of each list", () => {
  const one = "Lista;Frente;Verso;Idioma frente;Idioma verso\nL;casa;house;pt;en";
  const library: Library = { folders: [folder("f1", "Minhas listas")], lists: [list("l1", "f1", "L", "en", "pt")] };

  it("are resolved list by list, with codes or names", () => {
    const groups = groupsOf("Lista;Frente;Verso;Idioma frente;Idioma verso\nA;casa;house;Português;en-US\nB;chat;gato;francês;pt\nA;pão;bread;;en");
    expect(groups.map((g) => [g.langA, g.langB, g.questions.length])).toEqual([["pt", "en-US", 0], ["fr", "pt", 0]]);
  });

  it("a side the file does not name does not become the same language as the other", () => {
    expect(groupsOf("Lista;Frente;Verso;Idioma frente\nA;casa;house;pt")[0]).toMatchObject({ langA: "pt", langB: "en" });
  });

  it("two languages in the same column of one list, or an unknown one, ask before writing", () => {
    const mixed = groupsOf("Lista;Frente;Verso;Idioma frente\nA;casa;house;pt\nA;chat;cat;fr")[0];
    expect(mixed.questions).toEqual([{ kind: "mixed-languages", front: ["pt", "fr"], back: [] }]);
    const unknown = groupsOf("Lista;Frente;Verso;Idioma frente\nA;casa;house;klingon")[0];
    expect(unknown.questions).toMatchObject([{ kind: "mixed-languages", front: ["klingon"] }]);
    const set = groupsOf("Lista;Frente;Verso;Idioma frente\nA;casa;house;klingon", { choices: choices({ langs: { [unknown.key]: { kind: "set", langA: "pt", langB: "en" } } }) })[0];
    expect(set).toMatchObject({ langA: "pt", langB: "en", questions: [], setLanguages: false });
  });

  it("never changes an existing list without an answer", () => {
    const [asked] = groupsOf(one, { library });
    expect(asked).toMatchObject({ listId: "l1", langA: "en", langB: "pt", setLanguages: false });
    expect(asked.questions).toMatchObject([{ kind: "other-languages", langA: "pt", langB: "en", canSwap: true }]);
    const answer = (kind: "keep" | "change" | "swap") => groupsOf(one, { library, choices: choices({ langs: { [asked.key]: { kind } } }) })[0];
    expect(answer("keep")).toMatchObject({ langA: "en", langB: "pt", setLanguages: false, swapped: false, questions: [] });
    expect(answer("change")).toMatchObject({ langA: "pt", langB: "en", setLanguages: true, swapped: false, questions: [] });
    expect(answer("swap")).toMatchObject({ langA: "en", langB: "pt", setLanguages: false, swapped: true, questions: [] });
  });

  it("a list without languages gets them, and a region is not a difference", () => {
    const bare: Library = { ...library, lists: [list("l1", "f1", "L", null, null)] };
    expect(groupsOf(one, { library: bare })[0]).toMatchObject({ langA: "pt", langB: "en", setLanguages: true, questions: [] });
    const region: Library = { ...library, lists: [list("l1", "f1", "L", "pt-BR", "en-US")] };
    expect(groupsOf(one, { library: region })[0]).toMatchObject({ langA: "pt-BR", langB: "en-US", setLanguages: false, questions: [] });
  });
});

describe("repeated cards and meanings", () => {
  const library: Library = { folders: [folder("f1", "Minhas listas")], lists: [list("l1", "f1", "L")] };
  const card = (wordHintsJson: string | null): Record<string, ExistingCard[]> => ({ l1: [{ id: "c1", term: "good MORNING", translation: "bom dia", wordHintsJson }] });
  const csv = "Lista;Frente;Verso;Glossário\nL;Good morning;Bom dia;good = bom | morning = manhã";

  it("a repeat inside one list is skipped, with its new meanings joined to the first", () => {
    const { plan } = planOf("Lista;Frente;Verso;Glossário\nL;Good morning;Bom dia;good = bom\nL;good morning;bom dia;good = bom | morning = manhã\nL;Good morning;Boa tarde;");
    expect(plan.totals).toMatchObject({ cards: 2, duplicates: 1, glossaryLinks: 2, sameFront: 1 });
    expect(plan.destinations[0].cards[0].hints.map((h) => h.text)).toEqual(["good", "morning"]);
  });

  it("importing the repeats is still possible", () => {
    const { plan } = planOf(csv, { library }, card(null), { skipDuplicates: false });
    expect(plan.totals).toMatchObject({ cards: 1, duplicates: 1, completedLinks: 0 });
  });

  it("an existing card gets the missing meanings and keeps what the student wrote", () => {
    const mine = JSON.stringify([{ text: "Good", translation: "boa (minha nota)", side: "A" }]);
    const { plan } = planOf(csv, { library }, card(mine));
    expect(plan.totals).toMatchObject({ cards: 0, newLists: 0, glossaryLinks: 1, completedLinks: 1, keptStudentText: 1 });
    expect(plan.destinations[0].completions).toMatchObject([{ cardId: "c1", hints: [{ text: "morning", translation: "manhã" }] }]);
  });

  it("completing is optional", () => {
    const { plan } = planOf(csv, { library }, card(null), { completeGlossary: false });
    expect(plan.totals).toMatchObject({ cards: 0, glossaryLinks: 0 });
  });

  it("the meaning belongs to the card: the same word can mean something else in another one", () => {
    const { plan } = planOf("Lista;Frente;Verso;Glossário\nL;The bank is closed;O banco fechou;bank = banco\nL;The river bank;A margem do rio;bank = margem");
    expect(plan.destinations[0].cards.map((c) => c.hints[0].translation)).toEqual(["banco", "margem"]);
  });
});

describe("glossary problems", () => {
  const csv = "Lista;Frente;Verso;Glossário;Glossário verso\nL;Good morning;Bom dia;good bom | evening = noite | morning = manhã;dia = day";

  it("tell line, column and reason, and the rest is still planned", () => {
    const { glossary, plan } = planOf(csv);
    expect(glossary.issues).toMatchObject([
      { line: 2, column: "Glossário", raw: "good bom", problem: expect.stringMatching(/sinal de igual/) },
      { line: 2, column: "Glossário", raw: "evening = noite", problem: '"evening" não aparece na frente deste card.' },
    ]);
    expect(plan.totals.glossaryLinks).toBe(2);
    expect(plan.destinations[0].cards[0].hints.map((h) => [h.text, h.side])).toEqual([["morning", "A"], ["dia", "B"]]);
  });

  it("are corrected or left out one by one", () => {
    const { entries } = parseSimpleCards(csv, { kind: "csv" });
    const fixed = checkGlossary(entries, { [pairKey(0, 0)]: "good = bom", [pairKey(0, 1)]: null });
    expect(fixed).toMatchObject({ unresolved: 0, excluded: 1, issues: [{ raw: "good = bom", problem: null }] });
    expect(fixed.pairs.get(0)?.map((p) => p.text)).toEqual(["good", "morning", "dia"]);
    expect(checkGlossary(entries, { [pairKey(0, 0)]: "" }).issues[0].problem).toMatch(/deixe-o de fora/);
  });
});

describe("plain text with the languages in the first line", () => {
  const { entries } = parseSimpleCards("Francês / Português\nbonjour / olá\nmerci / obrigado");
  const target = { list: null, folderId: null, folderTitle: "Minhas listas", listTitle: "Francês 1" };

  it("a new list gets those languages, also with the sides inverted", () => {
    expect(entries).toHaveLength(2);
    expect(singleGroup(entries, target, resolveOptions())).toMatchObject({ langA: "fr", langB: "pt", questions: [] });
    expect(singleGroup(entries, target, resolveOptions({ swapped: true }))).toMatchObject({ langA: "pt", langB: "fr", questions: [] });
  });

  it("a list in another language is not changed without asking", () => {
    const existing = list("l1", "f1", "Inglês 1");
    const group = singleGroup(entries, { ...target, list: existing, folderId: "f1" }, resolveOptions({ library: { folders: [folder("f1", "Minhas listas")], lists: [existing] } }));
    expect(group).toMatchObject({ setLanguages: false, questions: [{ kind: "other-languages", langA: "fr", langB: "pt" }] });
  });
});
