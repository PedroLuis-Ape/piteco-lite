import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useAuthUser } from "@/hooks/useAuthUser";
import { createHelpPersistence, type HelpPersistence } from "./persistence";
import { getHelpEntry } from "./registry";
import { searchHelp } from "./search";
import type { FeatureHelpEntry } from "./types";
import { OnboardingDialog } from "./components/OnboardingDialog";

interface HelpContextValue {
  activeHelpId: string | null;
  openContextualHelp: (id: string) => void;
  closeContextualHelp: () => void;
  getEntry: (id: string) => FeatureHelpEntry | undefined;
  search: (query: string) => FeatureHelpEntry[];
  onboardingOpen: boolean;
  openOnboarding: () => void;
  completeOnboarding: () => void;
  skipOnboarding: () => void;
  isTipDismissed: (id: string) => boolean;
  dismissTip: (id: string) => void;
  markSeen: (id: string) => void;
  isSeen: (id: string) => boolean;
  resetGuide: () => void;
}

const HelpContext = createContext<HelpContextValue | null>(null);

export function HelpProvider({ children }: { children: ReactNode }) {
  const { userId, isLoading } = useAuthUser();
  const location = useLocation();
  const persistence = useMemo<HelpPersistence>(() => createHelpPersistence(undefined, userId), [userId]);
  const [activeHelpId, setActiveHelpId] = useState<string | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [, setRevision] = useState(0);
  const onboardingPromptedFor = useRef<string | null>(null);

  useEffect(() => {
    if (isLoading || !userId || location.pathname !== "/dashboard") return;
    if (onboardingPromptedFor.current === userId) return;
    onboardingPromptedFor.current = userId;
    if (!persistence.isOnboardingComplete()) setOnboardingOpen(true);
  }, [isLoading, location.pathname, persistence, userId]);

  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const completeOnboarding = useCallback(() => {
    persistence.completeOnboarding();
    setOnboardingOpen(false);
    refresh();
  }, [persistence, refresh]);
  const resetGuide = useCallback(() => {
    persistence.resetGuide();
    onboardingPromptedFor.current = null;
    setOnboardingOpen(true);
    refresh();
  }, [persistence, refresh]);

  const value = useMemo<HelpContextValue>(() => ({
    activeHelpId,
    openContextualHelp: setActiveHelpId,
    closeContextualHelp: () => setActiveHelpId(null),
    getEntry: getHelpEntry,
    search: searchHelp,
    onboardingOpen,
    openOnboarding: () => setOnboardingOpen(true),
    completeOnboarding,
    skipOnboarding: completeOnboarding,
    isTipDismissed: persistence.isTipDismissed,
    dismissTip: (id) => { persistence.dismissTip(id); refresh(); },
    markSeen: (id) => { persistence.markSeen(id); refresh(); },
    isSeen: persistence.isSeen,
    resetGuide,
  }), [activeHelpId, completeOnboarding, onboardingOpen, persistence, refresh, resetGuide]);

  return (
    <HelpContext.Provider value={value}>
      {children}
      <OnboardingDialog
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
        onComplete={completeOnboarding}
        onSkip={completeOnboarding}
      />
    </HelpContext.Provider>
  );
}

export function useOptionalHelp(): HelpContextValue | null {
  return useContext(HelpContext);
}

export function useHelp(): HelpContextValue {
  const context = useOptionalHelp();
  if (!context) throw new Error("useHelp must be used inside HelpProvider");
  return context;
}
