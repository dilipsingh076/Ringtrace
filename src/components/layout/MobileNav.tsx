"use client";

import { useEffect } from "react";

import { useUiStore } from "@/store/ui";

/** Hamburger button. Separate from the drawer so the sidebar can stay server-rendered. */
export function MobileNavToggle() {
  const navOpen = useUiStore((state) => state.navOpen);
  const toggleNav = useUiStore((state) => state.toggleNav);

  return (
    <button
      className="icon-button menu-button"
      type="button"
      onClick={toggleNav}
      aria-label={navOpen ? "Close navigation" : "Open navigation"}
      aria-expanded={navOpen}
    >
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" strokeLinecap="round" />
      </svg>
    </button>
  );
}

/**
 * Applies the drawer's open state to the sidebar element and renders the
 * backdrop.
 *
 * The sidebar is a Server Component, so it cannot hold this state itself. Rather
 * than converting the whole navigation tree to a Client Component just to toggle
 * one attribute, this sets `data-open` on it from outside — the CSS does the rest.
 */
export function MobileNavOverlay() {
  const navOpen = useUiStore((state) => state.navOpen);
  const setNavOpen = useUiStore((state) => state.setNavOpen);

  useEffect(() => {
    const sidebar = document.querySelector<HTMLElement>("[data-sidebar]");
    if (sidebar) sidebar.dataset.open = navOpen ? "true" : "false";
  }, [navOpen]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setNavOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [setNavOpen]);

  if (!navOpen) return null;

  return (
    <div className="sidebar-backdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />
  );
}
