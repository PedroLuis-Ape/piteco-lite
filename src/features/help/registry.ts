import type { FeatureHelpEntry } from "./types";
import { EDITION_FEATURES } from "@/editions/features";

export const ESSENTIAL_HELP_ENTRY_IDS = [
  "library.browse",
  "library.create-folder-list",
  "cards.create-edit",
  "cards.import",
  "study.start",
  "study.choose-mode",
  "study.session-tools",
  "progress.resume",
  // Not in the Lite: it has no Reforço and no glossary (src/editions/features.ts).
  ...(EDITION_FEATURES.reinforcement ? (["review.reinforcement"] as const) : []),
  ...(EDITION_FEATURES.glossary ? (["vocabulary.search-glossary"] as const) : []),
] as const;

const entry = (value: FeatureHelpEntry): FeatureHelpEntry => value;

const ALL_FEATURE_HELP_ENTRIES: readonly FeatureHelpEntry[] = [
  entry({
    id: "library.browse",
    titleKey: "help.entries.library.browse.title",
    summaryKey: "help.entries.library.browse.summary",
    category: "library",
    goal: "organize-content",
    level: "essential",
    route: "/folders",
    keywords: ["biblioteca", "pastas", "listas", "organizar"],
    aliases: ["library", "folders", "lists", "organize"],
    spotlightTarget: "[data-help-target='library']",
    learnMore: { steps: ["help.entries.library.browse.steps.0", "help.entries.library.browse.steps.1"] },
  }),
  entry({
    id: "library.create-folder-list",
    titleKey: "help.entries.library.createFolderList.title",
    summaryKey: "help.entries.library.createFolderList.summary",
    category: "library",
    goal: "create-content",
    level: "essential",
    route: "/folders",
    keywords: ["criar pasta", "nova lista", "começar conteúdo"],
    aliases: ["create folder", "new list", "start content"],
    spotlightTarget: "[data-help-target='new-folder']",
    learnMore: { steps: ["help.entries.library.createFolderList.steps.0", "help.entries.library.createFolderList.steps.1"] },
  }),
  entry({
    id: "cards.create-edit",
    titleKey: "help.entries.cards.createEdit.title",
    summaryKey: "help.entries.cards.createEdit.summary",
    category: "cards",
    goal: "create-content",
    level: "essential",
    route: "/folders",
    keywords: ["cards", "flashcards", "editar cards", "criar cartões"],
    aliases: ["flashcards", "create cards", "edit cards", "vocabulary cards"],
    learnMore: { steps: ["help.entries.cards.createEdit.steps.0", "help.entries.cards.createEdit.steps.1"] },
  }),
  entry({
    id: "cards.import",
    titleKey: "help.entries.cards.import.title",
    summaryKey: "help.entries.cards.import.summary",
    category: "cards",
    goal: "import",
    level: "essential",
    route: "/import/super",
    keywords: ["importar", "importador", "arquivo", "texto"],
    aliases: ["import", "upload", "bulk cards", "bring content"],
    learnMore: { steps: ["help.entries.cards.import.steps.0", "help.entries.cards.import.steps.1"] },
  }),
  entry({
    id: "study.start",
    titleKey: "help.entries.study.start.title",
    summaryKey: "help.entries.study.start.summary",
    category: "study",
    goal: "study",
    level: "essential",
    route: "/folders",
    keywords: ["estudar", "começar sessão", "praticar"],
    aliases: ["study", "start session", "practice", "learn"],
    learnMore: { steps: ["help.entries.study.start.steps.0", "help.entries.study.start.steps.1"] },
  }),
  entry({
    id: "study.choose-mode",
    titleKey: "help.entries.study.chooseMode.title",
    summaryKey: "help.entries.study.chooseMode.summary",
    category: "study",
    goal: "study",
    level: "essential",
    route: "/folders",
    keywords: ["modo", "jogo", "virar cartas", "escrever"],
    aliases: ["study mode", "game mode", "multiple choice", "unscramble", "mixed practice"],
    learnMore: { steps: ["help.entries.study.chooseMode.steps.0", "help.entries.study.chooseMode.steps.1"] },
  }),
  entry({
    id: "study.session-tools",
    titleKey: "help.entries.study.sessionTools.title",
    summaryKey: "help.entries.study.sessionTools.summary",
    category: "study",
    goal: "personalize",
    level: "essential",
    route: "/folders",
    keywords: ["favoritos", "configurações", "sessão", "preferências"],
    aliases: ["favorites", "session settings", "study preferences", "tools"],
    learnMore: { steps: ["help.entries.study.sessionTools.steps.0", "help.entries.study.sessionTools.steps.1"] },
  }),
  entry({
    id: "progress.resume",
    titleKey: "help.entries.progress.resume.title",
    summaryKey: "help.entries.progress.resume.summary",
    category: "progress",
    goal: "track-progress",
    level: "essential",
    route: "/dashboard",
    keywords: ["progresso", "retomar", "continuar estudo"],
    aliases: ["progress", "resume", "continue studying", "dashboard"],
    learnMore: { steps: ["help.entries.progress.resume.steps.0", "help.entries.progress.resume.steps.1"] },
  }),
  entry({
    id: "review.reinforcement",
    titleKey: "help.entries.review.reinforcement.title",
    summaryKey: "help.entries.review.reinforcement.summary",
    category: "review",
    goal: "review-mistakes",
    level: "essential",
    route: "/reinforcement",
    keywords: ["reforço", "revisar erros", "cards difíceis"],
    aliases: ["review", "reinforcement", "mistakes", "difficult cards"],
    learnMore: { steps: ["help.entries.review.reinforcement.steps.0", "help.entries.review.reinforcement.steps.1"] },
  }),
  entry({
    id: "vocabulary.search-glossary",
    titleKey: "help.entries.vocabulary.searchGlossary.title",
    summaryKey: "help.entries.vocabulary.searchGlossary.summary",
    category: "vocabulary",
    goal: "organize-content",
    level: "essential",
    route: "/folders",
    keywords: ["glossário", "buscar termo", "vocabulário", "cobertura"],
    aliases: ["glossary", "search term", "vocabulary", "coverage"],
    learnMore: { steps: ["help.entries.vocabulary.searchGlossary.steps.0", "help.entries.vocabulary.searchGlossary.steps.1"] },
  }),
  entry({
    id: "kingdom.mode",
    titleKey: "help.entries.kingdom.mode.title",
    summaryKey: "help.entries.kingdom.mode.summary",
    category: "kingdom",
    goal: "study",
    level: "advanced",
    route: "/reino",
    keywords: ["modo reino", "fases", "atividades", "desbloqueio"],
    aliases: ["kingdom mode", "kingdom", "learning journey", "phases"],
    learnMore: { steps: ["help.entries.kingdom.mode.steps.0", "help.entries.kingdom.mode.steps.1"] },
  }),
];

// The Lite's help only talks about what the Lite has: no Reforço, glossary or Reinos.
const LITE_HIDDEN_HELP = new Set([
  ...(EDITION_FEATURES.reinforcement ? [] : ["review.reinforcement"]),
  ...(EDITION_FEATURES.glossary ? [] : ["vocabulary.search-glossary"]),
  ...(EDITION_FEATURES.webSurfaces ? [] : ["kingdom.mode"]),
]);
export const FEATURE_HELP_ENTRIES: readonly FeatureHelpEntry[] = ALL_FEATURE_HELP_ENTRIES.filter((item) => !LITE_HIDDEN_HELP.has(item.id));

const HELP_ENTRY_BY_ID = new Map(FEATURE_HELP_ENTRIES.map((item) => [item.id, item]));

export function getHelpEntry(id: string): FeatureHelpEntry | undefined {
  return HELP_ENTRY_BY_ID.get(id);
}
