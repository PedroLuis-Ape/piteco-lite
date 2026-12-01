// Vite plugin of the Lite edition (docs/piteco-lite/PLANO-DIRETOR-PITECO-LITE.md, C3).
//
// After Vite resolves an import, a file listed in LITE_REPLACEMENTS is swapped for its Lite counterpart, whatever
// the import path looked like (alias, relative, with or without extension). So the private modules, and everything
// only they import, never enter the Lite bundle: removed, not hidden.
//
// The Lite build turns Vite's public/ copy off; this plugin copies only LITE_PUBLIC_FILES instead (icons, brand
// images, sounds, screen images). Web-only files (robots, sitemap, llms.txt, headers, the browser extension, the web
// privacy page, service workers) stay out.
//
// It also reports which source modules still carry a forbidden marker into the bundle, to find the next one to
// replace. The real gate is scripts/lite/scan-package.mjs over the minified output.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { findForbiddenMarkers } from "../lite/forbidden-markers.mjs";


/**
 * The shared index.html is the web edition's page: SEO and social tags, structured data naming the author, a site
 * verification token, a redirect for the web domain and a PWA install hook. None of that belongs in the Lite app,
 * so the Lite build keeps only what the app needs (charset, viewport, icons, theme boot script, boot loader).
 */
export function liteIndexHtml(html) {
  return html
    .replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, "")
    .replace(/<script>\s*if \(window\.location\.hostname === "apeeducation\.org"\)[\s\S]*?<\/script>\s*/i, "")
    .replace(/<script>\s*\(function\(\) \{\s*window\.__apeInstallPrompt[\s\S]*?<\/script>\s*/i, "")
    .replace(/<meta\b[^>]*(?:name|property)=["'](?:google-site-verification|author|robots|description|theme-color|apple-mobile-web-app-title|og:[^"']*|twitter:[^"']*)["'][^>]*>\s*/gi, "")
    .replace(/<link\b[^>]*rel=["'](?:canonical|manifest)["'][^>]*>\s*/gi, "")
    .replace(/<!--[\s\S]*?-->\s*/g, "")
    .replace(/<title>[\s\S]*?<\/title>/i, "<title>Piteco Lite</title>")
    .replace(/aria-label="Carregando APE"/g, 'aria-label="Carregando o Piteco Lite"');
}

/** Personal/web module → its Lite replacement (paths relative to the repository root). */
export const LITE_REPLACEMENTS = Object.freeze({
  "src/App.tsx": "src/editions/lite/LiteApp.tsx",
  "src/components/layout/GlobalLayout.tsx": "src/editions/lite/shell/LiteGlobalLayout.tsx",
  "src/components/layout/PrivateShell.tsx": "src/editions/lite/shell/LiteShell.tsx",
  "src/components/ape/ApeTabBarModel.ts": "src/editions/lite/shell/liteTabs.ts",
  "src/integrations/supabase/client.ts": "src/editions/lite/stubs/supabaseClient.ts",
  "src/features/personal-progress/cloudBackup.ts": "src/editions/lite/stubs/cloudBackup.ts",
  "src/features/library/ListStudyPdfManager.tsx": "src/editions/lite/stubs/listStudyPdfManager.tsx",
  "src/features/bug-report/BugReport.tsx": "src/editions/lite/stubs/bugReport.tsx",
  "src/integrations/supabase/publicClient.ts": "src/editions/lite/stubs/supabaseClient.ts",
  "src/integrations/supabase/guestSyncClient.ts": "src/editions/lite/stubs/supabaseClient.ts",
  "src/integrations/supabase/platformRuntime.ts": "src/editions/lite/stubs/platformRuntime.ts",
  "src/lib/runtimeDiagnostics.ts": "src/editions/lite/stubs/runtimeDiagnostics.ts",
  "src/local/networkGuard.ts": "src/editions/lite/stubs/networkGuard.ts",
  "src/local/personalEdition.ts": "src/editions/lite/stubs/personalEdition.ts",
  "src/lib/bootStability.ts": "src/editions/lite/stubs/bootStability.ts",
  "src/lib/bootWatchdog.ts": "src/editions/lite/stubs/bootWatchdog.ts",
  "src/lib/routePrefetch.ts": "src/editions/lite/stubs/routePrefetch.ts",
  "src/features/personal-progress/AuthLinkMount.tsx": "src/editions/lite/stubs/personalProgressMounts.tsx",
  "src/features/personal-progress/CloudLibrarySyncMount.tsx": "src/editions/lite/stubs/personalProgressMounts.tsx",
  "src/features/personal-progress/PersonalProgressSyncMount.tsx": "src/editions/lite/stubs/personalProgressMounts.tsx",
});

/** What the Lite takes from public/ (files or whole folders, relative to public/). */
// No public/sounds: the games synthesize their sounds, and those files have no recorded licence.
export const LITE_PUBLIC_FILES = Object.freeze(["favicon.png", "placeholder.svg", "icons", "branding", "assets"]);

const normalize = (file) => path.resolve(file).replaceAll("\\", "/").toLowerCase();

// Art of modules the Lite does not have (Modo Reino) stays out of its package.
const LITE_PUBLIC_EXCLUDED = /(^|[\\/])kingdom([\\/]|$)/;

function listFiles(root, relative) {
  if (LITE_PUBLIC_EXCLUDED.test(relative)) return [];
  const full = path.join(root, relative);
  if (!statSync(full).isDirectory()) return [relative];
  return readdirSync(full).flatMap((name) => listFiles(root, path.join(relative, name)));
}

export function liteEditionPlugin({
  root,
  replacements = LITE_REPLACEMENTS,
  publicFiles = LITE_PUBLIC_FILES,
  copyPublic = true,
  reportFile,
  moduleListFile,
} = {}) {
  const map = new Map(
    Object.entries(replacements).map(([from, to]) => [normalize(path.join(root, from)), path.join(root, to)]),
  );
  const carriers = new Map();
  return {
    name: "piteco-lite-edition",
    enforce: "pre",
    transformIndexHtml: { order: "pre", handler: (html) => liteIndexHtml(html) },
    async resolveId(source, importer, options) {
      if (!importer || source.startsWith("\0")) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved || resolved.external) return null;
      const replacement = map.get(normalize(resolved.id.split("?")[0]));
      return replacement ?? null;
    },
    generateBundle(_options, bundle) {
      if (copyPublic) {
        const publicRoot = path.join(root, "public");
        for (const entry of publicFiles) {
          for (const file of listFiles(publicRoot, entry)) {
            this.emitFile({ type: "asset", fileName: file.replaceAll("\\", "/"), source: readFileSync(path.join(publicRoot, file)) });
          }
        }
      }
      const pages = new Set();
      const packages = new Set();
      for (const output of Object.values(bundle)) {
        if (output.type !== "chunk") continue;
        for (const [id, module] of Object.entries(output.modules)) {
          const relative = path.relative(root, id).replaceAll("\\", "/");
          if (relative.startsWith("src/pages/")) pages.add(relative);
          // npm packages that ship inside the Lite (the security gate checks their advisories).
          const npm = relative.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
          if (npm && module.renderedLength > 0) packages.add(npm[1]);
          if (!module.code) continue;
          const hits = findForbiddenMarkers(module.code);
          if (hits.length > 0) carriers.set(relative, hits.map((hit) => hit.marker));
        }
      }
      // Who pulls in modules that look Personal-only, to find the next import to gate.
      const watch = /pdfjs-dist|useReinforcement|reinforcementRepository|personal-progress|glossary/i;
      const importers = {};
      for (const id of this.getModuleIds()) {
        if (!watch.test(id)) continue;
        const info = this.getModuleInfo(id);
        if (!info) continue;
        const rel = (value) => path.relative(root, value).replaceAll("\\", "/");
        importers[rel(id)] = [...info.importers, ...info.dynamicImporters].map(rel).filter((value) => !watch.test(value)).slice(0, 8);
      }
      // Every source file the bundler loaded (main build and each worker build add to the same list): the open-source
      // export (scripts/lite/export-open-source.mjs) copies exactly these.
      if (moduleListFile) {
        let known = [];
        try {
          known = JSON.parse(readFileSync(moduleListFile, "utf8"));
        } catch {
          known = [];
        }
        const mine = [...this.getModuleIds()]
          .map((id) => id.split("?")[0])
          .filter((id) => !id.startsWith("\0") && path.isAbsolute(id))
          .map((id) => path.relative(root, id).replaceAll("\\", "/"))
          .filter((rel) => !rel.startsWith("..") && !rel.includes("node_modules/"));
        writeFileSync(moduleListFile, `${JSON.stringify([...new Set([...known, ...mine])].sort(), null, 1)}
`);
      }
      if (reportFile) {
        const report = { markers: Object.fromEntries([...carriers].sort()), pages: [...pages].sort(), packages: [...packages].sort(), importers };
        writeFileSync(reportFile, `${JSON.stringify(report, null, 2)}\n`);
      }
    },
  };
}
