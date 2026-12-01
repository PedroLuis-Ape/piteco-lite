export type GameModeVisualKey =
  | "flip"
  | "write"
  | "multiple"
  | "unscramble"
  | "mixed"
  | "pronunciation";

export interface GameModeVisual {
  emoji: string;
  emojiLabel: string;
  description: string;
  tileClass: string;
  cardClass: string;
  assetSrc?: string;
  assetAlt?: string;
  assetWidth?: number;
  assetHeight?: number;
}

export const GAME_MODE_VISUALS: Record<GameModeVisualKey, GameModeVisual> = {
  flip: {
    emoji: "\u{1F504}",
    emojiLabel: "setas girando",
    description: "Revele o outro lado dos flashcards.",
    tileClass: "border-sky-400/35 bg-sky-500/20",
    cardClass: "border-sky-500/25 bg-card/95 hover:border-sky-400/55 hover:bg-sky-500/10",
    assetSrc: "/branding/game-modes/ape-flip.webp",
    assetAlt: "",
    assetWidth: 384,
    assetHeight: 384,
  },
  write: {
    emoji: "\u{270D}\u{FE0F}",
    emojiLabel: "mao escrevendo",
    description: "Digite a resposta e confira na hora.",
    tileClass: "border-amber-400/35 bg-amber-500/20",
    cardClass: "border-amber-500/25 bg-card/95 hover:border-amber-400/55 hover:bg-amber-500/10",
    assetSrc: "/branding/game-modes/ape-write.webp",
    assetAlt: "",
    assetWidth: 384,
    assetHeight: 384,
  },
  multiple: {
    emoji: "\u{2705}",
    emojiLabel: "resposta correta",
    description: "Escolha a alternativa correta.",
    tileClass: "border-emerald-400/35 bg-emerald-500/20",
    cardClass: "border-emerald-500/25 bg-card/95 hover:border-emerald-400/55 hover:bg-emerald-500/10",
    assetSrc: "/branding/game-modes/ape-multiple.webp",
    assetAlt: "",
    assetWidth: 384,
    assetHeight: 384,
  },
  unscramble: {
    emoji: "\u{1F9E9}",
    emojiLabel: "peca de quebra-cabeca",
    description: "Coloque as palavras na ordem correta.",
    tileClass: "border-indigo-400/35 bg-indigo-500/20",
    cardClass: "border-indigo-500/25 bg-card/95 hover:border-indigo-400/55 hover:bg-indigo-500/10",
    assetSrc: "/branding/game-modes/ape-unscramble.webp",
    assetAlt: "",
    assetWidth: 384,
    assetHeight: 384,
  },
  mixed: {
    emoji: "\u{1F3B2}",
    emojiLabel: "dado de jogo",
    description: "Combine rodadas para revisar com variedade.",
    tileClass: "border-teal-400/35 bg-teal-500/20",
    cardClass: "border-teal-500/25 bg-card/95 hover:border-teal-400/55 hover:bg-teal-500/10",
    assetSrc: "/branding/game-modes/ape-mixed.webp",
    assetAlt: "",
    assetWidth: 384,
    assetHeight: 384,
  },
  pronunciation: {
    emoji: "\u{1F3A4}",
    emojiLabel: "microfone",
    description: "Pratique falando em voz alta.",
    tileClass: "border-orange-400/40 bg-orange-500/20",
    cardClass: "border-orange-500/30 bg-card/95 hover:border-orange-400/60 hover:bg-orange-500/10",
    assetSrc: "/branding/game-modes/ape-pronunciation.webp",
    assetAlt: "",
    assetWidth: 384,
    assetHeight: 384,
  },
};
