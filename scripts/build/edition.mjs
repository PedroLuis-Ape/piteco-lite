// Which edition a build produces, decided once at build time (docs/piteco-lite/PLANO-DIRETOR-PITECO-LITE.md, C1).
//
// "personal" is the owner's app and the web edition exactly as they are today; it is the default, so a build that
// says nothing keeps producing it. "lite" is the public edition: later checkpoints use this value to leave the
// private modules out of the package. A typo must never silently fall back to one edition or the other, so any
// other value stops the build.
export const PITECO_EDITIONS = Object.freeze(["personal", "lite"]);
export const DEFAULT_PITECO_EDITION = "personal";

export function resolvePitecoEdition(env = process.env) {
  const raw = env.PITECO_EDITION;
  if (raw === undefined || raw.trim() === "") return DEFAULT_PITECO_EDITION;
  const value = raw.trim();
  if (!PITECO_EDITIONS.includes(value)) {
    throw new Error(`PITECO_EDITION="${value}" não existe. Use "personal" (padrão) ou "lite".`);
  }
  return value;
}
