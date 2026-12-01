/**
 * Lite replacement for src/lib/bootStability.ts: the same once-per-build cleanup of stale service workers and caches.
 * The Personal file also recognises the online editor's preview hosts; the Lite is never served from one, so only
 * the iframe check remains.
 */
import { APP_BUILD_ID } from "@/lib/versionManager";
import { removableCaches } from "@/lib/protectedCaches";

const CLEANUP_GUARD_KEY = "ape_boot_cleanup_build";

export function isPreviewContext(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

async function cleanupLegacyServiceWorkers(): Promise<void> {
  try {
    if (!("serviceWorker" in navigator)) return;
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.allSettled(regs.map((registration) => registration.unregister()));
  } catch (error) {
    console.warn("[BootStability] SW cleanup failed:", error);
  }
}

async function cleanupLegacyCaches(): Promise<void> {
  try {
    if (!("caches" in window)) return;
    // The generated voice lives in a cache too, and must not go with the stale ones.
    const names = removableCaches(await caches.keys());
    await Promise.allSettled(names.map((name) => caches.delete(name)));
  } catch (error) {
    console.warn("[BootStability] Cache cleanup failed:", error);
  }
}

let bootRan = false;

export function runBootStability(): void {
  if (bootRan) return;
  bootRan = true;
  if (isPreviewContext()) return;
  try {
    if (localStorage.getItem(CLEANUP_GUARD_KEY) === APP_BUILD_ID) return;
    localStorage.setItem(CLEANUP_GUARD_KEY, APP_BUILD_ID);
  } catch {
    /* best-effort */
  }
  void cleanupLegacyServiceWorkers();
  void cleanupLegacyCaches();
}
