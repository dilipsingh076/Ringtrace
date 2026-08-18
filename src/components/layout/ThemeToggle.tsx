"use client";

import { useEffect } from "react";

import { useUiStore } from "@/store/ui";

/**
 * Light/dark toggle.
 *
 * The inline script in the layout has already applied the saved theme to
 * `<html>` before paint; this component reads that on mount so the store agrees
 * with the DOM, then owns subsequent changes. The button renders no
 * theme-dependent text or icon, so there is no hydration mismatch to guard
 * against — the icon is a static crescent either way.
 */
export function ThemeToggle() {
  const syncTheme = useUiStore((state) => state.syncTheme);
  const toggleTheme = useUiStore((state) => state.toggleTheme);
  const theme = useUiStore((state) => state.theme);

  useEffect(() => {
    syncTheme();
  }, [syncTheme]);

  return (
    <button
      className="icon-button"
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
      title="Toggle theme"
    >
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8Z" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
