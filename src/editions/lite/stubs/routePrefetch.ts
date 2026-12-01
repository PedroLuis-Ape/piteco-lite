/**
 * Lite replacement for src/lib/routePrefetch.ts. Same behaviour, but it can only warm up screens the Lite has: the
 * Personal map also names web pages (store, goals, notes, classes, ...), and listing them would pull those pages
 * into the Lite package.
 */
import { isSafeModeEnabled } from "@/lib/safeMode";

const prefetched = new Set<string>();

function isWeakDevice(): boolean {
  try {
    const nav = navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
      deviceMemory?: number;
    };
    if (nav.connection?.saveData) return true;
    if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4) return true;
    if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4) return true;
    const effective = nav.connection?.effectiveType;
    if (effective && /(^|-)(2g|slow-2g)$/.test(effective)) return true;
  } catch {
    /* noop */
  }
  return false;
}

const routeImportMap: Record<string, () => Promise<unknown>> = {
  "/": () => import("@/pages/Index"),
  "/folders": () => import("@/pages/Folders"),
  "/trash": () => import("@/pages/Trash"),
};

export function prefetchRoute(path: string) {
  if (isSafeModeEnabled()) return;
  if (isWeakDevice()) return;
  if (prefetched.has(path)) return;
  const loader = routeImportMap[path];
  if (!loader) return;
  prefetched.add(path);
  const schedule = typeof requestIdleCallback === "function" ? requestIdleCallback : (cb: () => void) => setTimeout(cb, 100);
  schedule(() => {
    loader().catch(() => {
      prefetched.delete(path);
    });
  });
}

export function prefetchCommonRoutes() {
  // Intentional no-op, as in the Personal file.
}
