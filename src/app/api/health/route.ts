import { NextResponse } from "next/server";

import { getSettings } from "@/lib/config";
import { checkHealth } from "@/lib/db";

/**
 * `nodejs`, not `edge`.
 *
 * The Bolt protocol runs over a raw TCP socket, which the Edge runtime cannot
 * open — it only offers `fetch`. Every route that touches the driver must
 * declare this, and it is the single most common way to break a Neo4j-backed
 * Next.js deployment.
 */
export const runtime = "nodejs";

/** Never cached: the whole point is to report the state right now. */
export const dynamic = "force-dynamic";

/**
 * Liveness probe.
 *
 * Returns 503 rather than 200 when the database is unreachable, so a platform
 * health check fails honestly instead of reporting a half-working app.
 */
export async function GET() {
  const settings = getSettings();
  const report = await checkHealth();

  return NextResponse.json(
    {
      status: report.reachable ? "ok" : "degraded",
      database: {
        reachable: report.reachable,
        instance: report.instance,
        latencyMs: report.latencyMs,
        detail: report.detail,
      },
      traversalDepth: settings.maxTraversalDepth,
    },
    {
      status: report.reachable ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
