import {
  AccountLink,
  Callout,
  Card,
  EmptyState,
  FindingIntro,
  HowToRead,
  MeteredValue,
  SectionHead,
  StatCard,
  StatGrid,
  TableWrap,
  Term,
} from "@/components/ui";
import { STRUCTURING_FLOOR, STRUCTURING_THRESHOLD } from "@/lib/domain";
import { accountAge, duration, money, moneyShort, thousands } from "@/lib/format";
import { getStructuringClusters } from "@/lib/services";
import { FINDINGS } from "@/lib/wording";

export const runtime = "nodejs";
export const revalidate = 60;

export const metadata = {
  title: "Deposits kept under the limit",
  description:
    "Many smaller deposits, each just below the amount a bank must report, all landing in one account — structuring.",
};

export default async function StructuringPage() {
  const clusters = await getStructuringClusters();

  const totalValue = clusters.reduce((sum, c) => sum + c.total, 0);
  const totalSenders = clusters.reduce((sum, c) => sum + c.senders, 0);
  const peakSenders = Math.max(...clusters.map((c) => c.senders), 1);

  return (
    <>
      <FindingIntro
        copy={FINDINGS.structuring}
        count={clusters.length}
        countLabel="receiving account"
      />

      <HowToRead
        steps={[
          {
            label: "Each row is one receiving account",
            text: (
              <>
                — the <Term word="collector">account everything was paid into</Term>. The accounts
                that paid it are listed further down.
              </>
            ),
          },
          {
            label: "Average",
            text: (
              <>
                is the typical deposit. Compare it to the {money(STRUCTURING_THRESHOLD)}{" "}
                <Term word="threshold">reporting limit</Term> — the closer it sits without crossing,
                the more deliberate it looks.
              </>
            ),
          },
          {
            label: "Window",
            text: <>is how long the whole set of deposits took. Days, not months, is the signal.</>,
          },
        ]}
      />

      <StatGrid label="Summary">
        <StatCard
          label="Accounts receiving"
          value={clusters.length}
          tone={clusters.length > 0 ? "danger" : undefined}
          meta={`${thousands(totalSenders)} different accounts paid into them`}
        />
        <StatCard label="Total received" value={moneyShort(totalValue)} meta="added up" />
        <StatCard
          label="Reporting limit"
          value={money(STRUCTURING_THRESHOLD)}
          meta="every deposit stays under this"
        />
      </StatGrid>

      <div className="mt-4">
        <Callout tone="muted" title="This one is not a graph problem, and that is the point">
          This pattern is found by grouping and counting, which an ordinary table-based database
          does perfectly well — claiming otherwise would be dishonest. It belongs here because it
          sits beside the graph findings: the same receiving account often also turns up in a money
          loop or a chain, and seeing all three against one account is what turns a suspicion into
          a case.
        </Callout>
      </div>

      {clusters.length > 0 ? (
        <>
          <section className="section">
            <SectionHead title="Accounts money was paid into" hint="largest total first" />
            <TableWrap>
              <thead>
                <tr>
                  <th>Received into</th>
                  <th className="right">Paid in by</th>
                  <th className="right">Payments</th>
                  <th className="right">Average</th>
                  <th className="right">Total</th>
                  <th className="right">Over</th>
                </tr>
              </thead>
              <tbody>
                {clusters.map((cluster) => (
                  <tr key={cluster.collectorId}>
                    <td>
                      <AccountLink id={cluster.collectorId} />
                      <span className="table__sub">
                        <span className="eco">{cluster.bankCode}</span>{" "}
                        {accountAge(cluster.ageDays)}
                      </span>
                    </td>
                    <td className="table__num">
                      <MeteredValue value={cluster.senders} total={peakSenders} width={54} />
                    </td>
                    <td className="table__num">{cluster.deposits}</td>
                    <td className="table__num">{money(cluster.average)}</td>
                    <td className="table__num">
                      <strong>{money(cluster.total)}</strong>
                    </td>
                    <td className="table__num nowrap">{duration(cluster.windowHours)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </section>

          <section className="section">
            <SectionHead title="Who paid them" hint="the accounts behind each total" />
            <div className="two-col">
              {clusters.map((cluster) => (
                <Card
                  key={`senders-${cluster.collectorId}`}
                  title={`Into ${cluster.collectorId}`}
                  hint={`${cluster.senders} accounts`}
                >
                  <div className="row row--wrap row--tight">
                    {cluster.senderIds.map((senderId) => (
                      <AccountLink key={senderId} id={senderId} />
                    ))}
                  </div>
                  <p className="xs faint mt-4">
                    Every deposit between {money(STRUCTURING_FLOOR)} and {money(STRUCTURING_THRESHOLD)}, all
                    inside {duration(cluster.windowHours)}. Average {money(cluster.average)} —{" "}
                    {Math.round(
                      ((STRUCTURING_THRESHOLD - cluster.average) / STRUCTURING_THRESHOLD) * 100,
                    )}
                    % below the threshold.
                  </p>
                </Card>
              ))}
            </div>
          </section>
        </>
      ) : (
        <EmptyState title="Nothing found — which is the good outcome" icon="check">
          No account here received a batch of deposits deliberately kept under the reporting limit.
        </EmptyState>
      )}
    </>
  );
}
