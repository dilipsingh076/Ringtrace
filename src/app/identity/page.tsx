import {
  AccountLink,
  Badge,
  Callout,
  Card,
  EmptyState,
  FindingIntro,
  HowToRead,
  ScoreBadge,
  SectionHead,
  SignalBreakdown,
  StatCard,
  StatGrid,
  TableWrap,
  Term,
} from "@/components/ui";
import { IDENTITY_MIN_CUSTOMERS } from "@/lib/domain";
import { getIdentityClusters } from "@/lib/services";
import { FINDINGS } from "@/lib/wording";

export const runtime = "nodejs";
export const revalidate = 60;

export const metadata = {
  title: "One person, many accounts",
  description:
    "Accounts belonging to different customers but used from the same phone or address — shared identity.",
};

export default async function IdentityPage() {
  const clusters = await getIdentityClusters();

  const isolated = clusters.filter((c) => c.internalTransfers === 0);
  const devices = clusters.filter((c) => c.via === "device");
  const topFindings = clusters.slice(0, 6);

  return (
    <>
      <FindingIntro copy={FINDINGS.identity} count={clusters.length} countLabel="group" />

      <HowToRead
        steps={[
          {
            label: "Each row is a group of accounts",
            text: <>that share one phone or one address, even though they belong to different customers.</>,
          },
          {
            label: "Payments between them",
            text: (
              <>
                is the column that matters most, and it works backwards from what you would expect —
                see the note below.
              </>
            ),
          },
          {
            label: "Banks",
            text: (
              <>
                counts how many different banks the group spans. Spreading accounts across banks
                makes them harder for any single bank to spot.
              </>
            ),
          },
        ]}
      />

      <StatGrid label="Summary">
        <StatCard
          label="Groups found"
          value={clusters.length}
          meta={`${IDENTITY_MIN_CUSTOMERS} or more customers sharing one`}
        />
        <StatCard
          label="Sharing a phone"
          value={devices.length}
          meta={`${clusters.length - devices.length} sharing an address`}
        />
        <StatCard
          label="Never pay each other"
          value={isolated.length}
          tone={isolated.length > 0 ? "danger" : undefined}
          meta="the phone is the only thing linking them"
        />
      </StatGrid>

      <div className="mt-4">
        <Callout title="The surprising part: no payments between them is worse, not better">
          A family sharing one tablet <em>also sends each other money</em> — birthday transfers,
          splitting a bill. That is normal, and it is the most common false alarm on this page. A
          group that shares a phone but has <strong>never</strong> sent each other anything is far
          more worrying, because then the phone is the only thing connecting them at all. That is
          what one person quietly running several <Term word="mule">borrowed accounts</Term> looks
          like — so &ldquo;never pay each other&rdquo; counts for the most in the score.
        </Callout>
      </div>

      {clusters.length > 0 ? (
        <>
          <section className="section">
            <SectionHead title="Groups found" hint="most suspicious first" />
            <TableWrap>
              <thead>
                <tr>
                  <th>Score</th>
                  <th>What they share</th>
                  <th className="right">Customers</th>
                  <th className="right">Accounts</th>
                  <th className="right">Payments between them</th>
                  <th className="right">Banks</th>
                </tr>
              </thead>
              <tbody>
                {clusters.map((cluster) => (
                  <tr key={`${cluster.via}-${cluster.id}`}>
                    <td>
                      <ScoreBadge score={cluster.score} band={cluster.band} />
                    </td>
                    <td>
                      <div className="row row--tight">
                        <Badge tone={cluster.via === "device" ? "accent" : "neutral"}>
                          {cluster.via === "device" ? "same phone" : "same address"}
                        </Badge>
                        <span className="mono xs">{cluster.label}</span>
                      </div>
                      <span className="table__sub">{cluster.detail}</span>
                    </td>
                    <td className="table__num">{cluster.customers}</td>
                    <td className="table__num">{cluster.accountIds.length}</td>
                    <td className="table__num">
                      {cluster.internalTransfers === 0 ? (
                        <Badge tone="critical">none</Badge>
                      ) : (
                        cluster.internalTransfers
                      )}
                    </td>
                    <td className="table__num">{cluster.distinctBanks}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </section>

          {/* --- Working, for the top findings --- */}
          <section className="section">
            <SectionHead title="Why these scored the way they did" hint="every point explained" />
            <div className="two-col">
              {topFindings.map((cluster) => (
                <Card
                  key={`detail-${cluster.via}-${cluster.id}`}
                  title={`${cluster.via === "device" ? "Shared phone" : "Shared address"} · ${cluster.label}`}
                  hint={`${cluster.score}/100`}
                >
                  <SignalBreakdown signals={cluster.signals} />
                  <div className="mt-5">
                    <span className="fact__label">Accounts</span>
                    <div className="row row--wrap row--tight">
                      {cluster.accountIds.map((accountId) => (
                        <AccountLink key={accountId} id={accountId} />
                      ))}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </section>

          <p className="xs faint mt-4">
            Scoring needs three things the grouping query does not return: how old the member
            accounts are, which banks they sit at, and whether members ever pay each other. All
            three are fetched once for every group at the same time and split up in memory —
            about fifty separate database round-trips avoided.
          </p>
        </>
      ) : (
        <EmptyState title="Nothing found — which is the good outcome" icon="check">
          No phone or address here is shared by three or more different customers.
        </EmptyState>
      )}
    </>
  );
}
