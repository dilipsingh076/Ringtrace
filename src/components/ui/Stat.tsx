/**
 * Headline figures.
 */

import Link from "next/link";
import type { ReactNode } from "react";

export function StatCard({
  label,
  value,
  meta,
  tone,
  href,
}: {
  label: string;
  value: ReactNode;
  meta?: ReactNode;
  tone?: "danger" | "accent";
  href?: string;
}) {
  const modifier = tone ? ` stat__value--${tone}` : "";
  const body = (
    <>
      <span className="stat__label">{label}</span>
      <span className={`stat__value${modifier}`}>{value}</span>
      {meta && <span className="stat__meta">{meta}</span>}
    </>
  );
  return href ? (
    <Link className="stat" href={href}>
      {body}
    </Link>
  ) : (
    <div className="stat">{body}</div>
  );
}

export function StatGrid({ children, label }: { children: ReactNode; label: string }) {
  return (
    <section className="stat-grid" aria-label={label}>
      {children}
    </section>
  );
}
