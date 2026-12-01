import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { hasSemanticMarkup, parseSemanticText, semanticCssColor, type SemanticNode } from "@/lib/semanticText";

/**
 * THE way a card's text is drawn anywhere in the app. The stored text keeps its markers ("**bold**", "[color=red]x[/color]");
 * any screen that shows it to the learner goes through here, so none of them shows the markers as letters. Text that
 * is compared, spoken, searched or used as an id goes through stripSemanticMarkup (src/lib/semanticText.ts) instead.
 * The guard in transversalContracts.test.ts fails when a screen draws raw card text on its own.
 */
/** One styled piece: <strong> when bold (as before), a span when only coloured. */
export function styledPiece(node: SemanticNode, key: number, text: string): ReactNode {
  const Tag = node.bold ? "strong" : "span";
  return (
    <Tag
      key={key}
      data-semantic-color={node.color ?? undefined}
      style={node.color ? { color: semanticCssColor(node.color) } : undefined}
      className={cn(node.bold && "font-bold underline decoration-2 underline-offset-4", node.bold && !node.color && "text-primary", node.color && !node.bold && "font-semibold")}
    >
      {text}
    </Tag>
  );
}

/** The colour of the character at `index` of the clean text, as a style (undefined where it has none). */
export function colorAt(nodes: SemanticNode[], index: number): { color: string } | undefined {
  let start = 0;
  for (const node of nodes) {
    if (index < start + node.text.length) return node.color ? { color: semanticCssColor(node.color) } : undefined;
    start += node.text.length;
  }
  return undefined;
}

/** Draws the part of the nodes that lies between `from` and `to` of the clean text, with its bold and colours. */
export function renderNodesRange(nodes: SemanticNode[], from: number, to: number): ReactNode {
  const pieces: ReactNode[] = [];
  let start = 0;
  for (const node of nodes) {
    const end = start + node.text.length;
    const text = node.text.slice(Math.max(from, start) - start, Math.min(to, end) - start);
    start = end;
    if (Math.min(to, end) <= Math.max(from, end - node.text.length) || !text) continue;
    pieces.push(node.bold || node.color ? styledPiece(node, pieces.length, text) : text);
  }
  return pieces;
}

/** The text as React nodes: bold and colours drawn, markers gone. Text without markers comes back as the same string. */
export function withBold(value: string): ReactNode {
  if (!hasSemanticMarkup(value)) return value;
  const nodes = parseSemanticText(value);
  // Nothing drawn differently (a stray "**", a tag that is not a valid pair): the text comes back unchanged.
  if (nodes.length === 1 && !nodes[0].bold && !nodes[0].color && nodes[0].text === value) return value;
  return nodes.map((node, index) => {
    if (!node.bold && !node.color) return node.text;
    return styledPiece(node, index, node.text);
  });
}

/** A card's text, drawn. Use for the front, the back, a layer, an option, the correct answer: anything shown from a card. */
export function SemanticText({ text, className }: { text: string | null | undefined; className?: string }) {
  const value = typeof text === "string" ? text : "";
  if (!hasSemanticMarkup(value)) return className ? <span className={className}>{value}</span> : <>{value}</>;
  return <span className={className}>{withBold(value)}</span>;
}
