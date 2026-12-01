/**
 * Lite replacement for src/local/personalEdition.ts.
 *
 * The Lite runs the same local study app as the Personal one, so `isPersonalEdition()` keeps meaning "the local
 * app" (one local profile, no landing, open straight into study). What changes is the list of screens: in the Lite
 * a path is blocked unless it is one of LITE_ROUTE_PATHS, so menus and links that check this hide every screen the
 * Lite does not have.
 */
import { isDesktopLocalRuntime } from "@/local/runtime";
import { LITE_HOME, LITE_ROUTE_PATHS } from "@/editions/lite/routes";

export function isPersonalEdition(): boolean {
  return isDesktopLocalRuntime();
}

export const PERSONAL_EDITION_HOME = LITE_HOME;

function normalize(pathname: string): string {
  const path = (pathname || "/").split(/[?#]/)[0] || "/";
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

const LITE_PATTERNS = LITE_ROUTE_PATHS.filter((route) => route !== "*").map(
  (route) => new RegExp(`^${route.split("/").map((part) => (part.startsWith(":") ? "[^/]+" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("/")}$`),
);

/** True when the Lite has no screen at `pathname`. */
export function isBlockedInPersonalEdition(pathname: string): boolean {
  const path = normalize(pathname);
  return !LITE_PATTERNS.some((pattern) => pattern.test(path));
}
