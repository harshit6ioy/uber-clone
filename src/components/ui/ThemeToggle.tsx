"use client";

import { otherTheme, THEME_STORAGE_KEY, type Theme } from "@/lib/theme";

/**
 * Sun/moon button. It keeps no React state: the current theme is the
 * data-theme attribute on <html>, and CSS (`dark:` classes) decides which icon
 * shows. That way the server and browser render the same markup (no hydration
 * mismatch) and every toggle on the page stays in sync for free.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  function toggle() {
    const root = document.documentElement;
    const current: Theme = root.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = otherTheme(current);
    root.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Private mode can block storage; the theme still switches for this visit.
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Switch between light and dark theme"
      title="Switch theme"
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-ink transition hover:border-line-strong hover:bg-sunken ${className}`}
    >
      {/* Moon: shown in light mode (click for dark). */}
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] dark:hidden" aria-hidden>
        <path
          d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
      {/* Sun: shown in dark mode (click for light). */}
      <svg viewBox="0 0 24 24" className="hidden h-[18px] w-[18px] dark:block" aria-hidden>
        <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
        <path
          d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}
