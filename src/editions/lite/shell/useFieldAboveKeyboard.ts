import { useEffect } from "react";

/** Below this height a phone has its keyboard open or is lying down. */
const SHORT_SCREEN = 520;
const TEXT_FIELD = 'textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"])';

/**
 * The keyboard of the phone opened over a field: puts the field in the middle of what is left of the screen, so the
 * question above it and the button below it can be seen while typing.
 */
export function useFieldAboveKeyboard(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    let previous = viewport?.height ?? window.innerHeight;
    const onResize = () => {
      const height = viewport?.height ?? window.innerHeight;
      const shrank = height < previous;
      previous = height;
      const field = document.activeElement;
      if (!shrank || height > SHORT_SCREEN || !(field instanceof HTMLElement) || !field.matches(TEXT_FIELD)) return;
      if (field.getBoundingClientRect().height < height) field.scrollIntoView({ block: "center" });
    };
    const target: EventTarget = viewport ?? window;
    target.addEventListener("resize", onResize);
    return () => target.removeEventListener("resize", onResize);
  }, []);
}
