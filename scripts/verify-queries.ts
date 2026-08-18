/**
 * Exercise every service function against the live CognoDB instance, and assert
 * on the values that come back.
 *
 * This is the closest thing the project has to an integration test suite. It
 * checks two separate things: that every query executes, and that the results are
 * actually *right* — a detection query that returns rows can still be returning
 * the wrong rows.
 *
 * The assertion that matters most is the last one in the ring section: the
 * deliberately planted laundering rings must score higher than the incidental
 * cycles thrown up by ordinary person-to-person traffic. If that inverts, the
 * scoring model is wrong and the product cries wolf, even though every individual
 * query "works".
 *
 *   npx tsx --conditions=react-server scripts/verify-queries.ts
 */

import "./load-env";

import { closeDriver } from "@/lib/db";
import { STRUCTURING_FLOOR, STRUCTURING_THRESHOLD } from "@/lib/domain";
import * as S from "@/lib/services";
import { buildDataset } from "./dataset";

// No Next.js request context here, so the cross-request Data Cache is unavailable.
S.disableDetectionCache();

type Case = { name: string; run: () => Promise<unknown>; expectNull?: boolean };

const size = (v: unknown): number =>
  Array.isArray(v) ? v.length : v && typeof v === "object" ? 1 : 0;

async function main(): Promise<number> {
  const problems: string[] = [];
  let failures = 0;

  /* --- Ground truth from the generator ---------------------------------- */
  const ds = buildDataset();
  const plantedCircular = ds.plantedRings.filter((r) => r.kind === "circular");
  const plantedDevice = ds.plantedRings.filter((r) => r.kind === "shared-device");
  const plantedLayering = ds.plantedRings.filter((r) => r.kind === "layering");
  const plantedStructuring = ds.plantedRings.filter((r) => r.kind === "structuring");

  /* --- 1. Does everything run? ------------------------------------------ */
  const firstRing = (await S.getRings())[0];

  const cases: Case[] = [
    { name: "getDashboard", run: () => S.getDashboard() },
    { name: "getRings", run: () => S.getRings() },
    { name: "getIdentityClusters", run: () => S.getIdentityClusters() },
    { name: "getLayeringChains", run: () => S.getLayeringChains() },
    { name: "getStructuringClusters", run: () => S.getStructuringClusters() },
    { name: "getProximityToConfirmed", run: () => S.getProximityToConfirmed() },
    { name: "listAccounts", run: () => S.listAccounts().then((r) => r.rows) },
    { name: "listAccounts(merchant)", run: () => S.listAccounts({ role: "merchant" }).then((r) => r.rows) },
    { name: "listAccounts(flagged)", run: () => S.listAccounts({ flaggedOnly: true }).then((r) => r.rows) },
    { name: "getAccount", run: () => S.getAccount("ACC-0001") },
    { name: "getAccountGraph", run: () => S.getAccountGraph("ACC-0001") },
    { name: "getCustomer", run: () => S.getCustomer("CUS-0001") },
    { name: "listCases", run: () => S.listCases() },
    { name: "search(ACC-00)", run: () => S.search("acc-00") },
    { name: "getAccount(missing)", run: () => S.getAccount("ACC-9999"), expectNull: true },
    { name: "getCustomer(missing)", run: () => S.getCustomer("CUS-9999"), expectNull: true },
    { name: "getRing(missing)", run: () => S.getRing("nope"), expectNull: true },
  ];
  if (firstRing) cases.push({ name: "getRing", run: () => S.getRing(firstRing.id) });

  for (const testCase of cases) {
    const started = performance.now();
    try {
      const result = await testCase.run();
      const isNull = result === null;
      const passed = testCase.expectNull ? isNull : !isNull;
      if (!passed) failures += 1;
      console.log(
        `${passed ? "OK  " : "FAIL"} ${testCase.name.padEnd(26)} ` +
          `${String(size(result)).padStart(4)} ${String(Math.round(performance.now() - started)).padStart(6)}ms`,
      );
    } catch (error) {
      failures += 1;
      console.log(`FAIL ${testCase.name.padEnd(26)}        ${(error as Error).message.slice(0, 90)}`);
    }
  }

  /* --- 2. Rings: detection AND ranking ---------------------------------- */
  console.log("\n=== Circular money flows ===");
  const rings = await S.getRings();
  console.log(`  detected ${rings.length} rings (sizes ${[...new Set(rings.map((r) => r.size))].sort().join(", ")})`);

  const plantedIds = new Set<string>();
  let detectedPlanted = 0;
  for (const planted of plantedCircular) {
    const hit = rings.find((r) => planted.accounts.every((id) => r.accounts.includes(id)));
    if (hit) {
      detectedPlanted += 1;
      plantedIds.add(hit.id);
    } else {
      problems.push(`planted ring not detected: ${planted.accounts.join(" → ")}`);
    }
  }
  console.log(`  planted rings detected: ${detectedPlanted}/${plantedCircular.length}`);
  if (detectedPlanted !== plantedCircular.length) {
    problems.push(`only ${detectedPlanted} of ${plantedCircular.length} planted rings found`);
  }

  const plantedRings = rings.filter((r) => plantedIds.has(r.id));
  const accidental = rings.filter((r) => !plantedIds.has(r.id));

  console.log("  top 6 by score:");
  for (const ring of rings.slice(0, 6)) {
    const tag = plantedIds.has(ring.id) ? "PLANTED  " : "incidental";
    console.log(
      `    ${String(ring.score).padStart(3)}/100 ${ring.band.padEnd(8)} ${tag} ` +
        `size ${ring.size} · ₹${Math.round(ring.openingAmount).toLocaleString("en-IN").padStart(7)} · ` +
        `${Math.round(ring.retention * 100)}% retained · ${ring.windowHours}h · ${ring.distinctBanks} banks`,
    );
  }

  // THE key assertion: planted must outrank incidental.
  if (plantedRings.length > 0 && accidental.length > 0) {
    const worstPlanted = Math.min(...plantedRings.map((r) => r.score));
    const bestAccidental = Math.max(...accidental.map((r) => r.score));
    console.log(`  lowest planted score ${worstPlanted} vs highest incidental ${bestAccidental}`);
    if (worstPlanted <= bestAccidental) {
      problems.push(
        `scoring does not separate signal from noise: worst planted ring scored ${worstPlanted}, ` +
          `best incidental scored ${bestAccidental}`,
      );
    } else {
      console.log("  ✓ every planted ring outranks every incidental cycle");
    }
  } else if (accidental.length === 0) {
    console.log("  (no incidental cycles in this dataset — nothing to separate)");
  }

  // Ring graph must be a closed loop: as many edges as members.
  if (firstRing) {
    const [view, graph] = await Promise.all([
      S.getRing(firstRing.id),
      S.getRingGraph(firstRing.id),
    ]);
    if (!view || !graph) {
      problems.push("getRing/getRingGraph returned null for a ring from getRings");
    } else {
      console.log(
        `  ring ${view.ring.id.slice(0, 24)}… graph: ${graph.nodes.length} nodes, ${graph.edges.length} edges`,
      );
      if (view.accounts.length !== view.ring.size) {
        problems.push(`ring account metadata incomplete: ${view.accounts.length} of ${view.ring.size}`);
      }
      if (graph.edges.length < view.ring.size) {
        problems.push(`ring subgraph is not closed: ${graph.edges.length} edges for ${view.ring.size} members`);
      }
      const ordered = view.accounts.map((a) => a.id).join("-");
      if (ordered !== view.ring.accounts.join("-")) {
        problems.push("ring accounts are not in traversal order");
      }
    }
  }

  /* --- 3. Shared-identity clusters -------------------------------------- */
  console.log("\n=== Shared-identity clusters ===");
  const clusters = await S.getIdentityClusters();
  const devices = clusters.filter((c) => c.via === "device");
  const addresses = clusters.filter((c) => c.via === "address");
  console.log(`  ${devices.length} device clusters, ${addresses.length} address clusters`);
  console.log("  top 4 by score:");
  for (const c of clusters.slice(0, 4)) {
    const isPlanted = plantedDevice.some((p) => p.accounts.every((id) => c.accountIds.includes(id)));
    console.log(
      `    ${String(c.score).padStart(3)}/100 ${c.via.padEnd(7)} ${isPlanted ? "PLANTED  " : "incidental"} ` +
        `${c.customers} customers · ${c.accountIds.length} accounts · ` +
        `${c.internalTransfers} internal transfers · ${c.distinctBanks} banks`,
    );
  }
  const plantedFound = plantedDevice.filter((p) =>
    clusters.some((c) => p.accounts.every((id) => c.accountIds.includes(id))),
  ).length;
  console.log(`  planted device rings detected: ${plantedFound}/${plantedDevice.length}`);
  if (plantedFound !== plantedDevice.length) {
    problems.push(`only ${plantedFound} of ${plantedDevice.length} planted device rings found`);
  }

  /* --- 4. Layering: dedup must actually reduce -------------------------- */
  console.log("\n=== Layering corridors ===");
  const chains = await S.getLayeringChains();
  console.log(`  ${chains.length} corridors after dedup (planted: ${plantedLayering.length})`);
  for (const c of chains.slice(0, 3)) {
    console.log(
      `    ${String(c.score).padStart(3)}/100 ${c.hops} hops · ₹${Math.round(c.openingAmount).toLocaleString("en-IN")} → ` +
        `₹${Math.round(c.closingAmount).toLocaleString("en-IN")} in ${c.windowHours}h`,
    );
  }
  const sources = new Set(chains.map((c) => c.sourceId));
  if (sources.size !== chains.length) {
    problems.push("layering dedup left more than one chain per source account");
  }
  if (chains.length === 0) problems.push("no layering corridors found, but some were planted");

  /* --- 5. Structuring --------------------------------------------------- */
  console.log("\n=== Structuring clusters ===");
  const structuring = await S.getStructuringClusters();
  console.log(`  ${structuring.length} collectors (planted: ${plantedStructuring.length})`);
  for (const c of structuring) {
    console.log(
      `    ${c.collectorId} · ${c.senders} senders · ₹${Math.round(c.total).toLocaleString("en-IN")} ` +
        `· avg ₹${Math.round(c.average).toLocaleString("en-IN")} · ${c.windowHours}h · account ${c.ageDays}d old`,
    );
    if (c.average >= STRUCTURING_THRESHOLD) {
      problems.push(`${c.collectorId} average is above the threshold — filter is wrong`);
    }
    if (c.average < STRUCTURING_FLOOR) {
      problems.push(`${c.collectorId} average is below the floor — filter is wrong`);
    }
  }
  if (structuring.length < plantedStructuring.length) {
    problems.push(`only ${structuring.length} of ${plantedStructuring.length} planted structuring clusters found`);
  }

  /* --- 6. Proximity ----------------------------------------------------- */
  console.log("\n=== Proximity to confirmed mules ===");
  const proximity = await S.getProximityToConfirmed();
  console.log(`  ${proximity.length} accounts within reach`);
  for (const p of proximity.slice(0, 3)) {
    console.log(`    ${p.accountId} · ${p.hops} hop(s) · ${p.chain.join(" → ")}`);
  }
  for (const p of proximity) {
    if (p.chain.length !== p.hops + 1) {
      problems.push(`proximity chain length ${p.chain.length} inconsistent with ${p.hops} hops`);
      break;
    }
  }

  /* --- 7. Dashboard coherence ------------------------------------------ */
  console.log("\n=== Dashboard ===");
  const dash = await S.getDashboard();
  console.log(
    `  ${dash.summary.accounts} accounts · ${dash.summary.transfers} transfers · ` +
      `₹${Math.round(dash.summary.totalValue).toLocaleString("en-IN")} moved · ` +
      `${dash.flaggedAccountCount} accounts in at least one finding`,
  );
  if (dash.flaggedAccountCount === 0) problems.push("dashboard reports no flagged accounts");
  if (dash.summary.transfers === 0) problems.push("dashboard reports no transfers");

  /* --- Result ----------------------------------------------------------- */
  if (problems.length > 0) {
    console.log("\nProblems:");
    for (const p of problems) console.log(`  ✗ ${p}`);
  }
  const total = failures + problems.length;
  console.log(total === 0 ? "\nALL PASS" : `\n${total} PROBLEM(S)`);
  return total === 0 ? 0 : 1;
}

main()
  .then(async (code) => {
    await closeDriver();
    process.exit(code);
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await closeDriver();
    process.exit(1);
  });
