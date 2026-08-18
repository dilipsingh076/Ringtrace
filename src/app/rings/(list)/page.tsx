import Link from "next/link";

import {
  Callout,
  EmptyState,
  FindingIntro,
  HowToRead,
  MoneyFlow,
  Rank,
  ScoreBadge,
  StatCard,
  StatGrid,
  TableWrap,
  Term,
} from "@/components/ui";
import { duration, money, moneyShort, percentOf, ringHref } from "@/lib/format";
import { getRings } from "@/lib/services";
import { FINDINGS } from "@/lib/wording";

export const runtime = "nodejs";
export const revalidate = 60;

export const metadata = {
  title: "Circular flows",
  description: "Money that left an account and returned through other accounts.",
};

export default async function RingsPage() {
  const rings = await getRings();

  const critical = rings.filter((r) => r.band === "critical");
  const lowScoring = rings.filter((r) => r.band === "low" || r.band === "medium");
  const totalValue = rings.reduce((sum, r) => sum + r.openingAmount, 0);

  // Derived from what came back, not from the four fixed-size ring queries — if a
  // size never matches, the caption should not claim it did.
  const sizes = rings.map((r) => r.size);
  const smallest = sizes.length > 0 ? Math.min(...sizes) : 0;
  const largest = sizes.length > 0 ? Math.max(...sizes) : 0;
  const sizeMeta =
    sizes.length === 0
      ? "none found"
      : smallest === largest
        ? `${smallest} accounts each`
        : `${smallest} to ${largest} accounts each`;

  return (
    <>
      <FindingIntro copy={FINDINGS.rings} count={rings.length} countLabel="loop" />

      <HowToRead
        steps={[
          {
            label: "Each row is one loop.",
            text: (
              <>
                Follow the arrows: the money leaves the first account and the last arrow brings it
                back to where it started.
              </>
            ),
          },
          {
            label: "Kept",
            text: (
              <>
                is how much of the original amount survived the whole trip. High is worse — each
                account took only a small cut, which is what moving money looks like rather than
                paying for something.
              </>
            ),
          },
          {
            label: "Closed in",
            text: <>is how long the loop took. Hours is suspicious; weeks usually means friends settling up.</>,
          },
          {
            label: "Not every loop is a crime.",
            text: <>The list includes innocent ones on purpose — read the note below.</>,
          },
        ]}
      />

      <StatGrid label="Summary">
        <StatCard label="Loops found" value={rings.length} meta={sizeMeta} />
        <StatCard
          label="Need attention now"
          value={critical.length}
          tone={critical.length > 0 ? "danger" : undefined}
          meta="scored critical"
        />
        <StatCard
          label="Probably innocent"
          value={lowScoring.length}
          meta="looks like ordinary settling-up"
        />
        <StatCard label="Money involved" value={moneyShort(totalValue)} meta="largest hop of each loop, added up" />
      </StatGrid>

      <div className="mt-4">
        <Callout title="Why innocent loops are listed too">
          Three housemates who each owe the others for different things also form a perfect loop.
          It looks exactly the same to the database, so no query can separate the two — the
          difference is in the amounts and the timing. A real{" "}
          <Term word="ring">laundering loop</Term> keeps most of its money (each account takes only
          a small cut), finishes within hours, and spreads across several banks. An innocent one has
          odd mismatched amounts, weeks apart, at the same bank. That is exactly what the{" "}
          <Term word="score">score</Term> measures — and every loop below shows how it reached its
          number, so you can disagree with it.
        </Callout>
      </div>

      {rings.length > 0 ? (
        <>
          <div className="mt-5">
            <TableWrap>
              <thead>
                <tr>
                  <th style={{ width: 40 }}>#</th>
                  <th>Score</th>
                  <th>How the money moved</th>
                  <th className="right">Amount</th>
                  <th className="right">Kept</th>
                  <th className="right">Closed in</th>
                  <th className="right">Banks</th>
                </tr>
              </thead>
              <tbody>
                {rings.map((ring, index) => (
                  <tr key={ring.id}>
                    <td>
                      <Rank index={index + 1} />
                    </td>
                    <td style={{ minWidth: 120 }}>
                      <Link href={ringHref(ring.id)}>
                        <ScoreBadge score={ring.score} band={ring.band} />
                      </Link>
                      <span className="table__sub">{ring.size} accounts</span>
                    </td>
                    <td>
                      <MoneyFlow accounts={ring.accounts} amounts={ring.amounts} closed />
                    </td>
                    <td className="table__num">{money(ring.openingAmount)}</td>
                    <td className="table__num">{percentOf(ring.retention)}</td>
                    <td className="table__num nowrap">{duration(ring.windowHours)}</td>
                    <td className="table__num">{ring.distinctBanks}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>

          <p className="xs faint mt-4">
            Detection runs four separate Cypher statements, one per ring size. CognoDB cannot
            express a cycle with a variable-length pattern — it silently returns nothing — so each
            length is written out longhand. Rotations are collapsed so a four-account ring appears
            once, not four times.
          </p>
        </>
      ) : (
        <EmptyState title="Nothing found — which is the good outcome" icon="ring">
          No money left an account here and found its way back.
        </EmptyState>
      )}
    </>
  );
}
