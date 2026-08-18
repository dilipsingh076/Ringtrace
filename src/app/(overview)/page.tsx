import Link from "next/link";

import {
  AccountLink,
  Badge,
  Callout,
  EmptyState,
  MoneyFlow,
  Rank,
  ScoreBadge,
  SectionHead,
  SeverityBar,
  StatCard,
  StatGrid,
  TableWrap,
  Term,
} from "@/components/ui";
import { accountAge, duration, hopLabel, money, moneyShort, percentOf, ringHref, thousands } from "@/lib/format";
import { getDashboard, getProximityToConfirmed } from "@/lib/services";

// Bolt needs a TCP socket, so this page must run on the Node runtime.
export const runtime = "nodejs";

/**
 * Incremental Static Regeneration.
 *
 * The transaction graph only changes when the seed script runs, so serving this
 * page from cache and regenerating it in the background every 60 seconds is
 * strictly better than running seven detection queries per request against a
 * burstable 0.5 vCPU instance.
 */
export const revalidate = 60;

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  // Independent reads — fetched concurrently.
  const [d, proximity] = await Promise.all([getDashboard(), getProximityToConfirmed()]);
  const { summary, rings, identityClusters, layering, structuring } = d;

  const criticalRings = rings.filter((r) => r.band === "critical").length;
  // Row limits live here so the captions can be derived from them rather than
  // repeating a literal that can fall out of step with the slice.
  const topRings = rings.slice(0, 5);
  const topProximity = proximity.slice(0, 8);
  const topClusters = identityClusters.slice(0, 4);

  return (
    <>
      <div className="page-head">
        <div className="page-head__top">
          <div>
            <h1 className="page-title">What we found today</h1>
            <p className="page-subtitle">
              Every account, the payments between them, and the suspicious shapes those payments
              make. Each finding comes from following the money from account to account — not from
              checking transactions one at a time, which is how these patterns stay hidden.
            </p>
          </div>
        </div>
      </div>

      <StatGrid label="Portfolio summary">
        <StatCard
          label="Accounts monitored"
          value={thousands(summary.accounts)}
          meta={`${thousands(summary.customers)} people across ${summary.banks} banks`}
          href="/accounts"
        />
        <StatCard
          label="Payments checked"
          value={thousands(summary.transfers)}
          meta={`${moneyShort(summary.totalValue)} moved in the period`}
        />
        <StatCard
          label="Money loops found"
          value={rings.length}
          tone={criticalRings > 0 ? "danger" : undefined}
          meta={`${criticalRings} need attention now`}
          href="/rings"
        />
        <StatCard
          label="Accounts caught up in something"
          value={thousands(d.flaggedAccountCount)}
          tone="accent"
          meta={`${Math.round((d.flaggedAccountCount / Math.max(1, summary.accounts)) * 100)}% of the portfolio`}
        />
      </StatGrid>

      {/* --- Findings by type --- */}
      <section className="section">
        <SectionHead title="Four things we look for" hint="each is a different way of hiding money" />
        <div className="stat-grid">
          <StatCard
            label="Money that came back"
            value={rings.length}
            meta="it left an account and returned"
            href="/rings"
            tone={rings.length > 0 ? "danger" : undefined}
          />
          <StatCard
            label="One person, many accounts"
            value={identityClusters.length}
            meta="same phone or address, different names"
            href="/identity"
          />
          <StatCard
            label="Moved along a chain"
            value={layering.length}
            meta="passed quickly through several accounts"
            href="/layering"
          />
          <StatCard
            label="Deposits under the limit"
            value={structuring.length}
            meta="kept just below the reportable amount"
            href="/structuring"
          />
        </div>
      </section>

      {d.severity.length > 0 && (
        <section className="section">
          <div className="card">
            <div className="card__head">
              <span className="card__title">Open cases, by how serious they are</span>
              <span className="section__hint">
                {summary.cases} cases · <Link href="/cases">view all</Link>
              </span>
            </div>
            <div className="card__body">
              <SeverityBar breakdown={d.severity} />
            </div>
          </div>
        </section>
      )}

      {/* --- The headline finding --- */}
      <section className="section">
        <SectionHead
          title="The most suspicious money loops"
          hint={
            <>
              most suspicious first · <Link href="/rings">see all {rings.length}</Link>
            </>
          }
        />

        {topRings.length > 0 ? (
          <TableWrap>
            <thead>
              <tr>
                <th style={{ width: 40 }}>#</th>
                <th>Score</th>
                <th>How the money moved</th>
                <th className="right">Amount</th>
                <th className="right">Closed in</th>
              </tr>
            </thead>
            <tbody>
              {topRings.map((ring, index) => (
                <tr key={ring.id}>
                  <td>
                    <Rank index={index + 1} />
                  </td>
                  <td style={{ minWidth: 120 }}>
                    <Link href={ringHref(ring.id)} style={{ display: "inline-block" }}>
                      <ScoreBadge score={ring.score} band={ring.band} />
                    </Link>
                    <span className="table__sub">
                      {ring.size} accounts · {percentOf(ring.retention)} kept
                    </span>
                  </td>
                  <td>
                    <MoneyFlow accounts={ring.accounts} amounts={ring.amounts} closed />
                  </td>
                  <td className="table__num">{money(ring.openingAmount)}</td>
                  <td className="table__num nowrap">{duration(ring.windowHours)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        ) : (
          <EmptyState title="No circular flows detected" icon="ring">
            No money left an account here and found its way back. That is the outcome you want.
          </EmptyState>
        )}
      </section>

      {/* --- Why this needs a graph --- */}
      <section className="section">
        <Callout tone="muted" title="Why an ordinary database would miss this">
          A loop is money leaving an account and coming back through other accounts. To find one
          you have to follow payment after payment and notice you have arrived back where you
          started — the <em>shape</em> is the evidence, not any single payment. Reading
          transactions one row at a time can never see it, however many rows you read.{" "}
          <Link className="inline-link" href="/rings">
            See the loops and how each was scored →
          </Link>
        </Callout>
      </section>

      {/* --- Proximity to a confirmed mule --- */}
      {proximity.length > 0 && (
        <section className="section">
          <SectionHead
            title="Clean accounts that took money from a known bad one"
            hint="following payments outward from confirmed cases"
          />
          <TableWrap>
            <thead>
              <tr>
                <th>Account</th>
                <th>How far</th>
                <th>How the money reached them</th>
              </tr>
            </thead>
            <tbody>
              {topProximity.map((row) => (
                <tr key={row.accountId}>
                  <td>
                    <AccountLink id={row.accountId} />
                    <span className="table__sub">
                      {row.role} · {row.bankCode} · {accountAge(row.ageDays)}
                    </span>
                  </td>
                  <td className="nowrap">
                    <Badge tone={row.hops === 1 ? "critical" : "neutral"}>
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
            Nothing is wrong with these accounts on their own. They are listed because money
            reached them from an account already confirmed as a{" "}
            <Term word="mule">borrowed account used to move dirty money</Term> — which is the
            everyday question someone asks before approving a payment.
          </p>
        </section>
      )}

      {/* --- Cross-check panel --- */}
      {(identityClusters.length > 0 || structuring.length > 0) && (
        <div className="split mt-5">
          {identityClusters.length > 0 && (
            <section>
              <SectionHead
                title="Accounts linked, but never paying each other"
                hint={`top ${topClusters.length} of ${identityClusters.length}`}
              />
              <TableWrap minWidth={320}>
                <thead>
                  <tr>
                    <th>Score</th>
                    <th>Shares</th>
                    <th className="right">Accounts</th>
                  </tr>
                </thead>
                <tbody>
                  {topClusters.map((cluster) => (
                    <tr key={`${cluster.via}-${cluster.id}`}>
                      <td>
                        <ScoreBadge score={cluster.score} band={cluster.band} />
                      </td>
                      <td>
                        <Badge tone={cluster.via === "device" ? "accent" : "neutral"}>
                          {cluster.via === "device" ? "a phone" : "an address"}
                        </Badge>
                        <span className="table__sub mono">{cluster.label}</span>
                      </td>
                      <td className="table__num">{cluster.accountIds.length}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </section>
          )}

          {structuring.length > 0 && (
            <section>
              <SectionHead title="Deposits kept under the limit" hint="where they landed" />
              <TableWrap minWidth={320}>
                <thead>
                  <tr>
                    <th>Paid into</th>
                    <th className="right">Payers</th>
                    <th className="right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {structuring.map((cluster) => (
                    <tr key={cluster.collectorId}>
                      <td>
                        <AccountLink id={cluster.collectorId} />
                        <span className="table__sub">
                          avg {money(cluster.average)} · {duration(cluster.windowHours)}
                        </span>
                      </td>
                      <td className="table__num">{cluster.senders}</td>
                      <td className="table__num">{money(cluster.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </section>
          )}
        </div>
      )}
    </>
  );
}
