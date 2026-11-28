// Light / dark / follow the device. The choice is a data-theme attribute on <html>; styles.css does the rest.
import { emit, saveSettings, settings, type Theme } from "./state";

const BG = { light: "#EEF2F6", dark: "#0E1420" };
/** The theme in effect, resolving "system" against the device setting. */
export const resolvedTheme = (): "light" | "dark" =>
  settings.theme === "system" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : settings.theme;

export function applyTheme() {
  const root = document.documentElement;
  if (settings.theme === "system") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", settings.theme);
  // the browser's status bar colour follows the choice too
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const forDark = (m.media || "").includes("dark");
    m.content = settings.theme === "system" ? (forDark ? BG.dark : BG.light) : BG[settings.theme];
  });
}
export function setTheme(t: Theme) { settings.theme = t; saveSettings(); applyTheme(); emit(); }
/** Follow the device when it changes while the app is open. */
export function watchSystemTheme() { window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => emit()); }
