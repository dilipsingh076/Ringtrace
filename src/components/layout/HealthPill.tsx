"use client";

import { useQuery } from "@tanstack/react-query";

type HealthResponse = {
  status: "ok" | "degraded";
  database: { reachable: boolean; instance: string; latencyMs: number | null; detail: string | null };
};

/**
 * Live database health indicator.
 *
 * Polls `/api/health` rather than being server-rendered. Two reasons: rendering
 * the real state server-side would add a blocking round-trip to every page load,
 * and the answer can change while a page is open — which is exactly when an
 * operator needs to know.
 *
 * `/api/health` returns 503 when the database is down, so a failed fetch and a
 * degraded response both land in the same "unreachable" branch.
 */
export function HealthPill() {
  const { data, isPending, isError } = useQuery({
    queryKey: ["health"],
    queryFn: async (): Promise<HealthResponse> => {
      const response = await fetch("/api/health", { headers: { Accept: "application/json" } });
      // A 503 is a valid, meaningful answer here — parse it rather than throwing.
      return (await response.json()) as HealthResponse;
    },
    // Slow poll — this is a status indicator, not a monitoring system.
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  if (isPending) {
    return (
      <span className="status status--checking" role="status">
        <span className="status__dot" aria-hidden="true" />
        Checking database…
      </span>
    );
  }

  if (isError || !data?.database.reachable) {
    return (
      <span
        className="status status--down"
        role="status"
        title={data?.database.detail ?? "Could not reach the application server."}
      >
        <span className="status__dot" aria-hidden="true" />
        Database unreachable
      </span>
    );
  }

  return (
    <span
      className="status status--ok"
      role="status"
      title={`${data.database.instance} · ${data.database.latencyMs} ms`}
    >
      <span className="status__dot" aria-hidden="true" />
      Database connected
    </span>
  );
}
