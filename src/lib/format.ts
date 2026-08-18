/**
 * Display formatting helpers.
 *
 * Shared by server and client components — pure functions, no imports from the
 * data layer. These replace the Jinja filters the first version of this app used.
 */

/** 1234567 -> "1,234,567" */
export function thousands(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toLocaleString("en-IN");
}


/** ISO date string -> "14 Aug 2025" */
export function prettyDate(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * 2621150 -> "₹26,21,150"  (whole rupees; paise are noise at this scale)
 *
 * `en-IN` groups in lakhs and crores rather than thousands, which is what an
 * Indian analyst reads without having to count digits.
 */
export function money(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

/** 2621150 -> "₹26.2L" / 15600000 -> "₹1.56Cr" — for tight columns. */
export function moneyShort(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 10_000_000) return `₹${(value / 10_000_000).toFixed(2)}Cr`;
  if (abs >= 100_000) return `₹${(value / 100_000).toFixed(1)}L`;
  if (abs >= 1_000) return `₹${(value / 1_000).toFixed(1)}k`;
  return `₹${Math.round(value)}`;
}

/** 2621150.5 -> "₹26,21,150.50" — for a single payment, where paise matter. */
export function moneyExact(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Elapsed hours as something readable: 14 -> "14h", 96 -> "4 days". */
export function duration(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || Number.isNaN(hours)) return "—";
  if (hours < 1) return "under an hour";
  if (hours < 48) return `${Math.round(hours)}h`;
  const days = Math.round(hours / 24);
  return days < 14 ? `${days} days` : `${Math.round(days / 7)} weeks`;
}

/** Account age in days -> "23 days old" / "2.4 years old". */
export function accountAge(days: number | null | undefined): string {
  if (days === null || days === undefined) return "—";
  if (days < 400) return `${days} days old`;
  return `${(days / 365).toFixed(1)} years old`;
}

export function percentOf(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function accountHref(id: string): string {
  return `/accounts/${encodeURIComponent(id)}`;
}

export function customerHref(id: string): string {
  return `/customers/${encodeURIComponent(id)}`;
}

export function ringHref(id: string): string {
  return `/rings/${encodeURIComponent(id)}`;
}

const ROLE_LABELS: Record<string, string> = {
  personal: "Personal",
  merchant: "Merchant",
  employer: "Employer",
  utility: "Utility",
};

export function roleLabel(value: string | null | undefined): string {
  if (!value) return "—";
  return ROLE_LABELS[value] ?? value;
}

export function percent(part: number | null | undefined, whole: number | null | undefined): number {
  if (!part || !whole) return 0;
  return Math.round((part / whole) * 100);
}

export function hopLabel(hops: number | null | undefined): string {
  if (hops === null || hops === undefined) return "—";
  return hops === 1 ? "1 hop" : `${hops} hops`;
}


export function plural(count: number, singular: string, pluralForm?: string): string {
  return count === 1 ? singular : (pluralForm ?? `${singular}s`);
}
