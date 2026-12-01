/**
 * A text cut into the pieces it is read in, one after another: sentences, never so long that the voice takes long to
 * start, never so short that it sounds clipped. The pieces cover the text exactly and in order (spaces and line breaks
 * included), so the screen can show the text as it is and mark the piece being read.
 */
export interface ReadingChunk {
  start: number;
  end: number;
  /** What is said: the piece without the spaces around it. Empty for a piece that is only spacing. */
  spoken: string;
}

const SENTENCE = /[^.!?…\n]*[.!?…]+["'”’)\]]*[ \t]*|[^.!?…\n]+|\n+/g;
const SHORT = 14;

/** Cuts a long sentence where a person would breathe, near the limit. */
function breakLong(text: string, start: number, end: number, maxChars: number): Array<[number, number]> {
  const parts: Array<[number, number]> = [];
  let from = start;
  while (end - from > maxChars) {
    const window = text.slice(from, from + maxChars);
    const breath = Math.max(window.lastIndexOf(", "), window.lastIndexOf("; "), window.lastIndexOf(": "), window.lastIndexOf(" — "));
    const space = window.lastIndexOf(" ");
    const cut = breath > maxChars * 0.4 ? breath + 2 : space > maxChars * 0.4 ? space + 1 : from + maxChars - from;
    parts.push([from, from + cut]);
    from += cut;
  }
  parts.push([from, end]);
  return parts;
}

export function splitReadingChunks(text: string, maxChars = 220): ReadingChunk[] {
  if (!text) return [];
  const pieces: Array<[number, number]> = [];
  for (const match of text.matchAll(SENTENCE)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (end - start > maxChars) pieces.push(...breakLong(text, start, end, maxChars));
    else pieces.push([start, end]);
  }
  // A piece of a few letters ("Dr.", "Mr.", "Oi.") sounds clipped alone: it goes with the one after it, in the same paragraph.
  const merged: Array<[number, number]> = [];
  for (let index = 0; index < pieces.length; index += 1) {
    let [start, end] = pieces[index];
    while (text.slice(start, end).trim().length > 0 && text.slice(start, end).trim().length < SHORT && index + 1 < pieces.length && !text.slice(start, end).includes("\n") && text.slice(...pieces[index + 1]).trim().length > 0 && !text.slice(...pieces[index + 1]).startsWith("\n") && end - start + (pieces[index + 1][1] - pieces[index + 1][0]) <= maxChars) {
      end = pieces[index + 1][1];
      index += 1;
    }
    merged.push([start, end]);
  }
  return merged.map(([start, end]) => ({ start, end, spoken: text.slice(start, end).trim() }));
}
