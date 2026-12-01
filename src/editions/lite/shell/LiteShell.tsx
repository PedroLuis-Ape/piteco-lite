/**
 * The Lite's private shell (replaces src/components/layout/PrivateShell.tsx in the Lite build only).
 *
 * It keeps the Personal app's calm layout (side menu on wide screens, top bar and bottom tabs on phones, zoom,
 * theme) and mounts only what the Lite has: one library, the study resume agent, the offline voice warm-up and the
 * Lite update check. No sync, no cloud voice, no MCP, no Personal updater, no bug report, no store or classes.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { ApeTabBar } from "@/components/ape/ApeTabBar";
import { GlobalFooter } from "@/components/layout/GlobalFooter";
import { ThemeSwitch } from "@/components/layout/ThemeSwitch";
import { InstitutionProvider } from "@/contexts/InstitutionContext";
import { PitecoLogo } from "@/features/gamification/components/PitecoLogo";
import { HelpProvider } from "@/features/help/HelpProvider";
import { ZoomButton } from "@/features/settings/ZoomControl";
import { StudyResumeAgent } from "@/features/study/components/StudyResumeAgent";
import { useMinWidth } from "@/hooks/use-min-width";
import { sideNavWidth, useSideNavCollapsed } from "@/hooks/useSideNavCollapsed";
import { isActiveStudyPath } from "@/lib/isActiveStudyPath";
import { cn } from "@/lib/utils";
import { LiteLibraryGate } from "./LiteLibraryGate";
import { LiteSideNav } from "./LiteSideNav";
import { LiteUpdateBadge } from "../update/LiteUpdateBadge";
import { checkForLiteUpdate } from "../update/liteUpdate";
import { LiteUpdateNotice } from "../update/LiteUpdateNotice";
import { TourProvider } from "../tour/TourProvider";
import "@/styles/space-ui-v1.css";
import "@/styles/space-ui-components.css";
import "@/styles/space-ui-widgets.css";
import "@/styles/space-ui-reference-match.css";
import "@/styles/space-ui-performance.css";
import "@/styles/calm-ui.css";
import "@/styles/piteco-helice.css";
import "@/styles/space-ui-mobile-shell.css";

interface PrivateShellProps {
  children: ReactNode;
}

function whenIdle(run: () => void, fallbackMs: number): () => void {
  const ric = (window as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) {
    const handle = ric(run, { timeout: fallbackMs });
    return () => (window as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(handle);
  }
  const handle = window.setTimeout(run, fallbackMs);
  return () => window.clearTimeout(handle);
}

function LiteShellInner({ children }: PrivateShellProps) {
  const location = useLocation();
  const wide = useMinWidth(1024);
  const sideCollapsed = useSideNavCollapsed();
  const [idle, setIdle] = useState(false);

  useEffect(() => whenIdle(() => setIdle(true), 2500), []);

  // The neural voice loads in its worker once the app is idle, so the first card does not pay the model load. It
  // never generates or plays audio here, and never downloads anything: the model ships inside the package.
  useEffect(() => {
    if (!idle) return;
    const controller = new AbortController();
    void import("@/features/study/lib/offlineNeuralTts")
      .then(({ warmOfflineNeuralTts }) => warmOfflineNeuralTts({ signal: controller.signal }))
      .catch(() => { /* the study screen warms it again on demand */ });
    return () => controller.abort();
  }, [idle]);

  // One quiet check of the Lite channel per half day. Offline, nothing happens.
  useEffect(() => {
    if (!idle) return;
    void checkForLiteUpdate();
  }, [idle]);

  const isActiveStudyRoute = isActiveStudyPath(location.pathname);
  const sideNav = wide && !isActiveStudyRoute;

  return (
    <TourProvider>
    <div className="calm-ui space-ui-mobile-shell space-ui-shell flex min-h-screen flex-col" data-edition="lite">
      <StudyResumeAgent />
      <LiteUpdateNotice />

      {!wide && !isActiveStudyRoute && (
        <header className="space-ui-header space-ui-mobile-topbar sticky top-0 z-50 flex h-14 w-full items-center gap-2 border-b px-3">
          <PitecoLogo className="h-7 w-7 shrink-0" />
          <span className="min-w-0 truncate text-base font-extrabold">
            Piteco <span className="font-semibold text-muted-foreground">Lite</span>
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <LiteUpdateBadge />
            {/* A zoomed-in desktop window gets this compact bar too: the magnifier stays in reach (renders nothing on Android). */}
            <ZoomButton />
            <ThemeSwitch compact />
          </div>
        </header>
      )}

      <div className="space-ui-app-frame flex min-w-0 flex-1 items-start">
        {!sideNav && <ApeTabBar />}
        {sideNav && <LiteSideNav />}
        <div
          className={cn("space-ui-content flex min-h-0 min-w-0 flex-1 flex-col transition-[margin] duration-200 ease-out")}
          style={sideNav ? { marginLeft: sideNavWidth(sideCollapsed) } : undefined}
        >
          <main className="space-ui-main min-w-0 flex-1">{children}</main>
          {!isActiveStudyRoute && (
            <div className="space-ui-footer-wrap ape-content-safe-bottom pb-24 md:pb-20">
              <GlobalFooter />
            </div>
          )}
        </div>
      </div>
    </div>
    </TourProvider>
  );
}

export function PrivateShell({ children }: PrivateShellProps) {
  return (
    <LiteLibraryGate>
      <InstitutionProvider>
        <HelpProvider>
          <LiteShellInner>{children}</LiteShellInner>
        </HelpProvider>
      </InstitutionProvider>
    </LiteLibraryGate>
  );
}
