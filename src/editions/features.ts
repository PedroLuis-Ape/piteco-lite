/**
 * What each edition has, decided at build time (spec "Piteco Lite", sections 3 and 9).
 *
 * Shared screens ask these constants instead of hiding things with CSS. `PITECO_EDITION` is replaced by the bundler,
 * so in the Lite build every `false` branch is dropped together with what only it imports; in the Personal build
 * every flag is `true` and the screens behave exactly as before.
 */
import { PITECO_EDITION } from "./edition";

const personal = PITECO_EDITION !== "lite";

// A plain literal, not Object.freeze(...): the bundler folds the flags only from a literal it can see through.
export const EDITION_FEATURES = {
  /** Several institutions and the institution switcher (the Lite has one hidden library). */
  institutions: personal,
  /** Pronunciation practice (the Lite keeps flip, multiple choice, writing, word order and mixed). */
  pronunciation: personal,
  /** Estudo Avançado, rule sequences and study items. */
  advancedStudy: personal,
  /** Central de Reforço, word reinforcement and mastery. */
  reinforcement: personal,
  /** Contextual and global glossary, word hints and word lookup. */
  glossary: personal,
  /** Doubts marked while studying ("sinalizar para revisão"). */
  doubts: personal,
  /** Layered cards (several forms on one card). */
  layeredCards: personal,
  /** Card images, list images and PDFs attached to lists. */
  media: personal,
  /** Detailed explanations, tips, extra examples and the "Entender" panel. */
  explanations: personal,
  /** Escrita Pontual (the annotation tool; the Write game stays). */
  pointWriting: personal,
  /** Goals, classes, teachers, store and every web-only surface reached from shared screens. */
  webSurfaces: personal,
  /** Super Importador and the specialised importers (the Lite has its own simple importer at /import). */
  superImporter: personal,
} as const;

export type EditionFeature = keyof typeof EDITION_FEATURES;
