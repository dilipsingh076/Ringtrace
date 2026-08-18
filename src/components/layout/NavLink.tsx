"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { useUiStore } from "@/store/ui";

/**
 * A sidebar link that knows whether it is the current page.
 *
 * This is the only reason the navigation needs any client JavaScript:
 * `usePathname` is a client hook. Keeping it in a leaf component means the
 * sidebar itself stays a Server Component and only these small links hydrate.
 *
 * Closing the mobile drawer on navigation happens here too — otherwise tapping
 * a link on a phone navigates behind an open overlay.
 */
export function NavLink({
  href,
  children,
  icon,
  hint,
  exact = false,
}: {
  href: string;
  children: ReactNode;
  icon: ReactNode;
  /**
   * The industry term for this finding, shown small under the plain-language
   * label. The navigation reads in plain English but still teaches the
   * vocabulary an analyst would actually use.
   */
  hint?: string;
  /** Match the path exactly — needed for "/" so it isn't active everywhere. */
  exact?: boolean;
}) {
  const pathname = usePathname();
  const setNavOpen = useUiStore((state) => state.setNavOpen);

  const isActive = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Link
      className="nav__link"
      href={href}
      aria-current={isActive ? "page" : undefined}
      onClick={() => setNavOpen(false)}
    >
      <span className="nav__icon" aria-hidden="true">
        {icon}
      </span>
      <span>
        {children}
        {hint && <span className="nav__hint">{hint}</span>}
      </span>
    </Link>
  );
}
