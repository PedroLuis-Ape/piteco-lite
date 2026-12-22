/**
 * The Lite's global layout (replaces src/components/layout/GlobalLayout.tsx in the Lite build only).
 *
 * The Lite has no public pages, no portal, no browser extension offer and no Super Importador button: every screen
 * is a private screen of the single local library. It also works in both orientations: the portrait lock and the
 * "turn your phone" screen of the Personal app would stop a student whose tablet is on a stand.
 */
import type { ReactNode } from "react";
import { useFreezeWatchdog } from "@/hooks/useFreezeWatchdog";
import { PrivateShell } from "@/components/layout/PrivateShell";
import "./liteTheme.css";
import "./smallScreen.css";
import "./studyLandscape.css";
import { MixedModeRecommendationBubble } from "@/features/study/components/MixedModeRecommendationBubble";
import { useFieldAboveKeyboard } from "./useFieldAboveKeyboard";
import { useReturnLostFocus } from "./useReturnLostFocus";

export function GlobalLayout({ children }: { children: ReactNode }) {
  useFreezeWatchdog();
  useFieldAboveKeyboard();
  useReturnLostFocus();
  return (
    <>
      <PrivateShell>{children}</PrivateShell>
      <MixedModeRecommendationBubble />
    </>
  );
}
