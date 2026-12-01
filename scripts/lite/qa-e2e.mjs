// End-to-end checks on an INSTALLED Lite TEST build (feature lite-qa-devtools), through the real UI.
//
//   node scripts/lite/qa-e2e.mjs seed    --port 9334 --out <folder>   import cards, favorite, note, voice, progress
//   node scripts/lite/qa-e2e.mjs check   --port 9334 --out <folder>   read what the app shows (after an update)
//   node scripts/lite/qa-e2e.mjs update  --port 9334 --out <folder>   Ajustes › Procurar atualização › Atualizar agora
//   node scripts/lite/qa-e2e.mjs version --port 9334
//
// Screenshots and a JSON log go to --out. Run with MSYS_NO_PATHCONV=1 under Git Bash.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright";

const [mode] = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
};
const port = Number(arg("port", "9334"));
const out = path.resolve(arg("out", "lite-e2e"));
mkdirSync(out, { recursive: true });
const log = [];
const note = (step, detail = "") => {
  log.push({ at: new Date().toISOString(), step, detail });
  console.log(`[e2e] ${step}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 60_000 });
const page = browser.contexts()[0].pages().find((candidate) => !candidate.url().startsWith("devtools")) ?? browser.contexts()[0].pages()[0];
const origin = new URL(page.url()).origin;
const errors = [];
page.on("pageerror", (error) => errors.push(String(error).slice(0, 300)));
const shot = async (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
const go = async (route) => {
  await page.goto(`${origin}${route}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
};
// Tours are switched off for the scripted run (the same setting a student can change in Ajustes).
await page.evaluate(() => {
  try {
    localStorage.setItem("piteco-lite:tours:v1", JSON.stringify({ schema: 1, disabled: true, tours: {} }));
  } catch {
    /* ignore */
  }
});

async function appVersion() {
  return page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:app|version"));
}

if (mode === "version") {
  note("version", await appVersion());
} else if (mode === "seed") {
  note("version", await appVersion());
  await go("/import");
  await page.getByRole("button", { name: "Lista nova" }).click();
  await page.locator("#lite-import-title").fill("Teste de atualização");
  await page.locator("#lite-import-text").fill(
    ["Good morning / Bom dia", "Apple / Maçã", "Nevertheless / Entretanto", "I used to live here / Eu costumava morar aqui", "She has already left / Ela já foi embora", "and/or / e/ou", "linha sem barra"].join("\n"),
  );
  await page.waitForTimeout(800);
  await shot("seed-01-import-preview");
  await page.getByRole("button", { name: /^Importar \d+ flashcard/ }).click();
  await page.getByRole("link", { name: "Ver a lista" }).waitFor({ timeout: 30_000 });
  await shot("seed-02-import-result");
  await page.getByRole("link", { name: "Ver a lista" }).click();
  await page.waitForTimeout(2500);
  const listId = page.url().split("/list/")[1]?.split(/[/?#]/)[0];
  note("list", listId);
  await go(`/list/${listId}/study?mode=flip`);
  // The first practice shows its tutorial once; Escape closes it (as a student would with "Pular").
  await page.waitForTimeout(1500);
  if (await page.locator('[role="dialog"][aria-modal="true"]').count()) {
    await shot("seed-03a-practice-tour");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
  }
  await shot("seed-03-study");
  await page.getByRole("button", { name: "Favoritar" }).first().click();
  note("favorite", "first card");
  // Phones show "Anotar" in the bar; wide screens keep it in the card tools menu.
  let noteButton = page.getByRole("button", { name: "Anotar este card" }).first();
  const inline = await noteButton.waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  if (!inline) {
    const tools = page.getByRole("button", { name: /Ferramentas do card|Mais ferramentas/ }).first();
    if (await tools.count()) {
      await tools.click();
      noteButton = page.getByRole("menuitem", { name: "Anotar este card" }).first();
    }
  }
  if (await noteButton.count()) {
    await noteButton.click();
    await page.getByLabel("Texto da anotação").fill("Usado de manhã, até o meio-dia.");
    await page.getByRole("button", { name: "Salvar" }).click();
    await page.waitForTimeout(800);
    note("note", "saved on first card");
  } else {
    note("note", "NOT AVAILABLE in this build");
  }
  const listen = page.getByRole("button", { name: "Ouvir" }).first();
  if (await listen.count()) {
    await listen.click();
    await page.waitForTimeout(15_000);
    note("voice", "Ouvir clicked; waited 15 s for the neural voice");
  }
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(1000);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(1000);
  await shot("seed-04-study-progress");
  await go("/dashboard");
  await shot("seed-05-home");
  writeFileSync(path.join(out, "seed.json"), JSON.stringify({ listId }, null, 2));
} else if (mode === "check") {
  note("version", await appVersion());
  await go("/dashboard");
  await shot("check-01-home");
  await go("/folders");
  await shot("check-02-library");
} else if (mode === "update") {
  note("version before", await appVersion());
  await go("/settings#atualizacoes");
  // Ajustes already checks on opening; the button exists only while no update was found yet.
  const search = page.getByRole("button", { name: "Procurar atualização" });
  if (await search.count()) await search.click();
  await page.waitForTimeout(6000);
  await shot("update-01-found");
  const status = await page.locator("#atualizacoes").innerText();
  note("status", status.replace(/\s+/g, " ").slice(0, 300));
  const install = page.getByRole("button", { name: "Atualizar agora" });
  if (await install.count()) {
    await install.click();
    note("install", "clicked Atualizar agora");
    for (let i = 0; i < 60; i += 1) {
      await page.waitForTimeout(2000).catch(() => {});
      const text = await page.locator("#atualizacoes").innerText().catch(() => "(app fechou)");
      if (/recusada|não terminou|fechou/.test(text) || i === 59) {
        note("after install", text.replace(/\s+/g, " ").slice(0, 300));
        await shot("update-02-after").catch(() => {});
        break;
      }
    }
  }
}
writeFileSync(path.join(out, `${mode}-log.json`), JSON.stringify({ log, errors }, null, 2));
await browser.close().catch(() => {});
