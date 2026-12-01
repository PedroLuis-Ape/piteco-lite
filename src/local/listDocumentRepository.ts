import { openLocalDatabase, withLocalTransaction } from "./database";
import { getStudyDocument, putStudyDocument, type StoredStudyDocument } from "./documentFileStore";

const OWNER = "local-admin";
export interface ListStudyDocument extends StoredStudyDocument {
  id: string;
  listId: string;
  fileName: string;
  createdAt: string;
  transferState: string;
  attempts: number;
  lastError: string | null;
}
interface DocumentRow { id: string; list_id: string; sha256: string; mime: "application/pdf"; byte_size: number; file_name: string; created_at: string; transfer_state: string | null; attempt: number | null; last_error: string | null }
const mapRow = (row: DocumentRow): ListStudyDocument => ({ id: row.id, listId: row.list_id, hash: row.sha256, mime: row.mime, size: Number(row.byte_size), fileName: row.file_name, createdAt: row.created_at, transferState: row.transfer_state ?? "pending", attempts: Number(row.attempt ?? 0), lastError: row.last_error });

export interface ListStudyDocumentBackupAssociation {
  documentId: string;
  listId: string;
  sha256: string;
  fileName: string;
  byteSize: number;
}

/** Metadata only; the native backup command reads and verifies the original files from persistent storage. */
export async function listStudyDocumentBackupAssociations(): Promise<ListStudyDocumentBackupAssociation[]> {
  const rows = await (await openLocalDatabase()).select<Array<{ id: string; list_id: string; sha256: string; file_name: string; byte_size: number }>>(
    "SELECT id,list_id,sha256,file_name,byte_size FROM list_documents WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY list_id,id",
    [OWNER],
  );
  return rows.map((row) => ({ documentId: row.id, listId: row.list_id, sha256: row.sha256, fileName: row.file_name, byteSize: Number(row.byte_size) }));
}

export async function listListStudyDocuments(listId: string): Promise<ListStudyDocument[]> {
  const db = await openLocalDatabase();
  const rows = await db.select<DocumentRow[]>(`SELECT d.id,d.list_id,d.sha256,d.mime,d.byte_size,d.file_name,d.created_at,q.state AS transfer_state,q.attempt,q.last_error
    FROM list_documents d LEFT JOIN document_transfer_queue q ON q.owner_id=d.owner_id AND q.sha256=d.sha256 AND q.direction='upload'
    WHERE d.owner_id=$1 AND d.list_id=$2 AND d.deleted_at IS NULL ORDER BY d.created_at,d.file_name COLLATE NOCASE,d.id`, [OWNER, listId]);
  return rows.map(mapRow);
}

/** Reads attachment metadata for a bounded list set; PDF bytes remain lazy and are fetched only by explicit export/read. */
export async function listStudyDocumentsForLists(listIds: string[]): Promise<ListStudyDocument[]> {
  const unique = [...new Set(listIds.filter(Boolean))];
  if (!unique.length) return [];
  const result: ListStudyDocument[] = [];
  const db = await openLocalDatabase();
  for (let offset = 0; offset < unique.length; offset += 300) {
    const batch = unique.slice(offset, offset + 300);
    const placeholders = batch.map((_, index) => `$${index + 2}`).join(",");
    const rows = await db.select<DocumentRow[]>(`SELECT d.id,d.list_id,d.sha256,d.mime,d.byte_size,d.file_name,d.created_at,q.state AS transfer_state,q.attempt,q.last_error
      FROM list_documents d LEFT JOIN document_transfer_queue q ON q.owner_id=d.owner_id AND q.sha256=d.sha256 AND q.direction='upload'
      WHERE d.owner_id=$1 AND d.list_id IN (${placeholders}) AND d.deleted_at IS NULL
      ORDER BY d.list_id,d.created_at,d.file_name COLLATE NOCASE,d.id`, [OWNER, ...batch]);
    result.push(...rows.map(mapRow));
  }
  return result;
}

async function activeList(listId: string): Promise<boolean> {
  const rows = await (await openLocalDatabase()).select<Array<{ id: string }>>("SELECT id FROM lists WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL", [OWNER, listId]);
  return rows.length === 1;
}

export async function attachListStudyDocument(listId: string, file: File): Promise<ListStudyDocument> {
  if (!(await activeList(listId))) throw new Error("A lista não está disponível.");
  const stored = await putStudyDocument(file);
  const fileName = file.name.replace(/[\\/\u0000-\u001f]/g, "_").trim().slice(0, 240) || "documento.pdf";
  const db = await openLocalDatabase();
  const existing = await db.select<Array<{ id: string }>>("SELECT id FROM list_documents WHERE owner_id=$1 AND list_id=$2 AND sha256=$3 AND deleted_at IS NULL", [OWNER, listId, stored.hash]);
  if (existing.length) await db.execute("UPDATE list_documents SET file_name=$1,byte_size=$2 WHERE id=$3", [fileName, stored.size, existing[0].id]);
  else await db.execute("INSERT INTO list_documents(id,owner_id,list_id,sha256,file_name,mime,byte_size) VALUES($1,$2,$3,$4,$5,'application/pdf',$6)", [crypto.randomUUID(), OWNER, listId, stored.hash, fileName, stored.size]);
  const [row] = await db.select<Array<DocumentRow & { transfer_state: string | null; attempt: number | null; last_error: string | null }>>(`SELECT d.id,d.list_id,d.sha256,d.mime,d.byte_size,d.file_name,d.created_at,q.state AS transfer_state,q.attempt,q.last_error
    FROM list_documents d LEFT JOIN document_transfer_queue q ON q.owner_id=d.owner_id AND q.sha256=d.sha256 AND q.direction='upload'
    WHERE d.owner_id=$1 AND d.list_id=$2 AND d.sha256=$3 AND d.deleted_at IS NULL LIMIT 1`, [OWNER, listId, stored.hash]);
  if (!row) throw new Error("O PDF foi salvo, mas sua associação à lista não foi confirmada.");
  return mapRow(row);
}

export async function replaceListStudyDocument(id: string, file: File): Promise<ListStudyDocument> {
  const stored = await putStudyDocument(file);
  const fileName = file.name.replace(/[\\/\u0000-\u001f]/g, "_").trim().slice(0, 240) || "documento.pdf";
  const db = await openLocalDatabase();
  const rows = await db.select<Array<{ owner_id: string; list_id: string; sha256: string }>>("SELECT owner_id,list_id,sha256 FROM list_documents WHERE id=$1 AND owner_id=$2 AND deleted_at IS NULL", [id, OWNER]);
  const current = rows[0];
  if (!current) throw new Error("O documento não está mais associado à lista.");
  const duplicate = await db.select<Array<{ id: string }>>("SELECT id FROM list_documents WHERE owner_id=$1 AND list_id=$2 AND sha256=$3 AND deleted_at IS NULL AND id<>$4", [OWNER, current.list_id, stored.hash, id]);
  let resultId = id;
  await withLocalTransaction(async (tx) => {
    if (duplicate.length) {
      await tx.execute("UPDATE list_documents SET deleted_at=strftime('%Y-%m-%d %H:%M:%f','now') WHERE id=$1", [id]);
      await tx.execute("UPDATE list_documents SET file_name=$1,deleted_at=NULL WHERE id=$2", [fileName, duplicate[0].id]);
      resultId = duplicate[0].id;
    } else {
      await tx.execute("UPDATE list_documents SET sha256=$1,file_name=$2,mime='application/pdf',byte_size=$3,deleted_at=NULL WHERE id=$4", [stored.hash, fileName, stored.size, id]);
    }
  });
  const [row] = await db.select<Array<DocumentRow & { transfer_state: string | null; attempt: number | null; last_error: string | null }>>(`SELECT d.id,d.list_id,d.sha256,d.mime,d.byte_size,d.file_name,d.created_at,q.state AS transfer_state,q.attempt,q.last_error
    FROM list_documents d LEFT JOIN document_transfer_queue q ON q.owner_id=d.owner_id AND q.sha256=d.sha256 AND q.direction='upload'
    WHERE d.owner_id=$1 AND d.id=$2 AND d.deleted_at IS NULL`, [OWNER, resultId]);
  if (!row) throw new Error("A lista já possui essa versão do PDF; ela permanece associada sob o registro existente.");
  return mapRow(row);
}

export async function removeListStudyDocument(id: string): Promise<void> {
  const changed = await (await openLocalDatabase()).execute("UPDATE list_documents SET deleted_at=strftime('%Y-%m-%d %H:%M:%f','now') WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL", [OWNER, id]);
  if (!changed.rowsAffected) throw new Error("O documento não está mais associado à lista.");
}

export async function requestListStudyDocument(id: string): Promise<ListStudyDocument> {
  const db = await openLocalDatabase();
  const rows = await db.select<Array<DocumentRow & { transfer_state: string | null; attempt: number | null; last_error: string | null }>>(`SELECT d.id,d.list_id,d.sha256,d.mime,d.byte_size,d.file_name,d.created_at,q.state AS transfer_state,q.attempt,q.last_error
    FROM list_documents d LEFT JOIN document_transfer_queue q ON q.owner_id=d.owner_id AND q.sha256=d.sha256 AND q.direction='download'
    WHERE d.owner_id=$1 AND d.id=$2 AND d.deleted_at IS NULL`, [OWNER, id]);
  const row = rows[0];
  if (!row) throw new Error("Documento não encontrado nesta biblioteca.");
  const document = mapRow(row);
  try { await getStudyDocument(document); return document; } catch { /* absent or corrupt: request a verified download */ }
  await db.execute(`INSERT INTO document_transfer_queue(owner_id,sha256,direction,state,requested)
    VALUES($1,$2,'download','pending',1)
    ON CONFLICT(owner_id,sha256,direction) DO UPDATE SET state='pending',requested=1,next_attempt_ms=0,last_error=NULL,lease_token=NULL,lease_until_ms=0
    WHERE document_transfer_queue.state<>'running'`, [OWNER, document.hash]);
  return { ...document, transferState: "pending" };
}

export async function getDocumentReadPage(documentId: string, sha256: string): Promise<number> {
  const rows = await (await openLocalDatabase()).select<Array<{ page: number }>>("SELECT page FROM list_document_read_state WHERE document_id=$1 AND sha256=$2", [documentId, sha256]);
  return Math.max(1, Number(rows[0]?.page ?? 1));
}

export async function saveDocumentReadPage(documentId: string, sha256: string, page: number): Promise<void> {
  const safe = Math.max(1, Math.trunc(page));
  await (await openLocalDatabase()).execute(`INSERT INTO list_document_read_state(document_id,sha256,page) VALUES($1,$2,$3)
    ON CONFLICT(document_id,sha256) DO UPDATE SET page=excluded.page,updated_at=strftime('%Y-%m-%d %H:%M:%f','now')`, [documentId, sha256, safe]);
}
