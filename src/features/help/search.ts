import { FEATURE_HELP_ENTRIES } from "./registry";
import type { FeatureHelpEntry } from "./types";

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .trim();
}

function scoreEntry(entry: FeatureHelpEntry, query: string): number {
  const normalizedQuery = normalize(query);
  const terms = normalizedQuery.split(/\s+/).filter(Boolean);
  if (terms.length === 0) return 0;

  const fields = [entry.id, entry.category, entry.goal, ...entry.keywords, ...entry.aliases].map(normalize);
  const haystack = fields.join(" ");
  if (!terms.every((term) => haystack.includes(term))) return 0;

  let score = entry.level === "essential" ? 20 : entry.level === "advanced" ? 10 : 0;
  for (const field of fields) {
    if (field === normalizedQuery) score += 100;
    else if (field.startsWith(normalizedQuery)) score += 50;
    else if (field.includes(normalizedQuery)) score += 20;
  }
  return score;
}

export function searchHelp(query: string, limit = 20): FeatureHelpEntry[] {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return [];

  return FEATURE_HELP_ENTRIES
    .map((entry, index) => ({ entry, score: scoreEntry(entry, normalizedQuery), index }))
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(({ entry }) => entry);
}
