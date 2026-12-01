/**
 * Semantic formatting of card text: colours on any word or fragment, in the text itself.
 *
 *   [color=red]So much for[/color] our plan.   She [color=red]takes[/color] it [color=red]for granted[/color].
 *   He [color=red]made[/color] a [color=blue]terrible[/color] [color=#16a34a]mistake[/color].
 *
 * Canonical form: `[color=NAME]…[/color]` with NAME one of PALETTE (lowercase) or `#RRGGBB`. Short `#RGB` and upper case
 * hex are read and shown, and written back canonical by canonicalSemanticText. No nesting of colours. `**bold**` keeps
 * working, also inside a colour. Anything that is not a well-formed pair (unknown name, tag never closed, nested colour,
 * HTML) is NOT a style: it stays as plain text, and findMalformedSemanticMarkup reports it. Nothing here produces HTML
 * or runs code: the renderer receives nodes and draws a span with a colour from this palette or a validated hex.
 *
 * The same parser feeds every consumer, so they cannot disagree: rendering (withBold), selection offsets
 * (renderedCardText), the voice and its cache key (cleanTextForTTS), search, glossary and answer comparison
 * (stripSemanticMarkup). Changing only a colour changes the cards' raw text but not the clean text, so no audio is made again.
 */

export const SEMANTIC_PALETTE = {
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#ca8a04",
  green: "#16a34a",
  teal: "#0d9488",
  blue: "#3b82f6",
  purple: "#a855f7",
  pink: "#ec4899",
  gray: "#8b95a5",
} as const;
export type SemanticColorName = keyof typeof SEMANTIC_PALETTE;

export interface SemanticNode {
  /** Visible text of the node. */
  text: string;
  bold: boolean;
  /** Palette name or #rrggbb (lowercase, 6 digits). */
  color: string | null;
  /** Offset in the raw text of this node's first character; the node maps 1:1 to the raw text from there. */
  sourceStart: number;
}

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const TOKEN = /\*\*(.+?)\*\*|\[color=([^\]\n]{1,12})\]([\s\S]*?)\[\/color\]/g;

/** Palette name or hex → canonical value (name lowercase, hex as 6 lowercase digits), or null. */
export function normalizeSemanticColor(value: string): string | null {
  const raw = value.trim();
  const lower = raw.toLowerCase();
  if (lower in SEMANTIC_PALETTE) return lower;
  if (!HEX.test(raw)) return null;
  const digits = lower.slice(1);
  return `#${digits.length === 3 ? digits.split("").map((char) => char + char).join("") : digits}`;
}

/** CSS colour for a canonical colour value. */
export function semanticCssColor(color: string): string {
  return color in SEMANTIC_PALETTE ? SEMANTIC_PALETTE[color as SemanticColorName] : color;
}

function parseInto(raw: string, from: number, to: number, color: string | null, out: SemanticNode[]) {
  const slice = raw.slice(from, to);
  let cursor = 0;
  const push = (text: string, sourceStart: number, bold: boolean, tint: string | null) => {
    if (text) out.push({ text, bold, color: tint, sourceStart });
  };
  for (const match of slice.matchAll(TOKEN)) {
    const start = match.index ?? 0;
    push(slice.slice(cursor, start), from + cursor, false, color);
    if (match[1] !== undefined) {
      push(match[1], from + start + 2, true, color);
    } else {
      const tint = normalizeSemanticColor(match[2]);
      const inner = match[3];
      // A colour inside a colour is not supported: the whole span stays plain text so nothing is half-styled.
      if (!tint || color !== null || /\[color=/i.test(inner)) push(match[0], from + start, false, color);
      else parseInto(raw, from + start + match[0].indexOf("]") + 1, from + start + match[0].length - "[/color]".length, tint, out);
    }
    cursor = start + match[0].length;
  }
  push(slice.slice(cursor), from + cursor, false, color);
}

/** The text as nodes: what is shown, which parts are bold or coloured, and where each one starts in the raw text. */
export function parseSemanticText(raw: string): SemanticNode[] {
  const nodes: SemanticNode[] = [];
  if (!raw) return nodes;
  parseInto(raw, 0, raw.length, null, nodes);
  return nodes;
}

/** Whether the text has any marker that changes how it is drawn (a fast check before parsing). */
export function hasSemanticMarkup(raw: string): boolean {
  return raw.includes("**") || raw.includes("[color=");
}

/** Visible text and, for each UTF-16 unit of it, its offset in the raw text. */
export function renderedSemanticText(raw: string): { text: string; sourceOffsets: number[] } {
  const text: string[] = [];
  const sourceOffsets: number[] = [];
  for (const node of parseSemanticText(raw)) {
    text.push(node.text);
    for (let index = 0; index < node.text.length; index += 1) sourceOffsets.push(node.sourceStart + index);
  }
  return { text: text.join(""), sourceOffsets };
}

/** The clean linguistic text: no colour tags, no bold marks. For the voice, its cache key, search, glossary and answers. */
export function stripSemanticMarkup(raw: string): string {
  if (!raw || !hasSemanticMarkup(raw)) return raw;
  return renderedSemanticText(raw).text;
}

/** Rewrites the valid colour tags in canonical form (palette name lowercase, hex as #rrggbb). Plain text is untouched. */
export function canonicalSemanticText(raw: string): string {
  return raw.replace(TOKEN, (whole, bold: string | undefined, name: string | undefined, inner: string | undefined) => {
    if (bold !== undefined || name === undefined || inner === undefined) return whole;
    const tint = normalizeSemanticColor(name);
    return tint && !/\[color=/i.test(inner) ? `[color=${tint}]${inner}[/color]` : whole;
  });
}

/** Removes only the valid colour tags, leaving everything else (bold marks included) as written. For "same card" identity. */
export function stripColorTags(raw: string): string {
  if (!raw || !raw.includes("[color=")) return raw;
  return raw.replace(TOKEN, (whole, bold: string | undefined, name: string | undefined, inner: string | undefined) => {
    if (bold !== undefined || name === undefined || inner === undefined) return whole;
    return normalizeSemanticColor(name) && !inner.toLowerCase().includes("[color=") ? inner : whole;
  });
}

export interface MalformedMarkup {
  kind: "cor_desconhecida" | "tag_sem_par" | "cor_aninhada" | "html";
  excerpt: string;
}

/** What looks like formatting but would not be applied, so an audit or the importer can say so. */
export function findMalformedSemanticMarkup(raw: string): MalformedMarkup[] {
  const problems: MalformedMarkup[] = [];
  if (!raw) return problems;
  for (const match of raw.matchAll(TOKEN)) {
    if (match[1] !== undefined) continue;
    const inner = match[3];
    if (!normalizeSemanticColor(match[2])) problems.push({ kind: "cor_desconhecida", excerpt: match[0].slice(0, 60) });
    else if (/\[color=/i.test(inner)) problems.push({ kind: "cor_aninhada", excerpt: match[0].slice(0, 60) });
  }
  // Tags left over after the valid pairs are taken out: opened and never closed, or closed without opening.
  const leftover = raw.replace(TOKEN, "");
  for (const stray of leftover.matchAll(/\[color=[^\]\n]{0,20}\]|\[\/color\]/gi)) problems.push({ kind: "tag_sem_par", excerpt: stray[0] });
  if (/<\/?(?:span|font|script|style|b|i|u|div|a|img)\b[^>]*>/i.test(raw)) problems.push({ kind: "html", excerpt: (/<\/?[a-z][^>]*>/i.exec(raw)?.[0] ?? "").slice(0, 60) });
  return problems;
}
