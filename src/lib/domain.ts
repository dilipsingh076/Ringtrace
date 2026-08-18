/**
 * Domain types, policy constants and the risk-scoring logic.
 *
 * Importable from both server and client code — no secrets, no database access.
 *
 * The scoring functions live here rather than in Cypher on purpose. Each one is a
 * pure function of values the queries already return, which means the policy can
 * be read, argued with and changed in one place without touching a query. It also
 * means the *why* behind a score can be shown in the UI: every score carries the
 * signals that produced it.
 */

/* ------------------------------------------------------------------------- *
 * Vocabulary
 * ------------------------------------------------------------------------- */

export type Severity = "critical" | "high" | "medium" | "low";
export type CaseStatus = "open" | "under-review" | "confirmed" | "dismissed";
export type AccountRole = "personal" | "merchant" | "employer" | "utility";
export type AccountStatus = "active" | "under-review" | "frozen";
export type RiskRating = "low" | "medium" | "high";
export type SearchKind = "account" | "customer" | "case";

/** Display order — never alphabetical. */
export const SEVERITY_ORDER: readonly Severity[] = ["critical", "high", "medium", "low"];

/** The case kind and status that anchor the proximity query. */
export const CONFIRMED_MULE_KIND = "Confirmed mule account";
export const CONFIRMED_STATUS = "confirmed";

/**
 * Reporting threshold that structuring deliberately stays under.
 *
 * ₹10,00,000 (ten lakh) is the real Indian Cash Transaction Report threshold —
 * cash transactions at or above it must be reported to FIU-IND. Structuring is
 * the practice of splitting a sum into deposits that each sit just below it.
 *
 * The floor keeps ordinary retail traffic out of the aggregation: everyday
 * merchant and person-to-person payments in this dataset are in the hundreds or
 * low thousands of rupees, well under ₹1,00,000.
 */
export const STRUCTURING_THRESHOLD = 1_000_000;
export const STRUCTURING_FLOOR = 100_000;
export const STRUCTURING_MIN_SENDERS = 8;

/** Layering detection thresholds. */
export const LAYERING_MIN_OPENING = 2_000_000; // ₹20 lakh
export const LAYERING_MAX_WINDOW_HOURS = 72;
/** Each hop must retain at least this fraction — a thin skim, not a real payment. */
export const LAYERING_MIN_RETENTION = 0.9;

/** A shared device or address needs this many distinct customers to be a cluster. */
export const IDENTITY_MIN_CUSTOMERS = 3;

export function severityRank(value: string | null | undefined): number {
  const index = (SEVERITY_ORDER as readonly string[]).indexOf((value ?? "").toLowerCase());
  return index === -1 ? SEVERITY_ORDER.length : index;
}

export function isSeverity(value: unknown): value is Severity {
  return typeof value === "string" && (SEVERITY_ORDER as readonly string[]).includes(value);
}


export function isAccountRole(value: unknown): value is AccountRole {
  return value === "personal" || value === "merchant" || value === "employer" || value === "utility";
}

/** Map a severity onto the CSS modifier used throughout the components. */
export function severityClass(value: string | null | undefined): string {
  const v = (value ?? "").toLowerCase();
  return isSeverity(v) ? v : "unknown";
}

/** Score band, used for colour and wording. */
export type RiskBand = "critical" | "high" | "medium" | "low";

function riskBand(score: number): RiskBand {
  if (score >= 75) return "critical";
  if (score >= 55) return "high";
  if (score >= 35) return "medium";
  return "low";
}

/* ------------------------------------------------------------------------- *
 * Raw row shapes returned by queries.ts
 * ------------------------------------------------------------------------- */

export type PortfolioSummary = {
  accounts: number;
  customers: number;
  cases: number;
  banks: number;
  transfers: number;
  totalValue: number;
};

export type CountRow = { severity?: string; status?: string; count: number };

export type RawRing = {
  size: number;
  accounts: string[];
  amounts: number[];
  times: number[];
  ages: number[];
  banks: string[];
};

export type AccountSummary = {
  id: string;
  reference: string;
  role: AccountRole;
  status: AccountStatus;
  ageDays: number;
  opened: string;
  bankName: string | null;
  bankCode: string;
  holders: Array<{ id: string | null; name: string | null; riskRating: string | null }>;
};

export type RawSharedDeviceCluster = {
  deviceId: string;
  deviceKind: string;
  fingerprint: string;
  customers: number;
  accountCount: number;
  accountIds: string[];
  customerIds: string[];
  sessions: number;
};

export type RawSharedAddressCluster = {
  addressId: string;
  line: string;
  city: string;
  postcode: string;
  customers: number;
  accountCount: number;
  accountIds: string[];
};

export type RawLayeringChain = {
  sourceId: string;
  sinkId: string;
  hops: number;
  accounts: string[];
  amounts: number[];
  times: number[];
  openingAmount: number;
  closingAmount: number;
  windowHours: number;
};

export type StructuringCluster = {
  collectorId: string;
  bankCode: string;
  ageDays: number;
  senders: number;
  deposits: number;
  total: number;
  average: number;
  windowHours: number;
  senderIds: string[];
};

export type ProximityRow = {
  accountId: string;
  bankCode: string;
  role: AccountRole;
  ageDays: number;
  hops: number;
  chain: string[];
};
export type AccountListRow = {
  id: string;
  reference: string;
  role: AccountRole;
  status: AccountStatus;
  ageDays: number;
  bankName: string | null;
  bankCode: string;
  holderName: string | null;
  caseCount: number;
};

export type AccountDetail = {
  id: string;
  reference: string;
  role: AccountRole;
  displayName: string;
  status: AccountStatus;
  opened: string;
  ageDays: number;
  bankCode: string;
  bankName: string | null;
  bankCountry: string | null;
};

export type HolderRow = {
  id: string;
  name: string;
  occupation: string;
  kycLevel: string;
  riskRating: RiskRating;
  onboarded: string;
  holdingRole: string;
  addressLine: string | null;
  addressCity: string | null;
};

export type Movement = {
  direction: "in" | "out";
  counterparty: string | null;
  counterpartyRole: AccountRole | null;
  amount: number;
  ts: string;
  tsHours: number;
  channel: string;
  reference: string;
};

export type CaseRow = {
  id: string;
  kind: string;
  severity: Severity;
  status: CaseStatus;
  raised: string;
  summary: string;
  confidence?: number;
  accountIds?: string[];
};

export type CustomerDetail = {
  id: string;
  name: string;
  occupation: string;
  kycLevel: string;
  riskRating: RiskRating;
  onboarded: string;
  addressId: string | null;
  addressLine: string | null;
  addressCity: string | null;
  addressPostcode: string | null;
};

export type IdentityLink = {
  via: "device" | "address";
  sharedId: string;
  detail: string;
  customerId: string;
  customerName: string;
  riskRating: RiskRating;
};
export type SearchResult = { kind: SearchKind; id: string; label: string; detail: string };

/* ------------------------------------------------------------------------- *
 * Graph payloads for the force-directed renderer
 * ------------------------------------------------------------------------- */

export type GraphNode = {
  id: string;
  label: string;
  kind: "account";
  role?: AccountRole;
  bank?: string;
  cases?: number;
  isRoot?: boolean;
  /** Name of the customer who holds the account, when there is one. */
  holder?: string | null;
};

export type GraphEdge = { source: string; target: string; amount?: number };
export type GraphPayload = { nodes: GraphNode[]; edges: GraphEdge[] };

/* ========================================================================= *
 * Risk scoring
 *
 * The detection queries answer "is there a cycle here?". They cannot answer "is
 * this cycle suspicious?", because that depends on money and time, not topology.
 * Ordinary person-to-person traffic does occasionally close a loop — three
 * housemates settling bills between them is a perfectly innocent 3-cycle — so
 * without scoring the product would cry wolf.
 *
 * Every signal below maps to something a real AML analyst would look at, and the
 * weights are stated rather than hidden so they can be argued with.
 * ========================================================================= */

/** Clamp a raw value into 0..1, where `best` scores 1 and `worst` scores 0. */
function normalise(value: number, best: number, worst: number): number {
  if (best === worst) return 0;
  const t = (value - worst) / (best - worst);
  return Math.max(0, Math.min(1, t));
}

export type ScoreSignal = {
  label: string;
  /** Points contributed, already weighted. */
  points: number;
  max: number;
  /** Human-readable reading of the underlying measurement. */
  detail: string;
};

export type ScoredRing = {
  id: string;
  size: number;
  accounts: string[];
  amounts: number[];
  times: number[];
  ages: number[];
  banks: string[];
  score: number;
  band: RiskBand;
  signals: ScoreSignal[];
  /** Fraction of the opening amount that survived the full loop. */
  retention: number;
  windowHours: number;
  youngestAccountDays: number;
  distinctBanks: number;
  openingAmount: number;
};

const RING_WEIGHTS = { retention: 35, velocity: 25, youth: 20, spread: 20 } as const;

/**
 * Score one detected cycle.
 *
 * Four signals:
 *
 *  - **Value retention** (35). In laundering the point is to move money, so each
 *    hop skims only a small fee and most of the sum survives the loop. An
 *    innocent cycle — three friends settling unrelated debts — has wildly
 *    mismatched amounts. This is the strongest single discriminator.
 *  - **Velocity** (25). A deliberate ring completes in hours or days. Coincidental
 *    cycles are spread over weeks.
 *  - **Account youth** (20). Mule accounts are opened for the purpose and used
 *    immediately.
 *  - **Bank spread** (20). Rings are deliberately spread across institutions so no
 *    single bank sees the whole picture. Housemates usually are not.
 */
export function scoreRing(raw: RawRing): ScoredRing {
  const amounts = raw.amounts ?? [];
  const times = raw.times ?? [];
  const ages = raw.ages ?? [];
  const banks = raw.banks ?? [];

  const maxAmount = Math.max(...amounts, 1);
  const minAmount = Math.min(...amounts, maxAmount);
  const retention = maxAmount > 0 ? minAmount / maxAmount : 0;

  const windowHours = times.length > 1 ? Math.max(...times) - Math.min(...times) : 0;
  const youngest = ages.length ? Math.min(...ages) : 9999;
  const distinctBanks = new Set(banks).size;

  // 0.95 retention or better looks like a fee-skimming loop; 0.5 or worse looks
  // like unrelated payments that happen to form a circle.
  const retentionScore = normalise(retention, 0.95, 0.5);
  // Inside 72 hours is fast; a month or more is not a coordinated ring.
  const velocityScore = normalise(windowHours, 72, 720);
  // Under 90 days old is a freshly-opened account; two years is an established one.
  const youthScore = normalise(youngest, 60, 730);
  // Every hop at a different bank is maximal spread.
  const spreadScore = raw.size > 1 ? normalise(distinctBanks / raw.size, 1, 0.34) : 0;

  const signals: ScoreSignal[] = [
    {
      label: "How much money survived the trip",
      points: Math.round(retentionScore * RING_WEIGHTS.retention),
      max: RING_WEIGHTS.retention,
      detail: `${Math.round(retention * 100)}% of the biggest single payment made it all the way round — each account took only a small cut`,
    },
    {
      label: "How fast the loop closed",
      points: Math.round(velocityScore * RING_WEIGHTS.velocity),
      max: RING_WEIGHTS.velocity,
      detail:
        windowHours < 48
          ? `the whole loop finished in ${windowHours} hours — far quicker than people settling debts`
          : `spread over ${Math.round(windowHours / 24)} days, which is more like ordinary settling-up`,
    },
    {
      label: "How new the accounts are",
      points: Math.round(youthScore * RING_WEIGHTS.youth),
      max: RING_WEIGHTS.youth,
      detail: `the newest account had been open only ${youngest} days — accounts opened to move money tend to be young`,
    },
    {
      label: "How many banks it crosses",
      points: Math.round(spreadScore * RING_WEIGHTS.spread),
      max: RING_WEIGHTS.spread,
      detail: `${raw.size} accounts spread over ${distinctBanks} different bank${distinctBanks === 1 ? "" : "s"} — no single bank sees the whole loop`,
    },
  ];

  const score = signals.reduce((total, s) => total + s.points, 0);

  return {
    // Rotation is already canonical (lowest account id first), so joining the
    // members gives a stable identifier that survives a re-seed.
    id: raw.accounts.join("-"),
    size: raw.size,
    accounts: raw.accounts,
    amounts,
    times,
    ages,
    banks,
    score,
    band: riskBand(score),
    signals,
    retention,
    windowHours,
    youngestAccountDays: youngest,
    distinctBanks,
    openingAmount: maxAmount,
  };
}

export type ScoredIdentityCluster = {
  id: string;
  via: "device" | "address";
  /** Device fingerprint or address line. */
  label: string;
  detail: string;
  customers: number;
  accountIds: string[];
  customerIds: string[];
  /** Transfers observed *between* members. Zero is the suspicious case. */
  internalTransfers: number;
  youngestAccountDays: number | null;
  distinctBanks: number;
  score: number;
  band: RiskBand;
  signals: ScoreSignal[];
};

const IDENTITY_WEIGHTS = { size: 30, isolation: 30, youth: 20, spread: 20 } as const;

/**
 * Score a shared-device or shared-address cluster.
 *
 * The counter-intuitive signal is **isolation**. A family sharing one tablet will
 * also send each other money; that is normal. A cluster whose members share a
 * device but have *never* transacted with one another is far more concerning,
 * because the device is then the only thing connecting them at all — which is
 * precisely what a single operator running several mule accounts looks like.
 */
export function scoreIdentityCluster(input: {
  id: string;
  via: "device" | "address";
  label: string;
  detail: string;
  customers: number;
  accountIds: string[];
  customerIds: string[];
  internalTransfers: number;
  accountAges: number[];
  banks: string[];
}): ScoredIdentityCluster {
  const youngest = input.accountAges.length ? Math.min(...input.accountAges) : null;
  const distinctBanks = new Set(input.banks).size;

  const sizeScore = normalise(input.customers, 5, 2);
  const isolationScore = input.internalTransfers === 0 ? 1 : normalise(input.internalTransfers, 0, 4);
  const youthScore = youngest === null ? 0 : normalise(youngest, 60, 730);
  const spreadScore =
    input.accountIds.length > 1
      ? normalise(distinctBanks / input.accountIds.length, 1, 0.34)
      : 0;

  const signals: ScoreSignal[] = [
    {
      label: "How many people share it",
      points: Math.round(sizeScore * IDENTITY_WEIGHTS.size),
      max: IDENTITY_WEIGHTS.size,
      detail: `${input.customers} different customers using the same ${input.via === "device" ? "phone" : "address"}`,
    },
    {
      label: "Whether they ever pay each other",
      points: Math.round(isolationScore * IDENTITY_WEIGHTS.isolation),
      max: IDENTITY_WEIGHTS.isolation,
      detail:
        input.internalTransfers === 0
          ? "they have never sent each other anything — so the shared device is the only thing connecting them at all"
          : `${input.internalTransfers} payments between them, which is what a real family or household looks like`,
    },
    {
      label: "How new the accounts are",
      points: Math.round(youthScore * IDENTITY_WEIGHTS.youth),
      max: IDENTITY_WEIGHTS.youth,
      detail:
        youngest === null
          ? "we do not know when these accounts were opened"
          : `the newest had been open only ${youngest} days`,
    },
    {
      label: "How many banks they cross",
      points: Math.round(spreadScore * IDENTITY_WEIGHTS.spread),
      max: IDENTITY_WEIGHTS.spread,
      detail: `${input.accountIds.length} accounts spread over ${distinctBanks} different bank${distinctBanks === 1 ? "" : "s"}`,
    },
  ];

  const score = signals.reduce((total, s) => total + s.points, 0);

  return {
    id: input.id,
    via: input.via,
    label: input.label,
    detail: input.detail,
    customers: input.customers,
    accountIds: input.accountIds,
    customerIds: input.customerIds,
    internalTransfers: input.internalTransfers,
    youngestAccountDays: youngest,
    distinctBanks,
    score,
    band: riskBand(score),
    signals,
  };
}

export type ScoredLayeringChain = RawLayeringChain & {
  id: string;
  retention: number;
  score: number;
  band: RiskBand;
};

/**
 * Score a layering corridor.
 *
 * Simpler than the ring case: the query has already filtered on the shape, so
 * what remains is magnitude. A larger sum moving faster through more hops is
 * worse.
 */
export function scoreLayeringChain(raw: RawLayeringChain): ScoredLayeringChain {
  const retention = raw.openingAmount > 0 ? raw.closingAmount / raw.openingAmount : 0;
  const sizeScore = normalise(raw.openingAmount, 9_000_000, 2_000_000); // ₹90L best, ₹20L worst
  const speedScore = normalise(raw.windowHours, 6, 72);
  const depthScore = normalise(raw.hops, 5, 3);
  const score = Math.round(sizeScore * 45 + speedScore * 35 + depthScore * 20);

  return {
    ...raw,
    id: raw.accounts.join("-"),
    retention,
    score,
    band: riskBand(score),
  };
}
