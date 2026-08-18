/**
 * Load the Ringtrace dataset into CognoDB.
 *
 * Usage
 * -----
 *   npm run seed              apply schema, wipe, load, verify
 *   npm run seed:dry          generate and report, write nothing
 *   npm run seed:verify       re-run integrity checks only
 *   npx tsx --conditions=react-server scripts/seed.ts --keep   load without wiping
 *
 * The script is idempotent: every write is a MERGE keyed on the same unique
 * property the schema constrains (transfers on their transaction reference), so
 * running it twice converges on the same graph rather than duplicating it.
 */

// Must come first — populates process.env before the config module reads it.
import "./load-env";

import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { ConfigurationError, getSettings, maxDepth } from "@/lib/config";
import { checkHealth, closeDriver, DatabaseError, runQuery, runBatched, runWrite } from "@/lib/db";
import * as Q from "@/lib/queries";
import {
  buildDataset,
  datasetCounts,
  nodeTotal,
  plantedSummary,
  relationshipTotal,
  type Dataset,
} from "./dataset";

const SCHEMA_FILE = path.resolve(process.cwd(), "cypher", "schema.cypher");

/**
 * Rows per transaction. The c0 tier has 256 MB of RAM; batches this size keep
 * each transaction's memory footprint small while still amortising round-trips.
 */
const BATCH_SIZE = 250;

/* ------------------------------------------------------------------------- *
 * Console output
 * ------------------------------------------------------------------------- */

const colour = process.stdout.isTTY;
const ESC = "\u001b";
const paint = (text: string, code: string) =>
  colour ? `${ESC}[${code}m${text}${ESC}[0m` : text;

const out = {
  step: (text: string) => console.log(`  ${paint("→", "36")} ${text}`),
  ok: (text: string) => console.log(`  ${paint("✓", "32")} ${text}`),
  warn: (text: string) => console.log(`  ${paint("!", "33")} ${text}`),
  fail: (text: string) => console.log(`  ${paint("✗", "31")} ${text}`),
  heading: (text: string) => console.log(`\n${paint(text, "1")}`),
};

const thousands = (value: number) => value.toLocaleString("en-IN");

/* ------------------------------------------------------------------------- *
 * Helpers
 * ------------------------------------------------------------------------- */

function chunk<T>(rows: readonly T[], size = BATCH_SIZE): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < rows.length; index += size) {
    batches.push(rows.slice(index, index + size));
  }
  return batches;
}

/** Write one collection in batches, reporting progress as it goes. */
async function load(label: string, cypher: string, rows: readonly unknown[]): Promise<void> {
  if (rows.length === 0) {
    out.warn(`${label}: nothing to load`);
    return;
  }
  const started = Date.now();
  // `rows` is the single query parameter — the Cypher text never changes.
  await runBatched(cypher, chunk(rows).map((batch) => ({ rows: batch })));
  out.ok(`${label}: ${thousands(rows.length)} rows in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

/** Apply constraints and indexes from cypher/schema.cypher. */
async function applySchema(): Promise<number> {
  const raw = await readFile(SCHEMA_FILE, "utf8");

  // Strip `//` comments *before* splitting on ";". Doing it the other way round
  // lets a semicolon inside prose split a comment in half and leave a fragment
  // that is not valid Cypher. The schema file contains only DDL, so there are no
  // string literals for this to damage.
  const statements = raw
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);

  for (const statement of statements) {
    await runWrite(statement);
  }
  return statements.length;
}

/**
 * Delete every node and relationship, in batches.
 *
 * CognoDB does not support `CALL { … } IN TRANSACTIONS`, so an unbounded
 * `MATCH (n) DETACH DELETE n` would build one transaction large enough to exhaust
 * the free tier. This loops over bounded deletes instead.
 */
async function wipe(): Promise<number> {
  let total = 0;
  for (;;) {
    const result = await runWrite<{ deleted: number }>(Q.WIPE_GRAPH, { batchSize: 5000 });
    const deleted = result[0]?.deleted ?? 0;
    if (deleted === 0) break;
    total += deleted;
  }
  return total;
}

/* ------------------------------------------------------------------------- *
 * Integrity checks
 * ------------------------------------------------------------------------- */

/**
 * Assert the loaded graph is queryable and shaped as expected.
 *
 * A seed script that reports success without checking is worth very little. The
 * most important check here is the last one: the planted rings must actually be
 * *findable* by the detection query. If cycle detection silently returns nothing
 * — which is exactly what CognoDB does for variable-length cycle patterns — every
 * other count can look perfect while the product is broken.
 */
async function verify(dataset?: Dataset): Promise<boolean> {
  out.heading("Verifying loaded graph");
  let ok = true;

  const [nodeRows, relRows] = await Promise.all([
    runQuery<{ nodes: number }>(Q.COUNT_ALL_NODES),
    runQuery<{ relationships: number }>(Q.COUNT_ALL_RELATIONSHIPS),
  ]);
  const nodes = nodeRows[0]?.nodes ?? 0;
  out.ok(`${thousands(nodes)} nodes, ${thousands(relRows[0]?.relationships ?? 0)} relationships`);

  if (dataset && nodes !== nodeTotal(dataset)) {
    out.warn(`expected ${thousands(nodeTotal(dataset))} nodes, found ${thousands(nodes)}`);
  }

  const summary = (
    await runQuery<{
      accounts: number; customers: number; cases: number;
      banks: number; transfers: number; totalValue: number;
    }>(Q.PORTFOLIO_SUMMARY)
  )[0];

  if (!summary) {
    out.fail("portfolio summary returned no rows");
    return false;
  }
  out.ok(
    `${summary.accounts} accounts · ${summary.customers} customers · ` +
      `${summary.transfers} transfers · ${summary.cases} cases · ` +
      `₹${Math.round(summary.totalValue).toLocaleString("en-IN")} moved`,
  );

  // --- Referential integrity ---
  // NOTE: written as `(a)<-[:HOLDS]-()`, with the bound variable FIRST. CognoDB
  // mis-evaluates a negated pattern predicate whose bound variable sits at the
  // end — `WHERE NOT ()-[:HOLDS]->(a)` reports every account as an orphan even
  // when all the edges are present.
  const orphanBank = (await runQuery<{ count: number }>(Q.ACCOUNTS_WITHOUT_BANK))[0]?.count ?? 0;
  if (orphanBank > 0) {
    out.fail(`${orphanBank} accounts are not linked to a bank`);
    ok = false;
  } else {
    out.ok("every account is linked to a bank");
  }

  const orphanHolder =
    (await runQuery<{ count: number }>(Q.PERSONAL_ACCOUNTS_WITHOUT_HOLDER))[0]?.count ?? 0;
  if (orphanHolder > 0) {
    out.fail(`${orphanHolder} personal accounts have no holder`);
    ok = false;
  } else {
    out.ok("every personal account has a holder");
  }

  const values = (
    await runQuery<{ minAmount: number; maxAmount: number; total: number }>(Q.TRANSFER_VALUE_CHECK)
  )[0];
  if (!values || values.minAmount <= 0) {
    out.fail("found transfers with a non-positive amount");
    ok = false;
  } else {
    out.ok(
      `transfer amounts range ₹${values.minAmount.toFixed(2)} – ` +
        `₹${Math.round(values.maxAmount).toLocaleString("en-IN")}`,
    );
  }

  // --- The check that actually matters: can we still find the rings? ---
  const ringQueries = [Q.RING_OF_3, Q.RING_OF_4, Q.RING_OF_5, Q.RING_OF_6];
  const detected: string[][] = [];
  for (const cypher of ringQueries) {
    const rows = await runQuery<{ size: number; accounts: string[] }>(cypher, { limit: 200 });
    for (const row of rows) detected.push(row.accounts);
  }
  out.ok(`cycle detection returned ${detected.length} rings (sizes 3–6)`);

  if (detected.length === 0) {
    out.fail(
      "no cycles detected at all — CognoDB silently returns nothing for " +
        "variable-length cycle patterns, so check the fixed-length ring queries",
    );
    return false;
  }

  if (dataset) {
    const planted = dataset.plantedRings.filter((r) => r.kind === "circular");
    const detectedSets = detected.map((ids) => new Set(ids));
    let found = 0;
    for (const ring of planted) {
      const hit = detectedSets.some((set) => ring.accounts.every((id) => set.has(id)));
      if (hit) found += 1;
      else out.warn(`planted circular ring not detected: ${ring.accounts.join(" → ")}`);
    }
    if (found === planted.length) {
      out.ok(`all ${planted.length} planted circular rings were detected`);
    } else {
      out.fail(`only ${found} of ${planted.length} planted circular rings were detected`);
      ok = false;
    }
    const accidental = detected.length - found;
    out.ok(
      `${accidental} additional cycles found in ordinary traffic — ` +
        "expected, and the reason rings are scored rather than just listed",
    );
  }

  // Shared-identity rings must be findable too.
  const shared = await runQuery<{ customers: number }>(Q.SHARED_DEVICE_RINGS, {
    minCustomers: 3,
    limit: 50,
  });
  out.ok(`${shared.length} shared-device clusters with 3+ customers`);
  if (dataset && shared.length === 0) {
    out.fail("no shared-device clusters found, but some were planted");
    ok = false;
  }

  // Layering corridors.
  const layering = await runQuery<{ hops: number }>(Q.LAYERING_CHAINS, {
    maxDepth: maxDepth(),
    minOpeningAmount: 20000,
    maxWindowHours: 72,
    minRetention: 0.9,
    limit: 50,
  });
  out.ok(`${layering.length} layering corridors matched`);

  return ok;
}

/* ------------------------------------------------------------------------- *
 * Entry point
 * ------------------------------------------------------------------------- */

async function main(): Promise<number> {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const verifyOnly = args.has("--verify");
  const keep = args.has("--keep");

  out.heading("Ringtrace — CognoDB seed");

  let instanceLabel: string;
  try {
    instanceLabel = getSettings().instanceLabel;
  } catch (error) {
    if (error instanceof ConfigurationError) {
      out.fail(error.message);
      return 2;
    }
    throw error;
  }
  out.ok(`configuration loaded — target instance ${instanceLabel}`);

  out.step("generating dataset…");
  const dataset = buildDataset();
  for (const [name, count] of Object.entries(datasetCounts(dataset))) {
    out.ok(`${name}: ${thousands(count)}`);
  }
  out.step("planted patterns (ground truth for the verifier):");
  for (const [kind, count] of Object.entries(plantedSummary(dataset))) {
    out.ok(`  ${kind}: ${count}`);
  }

  if (dryRun) {
    out.heading("Dry run — nothing written");
    out.ok(
      `would write ${thousands(nodeTotal(dataset))} nodes and ` +
        `${thousands(relationshipTotal(dataset))} relationships`,
    );
    return 0;
  }

  out.step("checking connectivity…");
  const health = await checkHealth();
  if (!health.reachable) {
    out.fail(`CognoDB unreachable: ${health.detail}`);
    out.warn(
      "Confirm the instance is running at https://console.cognodb.com and that " +
        "COGNODB_URI / COGNODB_PASSWORD are correct.",
    );
    return 3;
  }
  out.ok(`connected in ${health.latencyMs} ms`);

  try {
    if (verifyOnly) {
      return (await verify()) ? 0 : 1;
    }

    out.heading("Applying schema");
    out.ok(`${await applySchema()} constraint/index statements applied`);

    if (!keep) {
      out.heading("Clearing existing data");
      const deleted = await wipe();
      out.ok(deleted > 0 ? `${thousands(deleted)} nodes removed` : "graph was already empty");
    }

    // Order matters: nodes referenced by a MERGE must already exist, since the
    // relationship statements MATCH rather than MERGE their endpoints.
    out.heading("Loading nodes");
    await load("banks", Q.MERGE_BANKS, dataset.banks);
    await load("customers", Q.MERGE_CUSTOMERS, dataset.customers);
    await load("accounts", Q.MERGE_ACCOUNTS, dataset.accounts);
    await load("devices", Q.MERGE_DEVICES, dataset.devices);
    await load("addresses", Q.MERGE_ADDRESSES, dataset.addresses);
    await load("cases", Q.MERGE_CASES, dataset.cases);

    out.heading("Loading relationships");
    await load("account → bank", Q.MERGE_ACCOUNT_BANK, dataset.accountBank);
    await load("customer → account", Q.MERGE_HOLDS, dataset.holds);
    await load("customer → device", Q.MERGE_DEVICE_USE, dataset.deviceUse);
    await load("customer → address", Q.MERGE_RESIDENCE, dataset.residence);
    await load("case → account", Q.MERGE_CASE_LINKS, dataset.caseLinks);
    await load("account → account (transfers)", Q.MERGE_TRANSFERS, dataset.transfers);

    if (!(await verify(dataset))) {
      out.fail("verification failed — the graph loaded but does not look right");
      return 1;
    }

    out.heading("Done");
    out.ok("Start the app with:  npm run dev");
    return 0;
  } catch (error) {
    if (error instanceof DatabaseError) {
      out.fail(error.message);
      if (error.hint) out.warn(error.hint);
      return 3;
    }
    throw error;
  } finally {
    await closeDriver();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
