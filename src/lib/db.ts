/**
 * CognoDB access layer.
 *
 * Responsibilities, and deliberately nothing else:
 *
 *   - own the lifecycle of the single shared `Driver`;
 *   - translate driver exceptions into one application-level error type, so no
 *     page or route handler imports `neo4j-driver` just to catch something;
 *   - expose a health probe the UI can render honestly.
 *
 * Cypher text lives in `queries.ts`. Result shaping lives in `services.ts`.
 */

import "server-only";

import neo4j, {
  type Driver,
  type Record as Neo4jRecord,
  type QueryResult,
  Neo4jError,
  int,
  isInt,
} from "neo4j-driver";

import { getSettings, type Settings } from "@/lib/config";

/* ------------------------------------------------------------------------- *
 * Errors
 * ------------------------------------------------------------------------- */

type DatabaseErrorKind = "unavailable" | "auth" | "query" | "unknown";

export class DatabaseError extends Error {
  readonly kind: DatabaseErrorKind;
  readonly status: number;
  readonly title: string;
  readonly hint?: string;

  constructor(
    message: string,
    options: { kind?: DatabaseErrorKind; hint?: string; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "DatabaseError";
    this.kind = options.kind ?? "unknown";
    this.hint = options.hint;

    switch (this.kind) {
      case "unavailable":
        this.status = 503;
        this.title = "Can't reach the database";
        break;
      case "auth":
        this.status = 503;
        this.title = "Database rejected our credentials";
        break;
      case "query":
        this.status = 500;
        this.title = "Query failed";
        break;
      default:
        this.status = 500;
        this.title = "Database error";
    }
  }

  /** Plain object safe to hand to a Client Component or JSON response. */
  serialise() {
    return { kind: this.kind, title: this.title, message: this.message, hint: this.hint };
  }
}

/**
 * Turn a connection failure into something a human can act on.
 *
 * The raw driver messages are long and lead with Neo4j-specific advice that is
 * misleading in a CognoDB context, so the common cases get rewritten.
 */
function humaniseConnectionFailure(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);

  if (text.includes("SSLCertVerificationError") || text.includes("CERTIFICATE_VERIFY_FAILED")) {
    return (
      "TLS certificate verification failed. This is usually a local trust-store problem " +
      "rather than a database outage."
    );
  }
  if (
    text.includes("getaddrinfo") ||
    text.includes("ENOTFOUND") ||
    text.includes("Cannot resolve address")
  ) {
    return (
      "The database hostname could not be resolved. Check COGNODB_URI — CognoDB Cloud " +
      "instances live on *.databases.cognodb.com."
    );
  }
  if (text.includes("ETIMEDOUT") || text.toLowerCase().includes("timed out")) {
    return "Timed out connecting to CognoDB. The instance may be paused or starting up.";
  }
  if (text.includes("ECONNREFUSED") || text.includes("ECONNRESET")) {
    return (
      "The connection was refused or reset. Confirm the instance is running in the " +
      "CognoDB console and that the URI is correct."
    );
  }
  return `Could not reach CognoDB: ${text}`;
}

/** Map a driver error onto our own error type. */
function translate(error: unknown): DatabaseError {
  if (error instanceof DatabaseError) return error;

  if (error instanceof Neo4jError) {
    const code = error.code ?? "";

    if (code.includes("Security.Unauthorized") || code.includes("Security.AuthenticationRateLimit")) {
      return new DatabaseError("CognoDB rejected the supplied credentials.", {
        kind: "auth",
        hint: "Verify COGNODB_USER and COGNODB_PASSWORD in your .env.local file.",
        cause: error,
      });
    }
    if (code.includes("ServiceUnavailable") || code.includes("SessionExpired")) {
      return new DatabaseError(humaniseConnectionFailure(error), {
        kind: "unavailable",
        hint:
          "Check that the instance is running in the CognoDB console and that " +
          "COGNODB_URI is correct.",
        cause: error,
      });
    }
    if (code.includes("TransientError")) {
      return new DatabaseError(`CognoDB reported a transient failure: ${error.message}`, {
        kind: "unavailable",
        hint:
          "This usually clears on retry. The free c0 instance is burstable, so heavy " +
          "traversals can briefly exhaust it.",
        cause: error,
      });
    }
    if (code.includes("Statement.SyntaxError") || code.includes("Statement.SemanticError")) {
      return new DatabaseError(`CognoDB rejected the query: ${error.message}`, {
        kind: "query",
        cause: error,
      });
    }
    return new DatabaseError(`Unexpected database error: ${error.message}`, {
      kind: "unknown",
      cause: error,
    });
  }

  // Socket-level failure the driver did not wrap.
  return new DatabaseError(humaniseConnectionFailure(error), { kind: "unavailable", cause: error });
}

/* ------------------------------------------------------------------------- *
 * Driver lifecycle
 * ------------------------------------------------------------------------- */

/**
 * The driver is cached on `globalThis` rather than in a module-scoped `let`.
 *
 * Two reasons, both specific to Next.js:
 *   1. In development, Fast Refresh re-evaluates modules on every edit. A
 *      module-scoped driver would leak a new connection pool per save and walk
 *      straight into the free tier's 200-connection ceiling.
 *   2. In a serverless deployment, module scope is re-initialised per cold
 *      start but `globalThis` survives across warm invocations, so the pool is
 *      reused instead of rebuilt per request.
 */
declare global {
  var __ringtraceDriver: Driver | undefined;
}

function createDriver(settings: Settings): Driver {
  return neo4j.driver(
    settings.uri,
    neo4j.auth.basic(settings.user, settings.password),
    {
      connectionTimeout: settings.connectionTimeoutMs,
      // Recycle pooled connections before any idle timeout on the far side can
      // turn them into half-open sockets.
      maxConnectionLifetime: 10 * 60 * 1000,
      // Stay well inside the free tier's 200-connection ceiling.
      maxConnectionPoolSize: 20,
      connectionAcquisitionTimeout: 30 * 1000,
      // Let the driver retry transient failures itself.
      maxTransactionRetryTime: 10 * 1000,
      // The driver's own logging is noisy; errors surface through our own types.
      logging: { level: "error", logger: (_level, message) => console.error("[bolt]", message) },
      disableLosslessIntegers: true,
    },
  );
}

function getDriver(): Driver {
  const settings = getSettings();
  if (!globalThis.__ringtraceDriver) {
    globalThis.__ringtraceDriver = createDriver(settings);
  }
  return globalThis.__ringtraceDriver;
}

export async function closeDriver(): Promise<void> {
  if (globalThis.__ringtraceDriver) {
    await globalThis.__ringtraceDriver.close();
    globalThis.__ringtraceDriver = undefined;
  }
}

/* ------------------------------------------------------------------------- *
 * Health
 * ------------------------------------------------------------------------- */

export type HealthReport = {
  reachable: boolean;
  latencyMs: number | null;
  detail: string | null;
  instance: string;
};

/**
 * Probe the database without throwing.
 *
 * Used by the status pill and `/api/health`. It answers "is the database there
 * right now", so it must never propagate an exception — an unreachable database
 * is a valid answer, not a crash.
 */
export async function checkHealth(): Promise<HealthReport> {
  const settings = getSettings();
  const started = performance.now();

  try {
    const driver = getDriver();
    await driver.verifyConnectivity({ database: settings.database });
    const session = driver.session({ database: settings.database });
    try {
      await session.run("RETURN 1 AS ok");
    } finally {
      await session.close();
    }
    return {
      reachable: true,
      latencyMs: Math.round((performance.now() - started) * 10) / 10,
      detail: null,
      instance: settings.instanceLabel,
    };
  } catch (error) {
    return {
      reachable: false,
      latencyMs: null,
      detail: translate(error).message,
      instance: settings.instanceLabel,
    };
  }
}

/* ------------------------------------------------------------------------- *
 * Query execution
 * ------------------------------------------------------------------------- */

type QueryParameters = Record<string, unknown>;

/**
 * Convert driver values into plain JSON-serialisable data.
 *
 * This matters more in Next.js than it would elsewhere: anything crossing the
 * Server Component -> Client Component boundary must be serialisable, and
 * Neo4j's Integer, Node, Relationship and temporal types are not. Flattening at
 * the data-access boundary means no page has to think about it.
 */
function coerce(value: unknown): unknown {
  if (value === null || value === undefined) return null;

  // Integers. `disableLosslessIntegers` handles most cases, but a driver
  // Integer can still appear from aggregates in some paths.
  if (isInt(value)) {
    const asInt = value as ReturnType<typeof int>;
    return asInt.inSafeRange() ? asInt.toNumber() : asInt.toString();
  }

  if (Array.isArray(value)) return value.map(coerce);

  if (typeof value === "object") {
    const record = value as Record<string, unknown> & {
      labels?: string[];
      type?: string;
      properties?: Record<string, unknown>;
    };

    // Node / Relationship: unwrap `properties` and keep the label or type.
    if (record.properties && (record.labels || record.type)) {
      const flattened: Record<string, unknown> = {};
      for (const [key, inner] of Object.entries(record.properties)) {
        flattened[key] = coerce(inner);
      }
      if (record.labels) flattened._labels = [...record.labels].sort();
      if (record.type) flattened._type = record.type;
      return flattened;
    }

    // Temporal types expose toString() in ISO form.
    if (
      "year" in record ||
      ("months" in record && "days" in record) ||
      "nanosecond" in record
    ) {
      return String(value);
    }

    const plain: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(record)) {
      plain[key] = coerce(inner);
    }
    return plain;
  }

  return value;
}

function recordToObject<T>(record: Neo4jRecord): T {
  const output: Record<string, unknown> = {};
  for (const key of record.keys) {
    output[String(key)] = coerce(record.get(key));
  }
  return output as T;
}

/**
 * Execute a parameterised Cypher statement and return plain objects.
 *
 * `parameters` is the only channel through which caller data reaches the
 * database. The `cypher` argument is always a module-level constant from
 * `queries.ts`; no caller builds it by concatenation or template literal. That
 * is what keeps user input from ever being parsed as query text.
 */
export async function runQuery<T = Record<string, unknown>>(
  cypher: string,
  parameters: QueryParameters = {},
  options: { write?: boolean } = {},
): Promise<T[]> {
  const settings = getSettings();
  const driver = getDriver();
  const session = driver.session({
    database: settings.database,
    defaultAccessMode: options.write ? neo4j.session.WRITE : neo4j.session.READ,
  });

  try {
    const result: QueryResult = await session.run(cypher, parameters);
    return result.records.map((record) => recordToObject<T>(record));
  } catch (error) {
    throw translate(error);
  } finally {
    await session.close();
  }
}

/** Convenience wrapper for statements that mutate the graph. */
export function runWrite<T = Record<string, unknown>>(
  cypher: string,
  parameters: QueryParameters = {},
): Promise<T[]> {
  return runQuery<T>(cypher, parameters, { write: true });
}

/**
 * Run one write statement repeatedly over a sequence of parameter batches.
 *
 * Used by the seed script. Each batch is its own transaction: CognoDB does not
 * support `CALL { … } IN TRANSACTIONS`, and one giant transaction would not fit
 * in the c0 tier's 256 MB anyway.
 */
export async function runBatched(
  cypher: string,
  batches: QueryParameters[],
): Promise<number> {
  const settings = getSettings();
  const driver = getDriver();
  const session = driver.session({
    database: settings.database,
    defaultAccessMode: neo4j.session.WRITE,
  });

  let committed = 0;
  try {
    for (const batch of batches) {
      await session.executeWrite((tx) => tx.run(cypher, batch));
      committed += 1;
    }
    return committed;
  } catch (error) {
    throw translate(error);
  } finally {
    await session.close();
  }
}
