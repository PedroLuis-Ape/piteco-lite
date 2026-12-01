import type { HelpOnboardingStep } from "./types";

export const ONBOARDING_STEPS: readonly HelpOnboardingStep[] = [
  { id: "library", entryId: "library.browse", titleKey: "help.onboarding.library.title", summaryKey: "help.onboarding.library.summary" },
  { id: "folder-list", entryId: "library.create-folder-list", titleKey: "help.onboarding.folderList.title", summaryKey: "help.onboarding.folderList.summary" },
  { id: "cards", entryId: "cards.create-edit", titleKey: "help.onboarding.cards.title", summaryKey: "help.onboarding.cards.summary" },
  { id: "study", entryId: "study.start", titleKey: "help.onboarding.study.title", summaryKey: "help.onboarding.study.summary" },
  { id: "progress", entryId: "progress.resume", titleKey: "help.onboarding.progress.title", summaryKey: "help.onboarding.progress.summary" },
];
