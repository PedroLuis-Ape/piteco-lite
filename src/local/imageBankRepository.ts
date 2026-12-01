import { openLocalDatabase } from "./database";
import { parseStudyImageReference } from "./studyImageReference";

const OWNER = "local-admin";
const CHUNK = 80;

export type ImageBankScope = { kind: "list" | "folder"; id: string };
export type ImageAssociationKind = "list-global" | "card" | "advanced-rule";

export interface ImageAssociation {
  key: string;
  kind: ImageAssociationKind;
  entityId: string;
  listId: string;
  listTitle: string;
  folderTitle: string;
  label: string;
  slot: "global" | "A" | "B" | "rule";
  reference: string;
  sha256: string | null;
  localFormat: string | null;
  transferState: string;
  attempts: number;
  layerIndex: number | null;
}

export interface ImageBankList {
  id: string;
  title: string;
  folderTitle: string;
  studyImageRef: string | null;
}

export interface ImageBankSnapshot {
  lists: ImageBankList[];
  associations: ImageAssociation[];
  total: number;
  offset: number;
  limit: number;
}

export interface ImageBankTarget {
  kind: "card" | "advanced-rule";
  id: string;
  listId: string;
  listTitle: string;
  slot: "A" | "B" | "rule";
  label: string;
}

interface ListRow { id: string; title: string; folder_id: string | null; folder_title: string | null; study_image_ref: string | null }
interface RefRow { kind: ImageAssociationKind; entityId: string; listId: string; listTitle: string; folderTitle: string; label: string; slot: ImageAssociation["slot"]; reference: string; layerIndex: number | null }

function parseObject(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try { const parsed: unknown = JSON.parse(value); return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}; }
  catch { return {}; }
}

async function scopedLists(scope: ImageBankScope, includeSubfolders: boolean): Promise<ListRow[]> {
  const db = await openLocalDatabase();
  if (scope.kind === "list") {
    return db.select<ListRow[]>(
      `SELECT l.id,l.title,l.folder_id,f.title AS folder_title,l.study_image_ref
         FROM lists l LEFT JOIN folders f ON f.id=l.folder_id
        WHERE l.owner_id=$1 AND l.id=$2 AND l.deleted_at IS NULL`,
      [OWNER, scope.id],
    );
  }
  const folderFilter = includeSubfolders
    ? `WITH RECURSIVE scope_folders(id) AS (
         SELECT id FROM folders WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL
         UNION ALL SELECT f.id FROM folders f JOIN scope_folders s ON f.parent_id=s.id
          WHERE f.owner_id=$1 AND f.deleted_at IS NULL
       )`
    : `WITH scope_folders(id) AS (SELECT id FROM folders WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL)`;
  return db.select<ListRow[]>(
    `${folderFilter}
     SELECT l.id,l.title,l.folder_id,f.title AS folder_title,l.study_image_ref
       FROM lists l LEFT JOIN folders f ON f.id=l.folder_id
      WHERE l.owner_id=$1 AND l.deleted_at IS NULL AND l.folder_id IN (SELECT id FROM scope_folders)
      ORDER BY f.title COLLATE NOCASE,l.order_index,l.title COLLATE NOCASE`,
    [OWNER, scope.id],
  );
}

function inClause(count: number, start = 1) { return Array.from({ length: count }, (_, i) => `$${i + start}`).join(","); }

async function associationRows(lists: ListRow[]): Promise<RefRow[]> {
  const db = await openLocalDatabase();
  const result: RefRow[] = [];
  for (const part of Array.from({ length: Math.ceil(lists.length / CHUNK) }, (_, i) => lists.slice(i * CHUNK, (i + 1) * CHUNK))) {
    const ids = part.map((list) => list.id);
    if (!ids.length) continue;
    const placeholders = inClause(ids.length, 2);
    const listById = new Map(part.map((list) => [list.id, list]));
    const cards = await db.select<Array<{ id: string; list_id: string; term: string; translation: string; parent_card_id: string | null; layer_index: number | null; image_url_a: string | null; image_url_b: string | null }>>(
      `SELECT id,list_id,term,translation,parent_card_id,layer_index,image_url_a,image_url_b
         FROM flashcards WHERE owner_id=$1 AND deleted_at IS NULL AND list_id IN (${placeholders})
        ORDER BY list_id,COALESCE(layer_index,0),created_at,rowid`, [OWNER, ...ids],
    );
    for (const card of cards) {
      const list = listById.get(card.list_id)!;
      const layer = card.parent_card_id ? ` · camada ${Number(card.layer_index ?? 0) + 1}` : "";
      const label = `${card.term} ↔ ${card.translation}${layer}`;
      for (const [slot, reference] of [["A", card.image_url_a], ["B", card.image_url_b]] as const) {
        if (reference) result.push({ kind: "card", entityId: card.id, listId: list.id, listTitle: list.title, folderTitle: list.folder_title ?? "", label, slot, reference, layerIndex: card.layer_index });
      }
    }
    const rules = await db.select<Array<{ id: string; list_id: string; title: string; fields_json: string }>>(
      `SELECT id,list_id,title,fields_json FROM knowledge_items
        WHERE owner_id=$1 AND deleted_at IS NULL AND list_id IN (${placeholders}) ORDER BY list_id,created_at,rowid`,
      [OWNER, ...ids],
    );
    for (const rule of rules) {
      const fields = parseObject(rule.fields_json);
      const reference = typeof fields.imagem === "string" ? fields.imagem : typeof fields.image === "string" ? fields.image : "";
      if (!reference) continue;
      const list = listById.get(rule.list_id)!;
      result.push({ kind: "advanced-rule", entityId: rule.id, listId: list.id, listTitle: list.title, folderTitle: list.folder_title ?? "", label: String(fields.regra ?? rule.title), slot: "rule", reference, layerIndex: null });
    }
    for (const list of part) if (list.study_image_ref) {
      result.push({ kind: "list-global", entityId: list.id, listId: list.id, listTitle: list.title, folderTitle: list.folder_title ?? "", label: list.title, slot: "global", reference: list.study_image_ref, layerIndex: null });
    }
  }
  return result;
}

export async function readImageBank(
  scope: ImageBankScope,
  options: { includeSubfolders?: boolean; search?: string; kind?: "all" | "global" | "individual"; offset?: number; limit?: number } = {},
): Promise<ImageBankSnapshot> {
  const lists = await scopedLists(scope, options.includeSubfolders === true);
  const all = await associationRows(lists);
  const query = options.search?.trim().toLocaleLowerCase("pt-BR");
  const filtered = all.filter((row) => {
    if (options.kind === "global" && row.kind !== "list-global") return false;
    if (options.kind === "individual" && row.kind === "list-global") return false;
    return !query || `${row.label} ${row.listTitle} ${row.folderTitle} ${row.slot}`.toLocaleLowerCase("pt-BR").includes(query);
  });
  const offset = Math.max(0, Math.trunc(options.offset ?? 0));
  const limit = Math.min(100, Math.max(1, Math.trunc(options.limit ?? 30)));
  const page = filtered.slice(offset, offset + limit);
  const refs = [...new Set(page.map((row) => parseStudyImageReference(row.reference)?.hash).filter((hash): hash is string => Boolean(hash)))];
  const states = new Map<string, { state: string; attempt: number }>();
  const db = await openLocalDatabase();
  for (let at = 0; at < refs.length; at += CHUNK) {
    const part = refs.slice(at, at + CHUNK);
    const rows = await db.select<Array<{ hash: string; state: string; attempt: number }>>(
      `SELECT hash,state,attempt FROM image_transfer_queue WHERE owner_id=$1 AND direction='upload' AND hash IN (${inClause(part.length, 2)})`,
      [OWNER, ...part],
    );
    for (const row of rows) states.set(row.hash, { state: row.state, attempt: row.attempt });
  }
  return {
    lists: lists.map((list) => ({ id: list.id, title: list.title, folderTitle: list.folder_title ?? "", studyImageRef: list.study_image_ref })),
    total: filtered.length, offset, limit,
    associations: page.map((row) => {
      const image = parseStudyImageReference(row.reference);
      const status = image ? states.get(image.hash) : undefined;
      return {
        ...row, key: `${row.kind}:${row.entityId}:${row.slot}`,
        sha256: image?.hash ?? null, localFormat: image?.mime ?? null,
        transferState: status?.state ?? (image ? "not_queued" : "external"), attempts: status?.attempt ?? 0,
      };
    }),
  };
}

export async function readImageBankAll(scope: ImageBankScope, includeSubfolders = false): Promise<ImageAssociation[]> {
  const rows = await associationRows(await scopedLists(scope, includeSubfolders));
  return rows.map((row) => {
    const image = parseStudyImageReference(row.reference);
    return {
      ...row, key: `${row.kind}:${row.entityId}:${row.slot}`,
      sha256: image?.hash ?? null, localFormat: image?.mime ?? null,
      transferState: image ? "pending_or_verified" : "external", attempts: 0,
    };
  });
}

export async function searchImageBankTargets(
  scope: ImageBankScope,
  options: { includeSubfolders?: boolean; search?: string; limit?: number } = {},
): Promise<ImageBankTarget[]> {
  const lists = await scopedLists(scope, options.includeSubfolders === true);
  const db = await openLocalDatabase();
  const query = options.search?.trim() ?? "";
  const limit = Math.min(100, Math.max(1, Math.trunc(options.limit ?? 60)));
  const targets: ImageBankTarget[] = [];
  for (const part of Array.from({ length: Math.ceil(lists.length / CHUNK) }, (_, i) => lists.slice(i * CHUNK, (i + 1) * CHUNK))) {
    const ids = part.map((list) => list.id);
    if (!ids.length) continue;
    const placeholders = inClause(ids.length, 2);
    const cards = await db.select<Array<{ id: string; list_id: string; term: string; translation: string; parent_card_id: string | null; layer_index: number | null }>>(
      `SELECT id,list_id,term,translation,parent_card_id,layer_index FROM flashcards
        WHERE owner_id=$1 AND deleted_at IS NULL AND list_id IN (${placeholders})
          AND ($${ids.length + 2}='' OR term LIKE $${ids.length + 3} OR translation LIKE $${ids.length + 3})
        ORDER BY list_id,COALESCE(layer_index,0),created_at,rowid LIMIT $${ids.length + 4}`,
      [OWNER, ...ids, query, `%${query}%`, limit],
    );
    const listById = new Map(part.map((list) => [list.id, list]));
    for (const card of cards) {
      const list = listById.get(card.list_id)!;
      const layer = card.parent_card_id ? ` · camada ${Number(card.layer_index ?? 0) + 1}` : "";
      const base = `${card.term} ↔ ${card.translation}${layer}`;
      targets.push({ kind: "card", id: card.id, listId: list.id, listTitle: list.title, slot: "A", label: `${list.title} · ${base}` });
      targets.push({ kind: "card", id: card.id, listId: list.id, listTitle: list.title, slot: "B", label: `${list.title} · ${base}` });
    }
    if (targets.length >= limit) break;
    const rules = await db.select<Array<{ id: string; list_id: string; title: string; fields_json: string }>>(
      `SELECT id,list_id,title,fields_json FROM knowledge_items
        WHERE owner_id=$1 AND deleted_at IS NULL AND list_id IN (${placeholders})
          AND ($${ids.length + 2}='' OR title LIKE $${ids.length + 3} OR fields_json LIKE $${ids.length + 3})
        ORDER BY list_id,created_at,rowid LIMIT $${ids.length + 4}`,
      [OWNER, ...ids, query, `%${query}%`, limit - targets.length],
    );
    for (const rule of rules) {
      const list = listById.get(rule.list_id)!;
      const fields = parseObject(rule.fields_json);
      targets.push({ kind: "advanced-rule", id: rule.id, listId: list.id, listTitle: list.title, slot: "rule", label: `${list.title} · ${String(fields.regra ?? rule.title)}` });
    }
    if (targets.length >= limit) break;
  }
  return targets.slice(0, limit);
}

export async function countImageReferenceUsages(references: string[]): Promise<Map<string, number>> {
  const unique = [...new Set(references.filter(Boolean))];
  const result = new Map<string, number>();
  const db = await openLocalDatabase();
  for (let at = 0; at < unique.length; at += 30) {
    const part = unique.slice(at, at + 30);
    const rows = await db.select<Array<{ reference: string; uses: number }>>(
      `SELECT reference,COUNT(*) AS uses FROM (
        SELECT image_url_a AS reference FROM flashcards WHERE owner_id=$1 AND deleted_at IS NULL
        UNION ALL SELECT image_url_b FROM flashcards WHERE owner_id=$1 AND deleted_at IS NULL
        UNION ALL SELECT study_image_ref FROM lists WHERE owner_id=$1 AND deleted_at IS NULL
        UNION ALL SELECT CASE WHEN json_valid(fields_json) THEN COALESCE(json_extract(fields_json,'$.imagem'),json_extract(fields_json,'$.image')) END FROM knowledge_items WHERE owner_id=$1 AND deleted_at IS NULL
      ) WHERE reference IN (${inClause(part.length, 2)}) GROUP BY reference`,
      [OWNER, ...part],
    );
    for (const row of rows) result.set(row.reference, Number(row.uses));
  }
  return result;
}

/** Disassociate only. Content-addressed files are deliberately retained; the sync queue/GC owns physical cleanup. */
export async function unlinkImageAssociation(entry: Pick<ImageAssociation, "kind" | "entityId" | "slot">): Promise<void> {
  const db = await openLocalDatabase();
  if (entry.kind === "list-global") {
    const changed = await db.execute("UPDATE lists SET study_image_ref=NULL,updated_at=datetime('now') WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL", [OWNER, entry.entityId]);
    if (!changed.rowsAffected) throw new Error("A lista não está disponível para edição.");
    return;
  }
  if (entry.kind === "advanced-rule") {
    const { setStudyItemImage } = await import("./itemRepository");
    await setStudyItemImage(entry.entityId, null);
    return;
  }
  const column = entry.slot === "A" ? "image_url_a" : "image_url_b";
  const changed = await db.execute(`UPDATE flashcards SET ${column}=NULL,updated_at=datetime('now') WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL`, [OWNER, entry.entityId]);
  if (!changed.rowsAffected) throw new Error("O flashcard não está disponível para edição.");
}

export async function setImageBankAssociation(entry: Pick<ImageAssociation, "kind" | "entityId" | "slot">, reference: string | null): Promise<void> {
  const db = await openLocalDatabase();
  if (entry.kind === "list-global") {
    const { setLocalListStudyImage } = await import("./libraryRepository");
    await setLocalListStudyImage(OWNER, entry.entityId, reference);
    return;
  }
  if (entry.kind === "advanced-rule") {
    const { setStudyItemImage } = await import("./itemRepository");
    await setStudyItemImage(entry.entityId, reference);
    return;
  }
  const column = entry.slot === "A" ? "image_url_a" : "image_url_b";
  const changed = await db.execute(`UPDATE flashcards SET ${column}=$1,updated_at=datetime('now') WHERE owner_id=$2 AND id=$3 AND deleted_at IS NULL`, [reference, OWNER, entry.entityId]);
  if (!changed.rowsAffected) throw new Error("O flashcard não está disponível para edição.");
}
