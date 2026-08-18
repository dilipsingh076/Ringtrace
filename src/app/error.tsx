"use client";

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

type HealthResponse = {
  status: "ok" | "degraded";
  database: { reachable: boolean; instance: string; detail: string | null };
};

/**
 * Root error boundary.
 *
 * Satisfies the "graceful error handling when the database is unreachable"
 * requirement. The shell stays mounted, navigation still works, and the user is
 * told what is wrong and what to do about it.
 *
 * The interesting part is *how* it knows what went wrong. Next.js redacts Server
 * Component error messages in production builds — all that survives is an opaque
 * `digest` — so sniffing `error.message` for the word "database" works in
 * development and silently fails in production, which is exactly backwards.
 *
 * Instead this boundary asks the server directly: it probes `/api/health` and
 * tailors the message to the real state. An unreachable database gets specific,
 * actionable guidance; anything else is reported honestly as a bug.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Page error:", error);
  }, [error]);

  const { data, isPending } = useQuery({
    queryKey: ["health", "error-boundary"],
    queryFn: async (): Promise<HealthResponse> => {
      const response = await fetch("/api/health", { headers: { Accept: "application/json" } });
      return (await response.json()) as HealthResponse;
    },
    retry: false,
    staleTime: 0,
  });

  const databaseDown = data ? !data.database.reachable : false;

  return (
    <div className="error-page">
      <svg
        width="46"
        height="46"
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--sev-critical)"
        strokeWidth="1.4"
        aria-hidden="true"
      >
        <ellipse cx="12" cy="5.5" rx="8" ry="3" />
        <path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13" strokeLinecap="round" />
        <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
        <path d="m9 9 6 6M15 9l-6 6" strokeLinecap="round" />
      </svg>

      <h1 className="error-page__title">
        {isPending
          ? "Something went wrong"
          : databaseDown
            ? "Can't reach the database"
            : "Something went wrong"}
      </h1>

      {isPending ? (
        <p className="error-page__detail">
          <span className="row row--tight" style={{ justifyContent: "center" }}>
            <span className="spinner" aria-hidden="true" />
            Checking whether the database is reachable…
          </span>
        </p>
      ) : databaseDown ? (
        <>
          <p className="error-page__detail">
            This page needs to query CognoDB, and the instance did not respond.
            {data?.database.detail ? ` ${data.database.detail}` : ""}
          </p>
          <div className="error-page__hint">
            <strong>What to check</strong>
            <br />
            A free CognoDB instance can be paused or still provisioning. Confirm{" "}
            <span className="mono">{data?.database.instance}</span> is running at{" "}
            <span className="mono">console.cognodb.com</span>, and that{" "}
            <span className="mono">COGNODB_URI</span> and{" "}
            <span className="mono">COGNODB_PASSWORD</span> in{" "}
            <span className="mono">.env.local</span> are correct. Then retry.
          </div>
        </>
      ) : (
        <>
          <p className="error-page__detail">
            The database is reachable, so this is a bug on our side rather than a configuration
            problem.
          </p>
          <div className="error-page__hint">
            <strong>What to check</strong>
            <br />
            The full error is in the server console.
            {error.digest && (
              <>
                {" "}
                Reference: <span className="mono">{error.digest}</span>
              </>
            )}
          </div>
        </>
      )}

      <div className="row row--tight mt-4">
        <button className="button button--primary" type="button" onClick={reset}>
          Retry
        </button>
        <a className="button" href="/api/health">
          View health JSON
        </a>
      </div>
    </div>
  );
}
