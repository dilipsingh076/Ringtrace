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
import { duration, money, percentOf } from "@/lib/format";
import { getLayeringChains } from "@/lib/services";
import { FINDINGS } from "@/lib/wording";

export const runtime = "nodejs";
export const revalidate = 60;

export const metadata = {
  title: "Money moved along a chain",
  description: "Large sums passing quickly through several accounts in a row — layering.",
};

export default async function LayeringPage() {
  const chains = await getLayeringChains();

  const fastest = chains.reduce<number | null>(
    (min, c) => (min === null || c.windowHours < min ? c.windowHours : min),
    null,
  );
  const largest = chains.reduce((max, c) => Math.max(max, c.openingAmount), 0);

  // Describe the chains that were actually returned rather than asserting the
  // query's bounds. A hard-coded "3 to 5 accounts" is a claim that can silently
  // stop being true the moment the data or the query changes.
  const lengths = chains.map((c) => c.hops);
  const shortest = lengths.length > 0 ? Math.min(...lengths) : 0;
  const longest = lengths.length > 0 ? Math.max(...lengths) : 0;
  const lengthMeta =
    lengths.length === 0
      ? "none found"
      : shortest === longest
        ? `each ${shortest} steps long`
        : `${shortest} to ${longest} steps long`;

  return (
    <>
      <FindingIntro copy={FINDINGS.layering} count={chains.length} countLabel="chain" />

      <HowToRead
        steps={[
          { label: "Each row is one chain.", text: <>Read it left to right — that is the order the money moved.</> },
          { label: "In and Out", text: <>are the first and last amounts. The gap is what the accounts in between kept.</> },
          {
            label: "Kept",
            text: (
              <>
                is how much of the original sum was still moving at the end. A high figure is worse:
                someone shifting money wants to keep it, while a real business takes a real cut.
              </>
            ),
          },
          {
            label: "Score",
            text: <>rates how much this looks like laundering rather than normal business. Higher is more suspicious.</>,
          },
        ]}
      />

      <StatGrid label="Summary">
        <StatCard label="Chains found" value={chains.length} meta={lengthMeta} />
        <StatCard
          label="Largest sum"
          value={money(largest)}
          tone={largest > 0 ? "danger" : undefined}
          meta="entering a chain"
        />
        <StatCard
          label="Quickest chain"
          value={fastest === null ? "—" : duration(fastest)}
          meta="first payment to last"
        />
      </StatGrid>

      <div className="mt-4">
        <Callout title="Why finding this needs a graph database">
          Three things must hold along a chain whose length is not known in advance: the first
          payment is large, every payment after it is smaller than the last <em>but only slightly</em>,
          and the whole chain finishes inside a tight window. Checking a rule at every step of a
          path of unknown depth is the part a normal table-based database handles badly — you
          cannot write the query without already knowing how many accounts are involved.
        </Callout>
      </div>

      {chains.length > 0 ? (
        <>
          <div className="mt-5">
            <TableWrap>
              <thead>
                <tr>
                  <th style={{ width: 40 }}>#</th>
                  <th>Score</th>
                  <th>The chain</th>
                  <th className="right">In</th>
                  <th className="right">Out</th>
                  <th className="right">Kept</th>
                  <th className="right">Took</th>
                </tr>
              </thead>
              <tbody>
                {chains.map((chain, index) => (
                  <tr key={chain.id}>
                    <td>
                      <Rank index={index + 1} />
                    </td>
                    <td>
                      <ScoreBadge score={chain.score} band={chain.band} />
                      <span className="table__sub">{chain.hops} <Term word="hop">steps</Term></span>
                    </td>
                    <td>
                      <MoneyFlow accounts={chain.accounts} amounts={chain.amounts} />
                    </td>
                    <td className="table__num">{money(chain.openingAmount)}</td>
                    <td className="table__num">{money(chain.closingAmount)}</td>
                    <td className="table__num">{percentOf(chain.retention)}</td>
                    <td className="table__num nowrap">{duration(chain.windowHours)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>

          <p className="xs faint mt-4">
            A long chain also contains shorter ones inside it — a five-account chain holds three
            three-account chains — so the database returns many more rows than there are real
            findings. Only the longest chain from each starting account is listed here, because
            that is the one worth investigating.
          </p>
        </>
      ) : (
        <EmptyState title="Nothing found — which is the good outcome" icon="check">
          No large sum was passed along a chain of accounts here.
        </EmptyState>
      )}
    </>
  );
}
