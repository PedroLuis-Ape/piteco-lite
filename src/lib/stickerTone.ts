/**
 * "Álbum de adesivos" (the owner's choice on 16/11/2026): the personal edition paints a few objects as solid pastel
 * stickers in the mascot's colours, with ink text, and marks lists with a colour band. The colours themselves live in
 * the claro/escuro blocks of space-ui-v1.css (--st-*); the rules in piteco-helice.css read `data-sticker` and
 * `data-band`. The public edition has neither rule, so these attributes change nothing there.
 */
export type StickerTone = "sun" | "sky" | "leaf" | "cap" | "blue" | "tangerine";

/** The tones a folder or a list can take, in the order they are handed out. */
const ROTATION: readonly StickerTone[] = ["sun", "sky", "leaf", "cap", "blue"];

/** The same folder or list always gets the same colour, on every screen and on both devices. */
export function stickerToneFor(id: string | null | undefined): StickerTone {
  if (!id) return ROTATION[0];
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  return ROTATION[hash % ROTATION.length];
}

/** Rows of a fixed menu take the tones in turn, so neighbours never share one. */
export function stickerToneAt(index: number): StickerTone {
  const size = ROTATION.length;
  return ROTATION[((Math.trunc(index) % size) + size) % size];
}

/** Each place of the menu keeps its colour wherever the menu shows it (side menu, tab bar, "Mais"). */
const NAV_TONES: Record<string, StickerTone> = {
  home: "blue",
  library: "sun",
  notebook: "leaf",
  words: "sky",
  doubts: "cap",
  exams: "tangerine",
  math: "sky",
  settings: "blue",
  goals: "leaf",
  store: "sun",
  profile: "sky",
};

export function navTone(id: string): StickerTone {
  return NAV_TONES[id] ?? "blue";
}
