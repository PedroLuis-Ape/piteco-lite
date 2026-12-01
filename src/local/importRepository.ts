/**
 * Package import for the Windows personal edition, the local counterpart of the cloud import RPCs. One account, no
 * sign-in: everything is written to the local SQLite database in a single transaction, so a failure leaves nothing
 * behind. Rows follow the same shape as the cloud importer, because study and the library read them the same way.
 */
import { openLocalDatabase, withLocalTransaction, type LocalTransaction } from "./database";
import { cardIdentity as identity } from "../lib/cardIdentity";
import { getLanguageBaseCode } from "../lib/languageClassifier";
import { insertLocalCard } from "./cardWrites";
import { INSTITUTION_REQUIRED_MESSAGE } from "./libraryRepository";
import type { SmartCard, SmartImportList, SmartImportPackage, SmartLayer, SmartNormalCard, SmartWordHint } from "../features/smart-import/schema";

export type LocalCardConflict = "skip" | "replace" | "copy" | "error";

export type LocalFolderDestination = { mode: "create"; name: string } | { mode: "existing"; folderId: string };
export type LocalListDestination =
  | { mode: "create"; name: string }
  | { mode: "existing"; listId: string; strategy?: "append" | "replace"; consolidate?: boolean }
  | { mode: "skip" };

export interface LocalImportPlan {
  folders: Record<number, { folder: LocalFolderDestination; lists: Record<number, LocalListDestination> }>;
}

export interface LocalImportOptions {
  ownerId: string;
  smartPackage: SmartImportPackage;
  destinationPlan: LocalImportPlan;
  cardConflict: LocalCardConflict;
  institutionId?: string | null;
  onProgress?: (completed: number, total: number, label: string) => void;
}

export interface LocalImportReport {
  batch_id: string;
  request_id: string;
  status: "completed";
  package_name: string;
  folders_created: number;
  folders_reused: number;
  lists_created: number;
  lists_reused: number;
  lists_replaced: number;
  lists_skipped: number;
  cards_created: number;
  cards_updated: number;
  cards_skipped: number;
  layered_groups_created: number;
  glossary_created: number;
  glossary_updated: number;
  glossary_skipped: number;
  glossary_scope: "folder";
  target_scope: "personal";
  schema: "app-piteco-super-import";
  version: "2.0";
  /** Local-only destinations created or reused for each package entry; used to attach detached list files. */
  list_targets: Array<{ folder_index: number; list_index: number; list_id: string }>;
}

type CardColumns = {
  hint: string | null;
  example_text: string | null;
  example_translation: string | null;
  detailed_explanation: string | null;
  usage_notes: string | null;
  common_mistakes: string | null;
  short_explanation: string | null;
  word_hints_json: string | null;
  accepted_answers_en_json: string | null;
  image_url_a?: string | null;
  image_url_b?: string | null;
};

const CARD_COLUMN_NAMES: Array<keyof CardColumns> = [
  "hint", "example_text", "example_translation", "detailed_explanation", "usage_notes", "common_mistakes",
  "short_explanation", "word_hints_json", "accepted_answers_en_json",
];

type StoredCard = CardColumns & { id: string; term: string; translation: string; image_url_a: string | null; image_url_b: string | null };
type StoredGlossary = { id: string; original_text: string; translated_text: string | null; lang_a: string | null };

interface UndoRecord {
  ownerId: string;
  createdFolders: string[];
  createdLists: string[];
  createdCards: string[];
  removedCards: string[];
  updatedCards: StoredCard[];
  updatedListImages: Array<{ id: string; study_image_ref: string | null }>;
  createdGlossary: string[];
  updatedGlossary: StoredGlossary[];
  addedDocuments: Array<{ id: string; sha256: string }>;
}

// A batch can be undone from the screen that made it. Afterwards its cards are ordinary cards.
const undoRecords = new Map<string, UndoRecord>();

function newId(): string {
  return crypto.randomUUID();
}

function clean(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function wordHintsForRow(hints: SmartWordHint[] | undefined): unknown[] {
  return (hints ?? []).map((hint) => ({
    text: hint.text,
    translation: hint.translation,
    ...(clean(hint.note) ? { note: clean(hint.note) } : {}),
    side: hint.side ?? "A",
    occurrence: hint.occurrence ?? "all",
    ...(hint.start_index !== undefined ? { startIndex: hint.start_index } : {}),
    ...(hint.end_index !== undefined ? { endIndex: hint.end_index } : {}),
    ...(hint.scope ? { scope: hint.scope } : {}),
    ...(hint.kind ? { kind: hint.kind } : {}),
    ...(clean(hint.expression) ? { expression: clean(hint.expression) } : {}),
    ...(hint.segments ? { segments: hint.segments } : {}),
  }));
}

function cardColumns(card: SmartNormalCard | SmartLayer): CardColumns {
  const hints = wordHintsForRow(card.word_hints);
  const observation = clean(card.short_observation);
  return {
    hint: clean(card.hint),
    example_text: clean(card.example),
    example_translation: clean(card.example_translation),
    detailed_explanation: clean(card.detailed_explanation),
    usage_notes: clean(card.usage_notes),
    common_mistakes: clean(card.common_mistakes),
    short_explanation: observation,
    word_hints_json: hints.length > 0 ? JSON.stringify(hints) : null,
    accepted_answers_en_json: observation ? JSON.stringify([observation]) : null,
    ...(card.image_a !== undefined ? { image_url_a: card.image_a } : {}),
    ...(card.image_b !== undefined ? { image_url_b: card.image_b } : {}),
  };
}

function playableCount(list: SmartImportList): number {
  return list.cards.reduce((total: number, card: SmartCard) => total + (card.type === "normal" ? 1 : card.layers.length), 0);
}

function chunks<T>(values: T[], size = 500): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}

async function insertCard(
  tx: LocalTransaction,
  input: { id: string; listId: string; ownerId: string; term: string; translation: string; columns: Partial<CardColumns>; groupId: string; parentId: string | null; layerIndex: number | null },
): Promise<void> {
  await insertLocalCard(tx, {
    id: input.id,
    list_id: input.listId,
    owner_id: input.ownerId,
    term: input.term,
    translation: input.translation,
    status_group_uid: input.groupId,
    parent_card_id: input.parentId,
    layer_index: input.layerIndex,
    ...input.columns,
  });
}

async function updateCard(tx: LocalTransaction, id: string, ownerId: string, columns: CardColumns): Promise<void> {
  const entries: Array<[string, unknown]> = CARD_COLUMN_NAMES.map((name) => [name, columns[name]]);
  if (columns.image_url_a !== undefined) entries.push(["image_url_a", columns.image_url_a]);
  if (columns.image_url_b !== undefined) entries.push(["image_url_b", columns.image_url_b]);
  await tx.execute(
    `UPDATE flashcards SET ${entries.map(([name], index) => `${name} = $${index + 3}`).join(", ")}, updated_at = datetime('now') WHERE id = $1 AND owner_id = $2`,
    [id, ownerId, ...entries.map(([, value]) => value)],
  );
}

function alternativesOf(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === "string") : [];
  } catch {
    return value.split(",").map((entry) => entry.trim()).filter(Boolean);
  }
}

const SELECT_CARD_COLUMNS = `id, term, translation, ${CARD_COLUMN_NAMES.join(", ")}, image_url_a, image_url_b`;

/** Writes the package in one transaction and returns the same report as the cloud importer. */
export async function importPackageLocally(options: LocalImportOptions): Promise<LocalImportReport> {
  const { ownerId, smartPackage, destinationPlan, cardConflict } = options;
  const db = await openLocalDatabase();
  const totalCards = smartPackage.package.folders.reduce(
    (sum, folder) => sum + folder.lists.reduce((inner, list) => inner + playableCount(list), 0),
    0,
  );

  // Everything the plan points at is read before the write lock is taken.
  const targetListIds = new Set<string>();
  const targetFolderIds = new Set<string>();
  smartPackage.package.folders.forEach((_folder, folderIndex) => {
    const plan = destinationPlan.folders[folderIndex];
    if (plan?.folder.mode === "existing") targetFolderIds.add(plan.folder.folderId);
    for (const list of Object.values(plan?.lists ?? {})) if (list.mode === "existing") targetListIds.add(list.listId);
  });
  const liveCards = new Map<string, StoredCard[]>();
  const liveListImages = new Map<string, string | null>();
  for (const listId of targetListIds) {
    const owned = await db.select<Array<{ folder_id: string | null; study_image_ref: string | null }>>(
      "SELECT folder_id,study_image_ref FROM lists WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL LIMIT 1",
      [listId, ownerId],
    );
    if (owned.length === 0) throw new Error("A lista de destino não existe mais.");
    liveListImages.set(listId, owned[0].study_image_ref ?? null);
    liveCards.set(listId, await db.select<StoredCard[]>(
      `SELECT ${SELECT_CARD_COLUMNS} FROM flashcards WHERE list_id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
      [listId, ownerId],
    ));
  }
  // One dictionary per institution, read once and kept current as this import adds to it.
  const dictionaries = new Map<string, StoredGlossary[]>();
  const dictionaryOf = async (institutionId: string): Promise<StoredGlossary[]> => {
    let rows = dictionaries.get(institutionId);
    if (!rows) {
      rows = await db.select<StoredGlossary[]>(
        "SELECT id, original_text, translated_text, lang_a FROM account_glossary WHERE institution_id = $1 AND owner_id = $2 AND COALESCE(is_active, 1) <> 0",
        [institutionId, ownerId],
      );
      dictionaries.set(institutionId, rows);
    }
    return rows;
  };
  const folderInstitutions = new Map<string, string | null>();
  for (const folderId of targetFolderIds) {
    const rows = await db.select<Array<{ institution_id: string | null }>>(
      "SELECT institution_id FROM folders WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL LIMIT 1",
      [folderId, ownerId],
    );
    if (rows.length === 0) throw new Error("A pasta de destino não existe mais.");
    folderInstitutions.set(folderId, rows[0].institution_id ?? null);
  }

  const undo: UndoRecord = { ownerId, createdFolders: [], createdLists: [], createdCards: [], removedCards: [], updatedCards: [], updatedListImages: [], createdGlossary: [], updatedGlossary: [], addedDocuments: [] };
  const report: LocalImportReport = {
    batch_id: newId(),
    request_id: newId(),
    status: "completed",
    package_name: smartPackage.package.name,
    folders_created: 0, folders_reused: 0,
    lists_created: 0, lists_reused: 0, lists_replaced: 0, lists_skipped: 0,
    cards_created: 0, cards_updated: 0, cards_skipped: 0, layered_groups_created: 0,
    glossary_created: 0, glossary_updated: 0, glossary_skipped: 0,
    glossary_scope: "folder",
    target_scope: "personal",
    schema: "app-piteco-super-import",
    version: "2.0",
    list_targets: [],
  };

  let done = 0;
  const step = (label: string) => {
    done += 1;
    if (done % 50 === 0 || done === totalCards) options.onProgress?.(done, totalCards, label);
  };

  await withLocalTransaction(async (tx) => {
    for (const [folderIndex, folder] of smartPackage.package.folders.entries()) {
      const folderPlan = destinationPlan.folders[folderIndex];
      if (!folderPlan) throw new Error(`Destino da pasta ${folder.name} não definido.`);
      const importable = folder.lists.some((_list, listIndex) => folderPlan.lists[listIndex] && folderPlan.lists[listIndex].mode !== "skip");

      let folderId: string | null = null;
      let institutionId: string | null = options.institutionId ?? null;
      if (folderPlan.folder.mode === "existing") {
        folderId = folderPlan.folder.folderId;
        institutionId = folderInstitutions.get(folderId) ?? null;
        report.folders_reused += 1;
      } else if (importable) {
        if (!institutionId) throw new Error(INSTITUTION_REQUIRED_MESSAGE);
        const first = folder.lists[0];
        folderId = newId();
        await tx.execute(
          "INSERT INTO folders (id, owner_id, title, description, institution_id, lang_a, lang_b, labels_a, labels_b, study_type, tts_enabled) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
          [folderId, ownerId, folderPlan.folder.name.trim(), clean(folder.description), institutionId, first.front_language, first.back_language, clean(first.label_a), clean(first.label_b), first.study_type, first.tts_enabled ? 1 : 0],
        );
        undo.createdFolders.push(folderId);
        report.folders_created += 1;
      }

      const glossary = institutionId ? await dictionaryOf(institutionId) : [];

      for (const [listIndex, list] of folder.lists.entries()) {
        const listPlan = folderPlan.lists[listIndex];
        if (!listPlan) throw new Error(`Destino da lista ${list.name} não definido.`);
        if (listPlan.mode === "skip" || !folderId) {
          report.lists_skipped += 1;
          continue;
        }

        let listId: string;
        const seen = new Map<string, StoredCard>();
        if (listPlan.mode === "create") {
          listId = newId();
          await tx.execute(
            "INSERT INTO lists (id, owner_id, folder_id, title, description, lang_a, lang_b, labels_a, labels_b, study_type, primary_side, tts_enabled, institution_id, study_image_ref) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)",
            [listId, ownerId, folderId, listPlan.name.trim(), clean(list.description), list.front_language, list.back_language, clean(list.label_a), clean(list.label_b), list.study_type, list.primary_side, list.tts_enabled ? 1 : 0, institutionId, list.list_image ?? null],
          );
          liveListImages.set(listId, list.list_image ?? null);
          undo.createdLists.push(listId);
          liveCards.set(listId, []);
          report.lists_created += 1;
        } else {
          listId = listPlan.listId;
          const current = liveCards.get(listId) ?? [];
          if (listPlan.strategy === "replace") {
            for (const part of chunks(current.map((card) => card.id))) {
              await tx.execute(
                `UPDATE flashcards SET deleted_at = datetime('now') WHERE owner_id = $1 AND id IN (${part.map((_, index) => `$${index + 2}`).join(", ")})`,
                [ownerId, ...part],
              );
            }
            undo.removedCards.push(...current.map((card) => card.id));
            liveCards.set(listId, []);
            report.lists_replaced += 1;
          } else {
            report.lists_reused += 1;
          }
        }
        report.list_targets.push({ folder_index: folderIndex, list_index: listIndex, list_id: listId });
        if (listPlan.mode === "existing" && list.list_image !== undefined) {
          const previous = liveListImages.get(listId) ?? null;
          if (previous !== list.list_image) {
            undo.updatedListImages.push({ id: listId, study_image_ref: previous });
            await tx.execute(
              "UPDATE lists SET study_image_ref=$1,updated_at=datetime('now') WHERE id=$2 AND owner_id=$3 AND deleted_at IS NULL",
              [list.list_image, listId, ownerId],
            );
            liveListImages.set(listId, list.list_image);
          }
        }
        for (const card of liveCards.get(listId) ?? []) seen.set(identity(card.term, card.translation), card);

        // Returns false when the conflict policy leaves this card out.
        const shouldCreate = async (card: SmartNormalCard | SmartLayer): Promise<boolean> => {
          const existing = seen.get(identity(card.front, card.back));
          if (!existing || cardConflict === "copy") return true;
          if (cardConflict === "error") throw new Error(`Card duplicado: ${card.front}`);
          if (cardConflict === "skip") {
            report.cards_skipped += 1;
            return false;
          }
          undo.updatedCards.push(existing);
          await updateCard(tx, existing.id, ownerId, cardColumns(card));
          report.cards_updated += 1;
          return false;
        };
        const remember = (id: string, card: SmartNormalCard | SmartLayer) => {
          undo.createdCards.push(id);
          const stored: StoredCard = {
            id,
            term: card.front,
            translation: card.back,
            ...cardColumns(card),
            image_url_a: card.image_a ?? null,
            image_url_b: card.image_b ?? null,
          };
          seen.set(identity(card.front, card.back), stored);
          // Two lists of the package can go into the same existing list: the second must see what the first added.
          liveCards.set(listId, [...(liveCards.get(listId) ?? []), stored]);
          report.cards_created += 1;
        };

        for (const card of list.cards) {
          if (card.type === "normal") {
            if (await shouldCreate(card)) {
              const id = newId();
              await insertCard(tx, { id, listId, ownerId, term: card.front, translation: card.back, columns: cardColumns(card), groupId: id, parentId: null, layerIndex: null });
              remember(id, card);
            }
            step("Gravando cards");
            continue;
          }
          let parentId: string | null = null;
          for (const [layerIndex, layer] of card.layers.entries()) {
            if (await shouldCreate(layer)) {
              if (!parentId) {
                parentId = newId();
                await insertCard(tx, { id: parentId, listId, ownerId, term: card.group_title.trim(), translation: layer.back, columns: {}, groupId: parentId, parentId: null, layerIndex: null });
                undo.createdCards.push(parentId);
                report.layered_groups_created += 1;
              }
              const id = newId();
              await insertCard(tx, { id, listId, ownerId, term: layer.front, translation: layer.back, columns: cardColumns(layer), groupId: parentId, parentId, layerIndex });
              remember(id, layer);
            }
            step("Gravando cards");
          }
        }

        for (const entry of list.glossary) {
          // A dictionary belongs to an institution: a folder without one (left from an old version) has nowhere to put it.
          if (entry.active === false || !institutionId) {
            report.glossary_skipped += 1;
            continue;
          }
          const key = entry.term.trim().toLocaleLowerCase();
          const sameLanguage = getLanguageBaseCode(list.front_language) === getLanguageBaseCode(list.back_language);
          const termLanguage = getLanguageBaseCode((entry.side ?? "A") === "B" ? list.back_language : list.front_language) || null;
          const meaningLanguage = getLanguageBaseCode((entry.side ?? "A") === "B" ? list.front_language : list.back_language) || null;
          const existing = glossary.find((row) => row.original_text.trim().toLocaleLowerCase() === key && (!row.lang_a || !termLanguage || row.lang_a === termLanguage));
          if (!existing) {
            const id = newId();
            await tx.execute(
              "INSERT INTO account_glossary (id, owner_id, original_text, translated_text, note, side, is_active, institution_id, lang_a, lang_b, kind, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, 'A', 1, $6, $7, $8, $9, datetime('now'), datetime('now'))",
              [id, ownerId, entry.term, entry.translation, clean(entry.note), institutionId, termLanguage, meaningLanguage, sameLanguage ? "concept" : "translation"],
            );
            glossary.push({ id, original_text: entry.term, translated_text: entry.translation, lang_a: termLanguage });
            undo.createdGlossary.push(id);
            report.glossary_created += 1;
            continue;
          }
          const known = String(existing.translated_text ?? "").split(",").map((value) => value.trim().toLocaleLowerCase());
          if (known.includes(entry.translation.trim().toLocaleLowerCase())) {
            report.glossary_skipped += 1;
            continue;
          }
          // A different translation never replaces the stored one: it is kept beside it.
          undo.updatedGlossary.push({ ...existing });
          existing.translated_text = [existing.translated_text, entry.translation].filter(Boolean).join(", ");
          await tx.execute(
            "UPDATE account_glossary SET translated_text = $1, updated_at = datetime('now') WHERE id = $2 AND owner_id = $3",
            [existing.translated_text, existing.id, ownerId],
          );
          report.glossary_updated += 1;
        }
      }
    }
  });

  undoRecords.set(report.batch_id, undo);
  options.onProgress?.(totalCards, totalCards, "Importação concluída");
  return report;
}

/** Reverts a batch made in this run of the app. Cards return to the state they had before it, soft-deleted like any other. */
export async function undoLocalImport(batchId: string): Promise<void> {
  const record = undoRecords.get(batchId);
  if (!record) throw new Error("Esta importação não pode mais ser desfeita. Exclua os cards pela lista.");
  const { ownerId } = record;
  const softDelete = async (tx: LocalTransaction, table: string, ids: string[]) => {
    for (const part of chunks(ids)) {
      await tx.execute(
        `UPDATE ${table} SET deleted_at = datetime('now') WHERE owner_id = $1 AND id IN (${part.map((_, index) => `$${index + 2}`).join(", ")})`,
        [ownerId, ...part],
      );
    }
  };
  for (const document of record.addedDocuments) {
    const rows = await (await openLocalDatabase()).select<Array<{ sha256: string }>>(
      "SELECT sha256 FROM list_documents WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL", [ownerId, document.id],
    );
    if (rows[0] && rows[0].sha256 !== document.sha256) throw new Error("Um PDF anexado foi substituído depois da importação. Nada foi desfeito para preservar a alteração.");
  }
  await withLocalTransaction(async (tx) => {
    for (const document of record.addedDocuments) {
      await tx.execute("UPDATE list_documents SET deleted_at=datetime('now') WHERE owner_id=$1 AND id=$2 AND sha256=$3 AND deleted_at IS NULL", [ownerId, document.id, document.sha256]);
    }
    await softDelete(tx, "flashcards", record.createdCards);
    await softDelete(tx, "lists", record.createdLists);
    await softDelete(tx, "folders", record.createdFolders);
    for (const part of chunks(record.removedCards)) {
      await tx.execute(
        `UPDATE flashcards SET deleted_at = NULL WHERE owner_id = $1 AND id IN (${part.map((_, index) => `$${index + 2}`).join(", ")})`,
        [ownerId, ...part],
      );
    }
    for (const card of [...record.updatedCards].reverse()) await updateCard(tx, card.id, ownerId, card);
    for (const part of chunks(record.createdGlossary)) {
      await tx.execute(
        `DELETE FROM account_glossary WHERE owner_id = $1 AND id IN (${part.map((_, index) => `$${index + 2}`).join(", ")})`,
        [ownerId, ...part],
      );
    }
    for (const entry of [...record.updatedGlossary].reverse()) {
      await tx.execute(
        "UPDATE account_glossary SET translated_text = $1, updated_at = datetime('now') WHERE id = $2 AND owner_id = $3",
        [entry.translated_text, entry.id, ownerId],
      );
    }
    for (const image of [...record.updatedListImages].reverse()) {
      await tx.execute(
        "UPDATE lists SET study_image_ref=$1,updated_at=datetime('now') WHERE id=$2 AND owner_id=$3",
        [image.study_image_ref, image.id, ownerId],
      );
    }
  });
  undoRecords.delete(batchId);
}

/** Adds only associations created by an imported package to its in-memory undo record. The content-addressed file stays shared. */
export function recordLocalImportDocumentAssociation(batchId: string, document: { id: string; sha256: string }): void {
  const record = undoRecords.get(batchId);
  if (!record) return;
  if (!record.addedDocuments.some((entry) => entry.id === document.id)) record.addedDocuments.push(document);
}

/** How many live cards of the account already use each term, by the importer's normalized term. */
export async function countLocalTermDuplicates(ownerId: string, normalizedTerms: Set<string>, normalize: (value: string) => string): Promise<Record<string, number>> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ term: string }>>(
    "SELECT term FROM flashcards WHERE owner_id = $1 AND deleted_at IS NULL",
    [ownerId],
  );
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const key = normalize(row.term);
    if (normalizedTerms.has(key)) counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
