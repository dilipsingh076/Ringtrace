/**
 * Every Cypher statement the application runs, as module-level constants.
 *
 * Two rules hold throughout this file:
 *
 * 1. **No string interpolation, ever.** Caller data reaches the database only
 *    through `$parameter` placeholders. There is no template substitution, no
 *    concatenation, and no `.replace()` on query text anywhere in this module.
 *
 * 2. **Pattern lengths are literals, not parameters.** openCypher cannot
 *    parameterise the bounds of a variable-length pattern — `[:TRANSFERRED*1..$n]`
 *    is a syntax error. So depth ceilings are written as literals and `$maxDepth`
 *    is applied afterwards as a `length(path) <= $maxDepth` filter. Config can
 *    tighten a walk below the literal ceiling; it can never widen it.
 *
 * ===========================================================================
 * THE BIG CONSTRAINT: CognoDB cannot detect cycles with variable-length patterns
 * ===========================================================================
 *
 * The obvious way to find money going in a circle is:
 *
 *     MATCH cycle = (a:Account)-[:TRANSFERRED*3..6]->(a)
 *
 * On CognoDB this returns **zero rows with no error** — a silent wrong answer,
 * which is worse than a failure. I verified the cause against a hand-built
 * fixture: CognoDB's variable-length expansion will not revisit a node it has
 * already visited on the current path. Given a real ring `6 → 7 → 8 → 6`, a
 * `*1..4` walk from node 6 returns 7 and 8 and then stops. It never closes the
 * loop, so no form of the query above works — not with the same variable at both
 * ends, not with `WHERE a = b`, not with `WHERE elementId(a) = elementId(b)`.
 *
 * **Explicit fixed-length closed patterns do work.** So each ring size gets its
 * own statement below, written out longhand. That is why there are four nearly
 * identical constants rather than one parameterised query: the length has to be
 * structural.
 *
 * Two details make this usable:
 *
 *   * **Canonical rotation.** A 4-ring matches four times, once per starting
 *     account. The `WHERE a.id < b.id AND a.id < c.id …` guard keeps only the
 *     rotation that starts at the lowest account id, so each ring is reported
 *     once.
 *   * **Evidence, not just membership.** Each statement returns the amount and
 *     timestamp of every hop, so the service layer can score how laundering-like
 *     a ring looks rather than treating every cycle as suspicious. Ordinary
 *     person-to-person traffic does throw up the occasional accidental cycle;
 *     scoring is what separates those from the deliberate ones.
 *
 * Measured on the c0 tier over 436 accounts and 3,349 transfers: 240–940 ms
 * per ring size.
 */

/* ========================================================================= *
 * Dashboard
 * ========================================================================= */

/**
 * Counting relationships in a single untyped-endpoint MATCH keeps this to one
 * aggregation stage. Chaining `count()` across several WITH stages and then doing
 * arithmetic on the results returns null on CognoDB.
 */
export const PORTFOLIO_SUMMARY = `
MATCH (a:Account)
WITH count(a) AS accounts
MATCH (c:Customer)
WITH accounts, count(c) AS customers
MATCH (k:Case)
WITH accounts, customers, count(k) AS cases
MATCH (b:Bank)
WITH accounts, customers, cases, count(b) AS banks
MATCH ()-[t:TRANSFERRED]->()
RETURN accounts, customers, cases, banks,
       count(t) AS transfers,
       sum(t.amount) AS totalValue
`;

export const CASE_SEVERITY_BREAKDOWN = `
MATCH (k:Case)
RETURN k.severity AS severity, count(*) AS count
ORDER BY count DESC
`;

export const CASE_STATUS_BREAKDOWN = `
MATCH (k:Case)
RETURN k.status AS status, count(*) AS count
ORDER BY count DESC
`;

/**
 * Which account roles actually exist, and how many of each.
 *
 * The role filter on the accounts page is built from this rather than from a
 * hard-coded list. Two reasons: an option that would return nothing is never
 * offered, and if the dataset ever gains or loses a role the UI follows without
 * anyone remembering to edit it.
 */
export const ACCOUNT_ROLE_BREAKDOWN = `
MATCH (acct:Account)
RETURN acct.role AS role, count(*) AS count
ORDER BY count DESC
`;

/* ========================================================================= *
 * Signature query 1 — Circular money flows
 *
 * "Did money leave an account, pass through intermediaries, and come back?"
 *
 * This is the query the product is built around and the one no relational engine
 * can answer. A recursive CTE can walk a self-referencing transfer table, but
 * detecting that a walk *returns to its origin* means carrying the visited set
 * through every recursion level and comparing against it — and even then the
 * path itself is lost, so you cannot show the analyst the ring.
 *
 * Four statements, one per ring size, because the length must be structural on
 * CognoDB (see the module note above).
 * ========================================================================= */

export const RING_OF_3 = `
MATCH (a:Account)-[r1:TRANSFERRED]->(b:Account)-[r2:TRANSFERRED]->(c:Account)-[r3:TRANSFERRED]->(a)
WHERE a.id < b.id AND a.id < c.id
RETURN 3 AS size,
       [a.id, b.id, c.id] AS accounts,
       [r1.amount, r2.amount, r3.amount] AS amounts,
       [r1.tsHours, r2.tsHours, r3.tsHours] AS times,
       [a.ageDays, b.ageDays, c.ageDays] AS ages,
       [a.bank, b.bank, c.bank] AS banks
LIMIT $limit
`;

export const RING_OF_4 = `
MATCH (a:Account)-[r1:TRANSFERRED]->(b:Account)-[r2:TRANSFERRED]->(c:Account)
     -[r3:TRANSFERRED]->(d:Account)-[r4:TRANSFERRED]->(a)
WHERE a.id < b.id AND a.id < c.id AND a.id < d.id
RETURN 4 AS size,
       [a.id, b.id, c.id, d.id] AS accounts,
       [r1.amount, r2.amount, r3.amount, r4.amount] AS amounts,
       [r1.tsHours, r2.tsHours, r3.tsHours, r4.tsHours] AS times,
       [a.ageDays, b.ageDays, c.ageDays, d.ageDays] AS ages,
       [a.bank, b.bank, c.bank, d.bank] AS banks
LIMIT $limit
`;

export const RING_OF_5 = `
MATCH (a:Account)-[r1:TRANSFERRED]->(b:Account)-[r2:TRANSFERRED]->(c:Account)
     -[r3:TRANSFERRED]->(d:Account)-[r4:TRANSFERRED]->(e:Account)-[r5:TRANSFERRED]->(a)
WHERE a.id < b.id AND a.id < c.id AND a.id < d.id AND a.id < e.id
RETURN 5 AS size,
       [a.id, b.id, c.id, d.id, e.id] AS accounts,
       [r1.amount, r2.amount, r3.amount, r4.amount, r5.amount] AS amounts,
       [r1.tsHours, r2.tsHours, r3.tsHours, r4.tsHours, r5.tsHours] AS times,
       [a.ageDays, b.ageDays, c.ageDays, d.ageDays, e.ageDays] AS ages,
       [a.bank, b.bank, c.bank, d.bank, e.bank] AS banks
LIMIT $limit
`;

export const RING_OF_6 = `
MATCH (a:Account)-[r1:TRANSFERRED]->(b:Account)-[r2:TRANSFERRED]->(c:Account)
     -[r3:TRANSFERRED]->(d:Account)-[r4:TRANSFERRED]->(e:Account)
     -[r5:TRANSFERRED]->(f:Account)-[r6:TRANSFERRED]->(a)
WHERE a.id < b.id AND a.id < c.id AND a.id < d.id AND a.id < e.id AND a.id < f.id
RETURN 6 AS size,
       [a.id, b.id, c.id, d.id, e.id, f.id] AS accounts,
       [r1.amount, r2.amount, r3.amount, r4.amount, r5.amount, r6.amount] AS amounts,
       [r1.tsHours, r2.tsHours, r3.tsHours, r4.tsHours, r5.tsHours, r6.tsHours] AS times,
       [a.ageDays, b.ageDays, c.ageDays, d.ageDays, e.ageDays, f.ageDays] AS ages,
       [a.bank, b.bank, c.bank, d.bank, e.bank, f.bank] AS banks
LIMIT $limit
`;

/** Display metadata for the accounts in a detected ring. */
export const ACCOUNTS_BY_IDS = `
UNWIND $ids AS id
MATCH (acct:Account {id: id})
OPTIONAL MATCH (cust:Customer)-[:HOLDS]->(acct)
OPTIONAL MATCH (bank:Bank {code: acct.bank})
RETURN acct.id AS id,
       acct.reference AS reference,
       acct.role AS role,
       acct.status AS status,
       acct.ageDays AS ageDays,
       acct.opened AS opened,
       bank.name AS bankName,
       acct.bank AS bankCode,
       collect(DISTINCT {id: cust.id, name: cust.name, riskRating: cust.riskRating}) AS holders
`;

/* ========================================================================= *
 * Signature query 2 — Shared-identity rings
 *
 * "These accounts never send each other a penny. Are they still connected?"
 *
 * The answer comes from joining two *different* relationship types: HOLDS to get
 * from an account to its customer, then USED_DEVICE to find customers sharing a
 * physical device. Accounts that look completely unrelated in the transaction
 * ledger turn out to be operated from one phone.
 *
 * A relational schema can express this join, but only because the hop count here
 * happens to be fixed. It cannot express it *and* the variable-depth transfer
 * questions in the same idiom — which is the point: one model answers both.
 * ========================================================================= */

export const SHARED_DEVICE_RINGS = `
MATCH (device:Device)<-[u:USED_DEVICE]-(cust:Customer)-[:HOLDS]->(acct:Account)
WITH device, collect(DISTINCT acct.id) AS accountIds, collect(DISTINCT cust.id) AS customerIds,
     count(DISTINCT cust) AS customers, sum(u.sessions) AS sessions
WHERE customers >= $minCustomers
RETURN device.id AS deviceId,
       device.kind AS deviceKind,
       device.fingerprint AS fingerprint,
       customers,
       size(accountIds) AS accountCount,
       accountIds,
       customerIds,
       sessions
ORDER BY customers DESC, accountCount DESC
LIMIT $limit
`;

export const SHARED_ADDRESS_RINGS = `
MATCH (addr:Address)<-[:LIVES_AT]-(cust:Customer)-[:HOLDS]->(acct:Account)
WITH addr, collect(DISTINCT acct.id) AS accountIds, count(DISTINCT cust) AS customers
WHERE customers >= $minCustomers
RETURN addr.id AS addressId,
       addr.line AS line,
       addr.city AS city,
       addr.postcode AS postcode,
       customers,
       size(accountIds) AS accountCount,
       accountIds
ORDER BY customers DESC
LIMIT $limit
`;

/**
 * Do any two accounts in a shared-identity cluster transact directly?
 *
 * Used to qualify the finding. A cluster whose members *never* pay each other is
 * far more suspicious than a family sharing a tablet, because the shared device
 * is then the only thing linking them at all.
 */
export const DIRECT_LINKS_WITHIN_SET = `
MATCH (a:Account)-[t:TRANSFERRED]->(b:Account)
WHERE a.id IN $ids AND b.id IN $ids
RETURN a.id AS fromId, b.id AS toId, t.amount AS amount, t.ts AS ts
`;

/* ========================================================================= *
 * Signature query 3 — Layering corridors
 *
 * "A lump sum arrives, then hops through five accounts in a single afternoon,
 *  each keeping a sliver."
 *
 * Not a cycle — a one-way corridor — so variable-length traversal works here.
 * What makes it hard for SQL is that the predicate applies *to every step along
 * a path of unknown length*: each hop must be smaller than the last but not much
 * smaller, and the whole chain must complete inside a time window.
 *
 * Note the shape of the per-hop test. The natural way to write it —
 * `all(r IN relationships(p) WHERE …)` — fails on CognoDB, which binds a
 * variable-length relationship variable as a Path rather than a list. Comparing
 * a filtered list-comprehension's size against the path length is the working
 * equivalent.
 * ========================================================================= */

export const LAYERING_CHAINS = `
MATCH path = (source:Account)-[:TRANSFERRED*3..5]->(sink:Account)
WHERE length(path) <= $maxDepth
WITH path, source, sink,
     [r IN relationships(path) | r.amount] AS amounts,
     [r IN relationships(path) | r.tsHours] AS times
WHERE amounts[0] >= $minOpeningAmount
  AND times[size(times) - 1] - times[0] <= $maxWindowHours
  AND size([i IN range(0, size(amounts) - 2)
            WHERE amounts[i + 1] < amounts[i]
              AND amounts[i + 1] >= amounts[i] * $minRetention]) = size(amounts) - 1
RETURN source.id AS sourceId,
       sink.id AS sinkId,
       length(path) AS hops,
       [n IN nodes(path) | n.id] AS accounts,
       amounts,
       times,
       amounts[0] AS openingAmount,
       amounts[size(amounts) - 1] AS closingAmount,
       times[size(times) - 1] - times[0] AS windowHours
ORDER BY openingAmount DESC
LIMIT $limit
`;

/* ========================================================================= *
 * Signature query 4 — Structuring (smurfing)
 *
 * "Twenty accounts each deposit just under the reporting threshold into one
 *  collector, over a single weekend."
 *
 * Pure aggregation, no traversal — and included deliberately. Not every question
 * in this domain is a graph question, and pretending otherwise would be
 * dishonest. This one a relational database would handle perfectly well; it earns
 * its place because it *combines* with the graph findings on the same page.
 * ========================================================================= */

export const STRUCTURING_CLUSTERS = `
MATCH (sender:Account)-[t:TRANSFERRED]->(collector:Account)
WHERE t.amount >= $floor AND t.amount < $threshold
WITH collector,
     count(DISTINCT sender) AS senders,
     count(t) AS deposits,
     sum(t.amount) AS total,
     avg(t.amount) AS average,
     min(t.tsHours) AS firstSeen,
     max(t.tsHours) AS lastSeen,
     collect(DISTINCT sender.id) AS senderIds
WHERE senders >= $minSenders
RETURN collector.id AS collectorId,
       collector.bank AS bankCode,
       collector.ageDays AS ageDays,
       senders,
       deposits,
       total,
       average,
       lastSeen - firstSeen AS windowHours,
       senderIds
ORDER BY total DESC
LIMIT $limit
`;

/* ========================================================================= *
 * Signature query 5 — Proximity to confirmed fraud
 *
 * "This account is clean on its own. How many hops from a confirmed mule is it?"
 *
 * Classic variable-length reachability, and the everyday question an analyst
 * actually asks before approving a payment. `shortestPath` gives the closest
 * route, and the route itself is the evidence.
 * ========================================================================= */

export const PROXIMITY_TO_CONFIRMED = `
MATCH (k:Case)-[:IMPLICATES]->(seed:Account)
WHERE k.kind = $confirmedKind AND k.status = $confirmedStatus
WITH collect(DISTINCT seed) AS seeds
UNWIND seeds AS seed
MATCH path = shortestPath((seed)-[:TRANSFERRED*1..4]->(target:Account))
WHERE length(path) <= $maxDepth AND NOT target IN seeds
WITH target, min(length(path)) AS hops, collect(path)[0] AS samplePath
RETURN target.id AS accountId,
       target.bank AS bankCode,
       target.role AS role,
       target.ageDays AS ageDays,
       hops,
       [n IN nodes(samplePath) | n.id] AS chain
ORDER BY hops ASC, target.id ASC
LIMIT $limit
`;

/* ========================================================================= *
 * Accounts
 * ========================================================================= */

export const ACCOUNT_LIST = `
MATCH (acct:Account)
OPTIONAL MATCH (cust:Customer)-[:HOLDS]->(acct)
OPTIONAL MATCH (bank:Bank {code: acct.bank})
OPTIONAL MATCH (k:Case)-[:IMPLICATES]->(acct)
RETURN acct.id AS id,
       acct.reference AS reference,
       acct.role AS role,
       acct.status AS status,
       acct.ageDays AS ageDays,
       bank.name AS bankName,
       acct.bank AS bankCode,
       head(collect(DISTINCT cust.name)) AS holderName,
       count(DISTINCT k) AS caseCount
ORDER BY acct.id ASC
`;

export const ACCOUNT_DETAIL = `
MATCH (acct:Account {id: $id})
OPTIONAL MATCH (bank:Bank {code: acct.bank})
RETURN acct.id AS id,
       acct.reference AS reference,
       acct.role AS role,
       acct.displayName AS displayName,
       acct.status AS status,
       acct.opened AS opened,
       acct.ageDays AS ageDays,
       acct.bank AS bankCode,
       bank.name AS bankName,
       bank.country AS bankCountry
`;

export const ACCOUNT_HOLDERS = `
MATCH (cust:Customer)-[h:HOLDS]->(:Account {id: $id})
OPTIONAL MATCH (cust)-[:LIVES_AT]->(addr:Address)
RETURN cust.id AS id,
       cust.name AS name,
       cust.occupation AS occupation,
       cust.kycLevel AS kycLevel,
       cust.riskRating AS riskRating,
       cust.onboarded AS onboarded,
       h.role AS holdingRole,
       addr.line AS addressLine,
       addr.city AS addressCity
ORDER BY h.role ASC
`;

export const ACCOUNT_TRANSFERS = `
MATCH (acct:Account {id: $id})
OPTIONAL MATCH (acct)-[out:TRANSFERRED]->(receiver:Account)
WITH acct, collect({
       direction: 'out', counterparty: receiver.id, counterpartyRole: receiver.role,
       amount: out.amount, ts: out.ts, tsHours: out.tsHours,
       channel: out.channel, reference: out.reference
     }) AS outbound
OPTIONAL MATCH (sender:Account)-[inc:TRANSFERRED]->(acct)
WITH outbound, collect({
       direction: 'in', counterparty: sender.id, counterpartyRole: sender.role,
       amount: inc.amount, ts: inc.ts, tsHours: inc.tsHours,
       channel: inc.channel, reference: inc.reference
     }) AS inbound
RETURN outbound + inbound AS movements
`;

export const ACCOUNT_CASES = `
MATCH (k:Case)-[l:IMPLICATES]->(:Account {id: $id})
RETURN k.id AS id, k.kind AS kind, k.severity AS severity,
       k.status AS status, k.raised AS raised, k.summary AS summary,
       l.confidence AS confidence
ORDER BY k.raised DESC
`;

/**
 * Other accounts reachable from this one by following the money.
 *
 * The traversal is what an analyst wants: not "who did this account pay" but
 * "where does the money end up, two or three steps on".
 */
export const ACCOUNT_DOWNSTREAM = `
MATCH path = shortestPath((:Account {id: $id})-[:TRANSFERRED*1..4]->(target:Account))
WHERE length(path) <= $maxDepth
RETURN target.id AS accountId,
       target.role AS role,
       target.bank AS bankCode,
       length(path) AS hops,
       [n IN nodes(path) | n.id] AS chain
ORDER BY hops ASC, target.id ASC
LIMIT $limit
`;

/* ========================================================================= *
 * Customers, cases, banks
 * ========================================================================= */

export const CUSTOMER_DETAIL = `
MATCH (cust:Customer {id: $id})
OPTIONAL MATCH (cust)-[:LIVES_AT]->(addr:Address)
RETURN cust.id AS id, cust.name AS name, cust.occupation AS occupation,
       cust.kycLevel AS kycLevel, cust.riskRating AS riskRating,
       cust.onboarded AS onboarded,
       addr.id AS addressId, addr.line AS addressLine,
       addr.city AS addressCity, addr.postcode AS addressPostcode
`;

export const CUSTOMER_ACCOUNTS = `
MATCH (:Customer {id: $id})-[h:HOLDS]->(acct:Account)
OPTIONAL MATCH (bank:Bank {code: acct.bank})
RETURN acct.id AS id, acct.reference AS reference, acct.status AS status,
       acct.role AS role, acct.ageDays AS ageDays,
       bank.name AS bankName, h.role AS holdingRole
ORDER BY acct.id ASC
`;

/**
 * Customers connected to this one by a shared device or address.
 *
 * Two hops out and back through a shared node — the pattern that finds people
 * who are linked without ever transacting.
 */
export const CUSTOMER_IDENTITY_LINKS = `
MATCH (cust:Customer {id: $id})-[:USED_DEVICE]->(device:Device)<-[:USED_DEVICE]-(other:Customer)
WHERE other.id <> cust.id
RETURN 'device' AS via, device.id AS sharedId, device.kind AS detail,
       other.id AS customerId, other.name AS customerName, other.riskRating AS riskRating
UNION
MATCH (cust:Customer {id: $id})-[:LIVES_AT]->(addr:Address)<-[:LIVES_AT]-(other:Customer)
WHERE other.id <> cust.id
RETURN 'address' AS via, addr.id AS sharedId, addr.city AS detail,
       other.id AS customerId, other.name AS customerName, other.riskRating AS riskRating
`;

export const CASE_LIST = `
MATCH (k:Case)
OPTIONAL MATCH (k)-[:IMPLICATES]->(acct:Account)
RETURN k.id AS id, k.kind AS kind, k.severity AS severity, k.status AS status,
       k.raised AS raised, k.summary AS summary,
       collect(DISTINCT acct.id) AS accountIds
ORDER BY k.raised DESC
`;



/* ========================================================================= *
 * Graph visualisation
 *
 * Bounded node/edge payloads for the force-directed renderer. The client must
 * never receive an unbounded subgraph.
 * ========================================================================= */

/**
 * One account and its immediate counterparties, both directions.
 *
 * Note the `OPTIONAL MATCH` on the edge collection at the end. A plain `MATCH`
 * there means an account whose neighbours never transact with each other produces
 * no rows at all, and the whole query returns empty — which is how the first
 * version of this silently rendered a blank canvas. The nulls it lets through are
 * filtered out of the returned list.
 */
export const ACCOUNT_SUBGRAPH = `
MATCH (root:Account {id: $id})
OPTIONAL MATCH (root)-[:TRANSFERRED]->(sent:Account)
OPTIONAL MATCH (received:Account)-[:TRANSFERRED]->(root)
WITH root, collect(DISTINCT sent) + collect(DISTINCT received) AS raw
UNWIND (CASE WHEN size(raw) = 0 THEN [root] ELSE raw END) AS candidate
WITH root, collect(DISTINCT candidate) AS neighbours
WITH root, [n IN neighbours WHERE n.id <> root.id] AS neighbours
WITH root, neighbours[0..$nodeLimit] + [root] AS members
UNWIND members AS member
OPTIONAL MATCH (k:Case)-[:IMPLICATES]->(member)
WITH root, members, member, count(k) AS caseCount
// The holder name is what makes a node readable as a person rather than a
// serial number. Taking element 0 of the collect keeps one row per member: a
// joint account has several holders, and without the aggregation each extra
// holder would duplicate the node.
OPTIONAL MATCH (holder:Customer)-[:HOLDS]->(member)
WITH root, members, member, caseCount, collect(holder.name)[0] AS holderName
WITH members,
     collect({
       id: member.id, label: member.id, kind: 'account',
       holder: holderName,
       role: member.role, bank: member.bank, cases: caseCount,
       isRoot: member.id = root.id
     }) AS nodes
UNWIND members AS m1
OPTIONAL MATCH (m1)-[t:TRANSFERRED]->(m2:Account)
WHERE m2 IN members
WITH nodes, collect(DISTINCT
       CASE WHEN t IS NULL THEN null
            ELSE {source: m1.id, target: m2.id, amount: t.amount} END) AS raw
RETURN nodes, [e IN raw WHERE e IS NOT NULL] AS edges
`;

/**
 * Every transfer among a known set of accounts — used to draw a detected ring or
 * a shared-identity cluster, where the membership is already known.
 */
export const SUBGRAPH_FOR_IDS = `
UNWIND $ids AS id
MATCH (acct:Account {id: id})
OPTIONAL MATCH (k:Case)-[:IMPLICATES]->(acct)
WITH acct, count(k) AS caseCount
OPTIONAL MATCH (holder:Customer)-[:HOLDS]->(acct)
WITH acct, caseCount, collect(holder.name)[0] AS holderName
WITH collect(acct) AS members,
     collect({
       id: acct.id, label: acct.id, kind: 'account',
       holder: holderName,
       role: acct.role, bank: acct.bank, cases: caseCount, isRoot: false
     }) AS nodes
UNWIND members AS m1
OPTIONAL MATCH (m1)-[t:TRANSFERRED]->(m2:Account)
WHERE m2 IN members
WITH nodes, collect(DISTINCT
       CASE WHEN t IS NULL THEN null
            ELSE {source: m1.id, target: m2.id, amount: t.amount} END) AS raw
RETURN nodes, [e IN raw WHERE e IS NOT NULL] AS edges
`;

/* ========================================================================= *
 * Search
 * ========================================================================= */

export const SEARCH_ALL = `
MATCH (acct:Account)
WHERE toLower(acct.id) CONTAINS $term OR toLower(acct.reference) CONTAINS $term
RETURN 'account' AS kind, acct.id AS id, acct.id AS label, acct.bank AS detail
ORDER BY acct.id ASC
LIMIT $limit
UNION
MATCH (cust:Customer)
WHERE toLower(cust.name) CONTAINS $term OR toLower(cust.id) CONTAINS $term
RETURN 'customer' AS kind, cust.id AS id, cust.name AS label, cust.riskRating AS detail
LIMIT $limit
UNION
MATCH (k:Case)
WHERE toLower(k.id) CONTAINS $term OR toLower(k.kind) CONTAINS $term
RETURN 'case' AS kind, k.id AS id, k.kind AS label, k.severity AS detail
LIMIT $limit
`;

/* ========================================================================= *
 * Seed-time writes
 * ========================================================================= */

export const WIPE_GRAPH = `
MATCH (n)
WITH n LIMIT $batchSize
DETACH DELETE n
RETURN count(n) AS deleted
`;

export const MERGE_BANKS = `
UNWIND $rows AS row
MERGE (b:Bank {code: row.code})
SET b.name = row.name, b.country = row.country
`;

export const MERGE_CUSTOMERS = `
UNWIND $rows AS row
MERGE (c:Customer {id: row.id})
SET c.name = row.name, c.occupation = row.occupation,
    c.onboarded = row.onboarded, c.kycLevel = row.kycLevel,
    c.riskRating = row.riskRating
`;

export const MERGE_ACCOUNTS = `
UNWIND $rows AS row
MERGE (a:Account {id: row.id})
SET a.reference = row.reference, a.bank = row.bank, a.role = row.role,
    a.displayName = row.displayName, a.opened = row.opened,
    a.status = row.status, a.ageDays = row.ageDays
`;

export const MERGE_DEVICES = `
UNWIND $rows AS row
MERGE (d:Device {id: row.id})
SET d.kind = row.kind, d.fingerprint = row.fingerprint, d.firstSeen = row.firstSeen
`;

export const MERGE_ADDRESSES = `
UNWIND $rows AS row
MERGE (a:Address {id: row.id})
SET a.line = row.line, a.city = row.city,
    a.postcode = row.postcode, a.country = row.country
`;

export const MERGE_CASES = `
UNWIND $rows AS row
MERGE (k:Case {id: row.id})
SET k.kind = row.kind, k.severity = row.severity, k.raised = row.raised,
    k.status = row.status, k.summary = row.summary
`;

/**
 * Transfers MERGE on `reference`, not on the account pair.
 *
 * Two accounts can legitimately transact many times, so merging on the pair alone
 * would collapse a whole payment history into one edge. Merging on the unique
 * transaction reference keeps every movement distinct *and* keeps the seed
 * idempotent — `CREATE` would duplicate the entire ledger on a second run.
 */
export const MERGE_TRANSFERS = `
UNWIND $rows AS row
MATCH (a:Account {id: row.from})
MATCH (b:Account {id: row.to})
MERGE (a)-[t:TRANSFERRED {reference: row.reference}]->(b)
SET t.amount = row.amount, t.currency = row.currency,
    t.tsHours = row.tsHours, t.ts = row.ts,
    t.channel = row.channel
`;

export const MERGE_HOLDS = `
UNWIND $rows AS row
MATCH (c:Customer {id: row.customer})
MATCH (a:Account {id: row.account})
MERGE (c)-[h:HOLDS]->(a)
SET h.since = row.since, h.role = row.role
`;

export const MERGE_ACCOUNT_BANK = `
UNWIND $rows AS row
MATCH (a:Account {id: row.account})
MATCH (b:Bank {code: row.bank})
MERGE (a)-[:AT_BANK]->(b)
`;

export const MERGE_DEVICE_USE = `
UNWIND $rows AS row
MATCH (c:Customer {id: row.customer})
MATCH (d:Device {id: row.device})
MERGE (c)-[u:USED_DEVICE]->(d)
SET u.firstSeen = row.firstSeen, u.lastSeen = row.lastSeen, u.sessions = row.sessions
`;

export const MERGE_RESIDENCE = `
UNWIND $rows AS row
MATCH (c:Customer {id: row.customer})
MATCH (a:Address {id: row.address})
MERGE (c)-[r:LIVES_AT]->(a)
SET r.since = row.since
`;

export const MERGE_CASE_LINKS = `
UNWIND $rows AS row
MATCH (k:Case {id: row.case})
MATCH (a:Account {id: row.account})
MERGE (k)-[l:IMPLICATES]->(a)
SET l.confidence = row.confidence
`;

export const COUNT_ALL_NODES = `MATCH (n) RETURN count(n) AS nodes`;
export const COUNT_ALL_RELATIONSHIPS = `MATCH ()-[r]->() RETURN count(r) AS relationships`;

/** Integrity checks. See seed.ts for the CognoDB pattern-direction quirk. */
export const ACCOUNTS_WITHOUT_BANK = `
MATCH (a:Account) WHERE NOT (a)-[:AT_BANK]->() RETURN count(a) AS count
`;

export const PERSONAL_ACCOUNTS_WITHOUT_HOLDER = `
MATCH (a:Account) WHERE a.role = 'personal' AND NOT (a)<-[:HOLDS]-() RETURN count(a) AS count
`;

export const TRANSFER_VALUE_CHECK = `
MATCH ()-[t:TRANSFERRED]->()
RETURN min(t.amount) AS minAmount, max(t.amount) AS maxAmount, count(t) AS total
`;
