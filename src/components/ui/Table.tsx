/**
 * Tables, entity links and filters.
 *
 * `FilterPills` renders plain links rather than buttons, so filtering works with
 * JavaScript disabled and each filtered view gets a shareable URL.
 */

import Link from "next/link";
import type { ReactNode } from "react";

import { accountHref, customerHref } from "@/lib/format";

export function TableWrap({
  children,
  flush = false,
  minWidth,
}: {
  children: ReactNode;
  flush?: boolean;
  minWidth?: number;
}) {
  return (
    <div className="table-wrap" style={flush ? { border: 0, borderRadius: 0 } : undefined}>
      <table className="table" style={minWidth !== undefined ? { minWidth } : undefined}>
        {children}
      </table>
    </div>
  );
}

export function AccountLink({ id, label }: { id: string; label?: string }) {
  return (
    <Link className="table__link mono" href={accountHref(id)}>
      {label ?? id}
    </Link>
  );
}

export function CustomerLink({ id, name }: { id: string; name: string }) {
  return (
    <Link className="table__link" href={customerHref(id)}>
      {name}
    </Link>
  );
}

/** Filter pills. Plain links, so filtering works without JavaScript. */
export function FilterPills({
  options,
  active,
  basePath,
  paramName,
}: {
  options: Array<{ value: string | null; label: string }>;
  active: string | null;
  basePath: string;
  paramName: string;
}) {
  return (
    <div className="filters mt-4">
      {options.map((option) => {
        const href = option.value ? `${basePath}?${paramName}=${option.value}` : basePath;
        return (
          <Link
            key={option.value ?? "all"}
            className="filter"
            href={href}
            aria-current={active === option.value ? "true" : undefined}
          >
            {option.label}
          </Link>
        );
      })}
    </div>
  );
}
