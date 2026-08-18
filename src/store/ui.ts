/**
 * Client-side UI state, in Zustand.
 *
 * Scope is deliberately narrow: theme preference and mobile-nav visibility.
 * Everything else in this application is server state, fetched by Server
 * Components or TanStack Query — putting it in a client store as well would
 * duplicate the source of truth for no benefit.
 *
 * The theme slice persists to localStorage by hand rather than through
 * Zustand's `persist` middleware. The reason is hydration: the theme has to be
 * applied to `<html>` before first paint to avoid a flash of the wrong palette,
 * which a blocking inline script in the layout does. `persist` would rehydrate
 * *after* mount, so the store reads the attribute that script already set
 * instead of owning it independently.
 */

import { create } from "zustand";

type Theme = "light" | "dark";

const STORAGE_KEY = "br-theme";

function systemTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Read whatever the pre-paint script already committed to the DOM. */
function currentTheme(): Theme {
  if (typeof document === "undefined") return "dark";
  const attribute = document.documentElement.getAttribute("data-theme");
  return attribute === "light" || attribute === "dark" ? attribute : systemTheme();
}

type UiState = {
  theme: Theme;
  navOpen: boolean;
  /** Reads the DOM attribute set before paint. Called once on mount. */
  syncTheme: () => void;
  toggleTheme: () => void;
  setNavOpen: (open: boolean) => void;
  toggleNav: () => void;
};

export const useUiStore = create<UiState>((set, get) => ({
  // Server-render default. `syncTheme` corrects it on mount, and because the
  // toggle button renders no theme-dependent text there is nothing to mismatch.
  theme: "dark",
  navOpen: false,

  syncTheme: () => set({ theme: currentTheme() }),

  toggleTheme: () => {
    const next: Theme = get().theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private browsing — the choice simply won't persist.
    }
    set({ theme: next });
  },

  setNavOpen: (open) => set({ navOpen: open }),
  toggleNav: () => set((state) => ({ navOpen: !state.navOpen })),
}));

/** Inlined into <head> so the theme is correct before first paint. */
export const THEME_BOOTSTRAP_SCRIPT = `
(function(){try{var t=localStorage.getItem('${STORAGE_KEY}');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t)}}catch(e){}})();
`.trim();
