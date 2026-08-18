// ===========================================================================
// Ringtrace — graph schema
//
// Applied by `npm run seed` before any data is written. Every statement is
// idempotent (IF NOT EXISTS), so re-running is safe.
//
// The seed script strips comment lines, then splits the remainder on the
// statement terminator. Keep one statement per terminator and put comments on
// their own lines.
// ===========================================================================

// --- Uniqueness constraints -------------------------------------------------
// Each also creates a backing index, which is what makes the MERGE calls during
// seeding index lookups rather than label scans. Without these, loading ~4,000
// transfer relationships degrades to O(n^2) on the c0 tier.

CREATE CONSTRAINT account_id_unique IF NOT EXISTS
FOR (a:Account) REQUIRE a.id IS UNIQUE;

CREATE CONSTRAINT customer_id_unique IF NOT EXISTS
FOR (c:Customer) REQUIRE c.id IS UNIQUE;

CREATE CONSTRAINT device_id_unique IF NOT EXISTS
FOR (d:Device) REQUIRE d.id IS UNIQUE;

CREATE CONSTRAINT address_id_unique IF NOT EXISTS
FOR (a:Address) REQUIRE a.id IS UNIQUE;

CREATE CONSTRAINT case_id_unique IF NOT EXISTS
FOR (k:Case) REQUIRE k.id IS UNIQUE;

CREATE CONSTRAINT bank_code_unique IF NOT EXISTS
FOR (b:Bank) REQUIRE b.code IS UNIQUE;

// --- Secondary indexes ------------------------------------------------------
// These back the filters used by the dashboard, the account list and the
// detection queries, none of which hit a unique key.

CREATE INDEX account_role_idx IF NOT EXISTS
FOR (a:Account) ON (a.role);

CREATE INDEX account_bank_idx IF NOT EXISTS
FOR (a:Account) ON (a.bank);

CREATE INDEX account_status_idx IF NOT EXISTS
FOR (a:Account) ON (a.status);

// Ring scoring reads ageDays on every account in a detected cycle.
CREATE INDEX account_age_idx IF NOT EXISTS
FOR (a:Account) ON (a.ageDays);

CREATE INDEX case_severity_idx IF NOT EXISTS
FOR (k:Case) ON (k.severity);

CREATE INDEX case_status_idx IF NOT EXISTS
FOR (k:Case) ON (k.status);

// The proximity query seeds from cases of one specific kind.
CREATE INDEX case_kind_idx IF NOT EXISTS
FOR (k:Case) ON (k.kind);

CREATE INDEX customer_risk_idx IF NOT EXISTS
FOR (c:Customer) ON (c.riskRating);

CREATE INDEX customer_name_idx IF NOT EXISTS
FOR (c:Customer) ON (c.name);
