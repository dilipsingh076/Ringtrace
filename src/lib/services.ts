/**
 * Service layer: the application's vocabulary, expressed over the query library.
 *
 * Pages speak in analyst terms — "the rings we found", "how close is this account
 * to a confirmed mule". `queries.ts` speaks Cypher. This module is the only place
 * the two meet, which keeps page components free of query parameters and Cypher
 * free of HTTP concerns.
 *
 * It also owns the two things the database cannot do:
 *   * combining a detection result with the *evidence* needed to score it, and
 *   * deduplicating overlapping findings so the analyst sees one row per real
 *     phenomenon rather than one row per matching path.
 */

import "server-only";

import { unstable_cache } from "next/cache";
import { cache } from "react";

import { maxDepth } from "@/lib/config";
import { runQuery } from "@/lib/db";
import * as Q from "@/lib/queries";
import {
  CONFIRMED_MULE_KIND,
  CONFIRMED_STATUS,
  IDENTITY_MIN_CUSTOMERS,
  LAYERING_MAX_WINDOW_HOURS,
  LAYERING_MIN_OPENING,
  LAYERING_MIN_RETENTION,
  scoreIdentityCluster,
  scoreLayeringChain,
  scoreRing,
  severityRank,
  STRUCTURING_FLOOR,
  STRUCTURING_MIN_SENDERS,
  STRUCTURING_THRESHOLD,
  type AccountDetail,
  type AccountListRow,
  type AccountRole,
  type AccountSummary,
  type CaseRow,
  type CountRow,
  type CustomerDetail,
  type GraphPayload,
  type HolderRow,
  type IdentityLink,
  type Movement,
  type PortfolioSummary,
  type ProximityRow,
  type RawLayeringChain,
  type RawRing,
  type RawSharedAddressCluster,
  type RawSharedDeviceCluster,
  type ScoredIdentityCluster,
  type ScoredLayeringChain,
  type ScoredRing,
  type SearchResult,
  type Severity,
  type StructuringCluster,
} from "@/lib/domain";

/** Hard cap on rows returned by any detection query. */
const DETECTION_LIMIT = 100;

/** Seconds a cached detection result stays fresh. */
const DETECTION_TTL_SECONDS = 300;

const DETECTION_CACHE_TAG = "detections";

/**
 * `unstable_cache` needs Next.js's per-request incremental-cache context and
 * throws an invariant error without one. Standalone scripts (`scripts/seed.ts`,
 * `scripts/verify-queries.ts`) run outside any request, so they opt out
 * explicitly rather than having the service layer guess or swallow the error.
 */
let detectionCacheEnabled = true;

export function disableDetectionCache(): void {
  detectionCacheEnabled = false;
}

/* ========================================================================= *
 * Rings — the signature finding
 * ========================================================================= */

/**
 * Detect and score every circular money flow of size 3 to 6.
 *
 * The four ring queries are separate statements because CognoDB cannot express a
 * cycle with a variable-length pattern (see the note at the top of `queries.ts`).
 * They are independent, so they run concurrently — four round-trips in the time of
 * the slowest one rather than the sum.
 *
 * Wrapped in React `cache()` so a page that needs both the ring list and one
 * ring's detail pays for the detection once per request.
 */
async function computeRings(): Promise<ScoredRing[]> {
  const [three, four, five, six] = await Promise.all([
    runQuery<RawRing>(Q.RING_OF_3, { limit: DETECTION_LIMIT }),
    runQuery<RawRing>(Q.RING_OF_4, { limit: DETECTION_LIMIT }),
    runQuery<RawRing>(Q.RING_OF_5, { limit: DETECTION_LIMIT }),
    runQuery<RawRing>(Q.RING_OF_6, { limit: DETECTION_LIMIT }),
  ]);

  return [...three, ...four, ...five, ...six]
    .map(scoreRing)
    .sort((a, b) => b.score - a.score || b.openingAmount - a.openingAmount);
}

/**
 * Detection results are cached across requests, not just within one.
 *
 * Ring detection is portfolio-wide: it produces the same answer for every visitor
 * and only changes when the seed script runs. Without this, `/accounts/[id]` —
 * which needs the ring list to tell an analyst "this account is in a ring" — ran
 * the full four-query detection on every request and took over four seconds.
 *
 * `unstable_cache` memoises across requests and users, so the first visitor after
 * a revalidation pays and everyone else does not. React `cache()` still wraps it
 * for per-request deduplication, since a single page render may ask twice.
 */
const cachedRings = unstable_cache(computeRings, ["rings"], {
  revalidate: DETECTION_TTL_SECONDS,
  tags: [DETECTION_CACHE_TAG],
});

export const getRings = cache(async (): Promise<ScoredRing[]> =>
  detectionCacheEnabled ? cachedRings() : computeRings(),
);

export type RingView = {
  ring: ScoredRing;
  accounts: AccountSummary[];
};

export const getRing = cache(async (id: string): Promise<RingView | null> => {
  const rings = await getRings();
  const ring = rings.find((r) => r.id === id);
  if (!ring) return null;

  const accounts = await runQuery<AccountSummary>(Q.ACCOUNTS_BY_IDS, { ids: ring.accounts });

  // Preserve the ring's traversal order rather than the query's return order —
  // the analyst needs to read the loop in the direction the money moved.
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const ordered = ring.accounts.map((accountId) => byId.get(accountId)).filter(Boolean) as AccountSummary[];

  return { ring, accounts: ordered };
});

/**
 * Node/edge payload for one ring, for the force-directed renderer.
 *
 * Deliberately separate from `getRing`. The two have different consumers: the
 * page renders the ring and its accounts server-side, while the graph is fetched
 * client-side from `/api/graph/ring/[id]` once the simulation is running. Bundling
 * both into one service call meant each consumer paid for a query it discarded —
 * the page fetched a subgraph it never rendered, and the API route fetched account
 * metadata it never returned. This mirrors `getAccount` / `getAccountGraph`.
 */
export const getRingGraph = cache(async (id: string): Promise<GraphPayload | null> => {
  const rings = await getRings();
  const ring = rings.find((r) => r.id === id);
  if (!ring) return null;

  const rows = await runQuery<GraphPayload>(Q.SUBGRAPH_FOR_IDS, { ids: ring.accounts });
  return rows[0] ?? { nodes: [], edges: [] };
});

/* ========================================================================= *
 * Shared-identity clusters
 * ========================================================================= */

/**
 * Detect and score shared-device and shared-address clusters.
 *
 * Scoring needs three things the cluster queries do not return: how old the member
 * accounts are, which banks they sit at, and whether members ever transact with
 * one another. Fetching those per cluster would be ~50 extra round-trips, so both
 * are fetched **once for the union of all members** and partitioned in memory.
 *
 * The internal-transfer partition has to happen here rather than in Cypher: a
 * single query over the union would return links that cross cluster boundaries,
 * which would be wrong. Splitting by cluster is a set operation on data already in
 * hand.
 */
async function computeIdentityClusters(): Promise<ScoredIdentityCluster[]> {
  const [devices, addresses] = await Promise.all([
    runQuery<RawSharedDeviceCluster>(Q.SHARED_DEVICE_RINGS, {
      minCustomers: IDENTITY_MIN_CUSTOMERS,
      limit: 60,
    }),
    runQuery<RawSharedAddressCluster>(Q.SHARED_ADDRESS_RINGS, {
      minCustomers: IDENTITY_MIN_CUSTOMERS,
      limit: 60,
    }),
  ]);

  const allIds = [
    ...new Set([...devices.flatMap((d) => d.accountIds), ...addresses.flatMap((a) => a.accountIds)]),
  ];
  if (allIds.length === 0) return [];

  const [accountRows, linkRows] = await Promise.all([
    runQuery<AccountSummary>(Q.ACCOUNTS_BY_IDS, { ids: allIds }),
    runQuery<{ fromId: string; toId: string }>(Q.DIRECT_LINKS_WITHIN_SET, { ids: allIds }),
  ]);

  const meta = new Map(accountRows.map((a) => [a.id, a]));

  const countInternal = (ids: string[]): number => {
    const member = new Set(ids);
    return linkRows.filter((l) => member.has(l.fromId) && member.has(l.toId)).length;
  };

  const scored: ScoredIdentityCluster[] = [];

  for (const cluster of devices) {
    scored.push(
      scoreIdentityCluster({
        id: cluster.deviceId,
        via: "device",
        label: cluster.fingerprint,
        detail: cluster.deviceKind,
        customers: cluster.customers,
        accountIds: cluster.accountIds,
        customerIds: cluster.customerIds,
        internalTransfers: countInternal(cluster.accountIds),
        accountAges: cluster.accountIds.map((id) => meta.get(id)?.ageDays ?? 9999),
        banks: cluster.accountIds.map((id) => meta.get(id)?.bankCode ?? "?"),
      }),
    );
  }

  for (const cluster of addresses) {
    scored.push(
      scoreIdentityCluster({
        id: cluster.addressId,
        via: "address",
        label: `${cluster.line}, ${cluster.city}`,
        detail: cluster.postcode,
        customers: cluster.customers,
        accountIds: cluster.accountIds,
        customerIds: [],
        internalTransfers: countInternal(cluster.accountIds),
        accountAges: cluster.accountIds.map((id) => meta.get(id)?.ageDays ?? 9999),
        banks: cluster.accountIds.map((id) => meta.get(id)?.bankCode ?? "?"),
      }),
    );
  }

  return scored.sort((a, b) => b.score - a.score || b.customers - a.customers);
}

const cachedIdentityClusters = unstable_cache(computeIdentityClusters, ["identity-clusters"], {
  revalidate: DETECTION_TTL_SECONDS,
  tags: [DETECTION_CACHE_TAG],
});

export const getIdentityClusters = cache(async (): Promise<ScoredIdentityCluster[]> =>
  detectionCacheEnabled ? cachedIdentityClusters() : computeIdentityClusters(),
);

/* ========================================================================= *
 * Layering corridors
 * ========================================================================= */

/**
 * Detect and score layering corridors, then collapse overlapping ones.
 *
 * A genuine 6-hop corridor also matches as several shorter sub-paths — a 5-hop
 * chain contains three 3-hop chains — so the raw query returns far more rows than
 * there are real corridors. Reporting all of them would triple-count one incident.
 *
 * The dedup keeps, for each starting account, only the longest chain, breaking
 * ties on value. That is the corridor an analyst would actually investigate.
 */
export const getLayeringChains = cache(async (): Promise<ScoredLayeringChain[]> => {
  const raw = await runQuery<RawLayeringChain>(Q.LAYERING_CHAINS, {
    maxDepth: Math.min(5, maxDepth()),
    minOpeningAmount: LAYERING_MIN_OPENING,
    maxWindowHours: LAYERING_MAX_WINDOW_HOURS,
    minRetention: LAYERING_MIN_RETENTION,
    limit: DETECTION_LIMIT,
  });

  const best = new Map<string, RawLayeringChain>();
  for (const chain of raw) {
    const existing = best.get(chain.sourceId);
    const better =
      !existing ||
      chain.hops > existing.hops ||
      (chain.hops === existing.hops && chain.openingAmount > existing.openingAmount);
    if (better) best.set(chain.sourceId, chain);
  }

  return [...best.values()]
    .map(scoreLayeringChain)
    .sort((a, b) => b.score - a.score || b.openingAmount - a.openingAmount);
});

/* ========================================================================= *
 * Structuring, proximity, conduits
 * ========================================================================= */

export const getStructuringClusters = cache(async (): Promise<StructuringCluster[]> => {
  return runQuery<StructuringCluster>(Q.STRUCTURING_CLUSTERS, {
    floor: STRUCTURING_FLOOR,
    threshold: STRUCTURING_THRESHOLD,
    minSenders: STRUCTURING_MIN_SENDERS,
    limit: 40,
  });
});

export const getProximityToConfirmed = cache(async (): Promise<ProximityRow[]> => {
  return runQuery<ProximityRow>(Q.PROXIMITY_TO_CONFIRMED, {
    confirmedKind: CONFIRMED_MULE_KIND,
    confirmedStatus: CONFIRMED_STATUS,
    maxDepth: Math.min(4, maxDepth()),
    limit: 80,
  });
});

/* ========================================================================= *
 * Dashboard
 * ========================================================================= */

export type Dashboard = {
  summary: PortfolioSummary;
  severity: Array<{ severity: Severity; count: number }>;
  status: Array<{ status: string; count: number }>;
  rings: ScoredRing[];
  identityClusters: ScoredIdentityCluster[];
  layering: ScoredLayeringChain[];
  structuring: StructuringCluster[];
  /** Distinct accounts appearing in any finding. */
  flaggedAccountCount: number;
};

const EMPTY_SUMMARY: PortfolioSummary = {
  accounts: 0, customers: 0, cases: 0, banks: 0, transfers: 0, totalValue: 0,
};

export async function getDashboard(): Promise<Dashboard> {
  // Independent reads — run them concurrently. On the c0 tier this is the
  // difference between roughly 4s and 1.5s for this page.
  const [summaryRows, severityRows, statusRows, rings, clusters, layering, structuring] =
    await Promise.all([
      runQuery<PortfolioSummary>(Q.PORTFOLIO_SUMMARY),
      runQuery<CountRow>(Q.CASE_SEVERITY_BREAKDOWN),
      runQuery<CountRow>(Q.CASE_STATUS_BREAKDOWN),
      getRings(),
      getIdentityClusters(),
      getLayeringChains(),
      getStructuringClusters(),
    ]);

  const flagged = new Set<string>();
  for (const ring of rings) ring.accounts.forEach((id) => flagged.add(id));
  for (const cluster of clusters) cluster.accountIds.forEach((id) => flagged.add(id));
  for (const chain of layering) chain.accounts.forEach((id) => flagged.add(id));
  for (const cluster of structuring) flagged.add(cluster.collectorId);

  return {
    summary: summaryRows[0] ?? EMPTY_SUMMARY,
    severity: severityRows
      .filter((r): r is CountRow & { severity: Severity } => Boolean(r.severity))
      .map((r) => ({ severity: r.severity, count: r.count }))
      .sort((a, b) => severityRank(a.severity) - severityRank(b.severity)),
    status: statusRows
      .filter((r) => Boolean(r.status))
      .map((r) => ({ status: r.status as string, count: r.count })),
    rings,
    identityClusters: clusters,
    layering,
    structuring,
    flaggedAccountCount: flagged.size,
  };
}

/* ========================================================================= *
 * Accounts
 * ========================================================================= */

export const ACCOUNTS_PER_PAGE = 60;

export type AccountPage = {
  rows: AccountListRow[];
  total: number;
  page: number;
  pageCount: number;
};

/**
 * Paginated account list.
 *
 * Rendering all 438 accounts in one table produced 660 kB of HTML, which is a
 * needless Largest-Contentful-Paint cost for a page nobody reads end to end.
 * Filtering happens before slicing so page counts reflect the active filter.
 *
 * The slice is in memory rather than in Cypher deliberately: the full list is one
 * cheap indexed read, and paging in the query would mean a second round-trip just
 * to count the total.
 */
export async function listAccounts(
  filters: { role?: AccountRole; flaggedOnly?: boolean; page?: number } = {},
): Promise<AccountPage> {
  const rows = await runQuery<AccountListRow>(Q.ACCOUNT_LIST);

  let result = rows;
  if (filters.role) result = result.filter((r) => r.role === filters.role);
  if (filters.flaggedOnly) result = result.filter((r) => r.caseCount > 0);

  const pageCount = Math.max(1, Math.ceil(result.length / ACCOUNTS_PER_PAGE));
  const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
  const start = (page - 1) * ACCOUNTS_PER_PAGE;

  return {
    rows: result.slice(start, start + ACCOUNTS_PER_PAGE),
    total: result.length,
    page,
    pageCount,
  };
}

export type AccountView = {
  detail: AccountDetail;
  holders: HolderRow[];
  movements: Movement[];
  cases: CaseRow[];
  downstream: ProximityRow[];
  inboundTotal: number;
  outboundTotal: number;
  inboundCount: number;
  outboundCount: number;
  /** Findings this account appears in — the reason an analyst opened the page. */
  ringIds: string[];
  clusterIds: string[];
};

export const getAccount = cache(async (id: string): Promise<AccountView | null> => {
  const [detailRows, holders, movementRows, cases, downstream] = await Promise.all([
    runQuery<AccountDetail>(Q.ACCOUNT_DETAIL, { id }),
    runQuery<HolderRow>(Q.ACCOUNT_HOLDERS, { id }),
    runQuery<{ movements: Movement[] }>(Q.ACCOUNT_TRANSFERS, { id }),
    runQuery<CaseRow>(Q.ACCOUNT_CASES, { id }),
    runQuery<ProximityRow>(Q.ACCOUNT_DOWNSTREAM, {
      id,
      maxDepth: Math.min(4, maxDepth()),
      limit: 40,
    }),
  ]);

  const detail = detailRows[0];
  if (!detail) return null;

  // OPTIONAL MATCH yields all-null placeholder entries when a direction is empty.
  const movements = (movementRows[0]?.movements ?? [])
    .filter((m) => Boolean(m?.counterparty))
    .sort((a, b) => b.tsHours - a.tsHours);

  const inbound = movements.filter((m) => m.direction === "in");
  const outbound = movements.filter((m) => m.direction === "out");

  const [rings, clusters] = await Promise.all([getRings(), getIdentityClusters()]);

  return {
    detail,
    holders,
    movements,
    cases,
    downstream,
    inboundCount: inbound.length,
    outboundCount: outbound.length,
    inboundTotal: inbound.reduce((sum, m) => sum + m.amount, 0),
    outboundTotal: outbound.reduce((sum, m) => sum + m.amount, 0),
    ringIds: rings.filter((r) => r.accounts.includes(id)).map((r) => r.id),
    clusterIds: clusters.filter((c) => c.accountIds.includes(id)).map((c) => c.id),
  };
});

export async function getAccountGraph(id: string, nodeLimit = 40): Promise<GraphPayload> {
  const rows = await runQuery<GraphPayload>(Q.ACCOUNT_SUBGRAPH, { id, nodeLimit });
  const payload = rows[0];
  if (!payload) return { nodes: [], edges: [] };

  // Drop edges pointing at nodes the limit excluded, so the renderer never sees a
  // dangling reference.
  const known = new Set((payload.nodes ?? []).map((n) => n.id));
  return {
    nodes: payload.nodes ?? [],
    edges: (payload.edges ?? []).filter((e) => known.has(e.source) && known.has(e.target)),
  };
}

/* ========================================================================= *
 * Customers, cases, banks
 * ========================================================================= */

export type CustomerView = {
  detail: CustomerDetail;
  accounts: Array<{
    id: string; reference: string; status: string; role: AccountRole;
    ageDays: number; bankName: string | null; holdingRole: string;
  }>;
  identityLinks: IdentityLink[];
};

export const getCustomer = cache(async (id: string): Promise<CustomerView | null> => {
  const [detailRows, accounts, links] = await Promise.all([
    runQuery<CustomerDetail>(Q.CUSTOMER_DETAIL, { id }),
    runQuery<CustomerView["accounts"][number]>(Q.CUSTOMER_ACCOUNTS, { id }),
    runQuery<IdentityLink>(Q.CUSTOMER_IDENTITY_LINKS, { id }),
  ]);

  const detail = detailRows[0];
  if (!detail) return null;
  return { detail, accounts, identityLinks: links };
});

/* ========================================================================= *
 * Facets
 *
 * Filter options are read from the graph rather than written out in the page.
 * A hard-coded list drifts: it can offer a filter that matches nothing, or miss
 * a value the data has gained. Reading it back means the controls always describe
 * what is actually in the database.
 * ========================================================================= */

export type Facet = { value: string; count: number };

const facets = (rows: Array<Record<string, unknown>>, key: string): Facet[] =>
  rows
    .map((row) => ({ value: String(row[key] ?? ""), count: Number(row.count ?? 0) }))
    .filter((f) => f.value !== "" && f.value !== "null");

/** Account roles present in the graph, commonest first. */
export const getAccountRoleFacets = cache(async (): Promise<Facet[]> =>
  facets(await runQuery(Q.ACCOUNT_ROLE_BREAKDOWN), "role"),
);

/** Case severities present in the graph, ordered by the domain's own ranking. */
export const getCaseSeverityFacets = cache(async (): Promise<Facet[]> => {
  const rows = facets(await runQuery(Q.CASE_SEVERITY_BREAKDOWN), "severity");
  return rows.sort((a, b) => severityRank(a.value) - severityRank(b.value));
});

export async function listCases(filters: { severity?: Severity; status?: string } = {}): Promise<CaseRow[]> {
  const rows = await runQuery<CaseRow>(Q.CASE_LIST);
  let result = rows;
  if (filters.severity) result = result.filter((r) => r.severity === filters.severity);
  if (filters.status) result = result.filter((r) => r.status === filters.status);
  return result.sort((a, b) => severityRank(a.severity) - severityRank(b.severity));
}

/* ========================================================================= *
 * Search
 * ========================================================================= */

export async function search(term: string, limit = 8): Promise<SearchResult[]> {
  const cleaned = (term ?? "").trim().toLowerCase();
  if (cleaned.length < 2) return [];

  const rows = await runQuery<SearchResult>(Q.SEARCH_ALL, { term: cleaned, limit });

  const kindOrder: Record<string, number> = { account: 0, case: 1, customer: 2 };
  return [...rows].sort((a, b) => {
    const labelA = a.label.toLowerCase();
    const labelB = b.label.toLowerCase();
    const precision = (label: string) => (label === cleaned ? 0 : label.startsWith(cleaned) ? 1 : 2);
    return (
      precision(labelA) - precision(labelB) ||
      (kindOrder[a.kind] ?? 3) - (kindOrder[b.kind] ?? 3) ||
      labelA.localeCompare(labelB)
    );
  });
}
