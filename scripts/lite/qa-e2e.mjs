// End-to-end checks on an INSTALLED Lite TEST build (feature lite-qa-devtools), through the real UI.
//
//   node scripts/lite/qa-e2e.mjs seed    --port 9334 --out <folder>   import cards, favorite, note, voice, progress
//   node scripts/lite/qa-e2e.mjs check   --port 9334 --out <folder>   read what the app shows (after an update)
//   node scripts/lite/qa-e2e.mjs update  --port 9334 --out <folder>   Ajustes › Procurar atualização › Atualizar agora
//   node scripts/lite/qa-e2e.mjs version --port 9334
//   node scripts/lite/qa-e2e.mjs lesson  --port 9334 --out <folder>   first cards by hand, the lesson CSV, glossary in the
//                                                                     five games, voice (needs an EMPTY test library)
//   node scripts/lite/qa-e2e.mjs interrupt --pid <app> --out <folder> imports 3,000 cards and ends the app in the middle
//   node scripts/lite/qa-e2e.mjs resume  --port 9334 --out <folder>   after reopening: the same file completes the lesson
//
// Always start the app with PITECO_LITE_DATA_DIR pointing to a test folder: these modes write to the library.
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

const checks = [];
const check = (name, ok, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};
const sql = (query, values = []) =>
  page.evaluate(([text, params]) => window.__TAURI_INTERNALS__.invoke("plugin:sql|select", { db: "sqlite:piteco.db", query: text, values: params }), [query, values]);
const countCards = async () => (await sql("SELECT COUNT(*) AS n FROM flashcards"))[0].n;
const chooseCsv = async (name, text) => {
  await go("/import");
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
  await page.getByText("Confira antes de importar").waitFor();
};
const BIG_CARDS = 3000;
const bigCsv = () =>
  ["Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário", ...Array.from({ length: BIG_CARDS }, (_, i) => `Grande;Aula;word ${i} here;palavra ${i} aqui;en;pt;word = palavra`)].join("\n");

async function appVersion() {
  return page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:app|version"));
}

if (mode === "version") {
  note("version", await appVersion());
} else if (mode === "seed") {
  note("version", await appVersion());
  await go("/import");
  await page.locator("#lite-import-text").fill(
    ["Good morning / Bom dia", "Apple / Maçã", "Nevertheless / Entretanto", "I used to live here / Eu costumava morar aqui", "She has already left / Ela já foi embora", "and/or / e/ou", "linha sem barra"].join("\n"),
  );
  await page.waitForTimeout(800);
  await shot("seed-01-import-preview");
  // One line has no separator on purpose: it is left out only after the student agrees.
  await page.locator("#lite-left-out").click();
  await page.getByRole("button", { name: "Só importar" }).click();
  const study = page.getByRole("link", { name: /^Estudar/ }).first();
  await study.waitFor({ timeout: 30_000 });
  await shot("seed-02-import-result");
  const listId = (await study.getAttribute("href"))?.split("/list/")[1]?.split(/[/?#]/)[0];
  note("list", listId);
  await go(`/list/${listId}/study?mode=flip`);
  // With tutorials switched on, the first practice shows its own once; Escape closes it (as "Pular" does).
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
} else if (mode === "lesson") {
  const { LESSON_TEMPLATE_CSV } = await import("../../src/editions/lite/import/lessonTemplate.ts");
  note("version", await appVersion());
  if ((await countCards()) > 0) throw new Error("This library already has cards. Use an empty test folder.");

  // The first cards, from the home screen.
  await go("/dashboard");
  let started = Date.now();
  await page.getByRole("button", { name: /Criar flashcards/ }).click();
  await page.locator("#term").waitFor();
  await page.keyboard.type("I like tea");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Eu gosto de chá");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#term").value === "");
  await page.keyboard.type("Good night");
  await page.locator("#translation").fill("Boa noite");
  await shot("lesson-01-create");
  await page.getByRole("button", { name: "Salvar e estudar" }).click();
  await page.getByRole("button", { name: /^Sabia/ }).waitFor();
  note("two cards by hand, up to the first game", `${Date.now() - started} ms (script speed, not a person)`);
  await shot("lesson-02-first-game");
  const first = await sql("SELECT f.title AS folder, l.title AS list, l.lang_a AS a, l.lang_b AS b FROM flashcards c JOIN lists l ON l.id = c.list_id JOIN folders f ON f.id = l.folder_id");
  check("both cards are in Minhas listas › Minha primeira lista, English to Portuguese", first.length === 2 && first.every((row) => row.folder === "Minhas listas" && row.list === "Minha primeira lista" && row.a === "en" && /^pt/.test(row.b)), JSON.stringify(first[0]));

  // The voice of the package, with no network.
  await page.evaluate(() => {
    window.__played = 0;
    for (const [type, method] of [[HTMLMediaElement, "play"], [AudioBufferSourceNode, "start"]]) {
      const original = type.prototype[method];
      type.prototype[method] = function (...args) {
        window.__played += 1;
        return original.apply(this, args);
      };
    }
  });
  await page.getByRole("button", { name: "Ouvir" }).first().click();
  let voice = "nothing played in 20 s";
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(500);
    if (await page.getByText(/voz neural está indisponível/i).count()) voice = "the app says the voice is not available";
    else if (await page.evaluate(() => window.__played > 0)) voice = "played";
    else continue;
    break;
  }
  check("Ouvir plays the voice of the package", voice === "played", voice);

  // The lesson of the teacher.
  started = Date.now();
  await chooseCsv("aula.csv", LESSON_TEMPLATE_CSV);
  await shot("lesson-03-review");
  await page.getByRole("button", { name: "Importar e estudar" }).click();
  await page.getByRole("button", { name: /^Sabia/ }).waitFor();
  note("CSV to the first card", `${Date.now() - started} ms (script speed, not a person)`);
  const lesson = await sql("SELECT l.id, f.title AS folder, c.word_hints_json AS hints FROM flashcards c JOIN lists l ON l.id = c.list_id JOIN folders f ON f.id = l.folder_id WHERE f.title <> 'Minhas listas'");
  const links = lesson.reduce((sum, row) => sum + JSON.parse(row.hints ?? "[]").length, 0);
  const found = [new Set(lesson.map((row) => row.folder)).size, new Set(lesson.map((row) => row.id)).size, lesson.length, links].join("/");
  check("the lesson is in SQLite: 2 folders, 3 lists, 3 cards, 4 links", found === "2/3/3/4", found);
  await chooseCsv("aula.csv", LESSON_TEMPLATE_CSV);
  const repeated = await page.getByText(/^0 cards vão entrar,.* 3 repetidos/).waitFor({ state: "attached", timeout: 10_000 }).then(() => true, () => false);
  check("the same file again: nothing new, 3 repeated", repeated);

  // Glossary in the five games, each one on a fresh page load. Either side can be the question, so both carry meanings.
  await chooseCsv("jogos.csv", [
    "Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário;Glossário verso",
    "Jogos;Frases;I look for my keys;Eu procuro minhas chaves;en;pt;look for = procurar;procuro = look for",
    "Jogos;Frases;She gives up early;Ela desiste cedo;en;pt;gives up = desiste;desiste = gives up",
    "Jogos;Frases;An apple a day;Uma maçã por dia;en;pt;apple = maçã;maçã = apple",
    "Jogos;Frases;I like cold water;Eu gosto de água gelada;en;pt;cold water = água gelada;água gelada = cold water",
  ].join("\n"));
  await page.getByRole("button", { name: "Só importar" }).click();
  await page.getByText("Importação concluída").waitFor();
  const [{ id: listId }] = await sql("SELECT l.id FROM lists l JOIN folders f ON f.id = l.folder_id WHERE f.title = 'Jogos'");
  const meaning = page.locator("[data-card-glossary]");
  for (const game of ["flip", "multiple-choice", "write", "unscramble", "mixed"]) {
    await go(game === "mixed" ? `/list/${listId}/mixed-study` : `/list/${listId}/study?mode=${game}&favorites=false`);
    // The other face of the flip card is on the page too, out of reach.
    await page.locator("[data-card-glossary-word]:visible:not([inert] *)").first().click();
    const shown = await meaning.innerText({ timeout: 5000 }).catch(() => "");
    await shot(`lesson-04-${game}`);
    check(`${game}: the underlined word opens its meaning`, shown.length > 0, shown.replace(/\s+/g, " ").slice(0, 120));
  }
  const remote = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.name).filter((name) => !/^(https?:\/\/([a-z.]*localhost|127\.0\.0\.1)(:\d+)?\/|data:|blob:|ipc:|asset:)/.test(name)));
  check("the game loaded nothing from the network", remote.length === 0, remote.slice(0, 3).join(" "));
  await shot("lesson-05-end");
  writeFileSync(path.join(out, "seed.json"), JSON.stringify({ listId }, null, 2));
} else if (mode === "interrupt") {
  const pid = Number(arg("pid", "0"));
  if (!pid) throw new Error("--pid <process id of the test app> is required");
  await chooseCsv("grande.csv", bigCsv());
  const before = await countCards();
  await page.getByRole("button", { name: "Só importar" }).click();
  let stored = 0;
  while (stored < 250) stored = (await countCards()) - before;
  process.kill(pid);
  check("the app was ended in the middle of the import", stored < BIG_CARDS, `${stored} of ${BIG_CARDS} cards seen`);
} else if (mode === "resume") {
  const inLesson = "FROM flashcards c JOIN lists l ON l.id = c.list_id JOIN folders f ON f.id = l.folder_id WHERE f.title = 'Grande'";
  const kept = (await sql(`SELECT COUNT(*) AS n ${inLesson}`))[0].n;
  check("after ending the app, whole batches are kept", kept > 0 && kept < BIG_CARDS && kept % 250 === 0, `${kept} cards`);
  await chooseCsv("grande.csv", bigCsv());
  await page.getByText(/^\d+ cards vão entrar,/).waitFor({ state: "attached", timeout: 30_000 });
  const offered = await page.locator("main").first().innerText();
  await shot("resume-01-review");
  check("the same file offers only what is missing", new RegExp(`(^|\\D)${(BIG_CARDS - kept).toLocaleString("pt-BR").replace(".", "\\.?")} cards vão entrar`).test(offered));
  const started = Date.now();
  await page.getByRole("button", { name: "Só importar" }).click();
  await page.getByText("Importação concluída").waitFor({ timeout: 120_000 });
  note("rest of the import", `${Date.now() - started} ms`);
  const [whole] = await sql(`SELECT COUNT(*) AS n, COUNT(DISTINCT c.term) AS terms, COUNT(DISTINCT l.id) AS lists ${inLesson}`);
  check("the lesson is complete, with no repeated card or list", whole.n === BIG_CARDS && whole.terms === BIG_CARDS && whole.lists === 1, JSON.stringify(whole));
  await shot("resume-02-result");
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
writeFileSync(path.join(out, `${mode}-log.json`), JSON.stringify({ log, checks, errors }, null, 2));
if (checks.length) console.log(`${checks.filter((item) => item.ok).length} of ${checks.length} checks passed; ${errors.length} script errors on the page`);
await browser.close().catch(() => {});
process.exit(checks.some((item) => !item.ok) ? 1 : 0);
