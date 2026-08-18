import { notFound } from "next/navigation";

import { GraphView } from "@/components/graph/GraphView";
import {
  AccountLink,
  Badge,
  Breadcrumb,
  Callout,
  Card,
  CustomerLink,
  MoneyFlow,
  ScoreBadge,
  ScoreBar,
  SectionHead,
  SignalBreakdown,
  TableWrap,
} from "@/components/ui";
import { accountAge, duration, money, percentOf, prettyDate } from "@/lib/format";
import { getRing, getRings } from "@/lib/services";

export const runtime = "nodejs";
export const revalidate = 60;

/**
 * Prerender every detected ring.
 *
 * Ring ids are derived from account membership, so they are known once detection
 * has run — which means the whole set can be built at deploy time and served as
 * static HTML. `dynamicParams` stays true so a ring that appears after the build
 * still renders on demand rather than 404ing.
 */
export async function generateStaticParams() {
  const rings = await getRings();
  return rings.map((ring) => ({ id: ring.id }));
}

export const dynamicParams = true;

/**
 * Metadata — and the existence check.
 *
 * `notFound()` is called here rather than only in the page body because a route
 * with a loading boundary above it flushes the shell, and with it the HTTP status,
 * before the body finishes. Metadata resolves before the response is committed, so
 * throwing here produces a real 404. `getRing` is wrapped in React `cache()`, so
 * this costs no extra database work.
 */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = await getRing(decodeURIComponent(id));
  if (!view) notFound();
  return {
    title: `Ring of ${view.ring.size} · score ${view.ring.score}`,
    description: `Circular flow of ${money(view.ring.openingAmount)} across ${view.ring.size} accounts.`,
  };
}

export default async function RingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = await getRing(decodeURIComponent(id));
  if (!view) notFound();

  const { ring, accounts } = view;
  const flaggedAccounts = accounts.filter((a) => a.status !== "active");

  return (
    <>
      <Breadcrumb
        items={[
          { label: "Overview", href: "/" },
          { label: "Money that came back", href: "/rings" },
          { label: `A loop of ${ring.size} accounts` },
        ]}
      />

      <div className="page-head">
        <div className="page-head__top">
          <div>
            <div className="row row--tight row--wrap mb-4">
              <ScoreBadge score={ring.score} band={ring.band} />
              <Badge tone="neutral">{ring.size} accounts</Badge>
              <Badge tone="neutral">{ring.distinctBanks} banks</Badge>
            </div>
            <h1 className="page-title">
              {money(ring.openingAmount)} moved in a circle
            </h1>
            <p className="page-subtitle">
              {percentOf(ring.retention)} of the largest single payment made it all the way round,
              and the whole loop closed in {duration(ring.windowHours)}. The newest account involved
              had been open just {ring.youngestAccountDays} days.
            </p>
          </div>
        </div>
      </div>

      {/* --- The evidence, first --- */}
      <section className="section">
        <SectionHead title="How the money moved" hint="follow it round the loop" />
        <div className="card">
          <div className="card__body">
            <MoneyFlow accounts={ring.accounts} amounts={ring.amounts} closed />
            <div className="facts mt-5">
              <div>
                <span className="fact__label">Largest payment</span>
                <span className="fact__value">{money(ring.amounts[0] ?? 0)}</span>
              </div>
              <div>
                <span className="fact__label">Came back</span>
                <span className="fact__value">
                  {money(ring.amounts[ring.amounts.length - 1] ?? 0)}
                </span>
              </div>
              <div>
                <span className="fact__label">Taken along the way</span>
                <span className="fact__value">
                  {money((ring.amounts[0] ?? 0) - (ring.amounts[ring.amounts.length - 1] ?? 0))}
                </span>
              </div>
              <div>
                <span className="fact__label">Time taken</span>
                <span className="fact__value">{duration(ring.windowHours)}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="split mt-5">
        <div className="stack">
          {/* --- Score working --- */}
          <Card title="Why we think this is suspicious" hint={`${ring.score} of 100`}>
            <ScoreBar score={ring.score} band={ring.band} />
            <div className="mt-5">
              <SignalBreakdown signals={ring.signals} />
            </div>
          </Card>

          {/* --- Graph --- */}
          <section>
            <SectionHead
              title="The loop, drawn"
              hint="each dot is an account · each arrow is a payment"
            />
            <p className="xs faint mb-4">
              Drag the background to move around, scroll to zoom, drag a dot to pull it out of the
              way, and click a dot to open that account. Hover any dot for who holds it.
            </p>
            <GraphView
              src={`/api/graph/ring/${encodeURIComponent(ring.id)}`}
              ariaLabel={`Circular payment flow between ${ring.size} accounts`}
              height={420}
              layout="ring"
              legend={[
                { colour: "var(--sev-critical)", label: "Already has an open case" },
                { colour: "var(--text-faint)", label: "Nothing flagged yet" },
              ]}
            />
          </section>
        </div>

        <div className="stack">
          <Card title="The accounts, in order" hint="the order the money moved" bodyless>
            <TableWrap flush minWidth={0}>
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Bank</th>
                  <th className="right">Age</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account, index) => (
                  <tr key={account.id}>
                    <td>
                      <div className="row row--tight">
                        <span className="rank">{index + 1}</span>
                        <AccountLink id={account.id} />
                      </div>
                      <span className="table__sub">
                        {account.holders
                          .filter((h) => h.id)
                          .map((h) => h.name)
                          .join(", ") || "no holder on record"}
                      </span>
                    </td>
                    <td className="nowrap">
                      <span className="eco">{account.bankCode}</span>
                      <span className="table__sub">{account.bankName}</span>
                    </td>
                    <td className="table__num nowrap xs">{account.ageDays}d</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </Card>

          {flaggedAccounts.length > 0 && (
            <Callout tone="danger" title={`${flaggedAccounts.length} already restricted`}>
              {flaggedAccounts.map((a) => `${a.id} (${a.status})`).join(", ")} —{" "}
              {flaggedAccounts.length === 1 ? "this account is" : "these accounts are"} no longer
              fully active, so a control has already acted on it independently of this finding.
            </Callout>
          )}

          <Card title="Holders">
            <div className="detail-list">
              {accounts.flatMap((account) =>
                account.holders
                  .filter((h) => h.id)
                  .map((holder) => (
                    <div className="detail-row" key={`${account.id}-${holder.id}`}>
                      <span className="detail-row__key">
                        <CustomerLink id={holder.id!} name={holder.name ?? holder.id!} />
                      </span>
                      <span className="detail-row__value xs">
                        <Badge
                          tone={holder.riskRating === "high" ? "critical" : "neutral"}
                        >
                          {holder.riskRating ?? "unrated"}
                        </Badge>
                      </span>
                    </div>
                  )),
              )}
            </div>
          </Card>

          <Card title="At a glance">
            <div className="detail-list">
              <div className="detail-row">
                <span className="detail-row__key">Accounts</span>
                <span className="detail-row__value">{ring.size}</span>
              </div>
              <div className="detail-row">
                <span className="detail-row__key">Different banks</span>
                <span className="detail-row__value">{ring.distinctBanks}</span>
              </div>
              <div className="detail-row">
                <span className="detail-row__key">Money kept</span>
                <span className="detail-row__value">{percentOf(ring.retention)}</span>
              </div>
              <div className="detail-row">
                <span className="detail-row__key">Newest account</span>
                <span className="detail-row__value">{accountAge(ring.youngestAccountDays)}</span>
              </div>
              <div className="detail-row">
                <span className="detail-row__key">Opened</span>
                <span className="detail-row__value xs">
                  {prettyDate(accounts[0]?.opened ?? null)}
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
