# Ringtrace

**Money-laundering ring detection on a graph database.**

Money that leaves an account and comes back through other accounts is a laundering
ring. Finding one means following the payments and noticing the walk returned to
where it started — the *shape* is the evidence. Reading transactions one row at a
time cannot see it, however many rows you read.

Built for the Wexa AI take-home assignment, using **CognoDB** (openCypher over
Bolt) as the data layer via the official Neo4j JavaScript driver.

| | |
|---|---|
| **Stack** | Next.js 15 (App Router) · React 19 · TypeScript (strict) · neo4j-driver 5 · TanStack Query · Zustand |
| **Database** | CognoDB Cloud free tier (c0) |
| **Graph** | 1,527 nodes · 4,915 relationships · 6 node labels · 6 relationship types |
| **Lighthouse** | Performance **100** · Accessibility **100** · Best Practices **100** · SEO **100** |
| **Live demo** | _add your deployed URL here_ |

> **All data is synthetic.** Every customer, account, device, address, payment and
> case is invented. Bank names are fictional and account references use a `SYN-`
> prefix that is not valid in any real scheme. Nothing here represents a real
> person, institution or transaction.

---

## Contents

- [The problem](#the-problem)
- [Why a graph database?](#why-a-graph-database)
- [The CognoDB constraint that shaped everything](#the-cognodb-constraint-that-shaped-everything)
- [Data model](#data-model)
- [The queries](#the-queries)
- [Scoring: separating signal from noise](#scoring-separating-signal-from-noise)
- [Screenshots](#screenshots)
- [Running it locally](#running-it-locally)
- [Project structure](#project-structure)
- [Next.js architecture](#nextjs-architecture)
- [Engineering notes](#engineering-notes)
- [What I'd do next](#what-id-do-next)

---

## The problem

An anti-money-laundering analyst has a ledger of payments and a handful of alerts,
and needs to answer questions that are all about *connections* between accounts:

1. **Did money go in a circle?** ₹36,15,703 leaves one account, passes through two
   others in 16 hours, and ₹32,28,823 comes back. Each hop skimmed a fee. No single
   transaction looks wrong.
2. **Are these accounts related even though they never pay each other?** Five
   customers at five different banks, no payments between them — operated from one
   phone.
3. **Did a lump sum get walked away from its origin?** ₹86,33,231 through four
   accounts in ten hours, each keeping most of what it received.
4. **How close is this account to a confirmed mule?** Clean on its own, one hop
   from a confirmed case.

Ringtrace models 436 accounts, 315 customers, 3,349 payments, plus the devices,
addresses and cases around them, as one graph — then answers all four by
traversing it.

### Why this use case

The interesting questions here are *inherently* about paths, not rows. And unlike
most graph demos, the headline query is one a relational database genuinely
**cannot** answer: detecting that a walk returned to its origin needs the visited
set carried through every recursion level, and even then the path — the thing the
analyst has to read — is lost.

It also has a property that makes for an honest demo. Topologically, a laundering
ring and three housemates settling up are **identical**. No query can separate
them. So the product has to do something more interesting than pattern-match, and
that is where most of the engineering went.

---

## Why a graph database?

The core query is: *did money leave this account and return through others?*

**In Cypher, the cycle is the pattern:**

```cypher
MATCH (a:Account)-[r1:TRANSFERRED]->(b:Account)
     -[r2:TRANSFERRED]->(c:Account)-[r3:TRANSFERRED]->(a)
RETURN [a.id, b.id, c.id] AS ring, [r1.amount, r2.amount, r3.amount] AS amounts
```

The pattern closes on `(a)` — that is the whole query. And the amounts on each hop
come back with it, which is what lets the app score the finding.

**In SQL** you need a recursive CTE over a self-referencing `transfers` table, and
three things go wrong:

| | Relational | Graph |
|---|---|---|
| **Detecting the return** | Carry an array of visited accounts through every recursion level and test membership at each step | The pattern closes on the same variable |
| **The path** | Lost. You learn a cycle exists, not which accounts formed it. Recovering it means accumulating an ordered array and unnesting it afterwards | `[a.id, b.id, c.id]` falls out of the match |
| **Per-hop evidence** | A second pass joining back to the transfer rows for each edge on the path | The relationship variables are already bound |

Three more from this app that are one Cypher clause each:

**Shared identity.** *"These five accounts never pay each other. Are they
related?"* Joins `HOLDS` and `USED_DEVICE` — two different relationship types — to
find accounts connected by a physical device rather than by money. The link does
not exist in the payment ledger at all.

**Layering.** *"A lump sum through five accounts in an afternoon, each keeping
2%."* The predicate applies **to every step along a path of unknown length**: each
hop smaller than the last but not much smaller, whole chain inside a time window.
The depth is not known when the query is written.

**Proximity.** *"How many hops from a confirmed mule is this account?"*
`shortestPath` over a variable-length walk, with the route returned as the
evidence.

**Where relational would win — and one page proves it.** [Structuring](#4-structuring-smurfing)
is found by grouping and counting: many deposits just under a reporting threshold
converging on one account. A relational database handles that perfectly well, and
the page says so. It earns its place because the same collector account often also
appears in a ring or a corridor, and seeing all three against one account is what
makes a case.

---

## The CognoDB constraint that shaped everything

The obvious way to find a cycle is a variable-length pattern that starts and ends
at the same node:

```cypher
MATCH cycle = (a:Account)-[:TRANSFERRED*3..6]->(a)   -- returns NOTHING on CognoDB
```

On CognoDB this returns **zero rows with no error** — a silent wrong answer, which
is worse than a failure. I built a fixture of two known rings and traced the cause:
**CognoDB's variable-length expansion will not revisit a node it has already
visited on the current path.** Given a real ring `6 → 7 → 8 → 6`, a `*1..4` walk
from node 6 returns 7 and 8 and then stops. It never closes the loop.

Every variation fails the same way — same variable at both ends, `WHERE a = b`,
`WHERE elementId(a) = elementId(b)`, pinned start node. All silent, all empty.

**Explicit fixed-length closed patterns do work.** So each ring size gets its own
statement, written out longhand — which is why [`queries.ts`](src/lib/queries.ts)
contains four nearly identical constants rather than one parameterised query. The
length has to be structural.

Two details make it usable:

- **Canonical rotation.** A four-account ring matches four times, once per starting
  account. A `WHERE a.id < b.id AND a.id < c.id …` guard keeps only the rotation
  starting at the lowest id, so each ring is reported once.
- **Evidence, not just membership.** Each statement returns the amount, timestamp,
  account age and bank for every hop, so the finding can be scored.

Measured on the c0 tier over 436 accounts and 3,349 payments: **240–940 ms per ring
size**, all four run concurrently.

The seed script's integrity check asserts that the planted rings are still
**findable**, not merely that the data loaded — because a silent empty result is
exactly the failure mode here.

---

## Data model

```mermaid
graph LR
  Customer["<b>Customer</b><br/>id · name · occupation<br/>kycLevel · riskRating"]
  Account["<b>Account</b><br/>id · reference · role<br/>status · opened · ageDays"]
  Bank["<b>Bank</b><br/>code · name · country"]
  Device["<b>Device</b><br/>id · kind · fingerprint"]
  Address["<b>Address</b><br/>id · line · city · postcode"]
  Case["<b>Case</b><br/>id · kind · severity<br/>status · raised"]

  Customer -->|"HOLDS<br/>{since, role}"| Account
  Account -->|"TRANSFERRED<br/>{amount, tsHours, channel, reference}"| Account
  Account -->|AT_BANK| Bank
  Customer -->|"USED_DEVICE<br/>{firstSeen, sessions}"| Device
  Customer -->|"LIVES_AT<br/>{since}"| Address
  Case -->|"IMPLICATES<br/>{confidence}"| Account
```

<details>
<summary>Plain-text version</summary>

```
   (Customer) ──HOLDS {since, role}──────────► (Account) ◄──┐
        │                                        │  │       │
        ├──USED_DEVICE {sessions}──► (Device)     │  │       │
        │                                        │  └───────┘
        └──LIVES_AT {since}────────► (Address)    │   TRANSFERRED {amount, tsHours}
                                                  │   (self-referential — this is
                                     AT_BANK      │    the edge everything traverses,
                                        ▼         │    and the one that forms cycles)
                                     (Bank)       │
                                                  │
                       (Case) ──IMPLICATES {confidence}──┘
```
</details>

### The design decisions that matter

**`TRANSFERRED` is self-referential on `Account`.** That single edge is what makes
cycle detection possible at all, and it is the only edge the detection queries
traverse.

**Timestamps are stored as `tsHours` — a whole-hour integer offset — alongside the
ISO string.** Integer arithmetic in Cypher is far simpler than temporal
arithmetic, and "did this whole chain complete inside 48 hours" is the core
layering test. The ISO string is for display; the integer is for maths.

**Accounts carry a `role`** (`personal`, `merchant`, `employer`, `utility`). This
is not decoration — it is what keeps the legitimate traffic acyclic. See below.

**`ageDays` is denormalised onto the account.** Ring scoring reads it for every
member of every detected cycle, and recomputing it from `opened` in Cypher on every
scoring pass is wasted work.

### Counts

| Label | Count | | Relationship | Count |
|---|---:|---|---|---:|
| `Device` | 420 | | `TRANSFERRED` | 3,349 |
| `Account` | 436 | | `USED_DEVICE` | 363 |
| `Address` | 320 | | `AT_BANK` | 436 |
| `Customer` | 315 | | `HOLDS` | 376 |
| `Case` | 28 | | `LIVES_AT` | 363 |
| `Bank` | 8 | | `IMPLICATES` | 28 |

### How the data was generated, and why it took three attempts

The generator is in [`scripts/dataset.ts`](scripts/dataset.ts). It is deterministic
— `Math.random()` cannot be seeded, so everything runs through a mulberry32 PRNG —
so re-seeding reproduces the dataset byte-for-byte and the screenshots below always
match.

Getting the *noise* right mattered more than getting the rings right, and I got it
wrong twice:

**Attempt 1: uniform random transfers.** 1,200 random edges over 300 accounts
produced **21 accidental 3-cycles**, which buried the planted rings completely.
Real payment traffic is not random and is nearly acyclic: employers pay
individuals, individuals pay merchants and utilities, and merchants almost never
pay individuals back. So the generator gives every account a role and only emits
legitimate transfers along realistic role transitions. Cycles became rare by
construction.

**Attempt 2: households as a mesh.** To make the shared-device signal meaningful I
added households — families sharing a device *and* sending each other money, which
is the main real-world false positive. Having every member pay every other member
is a small directed clique, and a 4-clique contains a lot of 3-cycles: **71
incidental rings**, and the problem was back. Real households do not mesh — one
person pays the shared bills and the others reimburse them. That is a star, and a
star is acyclic.

**Attempt 3, kept.** 436 accounts, 3,349 payments, and the deliberate patterns:

| Planted | Count | What it exercises |
|---|---:|---|
| Circular laundering rings | 5 | Cycle detection (sizes 3–6) |
| **Benign settle-up cycles** | **3** | **The scoring model** |
| Shared-device rings | 2 | Identity join |
| Shared-address rings | 2 | Identity join |
| Layering corridors | 3 | Per-hop path predicate |
| Structuring clusters | 2 | Fan-in aggregation |
| Households (legitimate) | 14 | Realistic false positives |

**Amounts are in rupees, and the thresholds are not arbitrary.** Structuring is
detected between ₹1,00,000 and ₹10,00,000 because ₹10 lakh is the real Cash
Transaction Report threshold that Indian banks must report to FIU-IND — so
₹8.6–9.85 lakh per deposit is exactly the band a smurfing operation would choose.
Legitimate traffic is generated well outside that band on purpose: salaries top out
at ₹95,000 and retail payments sit in the hundreds to low thousands, so ordinary
activity cannot drift into the detector. The ring and layering amounts (₹8 lakh to
₹95 lakh) sit above it, which is what a laundering flow looks like.

One consequence worth stating: the **ring score is deliberately scale-free**. It is
built from a retention *ratio*, an elapsed-hours *window*, account *age* and a
*count* of distinct banks — no absolute amount appears in it. Re-denominating the
dataset from pounds to rupees changed every amount by roughly 100× and did not move
the ranking, which is the property you want from a scoring model.

The three **benign cycles** are the interesting entry. They are deliberate false
positives — three friends who each owe the others, settled over two months. Small
mismatched amounts, weeks apart, long-established accounts at mainstream banks.
Topologically indistinguishable from a laundering ring. They exist so the product
has to prove itself, and the verifier fails the build if they rank alongside the
real ones.

---

## The queries

All Cypher lives in [`src/lib/queries.ts`](src/lib/queries.ts) as module-level
constants. **Every value reaching the database goes through a `$parameter`** —
there is no template interpolation, no concatenation and no `.replace()` on query
text anywhere in that file.

### 1. Circular flows — the signature query

Four statements, one per ring size, because the length must be structural on
CognoDB. The 3-hop version:

```cypher
MATCH (a:Account)-[r1:TRANSFERRED]->(b:Account)
     -[r2:TRANSFERRED]->(c:Account)-[r3:TRANSFERRED]->(a)
WHERE a.id < b.id AND a.id < c.id          -- canonical rotation, reported once
RETURN 3 AS size,
       [a.id, b.id, c.id] AS accounts,
       [r1.amount, r2.amount, r3.amount] AS amounts,
       [r1.tsHours, r2.tsHours, r3.tsHours] AS times,
       [a.ageDays, b.ageDays, c.ageDays] AS ages,
       [a.bank, b.bank, c.bank] AS banks
LIMIT $limit
```

Returns 9 cycles over this dataset: the 5 planted rings, the 3 benign ones, and 1
genuinely incidental.

### 2. Shared identity — joining two relationship types

```cypher
MATCH (device:Device)<-[u:USED_DEVICE]-(cust:Customer)-[:HOLDS]->(acct:Account)
WITH device, collect(DISTINCT acct.id) AS accountIds,
     count(DISTINCT cust) AS customers, sum(u.sessions) AS sessions
WHERE customers >= $minCustomers
RETURN device.id, device.fingerprint, customers, accountIds, sessions
ORDER BY customers DESC
```

Accounts that look unrelated in the ledger turn out to be operated from one phone.

### 3. Layering — a predicate at every step of an unknown-length path

```cypher
MATCH path = (source:Account)-[:TRANSFERRED*3..5]->(sink:Account)
WHERE length(path) <= $maxDepth
WITH path, source, sink,
     [r IN relationships(path) | r.amount] AS amounts,
     [r IN relationships(path) | r.tsHours] AS times
WHERE amounts[0] >= $minOpeningAmount
  AND times[size(times) - 1] - times[0] <= $maxWindowHours
  AND size([i IN range(0, size(amounts) - 2)
            WHERE amounts[i + 1] < amounts[i]
              AND amounts[i + 1] >= amounts[i] * $minRetention]) = size(amounts) - 1
RETURN source.id, sink.id, length(path) AS hops,
       [n IN nodes(path) | n.id] AS accounts, amounts, times
```

Note the shape of the per-hop test. The natural form —
`all(r IN relationships(p) WHERE …)` — **fails on CognoDB**, which binds a
variable-length relationship variable as a `Path` rather than a list. Comparing a
filtered list-comprehension's size against the path length is the working
equivalent.

### 4. Structuring (smurfing)

```cypher
MATCH (sender:Account)-[t:TRANSFERRED]->(collector:Account)
WHERE t.amount >= $floor AND t.amount < $threshold
WITH collector, count(DISTINCT sender) AS senders, sum(t.amount) AS total,
     avg(t.amount) AS average,
     max(t.tsHours) - min(t.tsHours) AS windowHours
WHERE senders >= $minSenders
RETURN collector.id, senders, total, average, windowHours
ORDER BY total DESC
```

Pure aggregation, no traversal, included deliberately — see
[Why a graph database?](#why-a-graph-database).

### 5. Proximity to a confirmed mule

```cypher
MATCH (k:Case)-[:IMPLICATES]->(seed:Account)
WHERE k.kind = $confirmedKind AND k.status = $confirmedStatus
WITH collect(DISTINCT seed) AS seeds
UNWIND seeds AS seed
MATCH path = shortestPath((seed)-[:TRANSFERRED*1..4]->(target:Account))
WHERE length(path) <= $maxDepth AND NOT target IN seeds
RETURN target.id, min(length(path)) AS hops,
       [n IN nodes(collect(path)[0]) | n.id] AS chain
```

### A note on traversal depth

openCypher cannot parameterise the bounds of a variable-length pattern —
`[:TRANSFERRED*1..$n]` is a syntax error. Depth ceilings are literals, with
`$maxDepth` applied afterwards as `length(path) <= $maxDepth`. Config can tighten
a walk below the literal ceiling; it can never widen it.

---

## Scoring: separating signal from noise

The detection queries answer *"is there a cycle here?"*. They cannot answer *"is
this cycle suspicious?"*, because that depends on money and time, not topology.
Without scoring, the product cries wolf on every group of housemates.

Every signal maps to something a real AML analyst looks at, and the weights are
stated rather than hidden. Implementation in
[`src/lib/domain.ts`](src/lib/domain.ts).

**Ring score** (out of 100):

| Signal | Weight | Why |
|---|---:|---|
| Value retained around the loop | 35 | In laundering the point is to move money, so each hop skims only a fee and most of the sum survives. An innocent cycle has wildly mismatched amounts. Strongest single discriminator. |
| Speed of completion | 25 | A deliberate ring closes in hours or days. Coincidental cycles are spread over weeks. |
| Account age | 20 | Mule accounts are opened for the purpose and used immediately. |
| Spread across banks | 20 | Rings are spread so no single bank sees the whole picture. Housemates usually are not. |

**It works.** Verified against the generator's ground truth on every run:

```
 96/100 critical PLANTED    size 3 · ₹36,15,703 · 89% retained ·  16h · 3 banks
 88/100 critical PLANTED    size 4 · ₹42,96,936 · 89% retained ·  22h · 3 banks
 85/100 critical PLANTED    size 4 · ₹30,89,475 · 87% retained ·  27h · 3 banks
 78/100 critical PLANTED    size 5 · ₹ 8,94,145 · 82% retained ·  12h · 3 banks
 71/100 high     PLANTED    size 6 · ₹35,77,970 · 77% retained ·  44h · 3 banks
 19/100 low      incidental size 3 · ₹    7,057 · 23% retained · 485h · 2 banks
```

Lowest planted score **75**; highest incidental **27**. The benign cycle reads
exactly as it should: ₹7,057 drifting round over twenty weeks.

**Identity cluster score** uses a counter-intuitive signal. A family sharing one
tablet *also sends each other money* — that is normal. A cluster whose members
share a device but have **never** transacted is far more concerning, because the
device is then the only thing connecting them. So "no money moves between members"
carries 30 of the 100 points.

That signal is why the generator has households at all: without legitimate sharers
who *do* pay each other, the isolation signal carries no information. Getting that
right is what moved the planted device rings from rank 3–4 to rank 1–2.

---

## Screenshots

### Monitoring overview
Portfolio totals, the four detection types, and the highest-scoring rings with the
flow of funds inline.

![Overview](docs/screenshots/01-overview.png)

### Circular flows
Every cycle in the graph, ranked by score — including the innocent ones, because
the database cannot tell them apart.

![Circular flows](docs/screenshots/02-rings.png)

### Ring detail — the centrepiece
₹36,15,703 round three accounts in 16 hours, ₹3,86,880 skimmed. The score shows its
working, and the graph is seeded as a ring so the cycle reads as a cycle.

![Ring detail](docs/screenshots/03-ring-detail.png)

### Shared identity
Accounts linked by device or address, with the isolation signal weighted heaviest.

![Shared identity](docs/screenshots/04-identity.png)

### Layering corridors
![Layering](docs/screenshots/05-layering.png)

### Structuring
![Structuring](docs/screenshots/06-structuring.png)

### Account detail
Counterparties, net position, case history, and which detections the account
appears in.

![Account detail](docs/screenshots/07-account.png)

### Accounts and cases
![Accounts](docs/screenshots/08-accounts.png)
![Cases](docs/screenshots/10-cases.png)

### Database unreachable
The app stays up, navigation still works, and the failure is explained with next
steps.

![Database error](docs/screenshots/09-database-error.png)

---

## Running it locally

### 1. Create a CognoDB instance

1. Sign up at **[console.cognodb.com/signup](https://console.cognodb.com/signup)** —
   the free tier needs no credit card.
2. Create a free **c0** instance and pick a region. It provisions in under a minute.
3. Copy the connection details: a URI of the form
   `bolt+s://<instance-id>.databases.cognodb.com`, the username `cognodb`, and a
   generated password.

   > ⚠️ **The password is shown exactly once.** Save it immediately — if you lose it
   > you must recreate the instance.

### 2. Configure

```bash
git clone <your-repo-url>
cd ringtrace
cp .env.example .env.local
```

Edit `.env.local`:

```ini
COGNODB_URI=bolt+s://db-xxxxxxxx.databases.cognodb.com
COGNODB_USER=cognodb
COGNODB_PASSWORD=your-generated-password
```

`.env.local` is gitignored. None of these are prefixed `NEXT_PUBLIC_`, so Next.js
cannot inline them into the client bundle.

### 3. Install and seed

```bash
npm install
npm run seed
```

The seed applies the schema, loads ~1,500 nodes and ~5,000 relationships in
batches, then runs integrity checks — including that the planted rings are still
detectable:

```
Verifying loaded graph
  ✓ 1,527 nodes, 4,915 relationships
  ✓ 436 accounts · 315 customers · 3349 transfers · 28 cases · ₹23,67,37,083 moved
  ✓ every account is linked to a bank
  ✓ every personal account has a holder
  ✓ transfer amounts range ₹120.57 – ₹86,33,231
  ✓ cycle detection returned 9 rings (sizes 3–6)
  ✓ all 5 planted circular rings were detected
  ✓ 4 additional cycles found in ordinary traffic — expected, and the reason
    rings are scored rather than just listed
  ✓ 17 shared-device clusters with 3+ customers
  ✓ 30 layering corridors matched
```

### 4. Run

```bash
npm run dev                     # development
npm run build && npm start      # production
```

Open **http://localhost:3000**.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and serve |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run seed` | Apply schema, wipe, load, verify |
| `npm run seed:dry` | Generate and report, write nothing |
| `npm run seed:verify` | Re-run integrity checks only |
| `npm run verify` | Exercise every service function against the live instance and assert on the values, including that planted rings outrank incidental ones |
| `npm run lint` | `eslint .` — flat config, `next/core-web-vitals` plus unused-code and `no-explicit-any` as errors |

### On `npm audit`

`npm audit` reports three high-severity advisories. All three are transitive
dependencies of `next` itself — `postcss` and `sharp` — and `next` is already on
the latest 15.x (15.5.23). The only version that clears them is `next@16`, a
breaking major.

They are left in place deliberately, because neither is reachable here:

- **`sharp`** backs `next/image` optimisation. This app renders no images through
  `next/image` — the only images in the repo are README screenshots — so `sharp`
  is installed but never invoked.
- **`postcss`** processes CSS at build time. The advisories require an
  attacker-controlled `sourceMappingURL` inside a stylesheet, which would mean an
  attacker who can already edit `globals.css`. There is no PostCSS config of our
  own and no untrusted CSS anywhere in the pipeline.

So there is no runtime exposure, and taking `next@16` to silence an audit line
would mean a major-version migration against a brief that specifies Next.js 15.
Worth revisiting when the app moves to 16 on its own schedule.

### Troubleshooting

**Certificate errors on connect.** Not a database problem — your runtime has an
empty CA trust store. CognoDB serves an ordinary Let's Encrypt certificate.

**`ENOTFOUND`.** Check `COGNODB_URI`. Instances live on
`*.databases.cognodb.com` — the docs show `.cloud`, but the console issues `.com`,
and only `.com` resolves.

**Every page 404s after a rebuild.** A `next start` left running while
`npm run build` replaces `.next` under it corrupts the route manifest. Kill the
server, `rm -rf .next`, rebuild. (This cost me twenty minutes.)

---

## Project structure

```
.
├── src/
│   ├── app/                          App Router
│   │   ├── layout.tsx                Shell, theme bootstrap, providers
│   │   ├── error.tsx                 Error boundary (probes /api/health)
│   │   ├── not-found.tsx             404
│   │   ├── globals.css               Design system: tokens → components → pages
│   │   ├── (overview)/               Route group: dashboard + its loading boundary
│   │   ├── rings/(list)/ + [id]/     Circular flows — list and detail (SSG)
│   │   ├── identity/                 Shared device / address clusters
│   │   ├── layering/                 Rapid pass-through corridors
│   │   ├── structuring/              Fan-in below the threshold
│   │   ├── accounts/(list)/ + [id]/  Paginated list and account detail
│   │   ├── customers/[id]/           Customer detail with identity links
│   │   ├── cases/ · search/          Case list, server-rendered search
│   │   └── api/                      health · search · graph payloads
│   ├── lib/
│   │   ├── config.ts                 Typed env vars, server-only, fails loudly
│   │   ├── db.ts                     Driver lifecycle, health, error translation
│   │   ├── queries.ts                Every Cypher statement — parameterised
│   │   ├── services.ts               Domain layer, scoring orchestration, dedup
│   │   ├── domain.ts                 Types, policy constants, scoring functions
│   │   ├── wording.ts                Plain-language layer (see below)
│   │   └── format.ts                 Display formatting
│   ├── components/
│   │   ├── ui/                       Design system — all Server Components
│   │   │   ├── index.ts              Re-export barrel (the only public surface)
│   │   │   ├── Badge.tsx             Badges, status pills, rank
│   │   │   ├── Score.tsx             Score badge, bar, signal breakdown
│   │   │   ├── Meter.tsx             Proportion bars, severity bar
│   │   │   ├── MoneyFlow.tsx         The signature visual: a chain of hops
│   │   │   ├── Page.tsx              Headings, breadcrumb, card, callout
│   │   │   ├── Stat.tsx              Headline figures
│   │   │   ├── Table.tsx             Table wrapper, entity links, filters
│   │   │   ├── Explain.tsx           Jargon tooltips, finding intros, how-to-read
│   │   │   └── Feedback.tsx          Empty states, skeletons
│   │   ├── layout/                   Sidebar, header, search, theme, nav
│   │   └── graph/                    Force simulation + SVG renderer
│   └── store/ui.ts                   Zustand: theme + mobile nav only
├── scripts/
│   ├── dataset.ts                    Deterministic generator (pure, no network)
│   ├── seed.ts                       Schema, batched loading, integrity checks
│   └── verify-queries.ts             Integration checks against the live instance
├── cypher/schema.cypher              Constraints and indexes
├── eslint.config.mjs                 Flat config (ESLint 9 + next/core-web-vitals)
└── docs/screenshots/
```

**Why `ui/` is a barrel over many small files, not one big module.** Every page
imports from `@/components/ui`, so the public surface is one import deep and stays
stable however the internals are grouped. The implementations sit in named sibling
files so a component is findable by its own name — an earlier revision had all 28
in a single `index.tsx`, which made the filename carry no information and every
diff touch the same file. `index.ts` re-exports and contains no logic.

**The layering rule:** pages speak HTTP and JSX, `services.ts` speaks the domain,
`queries.ts` speaks Cypher, `db.ts` speaks Bolt. Each layer knows only the one
below it — no page component contains a query parameter, and no Cypher string
knows about HTTP.

### Saying it in plain English without dumbing it down

This is a financial-crime tool, so it is full of words that mean something exact
to an analyst and nothing to anybody else: *layering*, *structuring*, *mule*,
*retention*, *collector*. Two ways to handle that are both wrong. Using the jargon
alone makes the product unusable by anyone who has not worked a case. Replacing it
with baby words throws away vocabulary that is correct, searchable, and what the
schema itself says.

So `lib/wording.ts` holds a single plain-language layer, and the UI shows the plain
phrasing **first** with the industry term kept **beside** it:

- **Navigation and page titles** lead with the plain name — "Money moved along a
  chain" — and carry the real term underneath as a hint: *layering*. Both come
  from one `FINDINGS` object, so the sidebar, the `<title>`, and the page heading
  cannot drift apart.
- **Every finding page opens with three answers** in the order a reader asks them:
  what this is, what we found, and why it matters. That last part is the one a
  reader cannot infer from a table.
- **Unavoidable jargon carries its own definition.** `<Term word="mule">` renders
  an `<abbr>` — the semantically correct element, announced by screen readers,
  and zero JavaScript. Hovering "borrowed accounts" explains what a mule is where
  the word appears, rather than on a glossary page nobody opens.
- **Score signals are sentences, not labels.** "How much money survived the trip —
  89% of the biggest single payment made it all the way round, each account took
  only a small cut" replaced "Value retained: 89% of the largest hop".
- **The database keeps its own vocabulary.** `TRANSFERRED`, `HOLDS`, `USED_DEVICE`
  stay in conventional `SCREAMING_SNAKE` openCypher style, and `ACC-0381` stays the
  primary key. Renaming stored relationship types or keys for cosmetic reasons would
  be the wrong trade. The UI translates at the edge instead: the graph legend reads
  "each arrow is a payment" rather than exposing the relationship type.
- **Graph nodes are labelled by person, not by serial number.** The account id is
  still on the tooltip and the linked page, but a picture of *Kenji T. → Ananya A.
  → Kabir D.* is readable in a way that *ACC-0381 → ACC-0382 → ACC-0383* is not.
  Small graphs label every node; only in a dense neighbourhood does labelling fall
  back to hubs only.

### Nothing on screen is hard-coded

Every number, label and filter option the UI shows is read back from CognoDB or
derived from a query result. That is a stricter rule than it sounds, and an earlier
revision broke it in four places:

- **Filter options were written out by hand.** The accounts page listed
  `personal / merchant / employer / utility` as literals, and the cases page built
  its severity pills from a `SEVERITY_ORDER` constant. Both now come from facet
  queries (`ACCOUNT_ROLE_BREAKDOWN`, `CASE_SEVERITY_BREAKDOWN`) and carry live
  counts — *Personal · 376*, *Merchant · 40*. A filter that would match nothing is
  never offered, and a value the data gains appears without anyone editing a page.
- **Captions asserted things about the data.** "each 3 to 5 accounts long" and
  "3 to 6 accounts each" were typed in. They were *true*, but only by luck: nothing
  connected them to what the query returned, so a change to the data or the
  detection bounds would have left the page quietly lying. Both are now computed
  from the returned rows (`Math.min`/`Math.max` over the actual sizes), and both
  collapse to "none found" when there is nothing.
- **A policy threshold was duplicated as prose.** "3 or more customers sharing"
  is now rendered from `IDENTITY_MIN_CUSTOMERS`, the same constant the query is
  parameterised with.
- **Row limits were repeated in their own captions.** `hint="top 4"` sat next to a
  separate `.slice(0, 4)`. The limit is declared once and the caption reads it back
  — *top 4 of 30*.

The one thing that is deliberately a constant rather than a query is the **policy**
layer: the ₹10,00,000 reporting threshold, the traversal depth cap, the minimum
sender count. Those are decisions the product makes, not facts about the data, and
they belong in `domain.ts` where a reviewer can see all of them at once — then they
are passed into Cypher as parameters, never inlined.

An empty database renders honest zeros rather than fabricated figures:
`EMPTY_SUMMARY` exists so a portfolio query returning no rows shows `0`, not a
placeholder.

---

## Next.js architecture

### Rendering strategy — one per page, chosen deliberately

```
○  /                        Static + ISR (revalidate 60s)
○  /rings /identity /layering /structuring    Static + ISR
●  /rings/[id]              SSG — 9 prerendered rings
ƒ  /accounts /accounts/[id] Dynamic (searchParams / per-account)
ƒ  /cases /customers/[id] /search              Dynamic
ƒ  /api/*                   Dynamic route handlers
```

- **SSG for ring detail.** Ring ids derive from account membership, so the full set
  is known once detection runs and can be built at deploy time. Those pages serve
  in **2–10 ms**.
- **ISR on the detection pages.** The graph only changes when the seed runs, so
  serving from cache and regenerating every 60 s beats re-running detection per
  request on a burstable 0.5 vCPU.
- **Dynamic where `searchParams` matter** — filters and pagination must read the
  URL per request, while the underlying data stays cached.

### Server Components by default

**8 of ~50 components are Client Components**, each for a specific reason:
`SearchBox` (debounce, keyboard nav, TanStack Query), `GraphView` (canvas
interaction, rAF loop), `ThemeToggle` (localStorage), `NavLink` (`usePathname`),
`MobileNav` (drawer state), `HealthPill` (polling), `Providers` (context), and
`error.tsx` (framework requirement).

Everything else — every table, badge, score bar and money flow — is a Server
Component that ships **zero JavaScript**. That is what holds First Load JS at
**103 kB** and Total Blocking Time at **10 ms**.

### Core Web Vitals

| Metric | Value |
|---|---|
| Performance / Accessibility / Best Practices / SEO | **100 / 100 / 100 / 100** |
| Largest Contentful Paint | 1.7 s |
| Cumulative Layout Shift | **0** |
| Total Blocking Time | 10 ms |
| First Contentful Paint | 0.8 s |
| First Load JS (shared) | 103 kB |

Accessibility 100 came from fixing real defects, not suppressing audits: an invalid
`aria-expanded` on a search input (needed the full `role="combobox"` pattern),
`aria-pressed` on filter links (invalid on an anchor — now `aria-current`), five
colour tokens between 3.4:1 and 4.4:1 in light mode, and two places where an
`opacity` on coloured text silently dropped it below the contrast floor.

Two performance fixes worth naming, both found by measuring rather than guessing:

- `/accounts` shipped **660 kB** of HTML rendering all 436 rows. Paginated to 60 →
  **114 kB**.
- `/accounts/[id]` took **4.2 s** because it ran full ring and cluster detection to
  answer "does this account appear in a finding". Detection is portfolio-wide and
  identical for every visitor, so it moved into `unstable_cache` → **0.25 s**, a
  16× improvement.

---

## Engineering notes

### Parameterisation

`runQuery(cypher, parameters)` is the only path to the database. `cypher` is always
a module-level constant; `parameters` is the only channel for caller data. Enforced
structurally — `queries.ts` contains no string formatting of any kind. Search params
are additionally validated by type guards (`isSeverity`, `isAccountRole`,
`isCaseStatus`) before reaching a service call.

### Secrets

`config.ts`, `db.ts` and `services.ts` import `server-only`, which turns any attempt
to import them from a Client Component into a build error rather than a runtime
leak. No connection variable is `NEXT_PUBLIC_`-prefixed.

That guard has a consequence: `server-only` throws under Node's default resolution
condition, so the standalone scripts run as `tsx --conditions=react-server`, which
resolves it to an empty module the way React Server Components do.

### Connection management

One `Driver` per process, cached on `globalThis` rather than module scope. Fast
Refresh re-evaluates modules on every edit, so a module-scoped driver would leak a
connection pool per save; and in a serverless deployment `globalThis` survives
across warm invocations while module scope does not. Pool capped at 20 against the
free tier's 200-connection ceiling.

### The `nodejs` runtime is mandatory

Bolt runs over a raw TCP socket, which the Edge runtime cannot open — it only offers
`fetch`. Every route touching the driver declares `export const runtime = "nodejs"`.
This is the most common way to break a Neo4j-backed Next.js deployment, so it is
commented at each site.

### Graceful degradation

Verified by running the production build against a dead host:

- API routes return **503** with structured JSON, so a platform health check fails
  honestly;
- page renders throw into the error boundary, which then **probes `/api/health`
  itself** rather than sniffing `error.message`. Next redacts Server Component error
  messages in production — only an opaque `digest` survives — so message-sniffing
  works in development and silently fails in production, which is exactly backwards;
- prerendered pages keep serving cached HTML, so the app degrades progressively;
- the sidebar health pill reflects live state.

### Bugs found by testing rather than reading

**A `[object Object]` account id silently dropped 39 payments.** The structuring
generator passed an `AccountRow` where a string id was expected, so every deposit
pointed at a non-existent account and the loader's `MATCH` skipped it. TypeScript
had flagged it at `dataset.ts:639` — I simply had not run `tsc` since writing the
file. The seed's node/relationship count assertion is what made the discrepancy
visible.

**`notFound()` returned HTTP 200.** A root `loading.tsx` wraps every page in a
Suspense boundary, which flushes the shell — and with it the status line — before
the page body finishes. The fix is scoping: loading boundaries live only in segments
that never 404, and pages sitting above a dynamic child use route groups
(`(overview)`, `(list)`) so their boundary does not leak downward.

**The graph rendered nothing.** The simulation was created inside `useEffect` and
stored in a ref — and mutating a ref never triggers the re-render that creates the
`<circle>` and `<line>` elements. It now lives in both state (to drive the one
render that builds the elements) and a ref (for the rAF loop, which must not go
through React at 60 fps).

**A four-account ring rendered as a bowtie.** The golden-angle spiral seed
interleaves consecutive nodes, so a cycle settled crossed — topologically correct
and visually useless on a page whose entire point is that the money goes round.
Cycles now seed evenly on a circle in traversal order.

### CognoDB compatibility notes

Beyond the cycle limitation above:

| Not supported | Workaround |
|---|---|
| `(a)-[*3..6]->(a)` cycle patterns | Explicit fixed-length closed patterns per size |
| `all(x IN r WHERE …)` over a var-length relationship variable — binds as `Path` | `size([… WHERE …]) = length(path)` |
| `EXISTS { (pattern) }` block form | `exists(pattern)` or `COUNT { } = 0` |
| `CALL { … } IN TRANSACTIONS` | Manual batching in `runBatched` (250 rows/transaction) |
| `round(x, digits)` — one argument only | Rounding in TypeScript |
| Arithmetic across chained `count()` stages returns null | Single aggregation stage per statement |

One genuine correctness trap: **`WHERE NOT ()-[:REL]->(bound)` evaluates
incorrectly when the bound variable is last in the pattern.** An integrity check
written that way reported every account as an orphan while all the edges existed.
Reversing the arrow so the bound node leads gives the correct answer and agrees
with the `COUNT{}`, `exists()` and `OPTIONAL MATCH` formulations. Documented at the
call site.

### The graph renderer

No d3. The force model in
[`src/components/graph/simulation.ts`](src/components/graph/simulation.ts) is
standard — Coulomb repulsion between all pairs, Hooke springs along edges, weak
centre gravity, velocity damping, decaying alpha — written by hand in ~250 lines. At
<150 nodes the O(n²) repulsion is a fraction of a millisecond per tick and a
quadtree would be premature.

The physics file imports nothing from React, so it is independently testable; the
component owns the DOM and the animation frame. Both seed layouts are deterministic,
never random, so the same graph always settles the same way — which is why the
screenshots match. It auto-fits to the viewport once settled, supports drag, pan and
zoom-about-cursor, and stops requesting frames when the layout cools.

### Accessibility and states

Light and dark themes with a persisted toggle and no flash on load;
`prefers-reduced-motion` respected; skip link; `aria-current` navigation;
focus-visible outlines; full combobox pattern on search with `/` to focus, arrows,
Enter and Escape; tabular figures on every numeric column; and distinct loading,
empty and error states — including a "nothing found, and that's good news" variant
that looks deliberately different from a failure, which matters in a product where
finding nothing is the desired outcome.

Search, filters and pagination are plain `GET` links and forms, so they work with
JavaScript disabled and every view is linkable.

---

## What I'd do next

- **Tests.** There are none, which is the clearest gap.
  [`scripts/verify-queries.ts`](scripts/verify-queries.ts) is a real integration
  check — it asserts planted rings outrank incidental ones, that chains are
  internally consistent, and that dedup actually reduces — but it needs a disposable
  instance and a CI harness to count as a test suite. `dataset.ts` and the scoring
  functions in `domain.ts` are pure and deterministic, so they are straightforwardly
  unit-testable.
- **Tune the scoring against labelled data.** The weights are reasoned, not fitted.
  With real labelled outcomes they should be learned, and the model should report
  precision and recall rather than a hand-built score.
- **Sharpen the identity signal.** Ring scoring separates cleanly (75 vs 27).
  Identity clustering is narrower — planted rings rank 1–2 but incidental clusters
  reach 82 against 88. More signals would help: session times, IP ranges, device
  first-seen relative to account opening.
- **Cache invalidation on re-seed.** `revalidateTag(DETECTION_CACHE_TAG)` from a
  route handler the seed calls, instead of waiting out the TTL.
- **Temporal windows.** Everything runs over the whole 90-day dataset. Real
  monitoring runs daily over a rolling window, which changes both the queries and
  the scoring.

---

## Assignment checklist

| Requirement | Where |
|---|---|
| Thoughtful graph model, documented with a diagram | [Data model](#data-model) — 6 labels, 6 relationship types, properties on both |
| Realistic seed data loaded by a script | [`scripts/seed.ts`](scripts/seed.ts) + [`scripts/dataset.ts`](scripts/dataset.ts) |
| Multi-hop traversal (2+ hops) | Rings (3–6 hops), layering (3–5), proximity (1–4) |
| A query relational would find awkward | [Cycle detection](#1-circular-flows--the-signature-query) — relational cannot do it at all; [layering](#3-layering--a-predicate-at-every-step-of-an-unknown-length-path) |
| Parameterised queries, no string concatenation | [`src/lib/queries.ts`](src/lib/queries.ts) — enforced structurally |
| Functional web app for a non-technical user | 11 pages; every finding explains itself in plain language |
| Clean UI/UX, loading + empty states, readable type | [`src/app/globals.css`](src/app/globals.css) — token system, light/dark, Lighthouse a11y 100 |
| Credentials from env vars, never committed | [`src/lib/config.ts`](src/lib/config.ts), `.env.local` gitignored, `server-only` guarded |
| Clear structure, walkable line by line | [Project structure](#project-structure) |
| Graceful handling when DB unreachable | [Graceful degradation](#graceful-degradation) — verified against a dead host |

---

*All data in this application is synthetic. It represents no real person,
institution or transaction, and makes no allegation about anyone.*
