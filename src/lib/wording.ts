/**
 * Plain-language layer.
 *
 * The database and the domain model use the industry's own vocabulary —
 * "layering", "structuring", "mule" — because that is what the schema, the Cypher
 * and an AML analyst all actually say, and renaming stored relationship types or
 * keys for cosmetic reasons would be the wrong trade.
 *
 * But a reader who has never worked a financial-crime case should not have to
 * decode any of it. So every technical term gets a plain phrasing here, in one
 * place, and the UI shows the plain phrasing first with the industry term kept
 * alongside it rather than thrown away.
 *
 * Client-safe: no database access, no secrets, no server-only imports.
 */

/* ------------------------------------------------------------------------- *
 * Findings — what each detection actually means
 * ------------------------------------------------------------------------- */

export type FindingCopy = {
  /** Plain-language name, used for navigation and page titles. */
  plain: string;
  /** What the industry calls it. Kept visible, never used alone. */
  term: string;
  /** One sentence, no jargon, describing what was found. */
  meaning: string;
  /** Why it is suspicious — the part a reader cannot infer from the name. */
  why: string;
};

export const FINDINGS = {
  rings: {
    plain: "Money that came back",
    term: "circular flow",
    meaning:
      "Money left one account, passed through others, and returned to where it started.",
    why:
      "Ordinary payments do not come back. A loop is how someone gives dirty money a paper trail of " +
      "normal-looking transfers before spending it.",
  },
  identity: {
    plain: "Accounts run by one person",
    term: "shared identity",
    meaning:
      "Accounts belonging to different customers that are used from the same phone or registered to the same address.",
    why:
      "Separate people who never pay each other, yet share a device, are often one person operating " +
      "several accounts — sometimes using other people's names.",
  },
  layering: {
    plain: "Money moved along a chain",
    term: "layering",
    meaning:
      "A large sum passed through several accounts in a row, quickly, with most of it surviving each step.",
    why:
      "Each extra account puts more distance between the money and where it came from, which is the " +
      "whole point of moving it this way instead of paying once.",
  },
  structuring: {
    plain: "Deposits under the limit",
    term: "structuring, or smurfing",
    meaning:
      "Many people each paid one account an amount sitting just below the level banks must report.",
    why:
      "One large deposit gets reported. Twenty smaller ones adding up to the same total do not — " +
      "unless you look at them together, which is exactly what this page does.",
  },
} as const satisfies Record<string, FindingCopy>;

/* ------------------------------------------------------------------------- *
 * Individual terms
 * ------------------------------------------------------------------------- */

/**
 * Short definitions for words the UI cannot avoid using.
 *
 * Rendered as a hover/focus tooltip by the `Term` component, so the explanation
 * is available in place rather than on a separate glossary page nobody visits.
 */
export const GLOSSARY: Record<string, string> = {
  mule: "An account used to move someone else's money, so the real owner stays out of sight.",
  hop: "One payment from one account to the next.",
  retained:
    "How much of the original amount was still moving by the end. Fees and cuts along the way reduce it.",
  collector: "The single account that many smaller payments were sent into.",
  corridor: "A route money travelled through, one account after another.",
  ring: "A group of accounts that passed money round in a loop.",
  score:
    "How strongly this looks like laundering rather than ordinary activity, out of 100. Every point is explained on the finding's own page.",
  threshold:
    "The amount at or above which a bank must report a cash transaction to the authorities — ₹10,00,000 in India.",
  "under-review": "A control has already flagged this account; it is no longer fully active.",
  frozen: "The account has been blocked and cannot move money.",
};

/* ------------------------------------------------------------------------- *
 * Identifiers
 * ------------------------------------------------------------------------- */

/**
 * First name plus surname initial — enough to tell graph nodes apart in the space
 * a label has.
 *
 * `ACC-0381` stays the real key: it is what the database stores, what the URL
 * contains, and what an analyst would quote in a case note. This is only for the
 * places where a name reads better than a serial number.
 */
export function shortName(name: string | null | undefined): string {
  if (!name) return "—";
  const parts = name.trim().split(/\s+/);
  const first = parts[0] ?? name;
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return last ? `${first} ${last[0]}.` : first;
}
