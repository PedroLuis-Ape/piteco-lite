/**
 * Whether the student is using the device right now: touching, scrolling or typing in the last moments. A phone runs
 * the voice model on its processor, so background generation waits for a quiet moment instead of competing with the
 * screen (that competition froze the app). A click never waits: it asks for its phrase at the top priority.
 */
const INTERACTION_EVENTS = ["scroll", "wheel", "touchstart", "touchmove", "pointerdown", "keydown"] as const;
const CHECK_EVERY_MS = 300;

let lastInteraction = -Infinity;
let installed = false;

function install(): void {
  if (installed || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
  installed = true;
  const mark = () => { lastInteraction = performance.now(); };
  for (const type of INTERACTION_EVENTS) window.addEventListener(type, mark, { capture: true, passive: true });
}

/** For tests: as if the student had just touched the screen. */
export function markDeviceInteractionForTests(at = performance.now()): void {
  lastInteraction = at;
}

export function resetDeviceQuietForTests(): void {
  lastInteraction = -Infinity;
}

/**
 * Resolves true once nobody touched the device for `quietMs` and `isBusy()` (an audio playing) is false; false if the
 * signal aborts first.
 */
export async function waitForQuietDevice(options: { signal?: AbortSignal; quietMs?: number; isBusy?: () => boolean } = {}): Promise<boolean> {
  install();
  const quietMs = options.quietMs ?? 1500;
  for (;;) {
    if (options.signal?.aborted) return false;
    if (performance.now() - lastInteraction >= quietMs && !options.isBusy?.()) return true;
    await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS));
  }
}
