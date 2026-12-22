import { useEffect } from "react";

const REMEMBERED = 12;
const MENU_BUTTON = '[aria-haspopup="menu"]';
const isMenuButton = (element: HTMLElement) => element.matches(MENU_BUTTON);

/**
 * What opens from a menu (a dialog, a field to rename in place) has nowhere to give the focus back to: the menu item
 * that opened it is gone. The focus then falls to the page, and whoever uses the keyboard or a screen reader starts
 * again from the top. This returns it to the button of that menu.
 *
 * Only to the button of a menu: during a game the focus may be lost because the card changed, and Enter must go on
 * meaning "next", not the last button used.
 */
export function useReturnLostFocus(): void {
  useEffect(() => {
    let used: HTMLElement[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || target === document.body) return;
      used = [...used.filter((element) => element !== target), target].slice(-REMEMBERED);
    };

    const restore = () => {
      const last = used[used.length - 1];
      // Only when the focused element went away: a tap on an empty area also leaves the page without focus.
      if (document.activeElement !== document.body || !last || last.isConnected) return;
      const button = [...used].reverse().find((element) => element.isConnected || isMenuButton(element));
      if (!button || !isMenuButton(button)) return;
      // The button itself may have been drawn again (a title being renamed takes the place of its whole header).
      const again = button.isConnected
        ? button
        : [...document.querySelectorAll<HTMLElement>(MENU_BUTTON)].find((element) => element.getAttribute("aria-label") === button.getAttribute("aria-label"));
      again?.focus({ preventScroll: true });
    };
    const restoreSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(restore, 50);
    };

    // Dialogs and menus live directly under <body>; a field in place closes with Escape.
    const layers = new MutationObserver((changes) => {
      if (changes.some((change) => change.removedNodes.length > 0)) restoreSoon();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") restoreSoon();
    };

    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown, true);
    layers.observe(document.body, { childList: true });
    return () => {
      clearTimeout(timer);
      layers.disconnect();
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);
}
