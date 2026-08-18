/**
 * Page chrome: headings, breadcrumbs, cards and callouts.
 *
 * Purely structural — these decide where things sit, never what they mean.
 */

import Link from "next/link";
import type { ReactNode } from "react";

export function PageHead({
  title,
  subtitle,
  aside,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div className="page-head__top">
        <div>
          <h1 className="page-title">{title}</h1>
          {subtitle && <p className="page-subtitle">{subtitle}</p>}
        </div>
        {aside}
      </div>
      {children}
    </div>
  );
}

export function Breadcrumb({ items }: { items: Array<{ label: string; href?: string; mono?: boolean }> }) {
  return (
    <nav className="breadcrumb" aria-label="Breadcrumb">
      {items.map((item, index) => (
        <span key={`${item.label}-${index}`} style={{ display: "contents" }}>
          {item.href ? (
            <Link href={item.href}>{item.label}</Link>
          ) : (
            <span className={item.mono ? "mono" : undefined}>{item.label}</span>
          )}
          {index < items.length - 1 && (
            <span className="breadcrumb__sep" aria-hidden="true">
              /
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function SectionHead({ title, hint }: { title: string; hint?: ReactNode }) {
  return (
    <div className="section__head">
      <h2 className="section__title">{title}</h2>
      {hint && <span className="section__hint">{hint}</span>}
    </div>
  );
}

export function Card({
  title,
  hint,
  children,
  bodyless = false,
}: {
  title?: string;
  hint?: ReactNode;
  children: ReactNode;
  /** Skip the padded body wrapper — for cards containing a full-bleed table. */
  bodyless?: boolean;
}) {
  return (
    <section className="card">
      {title && (
        <div className="card__head">
          <span className="card__title">{title}</span>
          {hint && <span className="section__hint">{hint}</span>}
        </div>
      )}
      {bodyless ? children : <div className="card__body">{children}</div>}
    </section>
  );
}

export function Callout({
  title,
  children,
  tone = "default",
}: {
  title?: string;
  children: ReactNode;
  tone?: "default" | "danger" | "muted";
}) {
  const modifier = tone === "default" ? "" : ` callout--${tone}`;
  return (
    <div className={`callout${modifier}`}>
      {title && <div className="callout__title">{title}</div>}
      {children}
    </div>
  );
}

export function GroupHead({ children, count }: { children: ReactNode; count?: ReactNode }) {
  return (
    <div className="group-head">
      {children}
      {count && <span className="group-head__count">{count}</span>}
    </div>
  );
}

export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="detail-row">
      <span className="detail-row__key">{label}</span>
      <span className="detail-row__value">{children}</span>
    </div>
  );
}
