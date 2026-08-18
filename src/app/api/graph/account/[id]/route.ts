import { NextResponse, type NextRequest } from "next/server";

import { DatabaseError } from "@/lib/db";
import { getAccountGraph } from "@/lib/services";

/**
 * `nodejs`, not `edge`.
 *
 * The Bolt protocol runs over a raw TCP socket, which the Edge runtime cannot
 * open — it only offers `fetch`. Every route that touches the driver must declare
 * this, and it is the single most common way to break a Neo4j-backed Next.js
 * deployment.
 */
export const runtime = "nodejs";

/** Node/edge payload for one account and its immediate counterparties. */
export async function GET(
  request: NextRequest,
  // Route params are a Promise in Next 15.
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const requested = Number.parseInt(request.nextUrl.searchParams.get("limit") ?? "40", 10);
  const nodeLimit = Number.isNaN(requested) ? 40 : Math.min(80, Math.max(5, requested));

  try {
    const graph = await getAccountGraph(decodeURIComponent(id), nodeLimit);
    if (graph.nodes.length === 0) {
      return NextResponse.json({ detail: `No graph data for ${id}` }, { status: 404 });
    }
    return NextResponse.json(graph, {
      headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
    });
  } catch (error) {
    if (error instanceof DatabaseError) {
      return NextResponse.json(error.serialise(), { status: error.status });
    }
    throw error;
  }
}
