/** The edition this bundle was built for, fixed at build time by `PITECO_EDITION` (see scripts/build/edition.mjs).
 *
 * Use these helpers, never `process.env` or a runtime flag: the value is a compile-time constant, so the bundler
 * can drop the branches of the other edition. Nothing reads them yet (checkpoint C1 only adds the switch); the
 * personal edition and the web keep behaving exactly as before.
 */
export type PitecoEdition = "personal" | "lite";

export const PITECO_EDITION: PitecoEdition = __PITECO_EDITION__;

export function isLiteEdition(): boolean {
  return PITECO_EDITION === "lite";
}

export function isPersonalBuild(): boolean {
  return PITECO_EDITION === "personal";
}
