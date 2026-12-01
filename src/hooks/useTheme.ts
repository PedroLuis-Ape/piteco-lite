import { useEffect, useState } from "react";

export function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">(
    () => (localStorage.getItem("theme") as "light" | "dark") || "dark"
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  // The Windows edition changes theme through its palette; this keeps the toasts in step with it.
  useEffect(() => {
    const onPalette = () => setTheme(document.documentElement.classList.contains("light") ? "light" : "dark");
    window.addEventListener("ape:palette-change", onPalette);
    return () => window.removeEventListener("ape:palette-change", onPalette);
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  return { theme, toggleTheme };
}
