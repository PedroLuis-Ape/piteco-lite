/**
 * Pauses the voice model does not make by itself.
 *
 * In Portuguese the model reads straight through commas, colons and, to a lesser degree, full stops. Rather than hope the
 * model learns it, the text is cut at the punctuation, each piece is spoken on its own, and the silence between them is
 * decided here: short at a comma, longer at a full stop, longest between paragraphs. The punctuation stays with the piece
 * it ends, so the model still hears the falling voice of a full stop and the held voice of a comma.
 */

export type PauseMode = "off" | "soft" | "marked";
export const PAUSE_MODES: readonly PauseMode[] = ["off", "soft", "marked"];

export const PAUSE_LABEL: Record<PauseMode, string> = {
  off: "Como o modelo faz",
  soft: "Suave",
  marked: "Marcada",
};

type Mark = "comma" | "semicolon" | "colon" | "sentence" | "paragraph";

/**
 * The silence HEARD after each kind of mark, in milliseconds. Measured on the real voice in Portuguese, the model's own
 * pause after a comma is anywhere from 80 to 430 ms and after a full stop about 430 ms: it varies, and some commas are
 * nearly skipped. "soft" makes every pause at least as long as the model's usual one, and the same each time; "marked"
 * makes them clearly longer.
 */
export const PAUSE_MS: Record<Exclude<PauseMode, "off">, Record<Mark, number>> = {
  soft: { comma: 320, semicolon: 420, colon: 420, sentence: 520, paragraph: 850 },
  marked: { comma: 480, semicolon: 620, colon: 620, sentence: 780, paragraph: 1150 },
};

/** Silence each piece keeps at its two ends (see trimSilence): the pause chosen above already counts it. */
export const CLIP_MARGIN_MS = 110;

export interface Clause {
  /** What is said, with the punctuation that closes it. */
  text: string;
  /** Silence after it. */
  pauseAfterMs: number;
}

/** Abbreviations whose full stop does not end a sentence. */
const ABBREVIATIONS = new Set(["sr", "sra", "srta", "dr", "dra", "prof", "profa", "av", "etc", "ex", "obs", "tel", "pág", "pag", "cap", "art", "mr", "mrs", "ms", "st", "vs", "no", "nº"]);

const hasLetter = (text: string) => /\p{L}|\p{N}/u.test(text);

function markOf(char: string): Mark | null {
  if (char === "," || char === "，" || char === "、") return "comma";
  if (char === ";" || char === "；") return "semicolon";
  if (char === ":" || char === "：") return "colon";
  if (char === "." || char === "!" || char === "?" || char === "…" || char === "。" || char === "！" || char === "？") return "sentence";
  return null;
}

/**
 * Cuts a text at its punctuation. A comma inside a number (3,5), a colon inside a time (8:30), a full stop inside a thousands
 * separator (1.000) or after an abbreviation (Dr.) does not cut. A piece with nothing to say is dropped.
 */
export function splitClauses(text: string, mode: PauseMode): Clause[] {
  const source = text.replace(/\r\n/g, "\n");
  if (mode === "off") return source.trim() ? [{ text: source.trim(), pauseAfterMs: 0 }] : [];
  if (!hasLetter(source)) return [];
  const pauses = PAUSE_MS[mode];
  const clauses: Clause[] = [];
  let start = 0;

  const push = (end: number, pause: number) => {
    const piece = source.slice(start, end).trim();
    start = end;
    if (!hasLetter(piece)) {
      // Only punctuation: its silence joins the previous piece's.
      if (clauses.length > 0) clauses[clauses.length - 1].pauseAfterMs = Math.max(clauses[clauses.length - 1].pauseAfterMs, pause);
      return;
    }
    clauses.push({ text: piece, pauseAfterMs: pause });
  };

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === "\n") {
      let end = index;
      while (source[end + 1] === "\n") end += 1;
      push(end + 1, end > index ? pauses.paragraph : pauses.sentence);
      index = end;
      continue;
    }
    const mark = markOf(char);
    if (!mark) continue;
    // Take the whole run of marks ("?!", "...", "”") as one stop.
    let end = index;
    while (end + 1 < source.length && (markOf(source[end + 1]) || /["'”’)\]»]/.test(source[end + 1]))) end += 1;
    const next = source[end + 1];
    const wide = /[，、；：。！？]/.test(char);
    if (!wide && next !== undefined && !/\s/.test(next)) { index = end; continue; } // 3,5  8:30  1.000  site.com
    if (!wide && mark === "sentence" && char === ".") {
      const word = /([\p{L}º]+)$/u.exec(source.slice(start, index))?.[1]?.toLowerCase();
      if (word && ABBREVIATIONS.has(word) && source.slice(index - word.length - 1, index - word.length).trim() === "") {
        index = end;
        continue;
      }
    }
    const strongest = /[.!?…。！？]/.test(source.slice(index, end + 1)) ? "sentence" : mark;
    push(end + 1, pauses[strongest]);
    index = end;
  }
  push(source.length, 0);
  if (clauses.length > 0) clauses[clauses.length - 1].pauseAfterMs = 0;
  return clauses;
}

/** What the reader of a long text waits between pieces, on top of the silence the clips already end with. */
export function readingGapMs(mode: PauseMode, kind: "sentence" | "paragraph"): number {
  // A stored clip already ends with about 200 ms and the next begins with about 90 ms of silence.
  const edges = 290;
  if (kind === "paragraph") return mode === "off" ? 250 : Math.max(0, PAUSE_MS[mode].paragraph - edges);
  return mode === "off" ? 0 : Math.max(0, PAUSE_MS[mode].sentence - edges);
}

/** The text has a mark worth cutting at. */
export function hasClauseBreaks(text: string, mode: PauseMode): boolean {
  return splitClauses(text, mode).length > 1;
}

/**
 * The speech without the silence the engine puts before and after each piece (about 0.4 s and 0.55 s on a real clip):
 * left in, it would add to the pauses chosen here and make them far longer than they were meant to be.
 */
export function trimSilence(samples: Float32Array, sampleRate: number, options: { threshold?: number; leadMs?: number; tailMs?: number } = {}): Float32Array {
  const threshold = options.threshold ?? 0.004;
  let first = 0;
  while (first < samples.length && Math.abs(samples[first]) < threshold) first += 1;
  if (first === samples.length) return samples.subarray(0, 0);
  let last = samples.length - 1;
  while (last > first && Math.abs(samples[last]) < threshold) last -= 1;
  const lead = Math.round(((options.leadMs ?? 40) * sampleRate) / 1000);
  const tail = Math.round(((options.tailMs ?? 70) * sampleRate) / 1000);
  return samples.subarray(Math.max(0, first - lead), Math.min(samples.length, last + 1 + tail));
}

/** The pieces one after another with the silences between them. */
export function joinWithPauses(parts: readonly Float32Array[], pausesMs: readonly number[], sampleRate: number): Float32Array {
  const gaps = parts.map((_, index) => (index < parts.length - 1 ? Math.round(((pausesMs[index] ?? 0) * sampleRate) / 1000) : 0));
  const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0) + gaps.reduce((sum, gap) => sum + gap, 0));
  let offset = 0;
  parts.forEach((part, index) => {
    out.set(part, offset);
    offset += part.length + gaps[index];
  });
  return out;
}
