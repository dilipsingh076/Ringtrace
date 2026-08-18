/**
 * Typed configuration, read from environment variables.
 *
 * Every connection detail lives here and nowhere else. Nothing carries a
 * default that could work as a real credential — a missing `.env.local` fails
 * loudly with an actionable message rather than silently pointing at the wrong
 * database.
 *
 * This module is server-only. None of these values are prefixed
 * `NEXT_PUBLIC_`, so Next.js will never inline them into the client bundle —
 * which is the property that keeps the database password out of the browser.
 */

import "server-only";

/** Bolt schemes the driver understands. `bolt+s` is what CognoDB Cloud issues. */
const VALID_SCHEMES = [
  "bolt://",
  "bolt+s://",
  "bolt+ssc://",
  "neo4j://",
  "neo4j+s://",
  "neo4j+ssc://",
] as const;

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

export type Settings = {
  readonly uri: string;
  readonly user: string;
  readonly password: string;
  readonly database: string;
  readonly connectionTimeoutMs: number;
  /**
   * Hard ceiling on variable-length path expansion. The free c0 instance has
   * 256 MB of RAM; an unbounded `[:TRANSFERRED*]` on a dense graph exhausts it.
   * Every traversal query takes its depth from this value.
   */
  readonly maxTraversalDepth: number;
  readonly appEnv: string;
  /** Host portion of the URI — safe to render in the UI, carries no secret. */
  readonly instanceLabel: string;
  readonly isDevelopment: boolean;
};

function required(name: string, value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new ConfigurationError(
      `${name} is not set.\n\n` +
        `Create a .env.local file in the project root (copy .env.example) and fill in ` +
        `your CognoDB connection details from https://console.cognodb.com.`,
    );
  }
  if (value.includes("<") || value.includes(">")) {
    throw new ConfigurationError(
      `${name} still contains the placeholder from .env.example. ` +
        `Paste the real value from the CognoDB console.`,
    );
  }
  return value.trim();
}

function integer(name: string, value: string | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) {
    throw new ConfigurationError(`${name} must be a number — got ${value}`);
  }
  if (parsed < min || parsed > max) {
    throw new ConfigurationError(`${name} must be between ${min} and ${max} — got ${parsed}`);
  }
  return parsed;
}

let cached: Settings | null = null;

/** Read and validate settings once per process. */
export function getSettings(): Settings {
  if (cached) return cached;

  const uri = required("COGNODB_URI", process.env.COGNODB_URI);
  if (!VALID_SCHEMES.some((scheme) => uri.startsWith(scheme))) {
    throw new ConfigurationError(
      `COGNODB_URI must start with one of ${VALID_SCHEMES.join(", ")} — got ${uri}`,
    );
  }

  const appEnv = process.env.APP_ENV ?? process.env.NODE_ENV ?? "development";

  cached = {
    uri,
    user: required("COGNODB_USER", process.env.COGNODB_USER ?? "cognodb"),
    password: required("COGNODB_PASSWORD", process.env.COGNODB_PASSWORD),
    database: process.env.COGNODB_DATABASE?.trim() || "neo4j",
    connectionTimeoutMs:
      integer("COGNODB_CONNECTION_TIMEOUT", process.env.COGNODB_CONNECTION_TIMEOUT, 15, 1, 120) * 1000,
    maxTraversalDepth: integer("MAX_TRAVERSAL_DEPTH", process.env.MAX_TRAVERSAL_DEPTH, 6, 1, 6),
    appEnv,
    instanceLabel: uri.split("://")[1]?.split(":")[0] ?? uri,
    isDevelopment: ["development", "dev", "local"].includes(appEnv.toLowerCase()),
  };

  return cached;
}

/** The configured traversal ceiling. Applied to every multi-hop query. */
export function maxDepth(): number {
  return getSettings().maxTraversalDepth;
}
