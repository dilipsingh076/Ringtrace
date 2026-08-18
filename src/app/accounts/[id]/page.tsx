import Link from "next/link";
import { notFound } from "next/navigation";

import { GraphView } from "@/components/graph/GraphView";
import {
  AccountLink,
  Badge,
  Breadcrumb,
  Callout,
  Card,
  CaseStatusBadge,
  CustomerLink,
  DetailRow,
  EmptyState,
  MoneyFlow,
  RoleBadge,
  SectionHead,
  SeverityBadge,
  StatCard,
  StatGrid,
  StatusBadge,
  TableWrap,
} from "@/components/ui";
import { accountAge, hopLabel, money, moneyExact, prettyDate, ringHref } from "@/lib/format";
import { getAccount } from "@/lib/services";

export const runtime = "nodejs";
export const revalidate = 60;

/**
 * Metadata — and the existence check.
 *
 * `notFound()` runs here so the 404 status is set before the streaming shell is
 * flushed. `getAccount` is wrapped in React `cache()`, so this costs no extra
 * database work.
 */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = await getAccount(decodeURIComponent(id));
  if (!view) notFound();
  return {
    title: view.detail.id,
    description: `${view.detail.role} account at ${view.detail.bankName ?? view.detail.bankCode}.`,
  };
}

export default async function AccountDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = await getAccount(decodeURIComponent(id));
  if (!view) notFound();

  const account = view.detail;
  const netFlow = view.inboundTotal - view.outboundTotal;
  const recent = view.movements.slice(0, 25);

  return (
    <>
      <Breadcrumb
        items={[
          { label: "Overview", href: "/" },
          { label: "Accounts", href: "/accounts" },
          { label: account.id, mono: true },
        ]}
      />

      <div className="page-head">
        <div className="page-head__top">
          <div>
            <div className="row row--tight row--wrap mb-4">
              <RoleBadge role={account.role} />
              <StatusBadge status={account.status} />
              <Badge tone="neutral">{account.bankName ?? account.bankCode}</Badge>
              <span className="xs faint">{accountAge(account.ageDays)}</span>
            </div>
            <h1 className="page-title mono">{account.id}</h1>
            <p className="page-subtitle">
              {account.displayName} · reference <span className="mono">{account.reference}</span> ·
              opened {prettyDate(account.opened)}
            </p>
          </div>
        </div>
      </div>

      {/* --- Why an analyst is on this page --- */}
      {(view.ringIds.length > 0 || view.clusterIds.length > 0 || view.cases.length > 0) && (
        <div className="mb-4">
          <Callout tone="danger" title="This account appears in active findings">
            <div className="row row--wrap row--tight mt-4">
              {view.ringIds.map((ringId) => (
                <Link className="button" key={ringId} href={ringHref(ringId)}>
                  Circular flow
                </Link>
              ))}
              {view.clusterIds.length > 0 && (
                <Link className="button" href="/identity">
                  {view.clusterIds.length} shared-identity cluster
                  {view.clusterIds.length === 1 ? "" : "s"}
                </Link>
              )}
              {view.cases.length > 0 && (
                <Link className="button" href="/cases">
                  {view.cases.length} open case{view.cases.length === 1 ? "" : "s"}
                </Link>
              )}
            </div>
          </Callout>
        </div>
      )}

      <StatGrid label="Account activity">
        <StatCard
          label="Money in"
          value={money(view.inboundTotal)}
          meta={`${view.inboundCount} payments received`}
        />
        <StatCard
          label="Money out"
          value={money(view.outboundTotal)}
          meta={`${view.outboundCount} payments sent`}
        />
        <StatCard
          label="Net position"
          value={money(Math.abs(netFlow))}
          tone={Math.abs(netFlow) < view.inboundTotal * 0.1 ? "danger" : undefined}
          meta={
            netFlow >= 0
              ? "retained over the period"
              : "paid out more than it received"
          }
        />
        <StatCard
          label="Counterparties"
          value={new Set(view.movements.map((m) => m.counterparty)).size}
          meta="distinct accounts"
        />
      </StatGrid>

      {view.inboundTotal > 0 && Math.abs(netFlow) < view.inboundTotal * 0.1 && (
        <div className="mt-4">
          <Callout title="Almost nothing stayed here">
            This account paid out {money(view.outboundTotal)} of the {money(view.inboundTotal)} it
            received — it retained under 10%. Accounts that hold nothing are conduits, not
            destinations.
          </Callout>
        </div>
      )}

      <div className="split mt-5">
        <div className="stack">
          <section>
            <SectionHead
              title="Who this account pays, and who pays it"
              hint="each dot is an account · each arrow is a payment"
            />
            <p className="xs faint mb-4">
              Drag the background to move around, scroll to zoom, and click a dot to open that
              account. Hover any dot for who holds it.
            </p>
            <GraphView
              src={`/api/graph/account/${encodeURIComponent(account.id)}`}
              ariaLabel={`Payment counterparties for account ${account.id}`}
              height={420}
              legend={[
                { colour: "var(--accent)", label: "The account you are viewing" },
                { colour: "var(--sev-critical)", label: "Already has an open case" },
                { colour: "var(--sev-low)", label: "A shop, employer or utility" },
                { colour: "var(--text-faint)", label: "A personal account, nothing flagged" },
              ]}
            />
          </section>

          <section>
            <SectionHead
              title="Recent payments"
              hint={`${view.movements.length} total · newest first`}
            />
            {recent.length > 0 ? (
              <TableWrap>
                <thead>
                  <tr>
                    <th>Direction</th>
                    <th>Counterparty</th>
                    <th className="right">Amount</th>
                    <th>When</th>
                    <th>Channel</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((movement) => (
                    <tr key={movement.reference}>
                      <td>
                        <Badge tone={movement.direction === "in" ? "ok" : "neutral"}>
                          {movement.direction === "in" ? "received" : "sent"}
                        </Badge>
                      </td>
                      <td>
                        {movement.counterparty && <AccountLink id={movement.counterparty} />}
                        <span className="table__sub">{movement.counterpartyRole}</span>
                      </td>
                      <td className="table__num">{moneyExact(movement.amount)}</td>
                      <td className="nowrap xs muted">{prettyDate(movement.ts)}</td>
                      <td className="xs muted">{movement.channel}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            ) : (
              <EmptyState title="No payments recorded" icon="wallet" tone="neutral">
                This account has no transfers in the monitoring period.
              </EmptyState>
            )}
          </section>

          {view.downstream.length > 0 && (
            <section>
              <SectionHead
                title="Where the money goes next"
                hint="following the payments onward"
              />
              <TableWrap>
                <thead>
                  <tr>
                    <th>Account reached</th>
                    <th>Distance</th>
                    <th>Route</th>
                  </tr>
                </thead>
                <tbody>
                  {view.downstream.slice(0, 15).map((row) => (
                    <tr key={row.accountId}>
                      <td>
                        <AccountLink id={row.accountId} />
                        <span className="table__sub">{row.role}</span>
                      </td>
                      <td className="nowrap">
                        <Badge tone={row.hops === 1 ? "accent" : "neutral"}>
                          {hopLabel(row.hops)}
                        </Badge>
                      </td>
                      <td>
                        <MoneyFlow accounts={row.chain} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
              <p className="xs faint mt-4">
                This is the traversal an analyst wants: not &ldquo;who did this account pay&rdquo;
                but &ldquo;where does the money end up, two or three steps on&rdquo;.
              </p>
            </section>
          )}
        </div>

        <div className="stack">
          <Card title="Account details">
            <div className="detail-list">
              <DetailRow label="Bank">
                {account.bankName ?? account.bankCode}
                {account.bankCountry && <span className="faint"> · {account.bankCountry}</span>}
              </DetailRow>
              <DetailRow label="Reference">
                <span className="mono xs">{account.reference}</span>
              </DetailRow>
              <DetailRow label="Role">
                <RoleBadge role={account.role} />
              </DetailRow>
              <DetailRow label="Status">
                <StatusBadge status={account.status} />
              </DetailRow>
              <DetailRow label="Opened">{prettyDate(account.opened)}</DetailRow>
              <DetailRow label="Age">{accountAge(account.ageDays)}</DetailRow>
            </div>
          </Card>

          <Card title="Holders" hint={String(view.holders.length)}>
            <div className="detail-list">
              {view.holders.length > 0 ? (
                view.holders.map((holder) => (
                  <div className="detail-row" key={holder.id}>
                    <span className="detail-row__key">
                      <CustomerLink id={holder.id} name={holder.name} />
                      <span className="table__sub">{holder.occupation}</span>
                    </span>
                    <span className="detail-row__value xs">
                      <Badge tone={holder.riskRating === "high" ? "critical" : "neutral"}>
                        {holder.riskRating}
                      </Badge>
                      <span className="table__sub">KYC {holder.kycLevel}</span>
                    </span>
                  </div>
                ))
              ) : (
                <p className="small muted">No holder on record — this is a business account.</p>
              )}
            </div>
          </Card>

          {view.cases.length > 0 && (
            <Card title="Cases" hint={String(view.cases.length)} bodyless>
              <TableWrap flush minWidth={0}>
                <tbody>
                  {view.cases.map((caseRow) => (
                    <tr key={caseRow.id}>
                      <td>
                        <span className="xs">{caseRow.kind}</span>
                        <span className="table__sub mono">
                          {caseRow.id} · {prettyDate(caseRow.raised)}
                        </span>
                      </td>
                      <td className="right nowrap">
                        <SeverityBadge severity={caseRow.severity} dot={false} />
                        <span className="table__sub">
                          <CaseStatusBadge status={caseRow.status} />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
