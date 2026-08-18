/**
 * Badges and pills.
 *
 * Server Components — no state, no handlers, so nothing ships to the browser.
 * Every tone maps onto the severity colour ramp in `globals.css`, which is what
 * makes "critical" mean the same thing on every page.
 */

import type { ReactNode } from "react";

import { severityClass } from "@/lib/domain";
import { roleLabel } from "@/lib/format";

export function SeverityBadge({ severity, dot = true }: { severity: string; dot?: boolean }) {
  return (
    <span className={`badge badge--${severityClass(severity)}`}>
      {dot && <span className="badge__dot" aria-hidden="true" />}
      {severity}
    </span>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "ok" | "accent" | "critical" | "high" | "medium" | "low";
}) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

export function RoleBadge({ role }: { role: string }) {
  return <span className="eco">{roleLabel(role)}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "frozen" ? "critical" : status === "under-review" ? "medium" : "neutral";
  return <Badge tone={tone}>{status}</Badge>;
}

export function CaseStatusBadge({ status }: { status: string }) {
  const tone =
    status === "confirmed" ? "critical"
    : status === "open" ? "high"
    : status === "under-review" ? "medium"
    : "neutral";
  return <Badge tone={tone}>{status}</Badge>;
}

/** Position in a ranked list. The top three are emphasised. */
export function Rank({ index }: { index: number }) {
  return <span className={`rank${index <= 3 ? " rank--top" : ""}`}>{index}</span>;
}
