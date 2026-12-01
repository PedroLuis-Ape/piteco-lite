// What must never appear in a Lite package (gate G5 of docs/piteco-lite/AUDITORIA-SEGURANCA-PITECO-LITE.md).
//
// None of these is a secret: they are public identifiers and names of the owner's private infrastructure (the
// online edition, the personal cloud, the release channel, the MCP, local folders). A public package that carries
// them points strangers at that infrastructure, so the Lite build fails when any of them shows up. Matching is
// case-insensitive.
// Project identifiers of the maintainer's private services are not published: pass them, comma separated, in
// PITECO_PRIVATE_MARKERS when building official releases.
const PRIVATE_MARKERS = (process.env.PITECO_PRIVATE_MARKERS ?? "").split(",").map((marker) => marker.trim()).filter(Boolean)
  .map((marker) => ({ marker: marker.toLowerCase(), why: "identificador privado do mantenedor" }));
export const FORBIDDEN_MARKERS = Object.freeze([
  ...PRIVATE_MARKERS,
  { marker: "supabase.co", why: "endereço de projeto Supabase" },
  { marker: "sb_publishable_", why: "chave publicável de projeto Supabase" },
  { marker: "service_role", why: "papel de serviço do Supabase" },
  { marker: "eyJhbGciOi", why: "token JWT embutido" },
  { marker: "piteco-releases", why: "canal de instaladores do Personal" },
  { marker: "pedroluis-ape", why: "conta do proprietário usada em endereços de infraestrutura" },
  { marker: "github.io", why: "página de retorno de login do Personal" },
  { marker: "piteco-data", why: "pasta de dados do Personal" },
  { marker: "piteco-backups", why: "pasta de backups do Personal" },
  { marker: "piteco-mcp", why: "servidor MCP pessoal" },
  { marker: "piteco_mcp", why: "chaves e variáveis do MCP pessoal" },
  { marker: "lovable", why: "integração da edição online (Lovable)" },
]);

/**
 * The developer's own folders, worked out on the build machine and never written in the repository: the home
 * folder (it holds the account name) and the checkout. Both slash styles, because compilers record either.
 */
export function localPathMarkers(home, checkout) {
  const markers = [];
  // The home folder blocks a release (it holds the account name). The checkout path is only a warning: it names
  // no person and no service, and Android build tools record it in an App Bundle's resource table.
  for (const [value, why, severity] of [
    [home, "pasta pessoal da máquina de build (contém o nome da conta)", "bloqueia"],
    [checkout, "pasta do repositório na máquina de build", "aviso"],
  ]) {
    if (!value) continue;
    for (const variant of new Set([value, value.replaceAll("\\", "/"), value.replaceAll("/", "\\")])) {
      markers.push({ marker: variant.toLowerCase(), why, severity });
    }
  }
  return markers;
}

// A real address in a public package is a leak until proven otherwise.
export const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

// The Lite's own public release channel is the one place it may name: the update check and the download page. The
// Personal channel stays forbidden ("piteco-releases"), and so does any other use of the owner's account name.
export const LITE_CHANNEL_PHRASES = Object.freeze([
  "api.github.com/repos/pedroluis-ape/piteco-lite/",
  "github.com/pedroluis-ape/piteco-lite/",
  "github.com/pedroluis-ape/piteco-lite#",
]);

/** Every forbidden marker found in `text`, with its count. */
export function findForbiddenMarkers(text, extra = []) {
  let lower = text.toLowerCase();
  for (const phrase of LITE_CHANNEL_PHRASES) lower = lower.split(phrase).join(" ");
  const hits = [];
  for (const { marker, why, label, severity } of [...FORBIDDEN_MARKERS, ...extra]) {
    let count = 0;
    let index = lower.indexOf(marker);
    while (index !== -1) {
      count += 1;
      index = lower.indexOf(marker, index + marker.length);
    }
    if (count > 0) hits.push({ marker, why, count, ...(label ? { label } : {}), ...(severity ? { severity } : {}) });
  }
  return hits;
}

// The local profile's synthetic identity (the one-person library on the device), never a real mailbox: ".local"
// names do not exist on the internet.
const SYNTHETIC_EMAIL_DOMAINS = Object.freeze(["piteco.local"]);

export function findEmails(text) {
  const found = new Set(text.match(EMAIL_PATTERN) ?? []);
  return [...found].filter((address) => !SYNTHETIC_EMAIL_DOMAINS.includes(address.split("@")[1]?.toLowerCase()));
}
