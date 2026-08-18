/**
 * Primary navigation.
 *
 * A Server Component. Only the individual links hydrate (they need `usePathname`
 * for active state) and the health pill (it polls). The icons — the bulk of this
 * markup — ship as static HTML and cost nothing on the client.
 *
 * The order reflects how an analyst works: findings first, then the entities the
 * findings point at.
 */

import Link from "next/link";

import { HealthPill } from "@/components/layout/HealthPill";
import { NavLink } from "@/components/layout/NavLink";
import { FINDINGS } from "@/lib/wording";

const icons = {
  overview: (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </svg>
  ),
  rings: (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <circle cx="8" cy="8" r="5.4" />
      <path d="M8 2.6a5.4 5.4 0 0 1 5.4 5.4" strokeLinecap="round" strokeWidth="2" />
      <path d="m11.6 1.9 1.9 1-1 1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  identity: (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <circle cx="5.4" cy="5.6" r="2.2" />
      <circle cx="10.6" cy="5.6" r="2.2" />
      <path d="M2 13.2c0-1.9 1.5-3.2 3.4-3.2s3.4 1.3 3.4 3.2M8.4 13.2c0-1.9 1.3-3.2 3.2-3.2s2.4.9 2.4 2.2" strokeLinecap="round" />
    </svg>
  ),
  layering: (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M2 4.5h12M2 8h9M2 11.5h6" strokeLinecap="round" />
      <path d="m11.6 9.6 2.2 1.9-2.2 1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  structuring: (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M2.4 2.8v3.4c0 2.6 2.5 4.6 5.6 4.6s5.6-2 5.6-4.6V2.8" strokeLinecap="round" />
      <path d="M8 11v3M5.6 13.4 8 14.6l2.4-1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  accounts: (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="1.8" y="4" width="12.4" height="8.6" rx="1.6" />
      <path d="M1.8 6.8h12.4M10.4 10h2" strokeLinecap="round" />
    </svg>
  ),
  cases: (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="2" y="4.4" width="12" height="9.2" rx="1.4" />
      <path d="M6 4.4V3.2c0-.5.4-.8.9-.8h2.2c.5 0 .9.3.9.8v1.2" strokeLinecap="round" />
      <path d="M2 8.4h12" />
    </svg>
  ),
} as const;

export function Sidebar({ maxDepth }: { maxDepth: number }) {
  return (
    <aside className="sidebar" data-sidebar>
      <Link className="brand" href="/">
        <svg className="brand__mark" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8" stroke="var(--accent)" strokeWidth="1.6" opacity="0.35" />
          <path
            d="M12 4a8 8 0 0 1 8 8"
            stroke="var(--accent)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="20" cy="12" r="2.4" fill="var(--accent)" />
        </svg>
        <span className="brand__name">Ringtrace</span>
      </Link>

      <nav className="nav" aria-label="Primary">
        <NavLink href="/" icon={icons.overview} exact>
          Overview
        </NavLink>

        {/* Labels come from `FINDINGS` rather than being written out again here,
            so the navigation, the page title and the metadata description can
            never drift apart. */}
        <div className="nav__label">What we found</div>
        <NavLink href="/rings" icon={icons.rings} hint={FINDINGS.rings.term}>
          {FINDINGS.rings.plain}
        </NavLink>
        <NavLink href="/identity" icon={icons.identity} hint={FINDINGS.identity.term}>
          {FINDINGS.identity.plain}
        </NavLink>
        <NavLink href="/layering" icon={icons.layering} hint={FINDINGS.layering.term}>
          {FINDINGS.layering.plain}
        </NavLink>
        <NavLink href="/structuring" icon={icons.structuring} hint={FINDINGS.structuring.term}>
          {FINDINGS.structuring.plain}
        </NavLink>

        <div className="nav__label">Look something up</div>
        <NavLink href="/accounts" icon={icons.accounts}>
          Accounts
        </NavLink>
        <NavLink href="/cases" icon={icons.cases}>
          Cases
        </NavLink>
      </nav>

      <div className="sidebar__footer">
        <HealthPill />
        <span>Follows payments up to {maxDepth} steps out</span>
        <span>Made-up data &middot; no real people or accounts</span>
      </div>
    </aside>
  );
}
