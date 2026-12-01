import type { FolderExportSource, FolderExportSummary } from "./folderExport";

const STORAGE_KEY = "app-piteco-folder-export-history-v1";
const MAX_ENTRIES = 12;

/**
 * Chave escopada por identidade.
 *
 * O historico carrega titulos e IDs de pastas privadas. Com chave global, o
 * usuario B no mesmo navegador abria o dialogo de exportacao e via o historico
 * do usuario A — inclusive depois de logout, porque nada limpava a chave.
 * `userId` e obrigatorio para o compilador nao deixar ponto de uso esquecido.
 */
export function folderExportHistoryStorageKey(userId: string | null | undefined): string {
  const scope = typeof userId === "string" && userId.length > 0 ? userId : "anon";
  return `${STORAGE_KEY}:${scope}`;
}

export type FolderExportFormat = "txt" | "json" | "zip" | "copy-txt" | "copy-json";

export interface FolderExportHistoryEntry {
  id: string;
  exportedAt: string;
  format: FolderExportFormat;
  fileName: string;
  folders: Array<{ id: string; title: string }>;
  summary: FolderExportSummary;
}

function isHistoryEntry(value: unknown): value is FolderExportHistoryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<FolderExportHistoryEntry>;
  return typeof entry.id === "string"
    && typeof entry.exportedAt === "string"
    && typeof entry.format === "string"
    && typeof entry.fileName === "string"
    && Array.isArray(entry.folders)
    && Boolean(entry.summary && typeof entry.summary === "object");
}

export function readFolderExportHistory(
  userId: string | null | undefined,
): FolderExportHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(folderExportHistoryStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter(isHistoryEntry).slice(0, MAX_ENTRIES) : [];
  } catch {
    return [];
  }
}

export function recordFolderExport(input: {
  userId: string | null | undefined;
  format: FolderExportFormat;
  fileName: string;
  sources: FolderExportSource[];
  summary: FolderExportSummary;
}): FolderExportHistoryEntry[] {
  if (typeof window === "undefined") return [];

  const entry: FolderExportHistoryEntry = {
    id: crypto.randomUUID(),
    exportedAt: new Date().toISOString(),
    format: input.format,
    fileName: input.fileName,
    folders: input.sources.map((source) => ({
      id: source.id,
      title: source.title?.trim() || "Pasta sem nome",
    })),
    summary: { ...input.summary },
  };

  const next = [entry, ...readFolderExportHistory(input.userId)].slice(0, MAX_ENTRIES);
  try {
    window.localStorage.setItem(folderExportHistoryStorageKey(input.userId), JSON.stringify(next));
  } catch {
    // Histórico é auxiliar; nunca deve impedir a exportação.
  }
  return next;
}

export function clearFolderExportHistory(userId: string | null | undefined): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(folderExportHistoryStorageKey(userId));
  } catch {
    // Best effort only.
  }
}
