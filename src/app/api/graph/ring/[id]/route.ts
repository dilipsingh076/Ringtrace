import { NextResponse, type NextRequest } from "next/server";

import { DatabaseError } from "@/lib/db";
import { getRingGraph } from "@/lib/services";

// Bolt needs a TCP socket — see the note in api/graph/account/[id]/route.ts.
export const runtime = "nodejs";

/**
 * Node/edge payload for one detected ring.
 *
 * The ring id is the canonical member list joined by hyphens, which contains the
 * account ids verbatim — so it must be decoded before use.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  try {
    const graph = await getRingGraph(decodeURIComponent(id));
    if (!graph || graph.nodes.length === 0) {
      return NextResponse.json({ detail: `No ring named ${id}` }, { status: 404 });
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
