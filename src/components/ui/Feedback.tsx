/**
 * Empty states and loading skeletons — what the UI shows when it has nothing,
 * or nothing yet.
 */

import type { ReactNode } from "react";

const ICONS = {
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12 2.4 2.4 4.6-4.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m16.2 16.2 4 4" strokeLinecap="round" />
    </>
  ),
  ring: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 8 8" strokeLinecap="round" />
    </>
  ),
  wallet: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18M16 14h2" strokeLinecap="round" />
    </>
  ),
} as const;

/**
 * The empty state.
 *
 * `tone="ok"` reads deliberately differently: "no rings detected" is good news in
 * this product, and should not look like the same dead end as "no results found".
 */
export function EmptyState({
  title,
  children,
  icon = "check",
  tone = "ok",
}: {
  title: string;
  children?: ReactNode;
  icon?: keyof typeof ICONS;
  tone?: "ok" | "neutral";
}) {
  return (
    <div className="card">
      <div className={`empty${tone === "ok" ? " empty--ok" : ""}`}>
        <svg
          className="empty__icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          {ICONS[icon]}
        </svg>
        <p className="empty__title">{title}</p>
        {children && <p className="empty__text">{children}</p>}
      </div>
    </div>
  );
}

export function SkeletonTable({ rows = 6 }: { rows?: number }) {
  return (
    <div className="card">
      <div className="card__body">
        {Array.from({ length: rows }, (_, index) => (
          <div
            key={index}
            className="skeleton skeleton--line"
            style={{ width: `${100 - index * 6}%` }}
          />
        ))}
      </div>
    </div>
  );
}

export function SkeletonStats({ count = 4 }: { count?: number }) {
  return (
    <section className="stat-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div className="stat" key={index}>
          <div className="skeleton skeleton--line" style={{ width: "45%", height: 10 }} />
          <div className="skeleton" style={{ width: "60%", height: 34, marginTop: 8 }} />
          <div className="skeleton skeleton--line" style={{ width: "70%", marginTop: 10 }} />
        </div>
      ))}
    </section>
  );
}

/**
 * Shared loading skeleton for route-level Suspense boundaries.
 *
 * IMPORTANT — where these boundaries may and may not live:
 *
 * A `loading.tsx` is inherited by every nested segment, and it makes Next.js
 * flush the shell (and therefore the HTTP status) before the page component
 * finishes. Any `notFound()` thrown afterwards can still render the not-found
 * UI, but the response has already gone out as 200.
 *
 * So loading boundaries are scoped deliberately:
 *   - list and analysis pages, which never 404, get one;
 *   - detail routes (`[id]`, `[slug]`), which call `notFound()` for unknown
 *     entities, must not — otherwise every unknown account would answer 200;
 *   - `/` and the two list pages that sit above a dynamic child are wrapped in
 *     route groups — `(overview)`, `(list)` — so their boundary applies to that
 *     page alone and does not leak down to the detail route beside it.
 *
 * Route groups add no URL segment, so `(overview)/page.tsx` still serves `/`.
 */
export function PageSkeleton({
  stats = 4,
  rows = 7,
  titleWidth = 280,
}: {
  stats?: number;
  rows?: number;
  titleWidth?: number;
}) {
  return (
    <>
      <div className="page-head">
        <div className="skeleton" style={{ width: titleWidth, height: 30 }} />
        <div className="skeleton skeleton--line" style={{ width: "55%", marginTop: 14 }} />
      </div>
      {stats > 0 && <SkeletonStats count={stats} />}
      <div className="mt-5">
        <SkeletonTable rows={rows} />
      </div>
    </>
  );
}
