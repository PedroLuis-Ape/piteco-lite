/**
 * APE – Apprentice Practice & Enhancement
 * © 2025 APE Education. Todos os direitos reservados.
 */

import "./lib/bootWatchdog";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./styles/store-package-avatar.css";
import "./styles/motion-tiers.css";
import "./lib/versionManager";
import "./lib/errorCapture";
import "./i18n";
import { SafeMode } from "./components/SafeMode";
import { BootstrapDiagnostics } from "./components/BootstrapDiagnostics";
import PreviewHealth from "./components/PreviewHealth";
import { PreviewSmokeComponentError } from "./components/PreviewSmokeScenarios";
import { HelmetProvider } from "react-helmet-async";
import { bootPalette } from "./lib/palettes";
import { isPreviewContext, runBootStability } from "./lib/bootStability";
import { diagnoseRuntimeConfig } from "./lib/runtimeDiagnostics";
import { createTechnicalIncident, logTechnicalIncident } from "./lib/runtimeIncident";
import { installDesktopNetworkGuard, isDesktopLocalRuntime, localDatabaseHealth } from "./local";
import { applyDisplaySize, readDisplaySize } from "./lib/displaySize";
import { installZoomShortcuts, readZoom, setZoom, zoomAvailable } from "./lib/uiZoom";
import { toast } from "sonner";
import { installRuntimePerformance, markRuntime } from "./lib/runtimePerformance";

// The Windows app is the personal edition. Its screens scale with the window (see index.css, "tela larga").
if (isDesktopLocalRuntime()) {
  document.documentElement.dataset.edition = "personal";
  // The size the person chose on this computer (Configurações > Tamanho da tela e da letra), applied before the first paint.
  // The zoom is read first: it carries the old fixed text sizes over (see lib/uiZoom). Then the base size.
  const zoom = readZoom();
  applyDisplaySize(readDisplaySize());
  if (zoomAvailable()) {
    setZoom(zoom, { persist: false });
    // Ctrl + / Ctrl − / Ctrl 0 / Ctrl + wheel, anywhere, also during a practice; a small bubble says the new size.
    installZoomShortcuts((percent) => { toast(`Zoom ${percent}%`, { id: "ui-zoom", duration: 1200 }); });
  }
}

try {
  installRuntimePerformance();
  markRuntime("bootstrap-start");
} catch {
  // Performance diagnostics must never affect bootstrap.
}

async function attemptAutomaticRecovery() {
  if (isPreviewContext()) return false;
  if ("serviceWorker" in navigator) {
    await navigator.serviceWorker.getRegistrations();
  }
  return false;
}

void attemptAutomaticRecovery;

try { bootPalette(); } catch { /* noop */ }
try { runBootStability(); } catch { /* noop */ }

const reportBoot = (value: number, label?: string) => {
  try { (window as any).__apeBootProgress?.(value, label); } catch { /* noop */ }
};

const splashLog = (...args: unknown[]) => {
  if (import.meta.env.DEV) console.debug("[StartupSplash]", ...args);
};

const currentPath = window.location.pathname;
const isPreviewHealthRoute = currentPath === "/__preview-health";
const isPreviewSmokeMode = import.meta.env.MODE === "preview-smoke";
const runtimeDiagnostic = diagnoseRuntimeConfig({
  projectId: import.meta.env.VITE_SUPABASE_PROJECT_ID,
  url: import.meta.env.VITE_SUPABASE_URL,
  publicValue: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
});

splashLog("mounted");
reportBoot(20, "Carregando módulos…");

if ((window as any).__apeBootTimer) {
  clearTimeout((window as any).__apeBootTimer);
  (window as any).__apeBootTimer = null;
}

reportBoot(55, "Preparando interface…");

const configuredMin = Number((window as any).__APE_SPLASH_MIN_MS);
const configuredMax = Number(
  (window as any).__APE_SPLASH_MAX_MS_HARD ?? (window as any).__APE_SPLASH_MAX_MS,
);
const SPLASH_MIN_MS = Number.isFinite(configuredMin)
  ? Math.min(Math.max(configuredMin, 0), 1200)
  : 350;
const SPLASH_MAX_MS = Number.isFinite(configuredMax)
  ? Math.min(Math.max(configuredMax, 1500), 9000)
  : 5000;
const startedAt: number = (window as any).__apeSplashStart || Date.now();

let appReady = false;
let minTimePassed = false;
let dismissed = false;

function tryDismiss() {
  if (dismissed || !minTimePassed || !appReady) return;
  finishAndHide();
}

function finishAndHide() {
  if (dismissed) return;
  dismissed = true;
  (window as any).__apeBootComplete = true;

  const watchdog = (window as any).__apeBootWatchdog;
  if (watchdog) {
    clearTimeout(watchdog);
    (window as any).__apeBootWatchdog = null;
  }

  const statusTimer = (window as any).__apeBootStatusTimer;
  if (statusTimer) {
    clearTimeout(statusTimer);
    (window as any).__apeBootStatusTimer = null;
  }

  const loader = document.getElementById("boot-loader");
  if (!loader) return;

  document.getElementById("boot-status")?.classList.remove("boot-status--visible");
  loader.classList.add("boot-loader--hide");
  splashLog("dismissed");
  window.setTimeout(() => loader.remove(), 320);
}

function renderBootstrapFailure(error: unknown) {
  const incident = createTechnicalIncident(error, "bootstrap");
  logTechnicalIncident("Bootstrap", incident);
  const root = document.getElementById("root");
  if (!root) return;

  const container = document.createElement("main");
  container.style.cssText =
    "min-height:100vh;display:grid;place-items:center;padding:24px;background:#09001f;color:#fff;font-family:Nunito,system-ui,sans-serif";

  const card = document.createElement("section");
  card.style.cssText =
    "width:min(460px,100%);border:1px solid rgba(181,91,255,.45);border-radius:18px;background:#100526;padding:24px;text-align:center";

  const title = document.createElement("h1");
  title.textContent = "Não foi possível iniciar o App Piteco";
  title.style.cssText = "font-size:20px;margin:0 0 10px";

  const detail = document.createElement("p");
  detail.textContent = `O módulo principal não montou. Identificador técnico: ${incident.id}`;
  detail.style.cssText = "font-size:14px;line-height:1.5;color:#c9bed8;margin:0 0 18px;word-break:break-word";

  const reload = document.createElement("button");
  reload.type = "button";
  reload.textContent = "Tentar novamente";
  reload.style.cssText =
    "border:0;border-radius:12px;padding:12px 18px;background:#7c3aed;color:#fff;font-weight:700;cursor:pointer";
  reload.addEventListener("click", () => window.location.reload());

  const home = document.createElement("button");
  home.type = "button";
  home.textContent = "Voltar ao início";
  home.style.cssText =
    "border:1px solid rgba(181,91,255,.55);border-radius:12px;padding:12px 18px;background:transparent;color:#fff;font-weight:700;cursor:pointer;margin-left:8px";
  home.addEventListener("click", () => { window.location.href = "/"; });

  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copiar identificador";
  copy.style.cssText =
    "border:1px solid rgba(181,91,255,.55);border-radius:12px;padding:12px 18px;background:transparent;color:#fff;font-weight:700;cursor:pointer;margin:8px 0 0";
  copy.addEventListener("click", () => { void navigator.clipboard?.writeText(incident.id); });

  card.append(title, detail, reload, home, copy);
  container.append(card);
  root.replaceChildren(container);

  appReady = true;
  minTimePassed = true;
  finishAndHide();
}

const elapsedAtBoot = Date.now() - startedAt;
const remainingMin = Math.max(0, SPLASH_MIN_MS - elapsedAtBoot);
window.setTimeout(() => {
  minTimePassed = true;
  splashLog("minimum time passed");
  tryDismiss();
}, remainingMin);

window.setTimeout(() => {
  if (dismissed) return;
  splashLog("max timeout reached");
  appReady = true;
  minTimePassed = true;
  finishAndHide();
}, SPLASH_MAX_MS);

async function mountApplication() {
  try {
    if (isDesktopLocalRuntime()) {
      // The packaged build must never silently fall back to Supabase/CDN.
      // Database migrations run before React mounts so a broken local store is
      // visible as a bootstrap error instead of an apparently empty library.
      installDesktopNetworkGuard();
      // Bundled Nunito: the desktop CSP blocks Google Fonts, so the font ships with the app.
      void import("./styles/desktop-fonts.css");
      reportBoot(35, "Abrindo biblioteca local…");
      const health = await localDatabaseHealth();
      (window as Window & { __PITECO_LOCAL_DB__?: typeof health }).__PITECO_LOCAL_DB__ = health;
    }
    reportBoot(70, "Inicializando interface…");
    const root = document.getElementById("root");
    if (!root) throw new Error("Root element not found");

    if (isPreviewHealthRoute) {
      createRoot(root).render(<PreviewHealth />);
      appReady = true;
      minTimePassed = true;
      tryDismiss();
      return;
    }

    if (isPreviewSmokeMode && currentPath === "/__preview-smoke/config-missing") {
      createRoot(root).render(
        <BootstrapDiagnostics
          diagnostic={{
            status: "error",
            code: "CONFIG_INCOMPLETE",
            message: "A configuração simulada do preview está incompleta.",
            action: "Corrija as variáveis públicas antes de publicar.",
            source: "injected",
          }}
        />,
      );
      appReady = true;
      minTimePassed = true;
      tryDismiss();
      return;
    }

    if (isPreviewSmokeMode && currentPath === "/__preview-smoke/component-error") {
      createRoot(root).render(
        <SafeMode>
          <PreviewSmokeComponentError />
        </SafeMode>,
      );
      appReady = true;
      minTimePassed = true;
      tryDismiss();
      return;
    }

    if (runtimeDiagnostic.status === "error") {
      createRoot(root).render(<BootstrapDiagnostics diagnostic={runtimeDiagnostic} />);
      appReady = true;
      minTimePassed = true;
      tryDismiss();
      return;
    }

    const { default: App } = await import("./App.tsx");

    createRoot(root).render(
      <SafeMode>
        <HelmetProvider>
          <App />
        </HelmetProvider>
      </SafeMode>,
    );

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        markRuntime("react-mounted");
        appReady = true;
        splashLog("app ready");
        tryDismiss();
      });
    });
    if (isDesktopLocalRuntime()) {
      // Report missing voice files on the first screen; waits for the toaster to mount.
      window.setTimeout(() => {
        void import("./features/study/lib/neuralVoiceStartupCheck").then((module) => module.checkBundledNeuralVoice());
      }, 2000);
    }
  } catch (error) {
    renderBootstrapFailure(error);
  }
}

void mountApplication();
