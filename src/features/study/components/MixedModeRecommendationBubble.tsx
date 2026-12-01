import { isPersonalEdition } from "@/local/personalEdition";
import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The recommendation is intentionally transient so it never becomes permanent UI chrome.
const DISPLAY_DURATION_MS = 10_000;

function buildMixedTarget(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  params.set("mode", "mixed");
  if (!params.has("order")) params.set("order", "random");
  const query = params.toString();

  if (pathname.endsWith("/games")) {
    return `${pathname.replace(/\/games$/, "/mixed-study")}${query ? `?${query}` : ""}`;
  }

  return "/portal";
}

function shouldShow(pathname: string): boolean {
  return pathname.endsWith("/games");
}

export function MixedModeRecommendationBubble() {
  const location = useLocation();
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(false);
  const activeHubPathRef = useRef<string | null>(null);
  const eligible = shouldShow(location.pathname);
  const target = useMemo(
    () => buildMixedTarget(location.pathname, location.search),
    [location.pathname, location.search],
  );

  useEffect(() => {
    if (!eligible) {
      // Leaving the hub ends the current visit. Entering it again starts a new one.
      activeHubPathRef.current = null;
      return undefined;
    }

    if (activeHubPathRef.current !== location.pathname) {
      activeHubPathRef.current = location.pathname;
      setDismissed(false);
    }

    const timer = window.setTimeout(() => {
      setDismissed(true);
    }, DISPLAY_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [eligible, location.pathname]);

  // The Windows edition keeps nothing floating over the screen: the mode card already says it is recommended.
  if (!eligible || dismissed || isPersonalEdition()) return null;

  const handleAction = () => {
    setDismissed(true);
    navigate(target);
  };

  return (
    <aside
      className={cn(
        "fixed right-2 z-40 w-[min(15.5rem,calc(100vw-1rem))] rounded-xl border border-primary/25",
        "bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] bg-background/95 p-2.5 shadow-lg backdrop-blur-md",
        "max-h-[min(12rem,calc(100dvh-7rem))] overflow-y-auto overscroll-contain ape-overlay-scroll motion-safe:animate-in motion-safe:slide-in-from-bottom-2 motion-safe:fade-in motion-safe:duration-200 motion-reduce:animate-none",
        "sm:bottom-6 sm:right-6 sm:w-[320px] sm:rounded-2xl sm:p-4 sm:shadow-xl",
      )}
      aria-label="Recomendação de modo de estudo"
      role="status"
    >
      <div className="flex items-start gap-2 sm:gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:h-9 sm:w-9 sm:rounded-xl">
          <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold sm:text-sm">Prática Mista recomendada</p>
              <p className="mt-1 hidden text-xs leading-relaxed text-muted-foreground sm:block">
                Rodadas curtas, exercícios variados e revisão automática dos cards errados.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground touch-manipulation transition hover:bg-muted hover:text-foreground"
              aria-label="Fechar recomendação"
            >
              <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          </div>

          <Button
            size="sm"
            className="mt-2 min-h-11 w-full rounded-lg px-3 text-xs touch-manipulation sm:mt-3 sm:h-9"
            onClick={handleAction}
          >
            Começar Prática Mista
          </Button>
        </div>
      </div>
    </aside>
  );
}
