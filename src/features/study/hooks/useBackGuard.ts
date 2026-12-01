import { useCallback, useEffect, useRef } from "react";

const MARK = "pitecoBackGuard";

/**
 * While a game is being played, "back" (the phone's Back button or gesture, the browser's back) does not leave the
 * screen: it calls `onBack`, which asks whether to save and leave. It works by keeping one extra history entry with the
 * same address on top: Back lands on the entry below (same screen), and the guard puts its entry back.
 *
 * `release` removes that entry before the screen leaves on purpose, so the history does not keep a stray copy of the
 * game (Back from the next screen would open the game again). Call it, and wait for it, before navigating away.
 */
export function useBackGuard(active: boolean, onBack: () => void): { release: () => Promise<void> } {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const tokenRef = useRef<string | null>(null);
  const releasingRef = useRef(false);

  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    const token = Math.random().toString(36).slice(2);
    tokenRef.current = token;
    releasingRef.current = false;
    const push = () => window.history.pushState({ ...(window.history.state ?? {}), [MARK]: token }, "", window.location.href);
    push();
    const onPop = () => {
      if (releasingRef.current || tokenRef.current !== token) return;
      if ((window.history.state as Record<string, unknown> | null)?.[MARK] === token) return;
      push();
      onBackRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [active]);

  const release = useCallback(() => new Promise<void>((resolve) => {
    const token = tokenRef.current;
    tokenRef.current = null;
    if (typeof window === "undefined" || !token || (window.history.state as Record<string, unknown> | null)?.[MARK] !== token) {
      resolve();
      return;
    }
    releasingRef.current = true;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener("popstate", finish);
      resolve();
    };
    window.addEventListener("popstate", finish);
    window.history.back();
    // A history.back that never reports (no entry below) must not hold the exit.
    window.setTimeout(finish, 400);
  }), []);

  // The game ended but the screen stays (its summary): the extra entry goes, so one Back leaves as usual.
  useEffect(() => {
    if (!active && tokenRef.current) void release();
  }, [active, release]);

  return { release };
}
