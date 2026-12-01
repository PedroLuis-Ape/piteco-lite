// The Windows build is offline and runs inside a WebView that can reach the local
// SQLite database through Tauri IPC. A remote <script src="https://..."> in
// index.html (for example js.puter.com) would run third-party code with that
// access, so the desktop build drops every remote script. Remote stylesheets and
// connection hints (Google Fonts) are dropped too: the desktop CSP blocks them and
// the app ships its own copy of the font (src/styles/desktop-fonts.css). The web
// build is unchanged.
const REMOTE_SCRIPT = /<script\b[^>]*\bsrc\s*=\s*["']https?:\/\/[^"']*["'][^>]*>\s*<\/script>\s*/gi;
const REMOTE_LINK = /<link\b(?=[^>]*\brel\s*=\s*["'](?:stylesheet|preload|preconnect|dns-prefetch|prefetch|modulepreload)["'])(?=[^>]*\bhref\s*=\s*["']https?:\/\/)[^>]*>\s*/gi;

export function stripRemoteResources(html) {
  return html.replace(REMOTE_SCRIPT, "").replace(REMOTE_LINK, "");
}

export function isTauriBuild(env = process.env) {
  return Boolean(env.TAURI_ENV_PLATFORM || env.TAURI_ENV_TARGET_TRIPLE);
}
