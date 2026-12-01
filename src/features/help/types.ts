export type HelpLevel = "essential" | "advanced" | "power-user";

export type HelpCategory =
  | "library"
  | "cards"
  | "study"
  | "progress"
  | "review"
  | "vocabulary"
  | "kingdom";

export type HelpGoal =
  | "create-content"
  | "organize-content"
  | "study"
  | "review-mistakes"
  | "import"
  | "export"
  | "track-progress"
  | "teach-students"
  | "personalize";

export interface HelpLearnMore {
  steps: string[];
}

export interface FeatureHelpEntry {
  id: string;
  titleKey: string;
  summaryKey: string;
  category: HelpCategory;
  goal: HelpGoal;
  level: HelpLevel;
  route?: string;
  keywords: string[];
  aliases: string[];
  spotlightTarget?: string;
  learnMore: HelpLearnMore;
  new?: boolean;
}

export interface HelpOnboardingStep {
  id: string;
  entryId: string;
  titleKey: string;
  summaryKey: string;
}
