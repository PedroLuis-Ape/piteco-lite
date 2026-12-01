import { supabase } from "@/integrations/supabase/client";
import { fetchAllSupabaseRows } from "@/lib/fetchAllSupabaseRows";
import { isDesktopLocalRuntime, openLocalDatabase } from "@/local";

export const LIBRARY_TERM_EXPORT_SCHEMA = "ape-library-term-index";
export const LIBRARY_TERM_EXPORT_VERSION = "1.0";
export const LIBRARY_TERM_EXPORT_PREVIEW_LIMIT = 120;

interface FolderRow {
  id: string;
  title: string;
}

interface ListRow {
  id: string;
  folder_id: string | null;
  title: string;
}

interface CardRow {
  id: string;
  list_id: string | null;
  term: string;
  translation: string;
  parent_card_id: string | null;
  layer_index: number | null;
}

export interface LibraryTermExportEntry {
  id: string;
  term: string;
  translation: string;
  normalized_term: string;
  list_id: string | null;
  list_title: string | null;
  folder_id: string | null;
  folder_title: string | null;
  parent_card_id: string | null;
  layer_index: number | null;
}

export interface LibraryTermExportSummary {
  folders: number;
  lists: number;
  cards: number;
  uniqueTerms: number;
  repeatedTerms: number;
}

export interface LibraryTermExportPayload {
  schema: typeof LIBRARY_TERM_EXPORT_SCHEMA;
  version: typeof LIBRARY_TERM_EXPORT_VERSION;
  generated_at: string;
  source: string;
  purpose: string;
  totals: LibraryTermExportSummary;
  cards: LibraryTermExportEntry[];
}

export interface LibraryTermExportResult {
  payload: LibraryTermExportPayload;
  summary: LibraryTermExportSummary;
  previewText: string;
  fileBaseName: string;
}

function normalizeTerm(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase()
    .replace(/\s+/g, " ");
}

async function loadRows<T>(
  table: string,
  columns: string,
  ownerColumn: string,
  userId: string,
): Promise<T[]> {
  if (isDesktopLocalRuntime()) {
    // Table and column names come from the constants below. Local cards name their owner `owner_id`.
    const db = await openLocalDatabase();
    return db.select<T[]>(
      `SELECT ${columns} FROM ${table} WHERE owner_id = $1 AND deleted_at IS NULL ORDER BY id`,
      [userId],
    );
  }
  return fetchAllSupabaseRows<T>((from, to) =>
    (supabase.from as any)(table)
      .select(columns)
      .eq(ownerColumn, userId)
      .is("deleted_at", null)
      .order("id", { ascending: true })
      .range(from, to),
  );
}

export async function buildLibraryTermExport(userId: string): Promise<LibraryTermExportResult> {
  if (!userId) throw new Error("Entre na sua conta para exportar a biblioteca.");

  // This export is intentionally lean. It reads every flashcard, but only the
  // fields needed to compare vocabulary and locate the card later.
  const [folders, lists, cards] = await Promise.all([
    loadRows<FolderRow>("folders", "id,title", "owner_id", userId),
    loadRows<ListRow>("lists", "id,folder_id,title", "owner_id", userId),
    loadRows<CardRow>(
      "flashcards",
      "id,list_id,term,translation,parent_card_id,layer_index",
      "user_id",
      userId,
    ),
  ]);

  const folderById = new Map(folders.map((folder) => [folder.id, folder] as const));
  const listById = new Map(lists.map((list) => [list.id, list] as const));
  const termCounts = new Map<string, number>();

  const entries: LibraryTermExportEntry[] = cards.map((card) => {
    const normalizedTerm = normalizeTerm(card.term ?? "");
    if (normalizedTerm) {
      termCounts.set(normalizedTerm, (termCounts.get(normalizedTerm) ?? 0) + 1);
    }

    const list = card.list_id ? listById.get(card.list_id) ?? null : null;
    const folder = list?.folder_id ? folderById.get(list.folder_id) ?? null : null;

    return {
      id: card.id,
      term: card.term ?? "",
      translation: card.translation ?? "",
      normalized_term: normalizedTerm,
      list_id: card.list_id ?? null,
      list_title: list?.title ?? null,
      folder_id: list?.folder_id ?? null,
      folder_title: folder?.title ?? null,
      parent_card_id: card.parent_card_id ?? null,
      layer_index: card.layer_index ?? null,
    };
  });

  const repeatedTerms = Array.from(termCounts.values()).filter((count) => count > 1).length;
  const summary: LibraryTermExportSummary = {
    folders: folders.length,
    lists: lists.length,
    cards: entries.length,
    uniqueTerms: termCounts.size,
    repeatedTerms,
  };

  const payload: LibraryTermExportPayload = {
    schema: LIBRARY_TERM_EXPORT_SCHEMA,
    version: LIBRARY_TERM_EXPORT_VERSION,
    generated_at: new Date().toISOString(),
    source: "App Piteco / APE Education",
    purpose: "Índice completo e leve dos flashcards para comparação de termos e detecção de repetições.",
    totals: summary,
    cards: entries,
  };

  const previewRows = entries.slice(0, LIBRARY_TERM_EXPORT_PREVIEW_LIMIT).map((entry) => {
    const location = [entry.folder_title, entry.list_title].filter(Boolean).join(" › ") || "Sem localização";
    return `${entry.term} / ${entry.translation} — ${location}`;
  });
  if (entries.length > LIBRARY_TERM_EXPORT_PREVIEW_LIMIT) {
    previewRows.push(
      `… prévia limitada a ${LIBRARY_TERM_EXPORT_PREVIEW_LIMIT} de ${entries.length} cards. O arquivo baixado contém todos.`,
    );
  }

  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return {
    payload,
    summary,
    previewText: previewRows.join("\n"),
    fileBaseName: `biblioteca-termos-app-piteco-${date}`,
  };
}

export function serializeLibraryTermExportJson(result: LibraryTermExportResult): string {
  // Compact JSON substantially reduces peak memory and file size for large libraries.
  return JSON.stringify(result.payload);
}

export function serializeLibraryTermExportText(result: LibraryTermExportResult): string {
  const header = [
    "TERM\tTRANSLATION\tFOLDER\tLIST",
    `# ${result.summary.cards} cards | ${result.summary.uniqueTerms} termos únicos | ${result.summary.repeatedTerms} termos repetidos`,
  ];

  const rows = result.payload.cards.map((entry) =>
    [
      entry.term,
      entry.translation,
      entry.folder_title ?? "",
      entry.list_title ?? "",
    ]
      .map((value) => String(value).replace(/[\t\r\n]+/g, " ").trim())
      .join("\t"),
  );

  return [...header, ...rows].join("\n");
}
