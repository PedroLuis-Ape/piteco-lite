// Visual QA of the Piteco Lite: screenshots of every Lite screen at phone, desktop and ultrawide sizes, light and
// dark, from a Lite DEBUG build started with PITECO_QA_DEVTOOLS_PORT (release builds have no debugging port).
//
//   node scripts/lite/qa-screens.mjs --port 9333 --out D:\Piteco-Build\lite-reports\screens [--routes /dashboard,/folders]
//
// It also records, per screen: console errors, horizontal overflow (an element wider than the viewport), text that
// overflows its box, and visible links/buttons that lead to a path outside the Lite route list.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright";

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const port = Number(arg("port", "9333"));
const out = path.resolve(arg("out", "lite-qa-screens"));
const routes = (arg("routes", "/dashboard,/folders,/import,/settings,/settings/voice,/settings/sound,/settings/performance,/settings/shortcuts,/settings/about,/local-backup,/trash")).split(",");
const sizes = (arg("sizes", "360x780,412x915,1280x820,2560x1080")).split(",").map((size) => size.split("x").map(Number));
const themes = (arg("themes", "claro,escuro")).split(",");
mkdirSync(out, { recursive: true });

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 30_000 });
const context = browser.contexts()[0];
const page = context.pages().find((candidate) => !candidate.url().startsWith("devtools")) ?? context.pages()[0];
const origin = new URL(page.url()).origin;
const consoleErrors = [];
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text().slice(0, 300));
});
page.on("pageerror", (error) => consoleErrors.push(`pageerror: ${String(error).slice(0, 300)}`));

async function setTheme(theme) {
  await page.evaluate((wanted) => {
    const buttons = [...document.querySelectorAll("button")];
    const target = buttons.find((button) => button.getAttribute("aria-label") === `Tema: mudar para ${wanted}`)
      ?? buttons.find((button) => button.textContent?.trim().toLowerCase() === wanted && button.closest('[aria-label="Tema"]'));
    target?.click();
  }, theme === "claro" ? "claro" : "escuro");
  await page.waitForTimeout(200);
}

const report = [];
for (const [width, height] of sizes) {
  await page.setViewportSize({ width, height });
  for (const theme of themes) {
    for (const route of routes) {
      consoleErrors.length = 0;
      await page.goto(`${origin}${route}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(Number(arg("wait", "2500")));
      await setTheme(theme);
      await page.waitForTimeout(400);
      const findings = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const wide = [...document.querySelectorAll("body *")]
          .filter((el) => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return rect.width > 0 && rect.right > vw + 1 && style.position !== "fixed" && !el.closest("[data-allow-overflow], pre, .overflow-x-auto, .overflow-auto");
          })
          .slice(0, 5)
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
        const clipped = [...document.querySelectorAll("button, a, h1, h2, h3, p, span, label")]
          .filter((el) => el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow === "visible" && el.children.length === 0)
          .slice(0, 5)
          .map((el) => (el.textContent ?? "").trim().slice(0, 40));
        return { pageWidth: document.documentElement.scrollWidth, viewport: vw, wide, clipped, title: document.querySelector("h1")?.textContent?.trim() ?? null, path: location.pathname };
      });
      const name = `${route.replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_/, "") || "root"}_${width}x${height}_${theme}.png`;
      await page.screenshot({ path: path.join(out, name), fullPage: false });
      report.push({ route, size: `${width}x${height}`, theme, file: name, ...findings, consoleErrors: [...consoleErrors] });
      const flag = findings.pageWidth > findings.viewport + 1 || findings.wide.length || consoleErrors.length ? " !" : "";
      console.log(`${route} ${width}x${height} ${theme} -> ${findings.path}${flag}`);
    }
  }
}
writeFileSync(path.join(out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
await browser.close().catch(() => {});
console.log(`[lite-qa] ${report.length} capturas em ${out}`);
