/**
 * Proportion bars.
 *
 * Each carries `role="img"` with an `aria-label` stating the same proportion in
 * words, because a bar of colour conveys nothing to a screen reader.
 */

import { severityClass, type Severity } from "@/lib/domain";
import { percent, thousands } from "@/lib/format";

/** Private: the bar itself. Exported wrappers below give it a meaning. */
function Meter({
  value,
  total,
  width = 70,
  tone,
}: {
  value: number;
  total: number;
  width?: number;
  tone?: Severity | "unknown";
}) {
  const modifier = tone && tone !== "unknown" ? ` meter__fill--${tone}` : "";
  return (
    <div className="meter" style={{ width }}>
      <div className={`meter__fill${modifier}`} style={{ width: `${percent(value, total)}%` }} />
    </div>
  );
}

/** A right-aligned number with an inline meter — used in every ranked table. */
export function MeteredValue({
  value,
  total,
  tone,
  width = 62,
  format = thousands,
}: {
  value: number;
  total: number;
  tone?: Severity | "unknown";
  width?: number;
  format?: (n: number) => string;
}) {
  return (
    <div className="row row--tight" style={{ justifyContent: "flex-end" }}>
      <Meter value={value} total={total} width={width} tone={tone} />
      <strong>{format(value)}</strong>
    </div>
  );
}

export function SeverityBar({
  breakdown,
}: {
  breakdown: Array<{ severity: Severity; count: number }>;
}) {
  const total = breakdown.reduce((sum, row) => sum + row.count, 0);
  return (
    <>
      <div
        className="severity-bar"
        role="img"
        aria-label={breakdown.map((r) => `${r.count} ${r.severity}`).join(", ")}
      >
        {breakdown.map((row) => (
          <div
            key={row.severity}
            className={`severity-bar__seg severity-bar__seg--${severityClass(row.severity)}`}
            style={{ width: `${percent(row.count, total)}%` }}
          />
        ))}
      </div>
      <div className="legend">
        {breakdown.map((row) => (
          <span className="legend__item" key={row.severity}>
            <span
              className="legend__swatch"
              style={{ background: `var(--sev-${severityClass(row.severity)})` }}
            />
            <strong>{row.count}</strong> {row.severity}
          </span>
        ))}
      </div>
    </>
  );
}
