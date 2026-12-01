export const HELP_STORAGE_KEY = "piteco:help-guide:v1";

export interface HelpStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface HelpState {
  onboardingComplete: boolean;
  dismissedTips: string[];
  seenEntries: string[];
}

const EMPTY_STATE: HelpState = {
  onboardingComplete: false,
  dismissedTips: [],
  seenEntries: [],
};

function getDefaultStorage(): HelpStorageLike | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  return window.localStorage;
}

function safeRead(storage: HelpStorageLike | null, key: string): HelpState {
  if (!storage) return { ...EMPTY_STATE };
  try {
    const parsed = JSON.parse(storage.getItem(key) ?? "null") as Partial<HelpState> | null;
    return {
      onboardingComplete: parsed?.onboardingComplete === true,
      dismissedTips: Array.isArray(parsed?.dismissedTips) ? parsed.dismissedTips.filter((item): item is string => typeof item === "string") : [],
      seenEntries: Array.isArray(parsed?.seenEntries) ? parsed.seenEntries.filter((item): item is string => typeof item === "string") : [],
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

export interface HelpPersistence {
  isOnboardingComplete(): boolean;
  completeOnboarding(): void;
  isTipDismissed(id: string): boolean;
  dismissTip(id: string): void;
  isSeen(id: string): boolean;
  markSeen(id: string): void;
  resetGuide(): void;
}

export function createHelpPersistence(
  storage: HelpStorageLike | null = getDefaultStorage(),
  userId: string | null | undefined = "guest",
): HelpPersistence {
  const key = `${HELP_STORAGE_KEY}:${userId || "guest"}`;
  let state = safeRead(storage, key);

  const save = () => {
    if (!storage) return;
    try {
      storage.setItem(key, JSON.stringify(state));
    } catch {
      // Storage can be unavailable in private browsing; the in-memory state remains usable.
    }
  };

  return {
    isOnboardingComplete: () => state.onboardingComplete,
    completeOnboarding: () => {
      state = { ...state, onboardingComplete: true };
      save();
    },
    isTipDismissed: (id) => state.dismissedTips.includes(id),
    dismissTip: (id) => {
      if (!state.dismissedTips.includes(id)) state = { ...state, dismissedTips: [...state.dismissedTips, id] };
      save();
    },
    isSeen: (id) => state.seenEntries.includes(id),
    markSeen: (id) => {
      if (!state.seenEntries.includes(id)) state = { ...state, seenEntries: [...state.seenEntries, id] };
      save();
    },
    resetGuide: () => {
      state = { ...EMPTY_STATE };
      if (storage) {
        try {
          storage.removeItem(key);
        } catch {
          // Keep reset successful even when storage is unavailable.
        }
      }
    },
  };
}
