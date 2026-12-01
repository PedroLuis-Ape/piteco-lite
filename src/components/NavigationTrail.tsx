import { useEffect, useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { currentHistoryIndex, recordStep, savedScroll, saveScroll } from "@/lib/navigationPolicy";

/**
 * Records the path the person walks (lib/navigationPolicy) and gives each step back its scroll position: a new screen
 * opens at the top, and coming back (Voltar, the phone's Back) returns to where the list was. Mounted once, inside the
 * router. Renders nothing.
 */
export function NavigationTrail() {
  const location = useLocation();
  const action = useNavigationType();

  useEffect(() => {
    // The app restores scroll itself: the browser's own restoration runs before the content has loaded.
    try { window.history.scrollRestoration = "manual"; } catch { /* older WebView */ }
    let timer = 0;
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => saveScroll(currentHistoryIndex(), window.scrollY), 120);
    };
    // Also right before anything the person does (a click, a tap, a key): the step about to be left keeps its exact
    // place even if no scroll event was delivered since (a window behind another delivers none).
    const saveNow = () => saveScroll(currentHistoryIndex(), window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointerdown", saveNow, { capture: true, passive: true });
    window.addEventListener("keydown", saveNow, { capture: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointerdown", saveNow, { capture: true });
      window.removeEventListener("keydown", saveNow, { capture: true });
    };
  }, []);

  useLayoutEffect(() => {
    const index = currentHistoryIndex();
    recordStep(location.pathname + location.search, index, action);
    if (action !== "POP") {
      if (action === "PUSH") window.scrollTo(0, 0);
      return;
    }
    const target = savedScroll(index);
    if (target === null || target <= 0) return;
    // The screen comes back with its data loading: wait (at most 1.5 s) until it is tall enough, then place it. A wheel,
    // a touch or a key from the person stops the wait at once.
    let cancelled = false;
    const stop = () => { cancelled = true; };
    window.addEventListener("wheel", stop, { passive: true, once: true });
    window.addEventListener("touchstart", stop, { passive: true, once: true });
    window.addEventListener("keydown", stop, { once: true });
    const started = performance.now();
    let frame = 0;
    // Place it only once the screen has settled (the same height for ~150 ms): content still loading above would
    // otherwise push the page past the place (the browser's scroll anchoring).
    let lastHeight = -1;
    let stable = 0;
    const place = () => {
      if (cancelled) return;
      const height = document.documentElement.scrollHeight;
      stable = height === lastHeight ? stable + 1 : 0;
      lastHeight = height;
      const reachable = height - window.innerHeight >= target - 4;
      if ((reachable && stable >= 3) || performance.now() - started > 1500) {
        window.scrollTo(0, target);
        return;
      }
      frame = window.setTimeout(place, 50);
    };
    frame = window.setTimeout(place, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(frame);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
    // A new entry (or the same entry popped again) is identified by the location key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  return null;
}
