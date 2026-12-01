import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { isTauriBuild, stripRemoteResources } from "./scripts/build/desktop-html.mjs";
import { resolvePitecoEdition } from "./scripts/build/edition.mjs";
import { liteEditionPlugin } from "./scripts/build/lite-edition-plugin.mjs";

const edition = resolvePitecoEdition({ PITECO_EDITION: "lite" });

// https://vitejs.dev/config/
export default defineConfig(({ mode, command }) => {
  if (edition === "lite") {
    // The Lite talks to no cloud: a Supabase project or owner address in the environment must not reach its bundle.
    const leaked = Object.keys(loadEnv(mode, __dirname, "VITE_")).filter((key) => /^VITE_(SUPABASE|OWNER)/.test(key));
    if (leaked.length > 0) throw new Error(`O build Lite recusa estas variáveis de ambiente: ${leaked.join(", ")}`);
  }
  return {
  define: {
    '__BUILD_TIMESTAMP__': JSON.stringify(Date.now().toString()),
    '__BUILD_COMMIT__': JSON.stringify(process.env.GITHUB_SHA || process.env.VITE_GIT_COMMIT_SHA || "local"),
    // QA only: the simulated TTS engine must run on the page, where the queue tests read its log.
    '__PITECO_TTS_PAGE_ENGINE__': JSON.stringify(process.env.PITECO_QA_STUB_TTS === "1"),
    // "personal" unless PITECO_EDITION says otherwise; an unknown value stops the build (scripts/build/edition.mjs).
    '__PITECO_EDITION__': JSON.stringify(edition),
  },
  server: {
    host: "::",
    port: 8080,
    watch: {
      // Cargo writes and locks build executables under this ignored output
      // tree. Watching it makes the Tauri beforeDevCommand fail with EBUSY.
      ignored: ["**/src-tauri/target/**"],
    },
  },
  // The Supertonic engine worker imports onnxruntime-web, which loads its WebAssembly glue
  // with a dynamic import: that needs an ES module worker.
  worker: {
    format: "es",
    // Workers are bundled on their own: the Lite swaps their private imports too (no public/ copy there).
    ...(edition === "lite" ? { plugins: () => [liteEditionPlugin({ root: __dirname, copyPublic: false, moduleListFile: process.env.PITECO_LITE_MODULE_LIST })] } : {}),
  },
  // Lite: public/ is not copied wholesale; the Lite plugin copies only what the app uses (LITE_PUBLIC_FILES).
  ...(edition === "lite" && command === "build" ? { publicDir: false as const } : {}),
  build: {
    minify: mode === 'production' ? 'esbuild' : false,
    sourcemap: mode === 'production' ? false : true,
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/react-router')
          ) {
            return 'react-vendor';
          }
        },
      },
    },
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      // QA only: the queue tests build with a simulated engine. A normal build never sets this.
      {
        find: "@",
        replacement: path.resolve(__dirname, "./src"),
      },
    ],
  },
  plugins: [
    react(),
    // Lite edition: private modules are swapped for their Lite counterparts at resolve time (lite-edition-plugin.mjs).
    edition === "lite" && liteEditionPlugin({ root: __dirname, reportFile: process.env.PITECO_LITE_MARKER_REPORT, moduleListFile: process.env.PITECO_LITE_MODULE_LIST }),
    // Windows desktop build: no remote scripts or stylesheets inside the WebView (see desktop-html.mjs).
    isTauriBuild() && {
      name: "piteco-desktop-strip-remote-resources",
      transformIndexHtml: (html: string) => stripRemoteResources(html),
    },
    // VitePWA temporarily disabled to flush stale Service Worker caches
  ].filter(Boolean),
  };
});
