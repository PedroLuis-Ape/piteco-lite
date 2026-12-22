import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("./startPaths", () => ({
  firstFolderPath: async () => "/folder/f1",
  firstListPath: async (suffix = "") => `/list/l1${suffix}`,
}));

const { TOURS, getTour } = await import("./tours");
const { LITE_ROUTE_PATHS } = await import("../routes");

const SAMPLE_ROUTES: Record<string, string> = {
  home: "/dashboard",
  stats: "/dashboard",
  library: "/folders",
  "folder-lists": "/folder/abc",
  "flashcard-create": "/create",
  "list-study": "/list/abc",
  games: "/list/abc/games",
  favorites: "/list/abc",
  "practice-tools": "/list/abc/study",
  import: "/import",
  "import-languages": "/import",
  "ai-prompt": "/import",
  voice: "/settings/voice",
  backup: "/local-backup",
  settings: "/settings",
  updates: "/settings",
};

describe("tour registry", () => {
  it("has unique tour ids and unique step ids inside each tour", () => {
    const ids = TOURS.map((tour) => tour.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const tour of TOURS) {
      const stepIds = tour.steps.map((step) => step.id);
      expect(new Set(stepIds).size, tour.id).toBe(stepIds.length);
    }
  });

  it("covers every tour the owner asked for", () => {
    for (const id of ["home", "stats", "library", "folder-lists", "flashcard-create", "import", "import-languages", "ai-prompt", "games", "favorites", "practice-tools", "voice", "backup", "settings", "updates"]) {
      expect(getTour(id), id).toBeDefined();
    }
  });

  it("gives every step a title and a short plain body", () => {
    for (const tour of TOURS) {
      expect(tour.title.trim().length, tour.id).toBeGreaterThan(0);
      expect(tour.description.trim().length, tour.id).toBeGreaterThan(0);
      expect(tour.steps.length, tour.id).toBeGreaterThan(0);
      for (const step of tour.steps) {
        expect(step.title.trim().length, `${tour.id}/${step.id}`).toBeGreaterThan(0);
        expect(step.title.length, `${tour.id}/${step.id}`).toBeLessThanOrEqual(40);
        expect(step.body.trim().length, `${tour.id}/${step.id}`).toBeGreaterThan(0);
        expect(step.body.length, `${tour.id}/${step.id}`).toBeLessThanOrEqual(220);
      }
    }
  });

  it("keeps versions consistent with the steps", () => {
    for (const tour of TOURS) {
      expect(Number.isInteger(tour.version) && tour.version >= 1, tour.id).toBe(true);
      for (const step of tour.steps) {
        const since = step.since ?? 1;
        expect(since, `${tour.id}/${step.id}`).toBeGreaterThanOrEqual(1);
        expect(since, `${tour.id}/${step.id}`).toBeLessThanOrEqual(tour.version);
      }
    }
  });

  it("links only to pages the public documentation has", () => {
    for (const tour of TOURS) {
      for (const path of [tour.docs, ...tour.steps.map((step) => step.docs)]) {
        if (path !== undefined) expect(existsSync(`docs/${path}`), `${tour.id}: ${path}`).toBe(true);
      }
    }
  });

  it("matches the screen each tour belongs to, and only Lite screens", () => {
    for (const tour of TOURS) {
      const route = SAMPLE_ROUTES[tour.id];
      expect(route, `sample route for ${tour.id}`).toBeDefined();
      expect(tour.match(route, "", ""), tour.id).toBe(true);
      expect(tour.match(`${route}/`, "", ""), `${tour.id} trailing slash`).toBe(true);
      // Never on the screens of the Personal app.
      for (const foreign of ["/store", "/classes", "/profile", "/list/abc/itens"]) expect(tour.match(foreign, "", ""), `${tour.id} ${foreign}`).toBe(false);
    }
  });

  it("creating and importing are never interrupted by a tour", () => {
    for (const tour of TOURS) {
      const interrupts = ["/create", "/import"].some((path) => tour.match(path, "", ""));
      if (interrupts) expect(tour.onRequest, tour.id).toBe(true);
    }
  });

  it("only practice tours match a running practice", () => {
    for (const tour of TOURS) {
      const matchesPractice = tour.match("/list/abc/study", "", "") || tour.match("/list/abc/mixed-study", "", "");
      expect(matchesPractice, tour.id).toBe(tour.practice === true);
    }
  });

  it("points every tour at a Lite route when started from Ajustes", async () => {
    for (const tour of TOURS) {
      const path = typeof tour.startPath === "function" ? await tour.startPath() : tour.startPath;
      expect(path, tour.id).toBeTruthy();
      const pathname = String(path).split(/[?#]/)[0];
      const known = LITE_ROUTE_PATHS.some((pattern) => new RegExp(`^${pattern.replace(/:[^/]+/g, "[^/]+").replace("*", ".*")}$`).test(pathname));
      expect(known, `${tour.id} ${path}`).toBe(true);
      expect(tour.match(pathname, path!.includes("?") ? `?${path!.split("?")[1].split("#")[0]}` : "", path!.includes("#") ? `#${path!.split("#")[1]}` : ""), `${tour.id} matches its own start path`).toBe(true);
    }
  });

  it("the Atualizações tour opens on the section hash and the Ajustes tour steps aside for it", () => {
    expect(getTour("settings")!.match("/settings", "", "#atualizacoes")).toBe(false);
    expect(getTour("updates")!.match("/settings", "", "#atualizacoes")).toBe(true);
  });
});
