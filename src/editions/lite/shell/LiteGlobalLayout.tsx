/**
 * The Lite's global layout (replaces src/components/layout/GlobalLayout.tsx in the Lite build only).
 *
 * The Lite has no public pages, no portal, no browser extension offer and no Super Importador button: every screen
 * is a private screen of the single local library.
 */
import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useFreezeWatchdog } from "@/hooks/useFreezeWatchdog";
import { MobilePortraitOnlyGate } from "@/components/layout/MobilePortraitOnlyGate";
import { PrivateShell } from "@/components/layout/PrivateShell";
import { MixedModeRecommendationBubble } from "@/features/study/components/MixedModeRecommendationBubble";
import { isActiveStudyPath } from "@/lib/isActiveStudyPath";
import { installPortraitOrientationGuard } from "@/lib/portraitOrientationLock";
import { useEffect } from "react";

export function GlobalLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  useFreezeWatchdog();
  useEffect(() => installPortraitOrientationGuard(), []);
  return (
    <>
      <PrivateShell>{children}</PrivateShell>
      <MobilePortraitOnlyGate active={isActiveStudyPath(location.pathname)} />
      <MixedModeRecommendationBubble />
    </>
  );
}
