/**
 * The Lite's navigation (replaces src/components/ape/ApeTabBarModel.ts in the Lite build only).
 *
 * Same exports as the shared model, so the shared tab bar (ApeTabBar) and the Lite side menu read from here.
 * Four destinations, all of them real Lite screens: nothing here can lead to a module the Lite does not have.
 */
import { Home, Library, Upload, Settings, type LucideIcon } from "lucide-react";

interface LiteTab {
  id: string;
  labelKey: string;
  label: string;
  icon: LucideIcon;
  path: string;
}

export const APP_TABS: readonly LiteTab[] = [
  { id: "home", labelKey: "nav.home", label: "Início", icon: Home, path: "/dashboard" },
  { id: "library", labelKey: "nav.library", label: "Biblioteca", icon: Library, path: "/folders" },
  { id: "import", labelKey: "nav.import", label: "Importar", icon: Upload, path: "/import" },
  { id: "settings", labelKey: "nav.settings", label: "Ajustes", icon: Settings, path: "/settings" },
];

export type AppTab = LiteTab;

/** Phones show every Lite destination in the bar: four short labels fit at 320 px. Favorites live in each list. */
export function getMobilePrimaryTabs(tabs: readonly AppTab[], _personal?: boolean): AppTab[] {
  return [...tabs];
}

export function getMobileMoreTabs(_tabs: readonly AppTab[], _personal?: boolean): AppTab[] {
  return [];
}
