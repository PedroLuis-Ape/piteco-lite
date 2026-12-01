import { useSyncExternalStore } from "react";

/** Width of the side menu of the Windows edition: the full menu, and the thin rail it slides into. */
// In rem, so the sidebar grows with the screen's size like the rest of the layout (232 px and 56 px at 16 px).
export const SIDE_NAV_WIDTH = { expanded: "14.5rem", collapsed: "3.5rem" } as const;

const KEY = "ape:sidenav-collapsed";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

let current = read();

export function setSideNavCollapsed(next: boolean): void {
  current = next;
  try {
    localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    // The choice still holds until the app closes.
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Whether the side menu is the thin rail. Remembered between sessions, and shared by the menu and the page next to it. */
export function useSideNavCollapsed(): boolean {
  return useSyncExternalStore(subscribe, () => current, () => false);
}

export function sideNavWidth(collapsed: boolean): string {
  return collapsed ? SIDE_NAV_WIDTH.collapsed : SIDE_NAV_WIDTH.expanded;
}
