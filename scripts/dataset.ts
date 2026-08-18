/**
 * Builds the Ringtrace seed dataset.
 *
 * Kept separate from `seed.ts` so that generating the data and writing it to
 * CognoDB are independently testable: this module is pure, deterministic and
 * touches no network.
 *
 * EVERYTHING HERE IS SYNTHETIC
 * ----------------------------
 * Every customer, account, device, address, transfer and case in this dataset is
 * invented. Bank names are fictional. Account references use a `SYN-` prefix and
 * are not valid IBANs or account numbers in any real scheme. No real person,
 * institution or transaction is represented, and nothing here should be read as
 * an allegation about anyone.
 *
 * BEFORE CHANGING THE LEGITIMATE TRAFFIC, READ THIS
 * -------------------------------------------------
 * Every account has a `role`, and legitimate transfers are only emitted along
 * realistic role transitions (employers pay individuals; individuals pay merchants
 * and utilities; merchants almost never pay individuals back). That makes the
 * graph nearly acyclic by construction, which is the only reason the planted rings
 * stand out.
 *
 * This is not stylistic. Generating transfers uniformly at random instead produced
 * 21 accidental 3-cycles and buried the planted ones completely. README's "how the
 * data was generated" section has the full account of what was tried.
 *
 * DETERMINISM
 * -----------
 * `Math.random()` cannot be seeded, so all randomness runs through the mulberry32
 * generator below. Re-running the seed produces byte-identical data, which is why
 * the README screenshots always match what a reviewer sees.
 */

/* ========================================================================= *
 * Seeded pseudo-random generator
 * ========================================================================= */

const SEED = 20260819;

/** Fixed reference instant so generated timestamps never drift between runs. */
const EPOCH = Date.UTC(2026, 1, 2); // 2 Feb 2026, 00:00 UTC
const HOUR_MS = 3_600_000;

/** mulberry32 — repeatable across runs and machines. Not cryptographic. */
class Rng {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0;
  }
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Inclusive both ends. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)]!;
  }
  chance(probability: number): boolean {
    return this.next() < probability;
  }
  sample<T>(items: readonly T[], count: number): T[] {
    const pool = [...items];
    const take = Math.min(count, pool.length);
    for (let i = 0; i < take; i += 1) {
      const j = i + Math.floor(this.next() * (pool.length - i));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    return pool.slice(0, take);
  }
  choose<T>(items: readonly T[], weights: readonly number[]): T {
    const total = weights.reduce((s, w) => s + w, 0);
    let threshold = this.next() * total;
    for (let i = 0; i < items.length; i += 1) {
      threshold -= weights[i] ?? 0;
      if (threshold <= 0) return items[i]!;
    }
    return items[items.length - 1]!;
  }
}

/** Hours after EPOCH -> ISO instant string. */
function isoAt(hours: number): string {
  return new Date(EPOCH + hours * HOUR_MS).toISOString();
}

/** Days before EPOCH -> ISO date string (for "opened"/"onboarded" dates). */
function isoDaysBefore(days: number): string {
  return new Date(EPOCH - days * 24 * HOUR_MS).toISOString().slice(0, 10);
}

/* ========================================================================= *
 * Reference data — all fictional
 * ========================================================================= */

const BANKS = [
  { code: "BSN", name: "Bharat Sanchar Bank", country: "IN" },
  { code: "MRT", name: "Maratha Trust Bank", country: "IN" },
  { code: "KVB", name: "Kaveri Union Bank", country: "IN" },
  { code: "ADB", name: "Aditya Retail Bank", country: "IN" },
  { code: "HRZ", name: "Horizon Digital Payments", country: "IN" },
  { code: "KPT", name: "Keypoint Fintech", country: "IN" },
  { code: "SHK", name: "Shikhar Cooperative", country: "IN" },
  { code: "ZEN", name: "Zenith Offshore", country: "AE" },
] as const;

/**
 * Higher `laxity` = weaker onboarding controls. Ring members are drawn
 * preferentially from these, which is what makes the "which banks host the most
 * ring members" question worth asking.
 */
const BANK_LAXITY: Record<string, number> = {
  BSN: 1, MRT: 1, KVB: 2, ADB: 1, HRZ: 5, KPT: 6, SHK: 2, ZEN: 8,
};

const FIRST_NAMES = [
  "Aarav", "Priya", "Rohan", "Meera", "Kabir", "Ananya", "Vikram", "Isha",
  "Tomas", "Lena", "Mateo", "Sofia", "Yusuf", "Amina", "Chen", "Wei",
  "Olu", "Ada", "Ingrid", "Lars", "Nadia", "Omar", "Hana", "Kenji",
  "Elena", "Marco", "Zara", "Idris", "Fatima", "Kwame", "Noor", "Sven",
  "Rin", "Diego", "Amara", "Viktor", "Leila", "Jonas", "Mei", "Ravi",
];

const LAST_NAMES = [
  "Sharma", "Novak", "Okafor", "Lindqvist", "Tanaka", "Moreau", "Silva",
  "Haddad", "Whitfield", "Ferrari", "Kowalski", "Nakamura", "Adeyemi",
  "Petrov", "Rasmussen", "Bianchi", "Dubois", "Fernandes", "Iyer", "Choudhury",
];

const OCCUPATIONS = [
  "Nurse", "Software engineer", "Teacher", "Electrician", "Accountant",
  "Delivery driver", "Chef", "Pharmacist", "Bookkeeper", "Retail assistant",
  "Warehouse operative", "Hairdresser", "Plumber", "Dentist", "Consultant",
  "Student", "Self-employed", "Care worker", "Bus driver", "Graphic designer",
];

const CITIES = [
  "Pune", "Indore", "Nagpur", "Kochi", "Jaipur", "Surat", "Bhopal",
  "Coimbatore", "Lucknow", "Vadodara", "Nashik", "Visakhapatnam",
];

const STREETS = [
  "MG Road", "Nehru Nagar", "Shivaji Path", "Gandhi Marg", "Laxmi Colony",
  "Ashok Vihar", "Rajaji Street", "Sardar Lane", "Vivekananda Road",
  "Tilak Nagar", "Subhash Chowk", "Bharati Colony", "Sarojini Marg",
];

const MERCHANT_NAMES = [
  "Annapurna Kirana", "Sagar Fuel Point", "Madhur Bakery", "Hariyali Nursery",
  "Pustak Bhandar", "Arogya Medicals", "Shreeji Electronics", "Tandoor Kitchen",
  "Vishwas Hardware", "Chai Adda", "Moti Pet Supplies", "Chakra Cycles",
  "Lekhan Stationery", "Krishna Provisions", "Ganesh Sanitary", "Filter Coffee House",
];

const EMPLOYER_NAMES = [
  "Sankalp Logistics", "Vajra Manufacturing", "Sanjeevani Care Group",
  "Pragati Consulting", "Girija Constructions", "Arogya Hospitals",
  "Uttam Retail Pvt Ltd", "Neelkanth Software",
];

const UTILITY_NAMES = [
  "Vidyut Power Board", "Jal Nigam", "Fibrenet Broadband", "Municipal Tax Office",
  "Sanchar Mobile", "Bharat Gas",
];

const DEVICE_KINDS = ["mobile-android", "mobile-ios", "desktop-web", "tablet"] as const;

const CHANNELS = ["mobile-app", "online-banking", "branch", "open-banking-api"] as const;

/** Case types an analyst would open. All synthetic. */
const CASE_TYPES = [
  { kind: "Structuring suspected", severity: "high" },
  { kind: "Unusual counterparty pattern", severity: "medium" },
  { kind: "Rapid pass-through activity", severity: "high" },
  { kind: "Identity documents mismatch", severity: "medium" },
  { kind: "Confirmed mule account", severity: "critical" },
  { kind: "Adverse media match", severity: "medium" },
  { kind: "Sanctions screening hit", severity: "critical" },
  { kind: "Dormant account reactivated", severity: "low" },
] as const;

/* ========================================================================= *
 * Row shapes
 * ========================================================================= */

export type AccountRole = "personal" | "merchant" | "employer" | "utility";

export type BankRow = { code: string; name: string; country: string };

export type CustomerRow = {
  id: string;
  name: string;
  occupation: string;
  onboarded: string;
  kycLevel: string;
  /** Analyst-assigned rating, independent of what the graph reveals. */
  riskRating: string;
};

export type AccountRow = {
  id: string;
  reference: string;
  bank: string;
  role: AccountRole;
  displayName: string;
  opened: string;
  status: string;
  /** Days between account opening and EPOCH — young accounts score higher. */
  ageDays: number;
};

export type DeviceRow = { id: string; kind: string; fingerprint: string; firstSeen: string };
export type AddressRow = { id: string; line: string; city: string; postcode: string; country: string };

export type CaseRow = {
  id: string;
  kind: string;
  severity: string;
  raised: string;
  status: string;
  summary: string;
};

export type TransferRow = {
  from: string;
  to: string;
  amount: number;
  currency: string;
  /** Whole hours after EPOCH. Integer maths in Cypher is far simpler than
   *  temporal arithmetic, and "within 48 hours" is the core layering test. */
  tsHours: number;
  ts: string;
  channel: string;
  reference: string;
};

export type Dataset = {
  banks: BankRow[];
  customers: CustomerRow[];
  accounts: AccountRow[];
  devices: DeviceRow[];
  addresses: AddressRow[];
  cases: CaseRow[];
  transfers: TransferRow[];
  holds: Array<{ customer: string; account: string; since: string; role: string }>;
  accountBank: Array<{ account: string; bank: string }>;
  deviceUse: Array<{ customer: string; device: string; firstSeen: string; lastSeen: string; sessions: number }>;
  residence: Array<{ customer: string; address: string; since: string }>;
  caseLinks: Array<{ case: string; account: string; confidence: number }>;
  /** Ground truth: which rings were planted. Used only by the seed verifier. */
  plantedRings: Array<{ kind: string; accounts: string[] }>;
};

/* ========================================================================= *
 * Generator
 * ========================================================================= */

/**
 * Sizes are tuned against two competing pressures.
 *
 * Too small and the graph is trivial. Too large and two things break: the c0 tier
 * (0.5 burstable vCPU) starts to struggle on the six-hop ring patterns, and — more
 * importantly — a dense person-to-person layer starts throwing up accidental
 * cycles that drown the planted ones. A first pass generated 9,300 transfers and
 * had exactly that problem.
 *
 * These numbers land at 1,527 nodes and 4,915 relationships: comfortably inside
 * the assignment's "a few thousand" guidance, sparse enough that accidental cycles
 * stay in the low single digits, and dense enough that every detection query has
 * real signal to find.
 */
const ACCOUNT_COUNT = 380;
const CUSTOMER_COUNT = 300;

/**
 * Device and address pools are deliberately LARGER than the customer base.
 *
 * A first pass used 120 devices for 300 customers — a mean of 3.9 customers per
 * device, which made "three or more customers share this device" true of 90
 * devices. The shared-identity signal was pure noise: the two planted rings were
 * indistinguishable from ordinary collisions.
 *
 * Sized so that most customers have their own device and a shared device is
 * genuinely unusual, which is both realistic and what makes the query meaningful.
 */
const DEVICE_COUNT = 420;
const ADDRESS_COUNT = 320;

export function buildDataset(): Dataset {
  const rng = new Rng(SEED);

  const ds: Dataset = {
    banks: BANKS.map((b) => ({ ...b })),
    customers: [],
    accounts: [],
    devices: [],
    addresses: [],
    cases: [],
    transfers: [],
    holds: [],
    accountBank: [],
    deviceUse: [],
    residence: [],
    caseLinks: [],
    plantedRings: [],
  };

  const pad = (n: number, width = 4) => String(n).padStart(width, "0");

  /* --- Customers -------------------------------------------------------- */
  for (let i = 1; i <= CUSTOMER_COUNT; i += 1) {
    ds.customers.push({
      id: `CUS-${pad(i)}`,
      name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
      occupation: rng.pick(OCCUPATIONS),
      onboarded: isoDaysBefore(rng.int(20, 2600)),
      kycLevel: rng.choose(["full", "simplified", "enhanced"], [70, 22, 8]),
      riskRating: rng.choose(["low", "medium", "high"], [76, 20, 4]),
    });
  }

  /* --- Devices and addresses ------------------------------------------- */
  for (let i = 1; i <= DEVICE_COUNT; i += 1) {
    ds.devices.push({
      id: `DEV-${pad(i)}`,
      kind: rng.pick(DEVICE_KINDS),
      fingerprint: `fp_${pad(rng.int(100000, 999999), 6)}`,
      firstSeen: isoDaysBefore(rng.int(5, 900)),
    });
  }
  for (let i = 1; i <= ADDRESS_COUNT; i += 1) {
    const city = rng.pick(CITIES);
    ds.addresses.push({
      id: `ADR-${pad(i)}`,
      line: `${rng.int(1, 180)} ${rng.pick(STREETS)}`,
      city,
      // Six-digit PIN, the Indian postal format.
      postcode: String(rng.int(110001, 799999)),
      country: "IN",
    });
  }

  /* --- Accounts, with roles -------------------------------------------- */
  // Role mix mirrors real payment networks: mostly individuals, a smaller set of
  // businesses that receive, and a few that pay out.
  const merchantCount = 40;
  const employerCount = 12;
  const utilityCount = 8;
  const personalCount = ACCOUNT_COUNT - merchantCount - employerCount - utilityCount;

  const byRole: Record<AccountRole, string[]> = { personal: [], merchant: [], employer: [], utility: [] };
  const accountById = new Map<string, AccountRow>();

  let accountSeq = 0;
  const addAccount = (role: AccountRole, displayName: string, bankCode?: string): AccountRow => {
    accountSeq += 1;
    const bank = bankCode ?? rng.pick(BANKS).code;
    const ageDays = role === "personal" ? rng.int(15, 3000) : rng.int(400, 4000);
    const row: AccountRow = {
      id: `ACC-${pad(accountSeq)}`,
      // Deliberately not a valid IBAN — `SYN` marks it as synthetic.
      reference: `SYN-${bank}-${pad(rng.int(1000, 99999), 5)}`,
      bank,
      role,
      displayName,
      opened: isoDaysBefore(ageDays),
      status: rng.choose(["active", "under-review", "frozen"], [92, 6, 2]),
      ageDays,
    };
    ds.accounts.push(row);
    accountById.set(row.id, row);
    byRole[role].push(row.id);
    ds.accountBank.push({ account: row.id, bank });
    return row;
  };

  for (let i = 0; i < personalCount; i += 1) addAccount("personal", "Personal current account");
  for (let i = 0; i < merchantCount; i += 1) addAccount("merchant", rng.pick(MERCHANT_NAMES));
  for (let i = 0; i < employerCount; i += 1) addAccount("employer", rng.pick(EMPLOYER_NAMES));
  for (let i = 0; i < utilityCount; i += 1) addAccount("utility", rng.pick(UTILITY_NAMES));

  /* --- Link customers to personal accounts ----------------------------- */
  // Every personal account has a holder; some customers hold two.
  const personalAccounts = [...byRole.personal];
  let cursor = 0;
  for (const customer of ds.customers) {
    if (cursor >= personalAccounts.length) break;
    const count = rng.chance(0.18) ? 2 : 1;
    for (let k = 0; k < count && cursor < personalAccounts.length; k += 1) {
      ds.holds.push({
        customer: customer.id,
        account: personalAccounts[cursor]!,
        since: isoDaysBefore(rng.int(10, 2500)),
        role: k === 0 ? "primary" : "secondary",
      });
      cursor += 1;
    }
  }
  // Any leftover personal accounts get an existing holder (joint accounts).
  while (cursor < personalAccounts.length) {
    ds.holds.push({
      customer: rng.pick(ds.customers).id,
      account: personalAccounts[cursor]!,
      since: isoDaysBefore(rng.int(10, 2000)),
      role: "joint",
    });
    cursor += 1;
  }

  const holderOf = new Map<string, string>();
  for (const h of ds.holds) if (!holderOf.has(h.account)) holderOf.set(h.account, h.customer);

  /* --- Devices and addresses per customer ------------------------------ */
  // Assigned 1:1 by index rather than sampled at random.
  //
  // Random sampling made device sharing common by coincidence (the birthday
  // problem), and those coincidental clusters were indistinguishable from the
  // planted ones: random customers also never transact with each other, so the
  // "no money moves between members" signal carried no information.
  //
  // Giving every customer their own device means sharing only ever comes from
  // something deliberate — a household (below) or a planted ring — which is what
  // makes the signal mean anything.
  // The tail of each pool is reserved for deliberate sharing (households and
  // planted rings) and is never handed to an individual. Without that reservation
  // a household's randomly-chosen device sometimes landed on one an individual
  // already owned, producing coincidental 5-customer clusters that scored above
  // the planted rings — a false positive created purely by the generator.
  const sharedDevicePool = ds.devices.slice(CUSTOMER_COUNT + 5);
  const sharedAddressPool = ds.addresses.slice(CUSTOMER_COUNT + 5);
  const personalDevices = ds.devices.slice(0, CUSTOMER_COUNT + 5);
  const personalAddresses = ds.addresses.slice(0, CUSTOMER_COUNT + 5);

  ds.customers.forEach((customer, index) => {
    const device = personalDevices[index % personalDevices.length]!;
    const first = rng.int(10, 800);
    ds.deviceUse.push({
      customer: customer.id,
      device: device.id,
      firstSeen: isoDaysBefore(first),
      lastSeen: isoDaysBefore(rng.int(0, Math.max(1, first - 1))),
      sessions: rng.int(3, 900),
    });
    ds.residence.push({
      customer: customer.id,
      address: personalAddresses[index % personalAddresses.length]!.id,
      since: isoDaysBefore(rng.int(30, 3000)),
    });
  });

  /* --- Households: legitimate sharing, WITH money between members ------- */
  // A family on one tablet is the main false positive for shared-identity
  // detection, and the thing that distinguishes it from a mule network is that
  // relatives also pay each other. These groups exist so the detection page has
  // realistic noise to rank *below* the planted rings, rather than an artificially
  // clean run.
  const householdGroups: string[][] = [];
  for (let household = 0; household < 14; household += 1) {
    const size = rng.int(3, 4);
    const start = rng.int(0, Math.max(1, ds.customers.length - size - 1));
    const members = ds.customers.slice(start, start + size).map((c) => c.id);
    if (members.length < 3) continue;

    const sharedDevice = sharedDevicePool[household % sharedDevicePool.length]!;
    const sharedAddress = sharedAddressPool[household % sharedAddressPool.length]!;
    for (const memberId of members) {
      ds.deviceUse.push({
        customer: memberId,
        device: sharedDevice.id,
        firstSeen: isoDaysBefore(rng.int(60, 700)),
        lastSeen: isoDaysBefore(rng.int(0, 30)),
        sessions: rng.int(40, 600),
      });
      ds.residence.push({
        customer: memberId,
        address: sharedAddress.id,
        since: isoDaysBefore(rng.int(200, 2000)),
      });
    }
    householdGroups.push(members);
  }

  /* --- Legitimate traffic ---------------------------------------------- */
  // Role transitions are one-directional, which is what keeps this layer nearly
  // acyclic. Merchants and utilities receive but never pay individuals.
  let transferSeq = 0;
  const addTransfer = (
    from: string,
    to: string,
    amount: number,
    tsHours: number,
    channel?: string,
  ): void => {
    if (from === to) return;
    transferSeq += 1;
    ds.transfers.push({
      from,
      to,
      amount: Math.round(amount * 100) / 100,
      currency: "INR",
      tsHours,
      ts: isoAt(tsHours),
      channel: channel ?? rng.pick(CHANNELS),
      reference: `TXN${pad(transferSeq, 6)}`,
    });
  };

  const WINDOW_HOURS = 90 * 24; // the dataset covers ~90 days

  // Salary: each employer pays a stable roster, monthly.
  // employer -> personal only. Employers never receive, so this layer cannot
  // contribute to a cycle at all.
  for (const employer of byRole.employer) {
    const roster = rng.sample(personalAccounts, rng.int(12, 24));
    for (const worker of roster) {
      const salary = rng.int(30_000, 95_000);
      for (let month = 0; month < 3; month += 1) {
        addTransfer(employer, worker, salary + rng.int(-800, 800), month * 720 + rng.int(0, 20), "online-banking");
      }
    }
  }

  // Spending: individuals pay a small, stable set of merchants and utilities.
  // personal -> merchant/utility only. Merchants and utilities never pay
  // individuals back, so this layer is acyclic by construction — which is the
  // whole reason the planted rings stand out.
  for (const person of personalAccounts) {
    for (const merchant of rng.sample(byRole.merchant, rng.int(2, 4))) {
      for (let n = 0; n < rng.int(1, 2); n += 1) {
        addTransfer(person, merchant, rng.int(120, 4_800) + rng.next(), rng.int(0, WINDOW_HOURS), "mobile-app");
      }
    }
    for (const utility of rng.sample(byRole.utility, rng.int(1, 2))) {
      for (let month = 0; month < 2; month += 1) {
        addTransfer(person, utility, rng.int(600, 3_800), month * 720 + rng.int(100, 700), "online-banking");
      }
    }
  }

  // Person-to-person: a couple of genuine contacts each.
  //
  // This is the ONLY layer that can produce an accidental cycle, so it is kept
  // deliberately sparse — roughly 0.8 edges per account. At that density
  // incidental rings are rare but not impossible, which is both realistic and
  // exactly why the app scores rings rather than treating every cycle as fraud.
  for (const person of personalAccounts) {
    if (!rng.chance(0.4)) continue;
    for (const friend of rng.sample(personalAccounts, rng.int(1, 2))) {
      addTransfer(person, friend, rng.int(200, 6_000), rng.int(0, WINDOW_HOURS), "mobile-app");
    }
  }

  // Household members settle small amounts between themselves.
  //
  // This is the signal that separates a family sharing a tablet from an operator
  // running several mule accounts: relatives move money to each other, mules do
  // not. Without these transfers, both look identical to the detection query and
  // the "isolation" score carries no information.
  const accountsOfCustomer = new Map<string, string[]>();
  for (const hold of ds.holds) {
    const list = accountsOfCustomer.get(hold.customer);
    if (list) list.push(hold.account);
    else accountsOfCustomer.set(hold.customer, [hold.account]);
  }

  // Topology matters here, not just volume.
  //
  // A first version had every household member paying every other, which is a
  // small directed clique — and a 4-clique contains a lot of 3-cycles. That single
  // choice produced 71 incidental rings and buried the 5 planted ones all over
  // again.
  //
  // Real households do not mesh: one person pays the shared bills and the others
  // reimburse them. That is a star, and a star is acyclic. Internal transfers
  // still exist — which is all the isolation signal needs — but no cycles.
  for (const household of householdGroups) {
    const householdAccounts = household
      .flatMap((customerId) => accountsOfCustomer.get(customerId) ?? [])
      .filter((accountId) => byRole.personal.includes(accountId));
    if (householdAccounts.length < 2) continue;

    const billPayer = householdAccounts[0]!;
    for (const member of householdAccounts.slice(1)) {
      for (let month = 0; month < rng.int(1, 3); month += 1) {
        addTransfer(member, billPayer, rng.int(800, 7_600), month * 720 + rng.int(0, 200), "mobile-app");
      }
    }
  }

  /* --- Planted pattern 0: BENIGN cycles (deliberate false positives) --- */
  // Three friends who each owe the others for different things, settled over a
  // couple of months. Topologically these are identical to a laundering ring —
  // the detection query cannot tell them apart, and it should not try.
  //
  // They exist so the product has to prove itself. Every signal points the other
  // way: small mismatched amounts, weeks apart, long-established accounts at
  // mainstream banks. If the scoring model is sound they land near the bottom of
  // the list; if they rank alongside the real rings, the model is wrong and the
  // verifier says so.
  const settledAccounts = personalAccounts.filter((id) => {
    const account = accountById.get(id);
    return account && account.ageDays > 800 && (BANK_LAXITY[account.bank] ?? 9) <= 2;
  });

  for (let group = 0; group < 3 && settledAccounts.length >= 3; group += 1) {
    const trio = rng.sample(settledAccounts, 3);
    if (trio.length < 3) break;
    for (let i = 0; i < 3; i += 1) {
      addTransfer(
        trio[i]!,
        trio[(i + 1) % 3]!,
        rng.int(500, 8_000), // small, and unrelated to each other
        rng.int(0, WINDOW_HOURS), // scattered across the whole 90-day window
        "mobile-app",
      );
    }
    ds.plantedRings.push({ kind: "benign-cycle", accounts: trio });
  }

  /* --- Planted pattern 1: circular laundering rings -------------------- */
  // Money leaves an account, moves through intermediaries, and returns almost
  // intact within a tight window. Each hop takes a small cut. This is the shape
  // the cycle-detection query exists to find.
  const ringSizes = [3, 4, 4, 5, 6];
  const laxBanks = [...BANKS].sort((a, b) => (BANK_LAXITY[b.code] ?? 0) - (BANK_LAXITY[a.code] ?? 0));

  for (const size of ringSizes) {
    // Ring members are fresh accounts at weakly-controlled banks — the profile a
    // real analyst would expect.
    const members: string[] = [];
    for (let i = 0; i < size; i += 1) {
      const bank = rng.choose(laxBanks.slice(0, 4).map((b) => b.code), [8, 6, 4, 3]);
      const account = addAccount("personal", "Personal current account", bank);
      account.ageDays = rng.int(9, 70); // recently opened
      account.opened = isoDaysBefore(account.ageDays);
      members.push(account.id);
      // Give each a holder so the identity queries have something to join on.
      const customer = ds.customers[rng.int(0, ds.customers.length - 1)]!;
      ds.holds.push({ customer: customer.id, account: account.id, since: account.opened, role: "primary" });
      holderOf.set(account.id, customer.id);
    }

    const start = rng.int(0, WINDOW_HOURS - 200);
    let amount = rng.int(800_000, 4_600_000); // ₹8 lakh – ₹46 lakh
    for (let i = 0; i < size; i += 1) {
      addTransfer(
        members[i]!,
        members[(i + 1) % size]!,
        amount,
        start + i * rng.int(2, 14), // whole ring completes inside a few days
        "open-banking-api",
      );
      amount = amount * (1 - rng.int(2, 6) / 100); // each hop skims 2-6%
    }
    ds.plantedRings.push({ kind: "circular", accounts: members });
  }

  /* --- Planted pattern 2: shared-identity rings ------------------------ */
  // Accounts that never transact with each other, so no transfer-based query can
  // connect them — but their holders share a device or a home address. Only a
  // graph that joins HOLDS + USED_DEVICE finds these.
  for (let ring = 0; ring < 4; ring += 1) {
    const size = rng.int(3, 5);
    // Taken from the END of the reserved pool so a planted ring can never share a
    // device with a household, which would merge two findings into one cluster.
    const sharedDevice = sharedDevicePool[sharedDevicePool.length - 1 - ring]!;
    const sharedAddress = sharedAddressPool[sharedAddressPool.length - 1 - ring]!;
    // Split deterministically rather than by chance: two device rings and two
    // address rings, so both detection queries always have something to find.
    // A random split once produced three address rings and one device ring,
    // leaving the device page nearly empty.
    const useAddress = ring >= 2;
    const members: string[] = [];

    for (let i = 0; i < size; i += 1) {
      const bank = rng.pick(laxBanks.slice(0, 5)).code;
      const account = addAccount("personal", "Personal current account", bank);
      account.ageDays = rng.int(12, 140);
      account.opened = isoDaysBefore(account.ageDays);
      members.push(account.id);

      const customer: CustomerRow = {
        // `+ 1` matters: base customers run CUS-0001..CUS-0300, so starting the
        // ring block at CUSTOMER_COUNT would reuse CUS-0300 and silently MERGE
        // one ring member into an existing customer.
        id: `CUS-${pad(CUSTOMER_COUNT + 1 + ring * 10 + i)}`,
        name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
        occupation: rng.pick(OCCUPATIONS),
        onboarded: account.opened,
        kycLevel: "simplified",
        riskRating: "medium",
      };
      ds.customers.push(customer);
      ds.holds.push({ customer: customer.id, account: account.id, since: account.opened, role: "primary" });
      holderOf.set(account.id, customer.id);

      ds.deviceUse.push({
        customer: customer.id,
        device: sharedDevice.id,
        firstSeen: account.opened,
        lastSeen: isoDaysBefore(rng.int(0, 8)),
        sessions: rng.int(10, 120),
      });
      ds.residence.push({
        customer: customer.id,
        address: useAddress ? sharedAddress.id : rng.pick(ds.addresses).id,
        since: account.opened,
      });

      // Ordinary-looking outbound spending, so they don't stand out on volume.
      for (const merchant of rng.sample(byRole.merchant, 2)) {
        addTransfer(account.id, merchant, rng.int(300, 3_600), rng.int(0, WINDOW_HOURS), "mobile-app");
      }
    }
    ds.plantedRings.push({ kind: useAddress ? "shared-address" : "shared-device", accounts: members });
  }

  /* --- Planted pattern 3: layering chains ------------------------------ */
  // A lump sum passes through a chain of accounts in hours, each keeping a sliver.
  // Not a cycle — a one-way corridor — so it needs a different query.
  for (let chain = 0; chain < 3; chain += 1) {
    const length = rng.int(5, 7);
    const members: string[] = [];
    for (let i = 0; i < length; i += 1) {
      const bank = rng.pick(laxBanks.slice(0, 4)).code;
      const account = addAccount("personal", "Personal current account", bank);
      account.ageDays = rng.int(6, 45);
      account.opened = isoDaysBefore(account.ageDays);
      members.push(account.id);
      const customer = ds.customers[rng.int(0, ds.customers.length - 1)]!;
      ds.holds.push({ customer: customer.id, account: account.id, since: account.opened, role: "primary" });
      holderOf.set(account.id, customer.id);
    }
    let amount = rng.int(3_000_000, 9_500_000); // ₹30 lakh – ₹95 lakh
    let when = rng.int(0, WINDOW_HOURS - 60);
    for (let i = 0; i < length - 1; i += 1) {
      addTransfer(members[i]!, members[i + 1]!, amount, when, "open-banking-api");
      amount = amount * (1 - rng.int(1, 4) / 100);
      when += rng.int(1, 6); // hours, not days
    }
    ds.plantedRings.push({ kind: "layering", accounts: members });
  }

  /* --- Planted pattern 4: structuring (smurfing) ----------------------- */
  // Many small deposits from many accounts converge on one collector, each below
  // a reporting threshold. Found by fan-in aggregation, not by traversal.
  for (let cluster = 0; cluster < 2; cluster += 1) {
    const bank = rng.pick(laxBanks.slice(0, 3)).code;
    const collector = addAccount("personal", "Personal current account", bank);
    collector.ageDays = rng.int(8, 40);
    collector.opened = isoDaysBefore(collector.ageDays);
    const collectorCustomer = ds.customers[rng.int(0, ds.customers.length - 1)]!;
    ds.holds.push({ customer: collectorCustomer.id, account: collector.id, since: collector.opened, role: "primary" });
    holderOf.set(collector.id, collectorCustomer.id);

    const senders = rng.sample(personalAccounts, rng.int(14, 22));
    const start = rng.int(0, WINDOW_HOURS - 100);
    for (const sender of senders) {
      // Deliberately just under a round reporting threshold.
      // `collector.id`, not `collector` — passing the AccountRow object silently
      // stringified to "[object Object]", so every structuring deposit pointed at
      // a non-existent account and was dropped by the loader's MATCH.
      addTransfer(sender, collector.id, rng.int(860_000, 985_000), start + rng.int(0, 72), "mobile-app");
    }
    ds.plantedRings.push({ kind: "structuring", accounts: [collector.id, ...senders] });
  }

  /* --- Cases ------------------------------------------------------------ */
  // Some cases sit on planted-ring accounts (so proximity queries have real
  // seeds), the rest on ordinary accounts (so the graph is not trivially
  // solvable by looking only at flagged accounts).
  const ringAccounts = ds.plantedRings.flatMap((r) => r.accounts);
  let caseSeq = 0;
  const openCase = (accountId: string, forceKind?: (typeof CASE_TYPES)[number]) => {
    caseSeq += 1;
    const template = forceKind ?? rng.pick(CASE_TYPES);
    const id = `CASE-2026-${pad(caseSeq)}`;
    ds.cases.push({
      id,
      kind: template.kind,
      severity: template.severity,
      raised: isoDaysBefore(rng.int(1, 80)),
      status: rng.choose(["open", "under-review", "confirmed", "dismissed"], [40, 30, 22, 8]),
      summary: `Automated monitoring flagged ${template.kind.toLowerCase()} on this account.`,
    });
    ds.caseLinks.push({ case: id, account: accountId, confidence: rng.int(55, 98) / 100 });
  };

  // Confirmed mule seeds — the anchors for "how close is this account to known fraud".
  for (const accountId of rng.sample(ringAccounts, 6)) {
    openCase(accountId, CASE_TYPES[4]); // Confirmed mule account
  }
  for (const accountId of rng.sample(ringAccounts, 8)) openCase(accountId);
  for (const accountId of rng.sample(personalAccounts, 14)) openCase(accountId);

  return ds;
}

/* ========================================================================= *
 * Reporting helpers
 * ========================================================================= */

export function datasetCounts(ds: Dataset): Record<string, number> {
  return {
    banks: ds.banks.length,
    customers: ds.customers.length,
    accounts: ds.accounts.length,
    devices: ds.devices.length,
    addresses: ds.addresses.length,
    cases: ds.cases.length,
    transfers: ds.transfers.length,
    "customer → account": ds.holds.length,
    "account → bank": ds.accountBank.length,
    "customer → device": ds.deviceUse.length,
    "customer → address": ds.residence.length,
    "case → account": ds.caseLinks.length,
  };
}

export function nodeTotal(ds: Dataset): number {
  return (
    ds.banks.length + ds.customers.length + ds.accounts.length +
    ds.devices.length + ds.addresses.length + ds.cases.length
  );
}

export function relationshipTotal(ds: Dataset): number {
  return (
    ds.transfers.length + ds.holds.length + ds.accountBank.length +
    ds.deviceUse.length + ds.residence.length + ds.caseLinks.length
  );
}

/** Ground-truth summary, printed by the seed script so planted rings are auditable. */
export function plantedSummary(ds: Dataset): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const ring of ds.plantedRings) {
    counts[ring.kind] = (counts[ring.kind] ?? 0) + 1;
  }
  return counts;
}
