/** Lowercase without accents, so a search for "agua" finds "Água". SQLite's own LIKE folds ASCII only. */
export function foldText(value: unknown): string {
  return String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
