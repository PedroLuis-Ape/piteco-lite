/**
 * Study items kept in the local database: one idea to learn, with the many variations that practise it.
 *
 * The app and the AI (through the MCP) both go through here, so an import means the same thing from either. Nothing in
 * this file touches flashcards except one thing: every new sentence brings its flashcard into the same list (see
 * variationCards), so a rule can always be repeated in the card games before it is practised. A deleted item goes to
 * the trash (deleted_at) and comes back; nothing is removed for good.
 */
import { openLocalDatabase, withLocalTransaction, type LocalTransaction } from "./database";
import { completeSentence, GRAMMAR_CONTRACT_ID, GRAMMAR_KIT_ID, ruleSheetOf, type GrammarExercise, type GrammarItem, type GrammarLink, type GrammarSection, type GrammarValidation, type GrammarVariation, type LinkKind, type RuleSheet } from "@/features/kits/grammarKit";
import { cardFromVariation, plainCardText } from "@/features/items/variationCards";
import { insertLocalCard } from "./cardWrites";
import { PEDAGOGY_KEYS, pedagogyFindings, type ActivityPedagogy } from "@/features/items/activityPedagogy";

const OWNER = "local-admin";
const CHUNK = 300;

export interface StoredVariation {
  id: string;
  externalId: string;
  exercise: GrammarExercise;
  data: GrammarVariation;
}

/** A stored rule; its sheet (ideia, porque, formula…) comes along when it has one. */
export interface StoredItem extends RuleSheet {
  id: string;
  listId: string;
  kitId: string;
  externalId: string;
  title: string;
  regra: string;
  explicacao: string;
  excecoes: string[];
  tags: string[];
  links: GrammarLink[];
  variations: StoredVariation[];
  /** The parts of the rule, each with its own memorising sequence. Absent when the rule is one sequence. */
  secoes?: GrammarSection[];
  /** A picture of the rule (a link, or a picture kept inside it), added on the list page. Absent when none. */
  imagem?: string;
  deletedAt: string | null;
  updatedAt: string | null;
}

export type ItemStatus = "new" | "updated" | "unchanged";

export interface ItemPlan {
  id: string;
  title: string;
  status: ItemStatus;
  /** Was in the trash and comes back with this import. */
  revived: boolean;
  variations: { new: number; updated: number; unchanged: number };
  newLinks: number;
}

export interface ImportPlan {
  listId: string;
  contract: string;
  items: ItemPlan[];
  /** Why an item cannot be imported (it is left out; the others still can). */
  problems: string[];
  warnings: string[];
  totals: { new: number; updated: number; unchanged: number; variationsNew: number; variationsUpdated: number };
}

export interface ImportResult extends ImportPlan {
  applied: boolean;
  /** Why nothing was written, when that is so. */
  reason?: string;
}

const newId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `item-${Date.now()}-${Math.random().toString(16).slice(2)}`);

function stable(value: unknown): string {
  const sort = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(sort);
    if (input && typeof input === "object") return Object.fromEntries(Object.keys(input as object).sort().map((key) => [key, sort((input as Record<string, unknown>)[key])]));
    return input;
  };
  return JSON.stringify(sort(value));
}

function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try { return JSON.parse(text) as T; } catch { return fallback; }
}

const chunks = <T,>(values: T[]): T[][] => Array.from({ length: Math.ceil(values.length / CHUNK) }, (_, index) => values.slice(index * CHUNK, (index + 1) * CHUNK));
const placeholders = (count: number, from = 1) => Array.from({ length: count }, (_, index) => `$${index + from}`).join(", ");

type ItemRow = { id: string; list_id: string; kit_id: string; external_id: string; title: string; fields_json: string; tags_json: string | null; origin_json?: string | null; deleted_at: string | null; updated_at: string | null };
type VariationRow = { id: string; item_id: string; external_id: string; exercise: GrammarExercise; data_json: string; deleted_at: string | null };
type LinkRow = { item_id: string; target_external_id: string; kind: LinkKind };

const ITEM_COLUMNS = "id, list_id, kit_id, external_id, title, fields_json, tags_json, origin_json, deleted_at, updated_at";

async function variationsOf(itemIds: string[], includeDeleted: boolean): Promise<VariationRow[]> {
  const db = await openLocalDatabase();
  const rows: VariationRow[] = [];
  for (const part of chunks(itemIds)) {
    rows.push(...await db.select<VariationRow[]>(
      `SELECT id, item_id, external_id, exercise, data_json, deleted_at FROM item_variations WHERE item_id IN (${placeholders(part.length)})${includeDeleted ? "" : " AND deleted_at IS NULL"} ORDER BY rowid`,
      part,
    ));
  }
  return rows;
}

async function linksOf(itemIds: string[]): Promise<LinkRow[]> {
  const db = await openLocalDatabase();
  const rows: LinkRow[] = [];
  for (const part of chunks(itemIds)) {
    rows.push(...await db.select<LinkRow[]>(`SELECT item_id, target_external_id, kind FROM item_links WHERE item_id IN (${placeholders(part.length)}) ORDER BY rowid`, part));
  }
  return rows;
}

function assemble(items: ItemRow[], variations: VariationRow[], links: LinkRow[]): StoredItem[] {
  const byItem = new Map<string, VariationRow[]>();
  for (const row of variations) byItem.set(row.item_id, [...(byItem.get(row.item_id) ?? []), row]);
  const linksByItem = new Map<string, LinkRow[]>();
  for (const row of links) linksByItem.set(row.item_id, [...(linksByItem.get(row.item_id) ?? []), row]);
  return items.map((row) => {
    const fields = parseJson<{ regra?: string; explicacao?: string; excecoes?: string[]; secoes?: GrammarSection[]; imagem?: string } & RuleSheet>(row.fields_json, {});
    return {
      id: row.id, listId: row.list_id, kitId: row.kit_id, externalId: row.external_id, title: row.title,
      regra: fields.regra ?? row.title, explicacao: fields.explicacao ?? "", excecoes: fields.excecoes ?? [],
      tags: parseJson<string[]>(row.tags_json, []),
      links: (linksByItem.get(row.id) ?? []).map((link) => ({ alvo: link.target_external_id, tipo: link.kind })),
      variations: (byItem.get(row.id) ?? []).map((variation) => ({ id: variation.id, externalId: variation.external_id, exercise: variation.exercise, data: parseJson<GrammarVariation>(variation.data_json, {} as GrammarVariation) })),
      ...(fields.secoes?.length ? { secoes: fields.secoes } : {}),
      ...(typeof fields.imagem === "string" && fields.imagem.trim() ? { imagem: fields.imagem } : {}),
      ...ruleSheetOf(fields),
      deletedAt: row.deleted_at, updatedAt: row.updated_at,
    };
  });
}

/** The items of a list, with their variations and links. The ones in the trash only when asked for. */
export async function listStudyItems(listId: string, options: { includeDeleted?: boolean } = {}): Promise<StoredItem[]> {
  const db = await openLocalDatabase();
  const rows = await db.select<ItemRow[]>(
    `SELECT ${ITEM_COLUMNS} FROM knowledge_items WHERE owner_id = $1 AND list_id = $2${options.includeDeleted ? "" : " AND deleted_at IS NULL"} ORDER BY created_at, rowid`,
    [OWNER, listId],
  );
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  return assemble(rows, await variationsOf(ids, options.includeDeleted === true), await linksOf(ids));
}

/** A bounded batch read across lists for exports; content and relations use the same assembler as one-list reads. */
export async function listStudyItemsForLists(listIds: string[], options: { includeDeleted?: boolean } = {}): Promise<StoredItem[]> {
  const unique = [...new Set(listIds.filter(Boolean))];
  if (!unique.length) return [];
  const db = await openLocalDatabase();
  const items: ItemRow[] = [];
  for (const part of chunks(unique)) {
    items.push(...await db.select<ItemRow[]>(
      `SELECT ${ITEM_COLUMNS} FROM knowledge_items WHERE owner_id = $1 AND list_id IN (${placeholders(part.length, 2)})${options.includeDeleted ? "" : " AND deleted_at IS NULL"} ORDER BY list_id, created_at, rowid`,
      [OWNER, ...part],
    ));
  }
  if (!items.length) return [];
  const ids = items.map((item) => item.id);
  return assemble(items, await variationsOf(ids, options.includeDeleted === true), await linksOf(ids));
}

export interface StudyMaterial {
  rules: number;
  sentences: number;
  cards: number;
}

/** What a list holds to study: its live rules, their live sentences, and its live cards. */
export async function studyMaterialOf(listId: string): Promise<StudyMaterial> {
  const rows = await (await openLocalDatabase()).select<Array<Record<keyof StudyMaterial, number>>>(
    `SELECT
      (SELECT COUNT(*) FROM knowledge_items WHERE owner_id = $1 AND list_id = $2 AND deleted_at IS NULL) AS rules,
      (SELECT COUNT(*) FROM item_variations v JOIN knowledge_items k ON k.id = v.item_id
        WHERE k.owner_id = $1 AND k.list_id = $2 AND k.deleted_at IS NULL AND v.deleted_at IS NULL) AS sentences,
      (SELECT COUNT(*) FROM flashcards WHERE list_id = $2 AND deleted_at IS NULL) AS cards`,
    [OWNER, listId],
  );
  const row = rows[0];
  return { rules: Number(row?.rules ?? 0), sentences: Number(row?.sentences ?? 0), cards: Number(row?.cards ?? 0) };
}

/** How many live items each list has. Lists without any are not in the map. */
export async function countStudyItemsByList(): Promise<Map<string, number>> {
  const rows = await (await openLocalDatabase()).select<Array<{ list_id: string; n: number }>>(
    "SELECT list_id, COUNT(*) AS n FROM knowledge_items WHERE owner_id = $1 AND deleted_at IS NULL GROUP BY list_id",
    [OWNER],
  );
  return new Map(rows.map((row) => [row.list_id, Number(row.n)]));
}

/** Rules and sentences each list has, for the counts on the list tiles. Lists without rules are not in the map. */
export async function countStudyMaterialByList(): Promise<Map<string, { rules: number; sentences: number }>> {
  const rows = await (await openLocalDatabase()).select<Array<{ list_id: string; rules: number; sentences: number }>>(
    `SELECT k.list_id AS list_id, COUNT(DISTINCT k.id) AS rules, COUNT(v.id) AS sentences
       FROM knowledge_items k LEFT JOIN item_variations v ON v.item_id = k.id AND v.deleted_at IS NULL
      WHERE k.owner_id = $1 AND k.deleted_at IS NULL GROUP BY k.list_id`,
    [OWNER],
  );
  return new Map(rows.map((row) => [row.list_id, { rules: Number(row.rules), sentences: Number(row.sentences) }]));
}

export async function getStudyItem(itemId: string): Promise<StoredItem | null> {
  const rows = await (await openLocalDatabase()).select<ItemRow[]>(`SELECT ${ITEM_COLUMNS} FROM knowledge_items WHERE owner_id = $1 AND id = $2`, [OWNER, itemId]);
  if (rows.length === 0) return null;
  return assemble(rows, await variationsOf([itemId], false), await linksOf([itemId]))[0] ?? null;
}

export interface Prepared {
  item: GrammarItem;
  existing: ItemRow | null;
  storedVariations: Map<string, VariationRow>;
  storedLinks: Set<string>;
  plan: ItemPlan;
}

const fieldsOf = (item: GrammarItem) => ({ regra: item.regra, explicacao: item.explicacao, excecoes: item.excecoes, ...(item.secoes?.length ? { secoes: item.secoes } : {}), ...(item.imagem ? { imagem: item.imagem } : {}), ...ruleSheetOf(item) });
/**
 * The fields an import writes over a stored item. The picture is added on the list page, not by the file, so importing
 * the file again keeps it.
 */
const importedFields = (item: GrammarItem, storedFieldsJson: string | null | undefined) => {
  const stored = parseJson<{ imagem?: unknown; secoes?: GrammarSection[] }>(storedFieldsJson ?? null, {});
  const fields = fieldsOf(item);
  // A section's detailed explanation may have been written apart (explanation.set over MCP): a file without one keeps it.
  const kept = new Map((Array.isArray(stored.secoes) ? stored.secoes : []).filter((section) => section?.aprofundamento).map((section) => [section.id, section.aprofundamento!]));
  const secoes = fields.secoes?.map((section) => (section.aprofundamento || !kept.has(section.id) ? section : { ...section, aprofundamento: kept.get(section.id)! }));
  const image = typeof item.imagem === "string" && item.imagem.trim()
    ? item.imagem.trim()
    : typeof stored.imagem === "string" && stored.imagem ? stored.imagem : null;
  return { ...fields, ...(secoes ? { secoes } : {}), ...(image ? { imagem: image } : {}) };
};
/**
 * The same for a sentence: importing the file again keeps what was written apart (over MCP or in the app) and the file
 * does not carry: the detailed explanation, the statement, the intention, the structure, its conditions, the contrasts
 * and, in a correction, the other right fixes.
 */
const KEPT_VARIATION_KEYS = ["aprofundamento", "explicacao", ...PEDAGOGY_KEYS] as const;
const importedVariation = (variation: GrammarVariation, storedDataJson: string | null | undefined): GrammarVariation => {
  if (!storedDataJson) return variation;
  const stored = parseJson<Record<string, unknown>>(storedDataJson, {});
  const present = (value: unknown) => (typeof value === "string" ? value.trim().length > 0 : Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null);
  const kept: Record<string, unknown> = {};
  const incoming = variation as unknown as Record<string, unknown>;
  for (const key of KEPT_VARIATION_KEYS) if (!present(incoming[key]) && present(stored[key])) kept[key] = stored[key];
  // The other right answers written apart stay when the file brings none (a blank always has the list, maybe empty).
  if (!(variation.exercicio === "correcao" && variation.correta) && !variation.aceitas?.length && stored.exercicio === variation.exercicio && present(stored.aceitas)) kept.aceitas = stored.aceitas;
  return Object.keys(kept).length ? ({ ...variation, ...kept } as GrammarVariation) : variation;
};
const titleOf = (item: GrammarItem) => item.regra.slice(0, 200);

/** What an import would do, writing nothing. */
async function prepare(listId: string, validation: GrammarValidation): Promise<{ plan: ImportPlan; prepared: Prepared[] }> {
  const db = await openLocalDatabase();
  const empty = (problem: string): { plan: ImportPlan; prepared: Prepared[] } => ({ plan: { listId, contract: GRAMMAR_CONTRACT_ID, items: [], problems: [problem], warnings: [...validation.warnings], totals: { new: 0, updated: 0, unchanged: 0, variationsNew: 0, variationsUpdated: 0 } }, prepared: [] });
  const lists = await db.select<Array<{ id: string; title: string }>>("SELECT id, title FROM lists WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL", [OWNER, listId]);
  if (lists.length === 0) return empty("A lista de destino não existe (ou está na lixeira).");
  if (validation.kits) return empty("Este arquivo tem vários kits, cada um com o seu destino: importe pelo Super Importador (Estudo avançado), ou pelo MCP sem dizer a lista.");
  return prepareItems(listId, validation.items, validation.warnings, new Set(validation.items.map((item) => item.id)));
}

/**
 * What importing these items into a list would do, writing nothing. `listId` null is a list the import is about to
 * create: everything in it is new. `fileIds` are the item ids of the whole file, which links may point at.
 */
export async function prepareItems(listId: string | null, items: GrammarItem[], warnings: string[], fileIds: Set<string>): Promise<{ plan: ImportPlan; prepared: Prepared[] }> {
  const db = await openLocalDatabase();
  const plan: ImportPlan = { listId: listId ?? "", contract: GRAMMAR_CONTRACT_ID, items: [], problems: [], warnings: [...warnings], totals: { new: 0, updated: 0, unchanged: 0, variationsNew: 0, variationsUpdated: 0 } };
  const validation = { items };

  const externalIds = validation.items.map((item) => item.id);
  const existingRows: ItemRow[] = [];
  for (const part of chunks(externalIds)) {
    existingRows.push(...await db.select<ItemRow[]>(
      `SELECT ${ITEM_COLUMNS} FROM knowledge_items WHERE owner_id = $1 AND kit_id = $2 AND external_id IN (${placeholders(part.length, 3)})`,
      [OWNER, GRAMMAR_KIT_ID, ...part],
    ));
  }
  const existingByExternal = new Map(existingRows.map((row) => [row.external_id, row]));
  const storedVariations = new Map<string, VariationRow[]>();
  for (const row of await variationsOf(existingRows.map((entry) => entry.id), true)) storedVariations.set(row.item_id, [...(storedVariations.get(row.item_id) ?? []), row]);
  const storedLinks = new Map<string, Set<string>>();
  for (const row of await linksOf(existingRows.map((entry) => entry.id))) storedLinks.set(row.item_id, new Set([...(storedLinks.get(row.item_id) ?? []), `${row.target_external_id}\u0000${row.kind}`]));

  const known = fileIds;
  const missingTargets = [...new Set(validation.items.flatMap((item) => item.links.map((link) => link.alvo)))].filter((target) => !known.has(target));
  const resolved = new Set<string>();
  for (const part of chunks(missingTargets)) {
    for (const row of await db.select<Array<{ external_id: string }>>(
      `SELECT external_id FROM knowledge_items WHERE owner_id = $1 AND kit_id = $2 AND deleted_at IS NULL AND external_id IN (${placeholders(part.length, 3)})`,
      [OWNER, GRAMMAR_KIT_ID, ...part],
    )) resolved.add(row.external_id);
  }

  const prepared: Prepared[] = [];
  for (const item of validation.items) {
    const existing = existingByExternal.get(item.id) ?? null;
    const label = `item "${item.id}"`;
    if (existing && existing.list_id !== listId) {
      plan.problems.push(`${label}: já existe em outra lista; importe na mesma lista ou mova o item antes`);
      continue;
    }
    for (const link of item.links) {
      if (!known.has(link.alvo) && !resolved.has(link.alvo)) plan.warnings.push(`${label}: link para "${link.alvo}" aponta para um item que ainda não existe (pode ser importado depois)`);
    }
    const variations = storedVariations.get(existing?.id ?? "") ?? [];
    const byExternal = new Map(variations.map((row) => [row.external_id, row]));
    const counts = { new: 0, updated: 0, unchanged: 0 };
    for (const variation of item.variacoes) {
      const stored = byExternal.get(variation.id);
      // What was kept from before (contrasts, other answers) must still agree with the answer key this file brings.
      if (stored) {
        const merged = importedVariation(variation, stored.data_json);
        for (const finding of pedagogyFindings(merged, completeSentence(merged))) if (finding.severity === "error") plan.warnings.push(`item "${item.id}", variação "${variation.id}": o que foi gravado à parte não combina mais com o gabarito novo: ${finding.message} (corrija com activity.set)`);
      }
      if (!stored) counts.new += 1;
      else if (stable(parseJson(stored.data_json, null)) === stable(importedVariation(variation, stored.data_json)) && !stored.deleted_at) counts.unchanged += 1;
      else counts.updated += 1;
    }
    const links = storedLinks.get(existing?.id ?? "") ?? new Set<string>();
    const newLinks = item.links.filter((link) => !links.has(`${link.alvo}\u0000${link.tipo}`)).length;

    let status: ItemStatus = "new";
    if (existing) {
      const sameContent = stable(parseJson(existing.fields_json, null)) === stable(importedFields(item, existing.fields_json)) && stable(parseJson(existing.tags_json, [])) === stable(item.tags);
      status = sameContent && counts.new === 0 && counts.updated === 0 && newLinks === 0 && !existing.deleted_at ? "unchanged" : "updated";
    }
    const itemPlan: ItemPlan = { id: item.id, title: titleOf(item), status, revived: Boolean(existing?.deleted_at), variations: counts, newLinks };
    plan.items.push(itemPlan);
    plan.totals[status] += 1;
    plan.totals.variationsNew += counts.new;
    plan.totals.variationsUpdated += counts.updated;
    prepared.push({ item, existing, storedVariations: byExternal, storedLinks: links, plan: itemPlan });
  }
  return { plan, prepared };
}

export async function planGrammarImport(listId: string, validation: GrammarValidation): Promise<ImportPlan> {
  return (await prepare(listId, validation)).plan;
}

/** The rows an import changed, so it can be undone: what it made, and what the rows it changed were before. */
export interface ItemsUndo {
  createdItems: string[];
  createdVariations: string[];
  createdLinks: string[];
  /** Before, and what the import wrote: an undo refuses when a row changed again since. */
  updatedItems: Array<{ id: string; title: string; fields_json: string; tags_json: string | null; origin_json: string | null; deleted_at: string | null; written: string }>;
  updatedVariations: Array<{ id: string; exercise: string; data_json: string; deleted_at: string | null; written: string }>;
  /** The flashcards the new sentences brought (absent in batches saved before the cards existed). */
  createdCards?: string[];
}

export const emptyItemsUndo = (): ItemsUndo => ({ createdItems: [], createdVariations: [], createdLinks: [], updatedItems: [], updatedVariations: [], createdCards: [] });

/** The fronts the list already has, without bold marks, so a sentence never brings a card the list already has. */
async function cardFrontsOf(listId: string): Promise<Set<string>> {
  const rows = await (await openLocalDatabase()).select<Array<{ term: string }>>("SELECT term FROM flashcards WHERE list_id = $1 AND deleted_at IS NULL", [listId]);
  return new Set(rows.map((row) => plainCardText(row.term)));
}

/** Writes the prepared items that change into a list, inside the caller's transaction, noting in undo what it did. */
export async function writePreparedItems(tx: LocalTransaction, listId: string, prepared: Prepared[], origin: string, undo: ItemsUndo = emptyItemsUndo()): Promise<void> {
  const fronts = prepared.some((entry) => entry.plan.status !== "unchanged") ? await cardFrontsOf(listId) : new Set<string>();
  undo.createdCards ??= [];
  for (const { item, existing, storedVariations, storedLinks, plan } of prepared) {
    if (plan.status === "unchanged") continue;
    const itemId = existing?.id ?? newId();
    if (!existing) {
      await tx.execute(
        "INSERT INTO knowledge_items (id, owner_id, list_id, kit_id, external_id, title, fields_json, tags_json, origin_json) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
        [itemId, OWNER, listId, GRAMMAR_KIT_ID, item.id, titleOf(item), JSON.stringify(fieldsOf(item)), JSON.stringify(item.tags), origin],
      );
      undo.createdItems.push(itemId);
    } else {
      const fields = JSON.stringify(importedFields(item, existing.fields_json));
      await tx.execute(
        "UPDATE knowledge_items SET title = $1, fields_json = $2, tags_json = $3, origin_json = $4, deleted_at = NULL WHERE id = $5 AND owner_id = $6",
        [titleOf(item), fields, JSON.stringify(item.tags), origin, itemId, OWNER],
      );
      undo.updatedItems.push({ id: itemId, title: existing.title, fields_json: existing.fields_json, tags_json: existing.tags_json, origin_json: existing.origin_json ?? null, deleted_at: existing.deleted_at, written: fields });
    }
    for (const incoming of item.variacoes) {
      const stored = storedVariations.get(incoming.id);
      const variation = importedVariation(incoming, stored?.data_json);
      const data = JSON.stringify(variation);
      if (!stored) {
        const variationId = newId();
        await tx.execute("INSERT INTO item_variations (id, item_id, external_id, exercise, data_json) VALUES ($1, $2, $3, $4, $5)", [variationId, itemId, variation.id, variation.exercicio, data]);
        if (existing) undo.createdVariations.push(variationId);
        const card = cardFromVariation(item, variation);
        const front = plainCardText(card.term);
        if (front && !fronts.has(front)) {
          fronts.add(front);
          const cardId = newId();
          await insertLocalCard(tx, { id: cardId, list_id: listId, owner_id: OWNER, term: card.term, translation: card.translation, hint: card.hint, short_explanation: card.short_explanation });
          undo.createdCards.push(cardId);
        }
      } else if (stable(parseJson(stored.data_json, null)) !== stable(variation) || stored.deleted_at) {
        await tx.execute("UPDATE item_variations SET exercise = $1, data_json = $2, deleted_at = NULL WHERE id = $3", [variation.exercicio, data, stored.id]);
        undo.updatedVariations.push({ id: stored.id, exercise: stored.exercise, data_json: stored.data_json, deleted_at: stored.deleted_at, written: data });
      }
    }
    for (const link of item.links) {
      if (storedLinks.has(`${link.alvo}\u0000${link.tipo}`)) continue;
      const linkId = newId();
      await tx.execute("INSERT OR IGNORE INTO item_links (id, item_id, target_external_id, kind) VALUES ($1, $2, $3, $4)", [linkId, itemId, link.alvo, link.tipo]);
      if (existing) undo.createdLinks.push(linkId);
    }
  }
}

export const importOrigin = () => JSON.stringify({ contrato: GRAMMAR_CONTRACT_ID, importado_em: new Date().toISOString() });

/**
 * Imports the valid items of a file into a list: new ones are made, ones with a known id are updated, nothing is
 * duplicated. Variations and links the file does not mention are kept. With dryRun it only says what would happen.
 * A file with errors writes nothing unless the caller accepts a partial import.
 */
export async function importGrammarItems(listId: string, validation: GrammarValidation, options: { dryRun?: boolean; allowPartial?: boolean } = {}): Promise<ImportResult> {
  const { plan, prepared } = await prepare(listId, validation);
  const base: ImportResult = { ...plan, applied: false };
  if (options.dryRun) return { ...base, reason: "dry_run" };
  if (plan.problems.length && prepared.length === 0) return { ...base, reason: "Nenhum item pôde ser importado." };
  if (validation.errors.length > 0 && !options.allowPartial) return { ...base, reason: "O arquivo tem erros; corrija-os ou aceite importar só o que está válido." };
  const work = prepared.filter((entry) => entry.plan.status !== "unchanged");
  if (work.length === 0) return { ...base, applied: true, reason: "Nada mudou." };

  await withLocalTransaction((tx) => writePreparedItems(tx, listId, work, importOrigin()));
  return { ...base, applied: true };
}

/** Sends one sentence of a rule to the trash (the editor removes it). An import of the same id brings it back. */
export async function trashStudyVariation(variationId: string): Promise<void> {
  await (await openLocalDatabase()).execute("UPDATE item_variations SET deleted_at = datetime('now') WHERE id = $1 AND deleted_at IS NULL", [variationId]);
}

/** Sends an item to the trash. It comes back with restoreStudyItem or with an import of the same id. */
export async function trashStudyItem(itemId: string): Promise<void> {
  await (await openLocalDatabase()).execute("UPDATE knowledge_items SET deleted_at = datetime('now') WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL", [OWNER, itemId]);
}

/** Sets the picture of a rule, or removes it with null. The rest of the rule is kept as it is. */
export async function setStudyItemImage(itemId: string, image: string | null): Promise<void> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ fields_json: string }>>("SELECT fields_json FROM knowledge_items WHERE owner_id = $1 AND id = $2", [OWNER, itemId]);
  if (rows.length === 0) throw new Error("Não achei esta regra.");
  const fields = parseJson<Record<string, unknown>>(rows[0].fields_json, {});
  if (image && image.trim()) fields.imagem = image.trim();
  else delete fields.imagem;
  await db.execute("UPDATE knowledge_items SET fields_json = $1 WHERE owner_id = $2 AND id = $3", [JSON.stringify(fields), OWNER, itemId]);
}

/**
 * The detailed explanation the student opens with "Entender" after answering a sentence: set, replaced, or removed with
 * null or "". On one sentence, or on a section of the rule (used by every sentence of the section that has none).
 */
export async function setVariationDeepDive(variationId: string, text: string | null): Promise<void> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ data_json: string }>>(
    "SELECT v.data_json FROM item_variations v JOIN knowledge_items k ON k.id = v.item_id WHERE v.id = $1 AND k.owner_id = $2",
    [variationId, OWNER],
  );
  if (rows.length === 0) throw new Error("Não achei esta frase.");
  const data = parseJson<Record<string, unknown>>(rows[0].data_json, {});
  const clean = text?.trim() ?? "";
  if (clean) data.aprofundamento = clean;
  else delete data.aprofundamento;
  await db.execute("UPDATE item_variations SET data_json = $1 WHERE id = $2", [JSON.stringify(data), variationId]);
}

/** A change to the pedagogical fields of one sentence: a value sets the field, null removes it, absent keeps it. */
export type PedagogyPatch = { [K in keyof ActivityPedagogy]?: ActivityPedagogy[K] | null } & { aceitas?: string[] | null; explicacao?: string | null };

/**
 * Sets the statement, intention, structure, conditions, contrasts, other right answers or short explanation of one
 * sentence, keeping everything else. Returns the sentence before and after, for the caller to check and to undo.
 * The answer key itself (frase, resposta, erro, correcao, correta) never changes here: that goes through an import.
 */
export async function setVariationPedagogy(variationId: string, patch: PedagogyPatch): Promise<{ before: GrammarVariation; after: GrammarVariation }> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ data_json: string }>>(
    "SELECT v.data_json FROM item_variations v JOIN knowledge_items k ON k.id = v.item_id WHERE v.id = $1 AND k.owner_id = $2 AND v.deleted_at IS NULL",
    [variationId, OWNER],
  );
  if (rows.length === 0) throw new Error("Não achei esta frase.");
  const before = parseJson<GrammarVariation>(rows[0].data_json, {} as GrammarVariation);
  const data = { ...before } as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const empty = value === null || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && value.length === 0);
    if (key === "aceitas" && before.exercicio === "lacuna") { data.aceitas = empty ? [] : value; continue; }
    if (empty) delete data[key];
    else data[key] = typeof value === "string" ? value.trim() : value;
  }
  const after = data as unknown as GrammarVariation;
  await db.execute("UPDATE item_variations SET data_json = $1 WHERE id = $2", [JSON.stringify(after), variationId]);
  return { before, after };
}

export async function setSectionDeepDive(itemId: string, sectionId: string, text: string | null): Promise<void> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ fields_json: string }>>("SELECT fields_json FROM knowledge_items WHERE owner_id = $1 AND id = $2", [OWNER, itemId]);
  if (rows.length === 0) throw new Error("Não achei esta regra.");
  const fields = parseJson<{ secoes?: GrammarSection[] } & Record<string, unknown>>(rows[0].fields_json, {});
  const section = fields.secoes?.find((entry) => entry.id === sectionId);
  if (!section) throw new Error(`A regra não tem a seção "${sectionId}".`);
  const clean = text?.trim() ?? "";
  if (clean) section.aprofundamento = clean;
  else delete section.aprofundamento;
  await db.execute("UPDATE knowledge_items SET fields_json = $1 WHERE owner_id = $2 AND id = $3", [JSON.stringify(fields), OWNER, itemId]);
}

export async function restoreStudyItem(itemId: string): Promise<void> {
  await (await openLocalDatabase()).execute("UPDATE knowledge_items SET deleted_at = NULL WHERE owner_id = $1 AND id = $2", [OWNER, itemId]);
}

/** One answer of the student. Reusing an operation id records it once. */
export async function recordItemReview(input: { itemId: string; variationId: string | null; exercise: GrammarExercise; correct: boolean; detail?: Record<string, unknown>; operationId?: string }): Promise<void> {
  await (await openLocalDatabase()).execute(
    "INSERT OR IGNORE INTO item_review_events (id, operation_id, owner_id, item_id, variation_id, exercise, correct, detail_json) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    [newId(), input.operationId ?? newId(), OWNER, input.itemId, input.variationId, input.exercise, input.correct ? 1 : 0, input.detail ? JSON.stringify(input.detail) : null],
  );
}

/** For each item, the variations answered most recently, newest first: what a new draw avoids repeating. */
export async function recentVariationIds(itemIds: string[], perItem = 6): Promise<Map<string, string[]>> {
  const db = await openLocalDatabase();
  const result = new Map<string, string[]>();
  for (const part of chunks(itemIds)) {
    const rows = await db.select<Array<{ item_id: string; variation_id: string | null }>>(
      `SELECT item_id, variation_id FROM item_review_events WHERE owner_id = $1 AND item_id IN (${placeholders(part.length, 2)}) AND variation_id IS NOT NULL ORDER BY created_at DESC, rowid DESC`,
      [OWNER, ...part],
    );
    for (const row of rows) {
      const list = result.get(row.item_id) ?? [];
      if (list.length < perItem && row.variation_id) { list.push(row.variation_id); result.set(row.item_id, list); }
    }
  }
  return result;
}

/** How many of these items' sentences this person has answered at least once (the material's overall progress). */
export async function answeredVariationCount(itemIds: string[]): Promise<number> {
  const db = await openLocalDatabase();
  let total = 0;
  for (const part of chunks(itemIds)) {
    const rows = await db.select<Array<{ n: number }>>(
      `SELECT COUNT(DISTINCT variation_id) AS n FROM item_review_events WHERE owner_id = $1 AND item_id IN (${placeholders(part.length, 2)}) AND variation_id IS NOT NULL`,
      [OWNER, ...part],
    );
    total += Number(rows[0]?.n ?? 0);
  }
  return total;
}

/**
 * How many times each sentence of these items was answered (any exercise, any device: the history syncs). A round takes
 * the least answered sentences first, so every sentence of a bank comes once before any comes twice.
 */
export async function variationAnswerCounts(itemIds: string[]): Promise<Map<string, number>> {
  const db = await openLocalDatabase();
  const result = new Map<string, number>();
  for (const part of chunks(itemIds)) {
    const rows = await db.select<Array<{ variation_id: string; n: number }>>(
      `SELECT variation_id, COUNT(*) AS n FROM item_review_events WHERE owner_id = $1 AND item_id IN (${placeholders(part.length, 2)}) AND variation_id IS NOT NULL GROUP BY variation_id`,
      [OWNER, ...part],
    );
    for (const row of rows) result.set(row.variation_id, Number(row.n));
  }
  return result;
}

/** How a person has done with each item: answers and how many were right. */
export async function itemReviewStats(itemIds: string[]): Promise<Map<string, { answers: number; correct: number }>> {
  const db = await openLocalDatabase();
  const result = new Map<string, { answers: number; correct: number }>();
  for (const part of chunks(itemIds)) {
    const rows = await db.select<Array<{ item_id: string; answers: number; correct: number }>>(
      `SELECT item_id, COUNT(*) AS answers, SUM(correct) AS correct FROM item_review_events WHERE owner_id = $1 AND item_id IN (${placeholders(part.length, 2)}) GROUP BY item_id`,
      [OWNER, ...part],
    );
    for (const row of rows) result.set(row.item_id, { answers: Number(row.answers), correct: Number(row.correct ?? 0) });
  }
  return result;
}
