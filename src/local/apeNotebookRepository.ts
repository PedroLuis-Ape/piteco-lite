import { openLocalDatabase } from "./database";

export type ApeNotebook = {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  revision: number;
  created_at: string;
  updated_at: string;
};

export type ApeSource = {
  id: string;
  notebook_id: string;
  owner_id: string;
  kind: "text" | "pdf" | "url" | "file";
  title: string;
  content_text: string;
  relative_path: string | null;
  mime_type: string | null;
  byte_size: number;
  sha256: string | null;
  source_url: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
};

export type ApeNote = {
  id: string;
  notebook_id: string;
  source_id: string | null;
  owner_id: string;
  title: string;
  content_text: string;
  revision: number;
  created_at: string;
  updated_at: string;
};

export type ApeSourceChunk = {
  id: string;
  source_id: string;
  owner_id: string;
  ordinal: number;
  page_number: number | null;
  content_text: string;
  metadata_json: string;
};

export type ApeSearchResult = {
  kind: "source" | "note";
  id: string;
  notebook_id: string;
  title: string;
  excerpt: string;
  updated_at: string;
};

export type ApeNotebookConflict = {
  ok: false;
  code: "revision_conflict";
  current: ApeNotebook | ApeNote | null;
};

function newId(prefix: string): string {
  const uuid = typeof crypto?.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${uuid}`;
}

function cleanTitle(title: string, fallback: string): string {
  const value = title.trim().replace(/\s+/g, " ");
  return value.slice(0, 240) || fallback;
}

function limitText(value: string, max = 2_000_000): string {
  if (value.length > max) throw new Error(`Texto excede o limite local de ${max} caracteres.`);
  return value;
}

const SOURCE_CHUNK_SIZE = 12_000;

function sourceChunks(content: string): string[] {
  const chunks: string[] = [];
  for (let offset = 0; offset < content.length; offset += SOURCE_CHUNK_SIZE) chunks.push(content.slice(offset, offset + SOURCE_CHUNK_SIZE));
  return chunks;
}

export async function listApeNotebooks(ownerId: string): Promise<ApeNotebook[]> {
  return (await openLocalDatabase()).select<ApeNotebook[]>(
    "SELECT id, owner_id, title, description, revision, created_at, updated_at FROM ape_notebooks WHERE owner_id = $1 ORDER BY updated_at DESC, title COLLATE NOCASE",
    [ownerId],
  );
}

export async function getApeNotebook(ownerId: string, notebookId: string): Promise<ApeNotebook | null> {
  const rows = await (await openLocalDatabase()).select<ApeNotebook[]>(
    "SELECT id, owner_id, title, description, revision, created_at, updated_at FROM ape_notebooks WHERE owner_id = $1 AND id = $2 LIMIT 1",
    [ownerId, notebookId],
  );
  return rows[0] ?? null;
}

export async function createApeNotebook(input: { ownerId: string; title: string; description?: string }): Promise<ApeNotebook> {
  const db = await openLocalDatabase();
  const id = newId("ape-notebook");
  const title = cleanTitle(input.title, "Novo notebook");
  const description = limitText(input.description?.trim() ?? "", 20_000);
  await db.execute(
    "INSERT INTO ape_notebooks (id, owner_id, title, description) VALUES ($1, $2, $3, $4)",
    [id, input.ownerId, title, description],
  );
  const created = await getApeNotebook(input.ownerId, id);
  if (!created) throw new Error("Notebook criado, mas não pôde ser relido.");
  return created;
}

export async function updateApeNotebook(input: {
  ownerId: string;
  notebookId: string;
  expectedRevision: number;
  title?: string;
  description?: string;
}): Promise<{ ok: true; notebook: ApeNotebook } | ApeNotebookConflict> {
  const db = await openLocalDatabase();
  const current = await getApeNotebook(input.ownerId, input.notebookId);
  if (!current || current.revision !== input.expectedRevision) return { ok: false, code: "revision_conflict", current };
  const title = input.title === undefined ? current.title : cleanTitle(input.title, current.title);
  const description = input.description === undefined ? current.description : limitText(input.description, 20_000);
  const result = await db.execute(
    "UPDATE ape_notebooks SET title = $1, description = $2, revision = revision + 1, updated_at = datetime('now') WHERE owner_id = $3 AND id = $4 AND revision = $5",
    [title, description, input.ownerId, input.notebookId, input.expectedRevision],
  );
  if (Number((result as { rowsAffected?: number }).rowsAffected ?? 0) !== 1) return { ok: false, code: "revision_conflict", current: await getApeNotebook(input.ownerId, input.notebookId) };
  const notebook = await getApeNotebook(input.ownerId, input.notebookId);
  if (!notebook) throw new Error("Notebook atualizado, mas não pôde ser relido.");
  return { ok: true, notebook };
}

export async function listApeSources(ownerId: string, notebookId: string): Promise<ApeSource[]> {
  return (await openLocalDatabase()).select<ApeSource[]>(
    "SELECT id, notebook_id, owner_id, kind, title, content_text, relative_path, mime_type, byte_size, sha256, source_url, revision, created_at, updated_at FROM ape_sources WHERE owner_id = $1 AND notebook_id = $2 ORDER BY updated_at DESC, title COLLATE NOCASE",
    [ownerId, notebookId],
  );
}

export async function createApeTextSource(input: {
  ownerId: string;
  notebookId: string;
  title: string;
  contentText: string;
}): Promise<ApeSource> {
  if (!await getApeNotebook(input.ownerId, input.notebookId)) {
    throw new Error("Notebook não encontrado para este usuário local.");
  }
  const db = await openLocalDatabase();
  const id = newId("ape-source");
  const contentText = limitText(input.contentText);
  await db.execute(
    "INSERT INTO ape_sources (id, notebook_id, owner_id, kind, title, content_text, byte_size) VALUES ($1, $2, $3, 'text', $4, $5, $6)",
    [id, input.notebookId, input.ownerId, cleanTitle(input.title, "Fonte sem título"), contentText, new TextEncoder().encode(contentText).byteLength],
  );
  for (const [ordinal, chunk] of sourceChunks(contentText).entries()) {
    await db.execute(
      "INSERT INTO ape_source_chunks (id, source_id, owner_id, ordinal, content_text, metadata_json) VALUES ($1, $2, $3, $4, $5, $6)",
      [`${id}-chunk-${ordinal}`, id, input.ownerId, ordinal, chunk, JSON.stringify({ source_kind: "text", chunk_size: SOURCE_CHUNK_SIZE })],
    );
  }
  const rows = await db.select<ApeSource[]>(
    "SELECT id, notebook_id, owner_id, kind, title, content_text, relative_path, mime_type, byte_size, sha256, source_url, revision, created_at, updated_at FROM ape_sources WHERE id = $1 LIMIT 1",
    [id],
  );
  if (!rows[0]) throw new Error("Fonte criada, mas não pôde ser relida.");
  return rows[0];
}

export async function listApeSourceChunks(ownerId: string, sourceId: string): Promise<ApeSourceChunk[]> {
  return (await openLocalDatabase()).select<ApeSourceChunk[]>(
    "SELECT id, source_id, owner_id, ordinal, page_number, content_text, metadata_json FROM ape_source_chunks WHERE owner_id = $1 AND source_id = $2 ORDER BY ordinal ASC",
    [ownerId, sourceId],
  );
}

export async function listApeNotes(ownerId: string, notebookId: string): Promise<ApeNote[]> {
  return (await openLocalDatabase()).select<ApeNote[]>(
    "SELECT id, notebook_id, source_id, owner_id, title, content_text, revision, created_at, updated_at FROM ape_notes WHERE owner_id = $1 AND notebook_id = $2 ORDER BY updated_at DESC, title COLLATE NOCASE",
    [ownerId, notebookId],
  );
}

export async function createApeNote(input: {
  ownerId: string;
  notebookId: string;
  sourceId?: string | null;
  title: string;
  contentText?: string;
}): Promise<ApeNote> {
  if (!await getApeNotebook(input.ownerId, input.notebookId)) {
    throw new Error("Notebook não encontrado para este usuário local.");
  }
  if (input.sourceId) {
    const sources = await (await openLocalDatabase()).select<Array<{ id: string }>>(
      "SELECT id FROM ape_sources WHERE owner_id = $1 AND notebook_id = $2 AND id = $3 LIMIT 1",
      [input.ownerId, input.notebookId, input.sourceId],
    );
    if (!sources[0]) throw new Error("A fonte não pertence a este notebook local.");
  }
  const db = await openLocalDatabase();
  const id = newId("ape-note");
  await db.execute(
    "INSERT INTO ape_notes (id, notebook_id, source_id, owner_id, title, content_text) VALUES ($1, $2, $3, $4, $5, $6)",
    [id, input.notebookId, input.sourceId ?? null, input.ownerId, cleanTitle(input.title, "Nota sem título"), limitText(input.contentText ?? "")],
  );
  const rows = await db.select<ApeNote[]>(
    "SELECT id, notebook_id, source_id, owner_id, title, content_text, revision, created_at, updated_at FROM ape_notes WHERE id = $1 LIMIT 1",
    [id],
  );
  if (!rows[0]) throw new Error("Nota criada, mas não pôde ser relida.");
  return rows[0];
}

export async function updateApeNote(input: {
  ownerId: string;
  noteId: string;
  expectedRevision: number;
  title?: string;
  contentText?: string;
}): Promise<{ ok: true; note: ApeNote } | ApeNotebookConflict> {
  const db = await openLocalDatabase();
  const rows = await db.select<ApeNote[]>(
    "SELECT id, notebook_id, source_id, owner_id, title, content_text, revision, created_at, updated_at FROM ape_notes WHERE owner_id = $1 AND id = $2 LIMIT 1",
    [input.ownerId, input.noteId],
  );
  const current = rows[0] ?? null;
  if (!current || current.revision !== input.expectedRevision) return { ok: false, code: "revision_conflict", current };
  const result = await db.execute(
    "UPDATE ape_notes SET title = $1, content_text = $2, revision = revision + 1, updated_at = datetime('now') WHERE owner_id = $3 AND id = $4 AND revision = $5",
    [input.title === undefined ? current.title : cleanTitle(input.title, current.title), input.contentText === undefined ? current.content_text : limitText(input.contentText), input.ownerId, input.noteId, input.expectedRevision],
  );
  if (Number((result as { rowsAffected?: number }).rowsAffected ?? 0) !== 1) return { ok: false, code: "revision_conflict", current: (await db.select<ApeNote[]>("SELECT id, notebook_id, source_id, owner_id, title, content_text, revision, created_at, updated_at FROM ape_notes WHERE id = $1 LIMIT 1", [input.noteId]))[0] ?? null };
  const note = (await db.select<ApeNote[]>("SELECT id, notebook_id, source_id, owner_id, title, content_text, revision, created_at, updated_at FROM ape_notes WHERE id = $1 LIMIT 1", [input.noteId]))[0];
  if (!note) throw new Error("Nota atualizada, mas não pôde ser relida.");
  return { ok: true, note };
}

export async function searchApeNotebook(ownerId: string, query: string, limit = 50): Promise<ApeSearchResult[]> {
  const term = query.trim();
  if (!term) return [];
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
  const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  const db = await openLocalDatabase();
  const sources = await db.select<ApeSearchResult[]>(
    "SELECT 'source' AS kind, id, notebook_id, title, substr(content_text, 1, 240) AS excerpt, updated_at FROM ape_sources WHERE owner_id = $1 AND (title LIKE $2 ESCAPE '\\' OR content_text LIKE $2 ESCAPE '\\') ORDER BY updated_at DESC LIMIT $3",
    [ownerId, like, safeLimit],
  );
  const notes = await db.select<ApeSearchResult[]>(
    "SELECT 'note' AS kind, id, notebook_id, title, substr(content_text, 1, 240) AS excerpt, updated_at FROM ape_notes WHERE owner_id = $1 AND (title LIKE $2 ESCAPE '\\' OR content_text LIKE $2 ESCAPE '\\') ORDER BY updated_at DESC LIMIT $3",
    [ownerId, like, safeLimit],
  );
  return [...sources, ...notes].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, safeLimit);
}
