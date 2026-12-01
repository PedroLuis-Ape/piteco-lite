/** Runtime boundary for the local Tauri application.
 *
 * The web build keeps its existing Supabase behavior. The Tauri build sets
 * `__TAURI_INTERNALS__` and must use local repositories only. Keeping this
 * check in one module prevents accidental network fallbacks from spreading
 * through components during the migration.
 */
export function isLocalAppRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Compatibility name used by existing screens; do not use it to identify the operating system. */
export function isDesktopLocalRuntime(): boolean {
  return isLocalAppRuntime();
}

export function assertLocalRuntime(): void {
  if (!isLocalAppRuntime()) {
    throw new Error("O repositório SQLite local só está disponível no aplicativo Piteco.");
  }
}

