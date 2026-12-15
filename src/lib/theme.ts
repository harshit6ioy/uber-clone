// Light/dark theme helpers. The choice lives in localStorage and is applied as
// <html data-theme="..."> so CSS variables in globals.css can switch colours.

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "ridex-theme";

/** A saved choice wins; otherwise follow the phone/laptop setting. */
export function resolveTheme(saved: string | null, systemPrefersDark: boolean): Theme {
  if (saved === "light" || saved === "dark") return saved;
  return systemPrefersDark ? "dark" : "light";
}

export function otherTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

/**
 * Runs in <head> before the page paints, so a dark-mode user never sees a white
 * flash. It is plain JS in a string because it must run before React loads.
 * It repeats resolveTheme() on purpose (that function is the tested version).
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
