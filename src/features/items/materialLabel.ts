/**
 * The count a list tile shows. A list of cards says how many cards; a list with rules (Estudo avançado) says how many
 * rules and, when it has no cards, how many sentences, so it never reads "0 cards" while it has something to study.
 */
const plural = (count: number, one: string, many: string) => `${count.toLocaleString("pt-BR")} ${count === 1 ? one : many}`;

export interface MaterialCounts {
  cards: number;
  rules?: number;
  sentences?: number;
}

export function materialLabel({ cards, rules = 0, sentences = 0 }: MaterialCounts): string {
  if (rules <= 0) return plural(cards, "card", "cards");
  const parts = [cards > 0 ? plural(cards, "card", "cards") : null, plural(rules, "regra", "regras"), cards > 0 ? null : plural(sentences, "frase", "frases")];
  return parts.filter(Boolean).join(" · ");
}

/** The line under a folder title: lists, cards, and the rules and sentences when there are any. */
export function folderMaterialLabel(lists: number, totals: MaterialCounts): string {
  const parts = [plural(lists, "lista", "listas")];
  if (totals.cards > 0 || !totals.rules) parts.push(plural(totals.cards, "card", "cards"));
  if (totals.rules) parts.push(plural(totals.rules, "regra", "regras"), plural(totals.sentences ?? 0, "frase", "frases"));
  return parts.join(" · ");
}
