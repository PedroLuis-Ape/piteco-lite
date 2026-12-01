/**
 * The navigation policy of the whole app (DESIGN.md, "Navegação"): going back returns to the step the person came from,
 * never to the start by itself.
 *
 * - Voltar: the previous step of the path actually walked (the trail below), skipping entries of the same screen.
 * - Sair da prática: save, then the screen the practice was opened from (the games hub, the Reforço, the Home resume
 *   card...). Without history: the hub of that list.
 * - Ir para o início: only by choice (the Início item of the menu).
 * - Trocar de jogo: the hub of the list (Ajustes). Trocar de lista: Voltar from the hub, to the folder.
 * - Without history (the app was opened on that screen, or the place no longer exists): the safe parent in the
 *   hierarchy (practice → hub → folder → Biblioteca → Início), never a jump to the start.
 *
 * The trail mirrors the router's history index (history.state.idx): what was open at each step. It lives in
 * sessionStorage, so a reload keeps it, and nothing of it leaves the device.
 */
import type { NavigateFunction } from "react-router-dom";

const TRAIL_KEY = "piteco.navTrail.v1";
const SCROLL_KEY = "piteco.navScroll.v1";
const MAX_STEPS = 200;

type Trail = Record<string, string>;

function storage(): Storage | null {
  try {
    return typeof sessionStorage !== "undefined" ? sessionStorage : null;
  } catch {
    return null;
  }
}

function read<T extends object>(key: string): T {
  try {
    const raw = storage()?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : ({} as T);
  } catch {
    return {} as T;
  }
}

function write(key: string, value: object): void {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: navigation still works, only the memory of the path is shorter.
  }
}

/** The router's index of the current history entry (0 = the first one the app opened). */
export function currentHistoryIndex(): number {
  if (typeof window === "undefined") return 0;
  const idx = Number((window.history.state as { idx?: unknown } | null)?.idx ?? 0);
  return Number.isFinite(idx) && idx > 0 ? idx : 0;
}

/** Records that `path` (pathname + search) is open at `index`; a new step forgets the steps after it. */
export function recordStep(path: string, index: number = currentHistoryIndex(), action: "PUSH" | "POP" | "REPLACE" = "PUSH"): void {
  const trail = read<Trail>(TRAIL_KEY);
  if (action === "PUSH") {
    for (const key of Object.keys(trail)) if (Number(key) > index) delete trail[key];
  }
  trail[String(index)] = path;
  const keys = Object.keys(trail).map(Number).sort((a, b) => a - b);
  while (keys.length > MAX_STEPS) delete trail[String(keys.shift())];
  write(TRAIL_KEY, trail);
}

export function stepAt(index: number): string | null {
  return read<Trail>(TRAIL_KEY)[String(index)] ?? null;
}

const pathnameOf = (path: string) => path.split(/[?#]/)[0];

/**
 * The parent of a screen in the hierarchy, for when there is no step to go back to.
 * `listFolder`: the folder of the list, when the screen knows it.
 */
export function safeParentRoute(pathname: string, context: { listFolder?: string | null; parentFolder?: string | null } = {}): string {
  const list = pathname.match(/^\/list\/([^/]+)(\/[^/]+)?/);
  if (list) {
    const [, id, sub] = list;
    // A practice or a study screen of a list goes to the list's hub; the hub and the list itself go to the folder.
    if (sub && sub !== "/games") return `/list/${id}/games`;
    return context.listFolder ? `/folder/${context.listFolder}` : "/folders";
  }
  if (/^\/folder\/[^/]+/.test(pathname)) return context.parentFolder ? `/folder/${context.parentFolder}` : "/folders";
  if (/^\/(reinforcement|word-reinforcement)/.test(pathname)) return "/dashboard";
  if (/^\/matematica\/.+/.test(pathname)) return "/matematica";
  if (/^\/provas\/.+/.test(pathname)) return "/provas";
  if (/^\/settings\/.+/.test(pathname)) return "/settings";
  return "/dashboard";
}

/**
 * Go back one step of the path actually walked. `skip` passes over steps that are still "here" (the same practice with
 * another query, a guard entry). With no such step, `fallback` (replacing the current entry, so Back does not loop).
 */
export function goBack(navigate: NavigateFunction, options: { fallback: string; skip?: (path: string) => boolean }): void {
  const here = currentHistoryIndex();
  for (let index = here - 1; index >= 0; index -= 1) {
    const path = stepAt(index);
    // An unknown step right below (history from before the trail existed) is still the step the person came from.
    if (path === null) {
      if (index === here - 1) { navigate(-1); return; }
      break;
    }
    if (options.skip?.(path)) continue;
    navigate(index - here);
    return;
  }
  navigate(options.fallback, { replace: true });
}

/** Leave a practice: back to where it was opened from, skipping the practice's own steps; without history, the hub. */
export function leavePractice(navigate: NavigateFunction, options: { practicePath: string; fallback: string }): void {
  const practice = pathnameOf(options.practicePath);
  goBack(navigate, { fallback: options.fallback, skip: (path) => pathnameOf(path) === practice });
}

// ── Scroll: each step remembers where it was, and coming back puts it there again ──

export function saveScroll(index: number, top: number): void {
  const positions = read<Record<string, number>>(SCROLL_KEY);
  positions[String(index)] = Math.round(top);
  write(SCROLL_KEY, positions);
}

export function savedScroll(index: number): number | null {
  const value = read<Record<string, number>>(SCROLL_KEY)[String(index)];
  return typeof value === "number" ? value : null;
}
