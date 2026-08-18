import { NextResponse, type NextRequest } from "next/server";

import { DatabaseError } from "@/lib/db";
import { search } from "@/lib/services";

// Bolt needs a TCP socket — see the note in api/health/route.ts.
export const runtime = "nodejs";

/** Type-ahead search used by the header search box. */
export async function GET(request: NextRequest) {
  const term = request.nextUrl.searchParams.get("q") ?? "";

  // Bound the input before it reaches a query. The service layer already
  // requires two characters; this caps the upper end so a pathological term
  // can't turn into an expensive scan.
  if (term.length > 80) {
    return NextResponse.json({ error: "Search term too long" }, { status: 400 });
  }

  try {
    const results = await search(term, 8);
    return NextResponse.json(
      { query: term, count: results.length, results },
      // Short shared cache: type-ahead traffic is repetitive, and the graph is
      // static between seeds.
      { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=60" } },
    );
  } catch (error) {
    if (error instanceof DatabaseError) {
      return NextResponse.json(error.serialise(), { status: error.status });
    }
    throw error;
  }
}
