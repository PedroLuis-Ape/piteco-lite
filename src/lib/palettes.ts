/**
 * APE layout / palette system.
 *
 * Layouts are applied through `html[data-palette="..."]` and persist locally.
 * The galaxy layout is intentionally marked as special because it enables the
 * optional animated space layer. Standard layouts stay lightweight.
 */
import { isPersonalEdition } from "@/local/personalEdition";

export type PaletteId = "black" | "green" | "white" | "galaxy" | "claro" | "escuro";

export interface PaletteMeta {
  id: PaletteId;
  name: string;
  shortName: string;
  description: string;
  swatch: [string, string, string];
  base: "light" | "dark";
  special?: boolean;
  performanceHint?: string;
}

export const PALETTES: PaletteMeta[] = [
  {
    id: "black",
    name: "APE Preto",
    shortName: "Preto",
    description: "Escuro, sóbrio e leve. Teal e âmbar como identidade. Recomendado para uso diário.",
    swatch: ["222 20% 7%", "172 70% 50%", "38 92% 58%"],
    base: "dark",
  },
  {
    id: "green",
    name: "APE Verde",
    shortName: "Verde",
    description: "Visual educacional em verde, claro e confortável.",
    swatch: ["156 52% 34%", "195 55% 46%", "140 18% 95%"],
    base: "light",
  },
  {
    id: "white",
    name: "APE Branco",
    shortName: "Branco",
    description: "Interface branca, limpa e com o menor custo visual.",
    swatch: ["0 0% 100%", "220 20% 94%", "262 60% 58%"],
    base: "light",
  },
  {
    id: "galaxy",
    name: "APE Galáxia",
    shortName: "Galáxia",
    description: "Nebulosas, braço galáctico e estrelas ocasionais.",
    swatch: ["248 52% 6%", "267 92% 66%", "292 86% 64%"],
    base: "dark",
    special: true,
    performanceHint: "Mais pesado. No celular, use o preset Equilibrado.",
  },
];

/** The Windows edition offers only these two: one accent colour, no gradients, no animated layers. */
export const CALM_PALETTES: PaletteMeta[] = [
  {
    id: "claro",
    name: "Claro",
    shortName: "Claro",
    description: "Fundo claro.",
    swatch: ["216 100% 96%", "219 74% 52%", "42 100% 65%"],
    base: "light",
  },
  {
    id: "escuro",
    name: "Escuro",
    shortName: "Escuro",
    description: "Fundo escuro.",
    swatch: ["221 42% 11%", "221 100% 72%", "42 100% 65%"],
    base: "dark",
  },
];

const ALL_PALETTES = [...PALETTES, ...CALM_PALETTES];

export const DEFAULT_PALETTE: PaletteId = "black";
export const PALETTE_STORAGE_KEY = "ape:palette";

const VALID_IDS = new Set<PaletteId>(ALL_PALETTES.map((palette) => palette.id));

const LEGACY_PALETTE_MAP: Record<string, PaletteId> = {
  classic: "black",
  fresh: "green",
  ocean: "black",
};

export function isPaletteId(value: unknown): value is PaletteId {
  return typeof value === "string" && VALID_IDS.has(value as PaletteId);
}

/** What was chosen before keeps its brightness: a light palette becomes Claro, anything else Escuro. */
function calmPaletteFor(raw: string | null): PaletteId {
  if (raw === "claro" || raw === "escuro") return raw;
  return raw === "white" || raw === "green" ? "claro" : "escuro";
}

export function readStoredPalette(): PaletteId {
  try {
    const raw = localStorage.getItem(PALETTE_STORAGE_KEY);
    if (isPersonalEdition()) return calmPaletteFor(raw);
    if (isPaletteId(raw)) return raw;
    if (raw && LEGACY_PALETTE_MAP[raw]) {
      const migrated = LEGACY_PALETTE_MAP[raw];
      localStorage.setItem(PALETTE_STORAGE_KEY, migrated);
      return migrated;
    }
  } catch {
    // localStorage can be unavailable in privacy-restricted contexts.
  }
  return isPersonalEdition() ? "escuro" : DEFAULT_PALETTE;
}

export function applyPalette(id: PaletteId): void {
  const root = document.documentElement;
  const meta = ALL_PALETTES.find((palette) => palette.id === id);
  if (!meta) return;

  root.setAttribute("data-palette", id);
  root.toggleAttribute("data-layout-special", Boolean(meta.special));
  root.toggleAttribute("data-calm", CALM_PALETTES.includes(meta));
  root.classList.remove(meta.base === "dark" ? "light" : "dark");
  root.classList.add(meta.base);
}

export function persistPalette(id: PaletteId): void {
  try {
    const meta = ALL_PALETTES.find((palette) => palette.id === id);
    localStorage.setItem(PALETTE_STORAGE_KEY, id);
    localStorage.setItem("theme", meta?.base ?? "dark");
  } catch {
    // Best effort only.
  }
}

export function bootPalette(): PaletteId {
  const id = readStoredPalette();
  applyPalette(id);
  return id;
}
