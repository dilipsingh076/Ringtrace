import Link from "next/link";

import {
  AccountLink,
  Badge,
  EmptyState,
  FilterPills,
  PageHead,
  RoleBadge,
  StatusBadge,
  TableWrap,
} from "@/components/ui";
import { isAccountRole } from "@/lib/domain";
import { accountAge, roleLabel, thousands } from "@/lib/format";
import { ACCOUNTS_PER_PAGE, getAccountRoleFacets, listAccounts } from "@/lib/services";

export const runtime = "nodejs";
export const revalidate = 60;

export const metadata = { title: "All accounts" };

/** Preserve the active filters when paging. */
function pageHref(page: number, role?: string, flaggedOnly?: boolean): string {
  const params = new URLSearchParams();
  if (role) params.set("role", role);
  if (flaggedOnly) params.set("flagged", "true");
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/accounts?${query}` : "/accounts";
}

export default async function AccountsPage({
  searchParams,
}: {
  // searchParams is a Promise in Next 15 — awaiting it marks the route dynamic,
  // so filters work per request while the underlying data stays cached.
  searchParams: Promise<{ role?: string; flagged?: string; page?: string }>;
}) {
  const params = await searchParams;
  const role = isAccountRole(params.role) ? params.role : undefined;
  const flaggedOnly = params.flagged === "true";
  const requestedPage = Number.parseInt(params.page ?? "1", 10);

  // The role filter is built from the roles the graph actually contains, so it can
  // never offer an option that would match nothing.
  const [{ rows, total, page, pageCount }, roleFacets] = await Promise.all([
    listAccounts({
      role,
      flaggedOnly,
      page: Number.isNaN(requestedPage) ? 1 : requestedPage,
    }),
    getAccountRoleFacets(),
  ]);

  const firstShown = total === 0 ? 0 : (page - 1) * ACCOUNTS_PER_PAGE + 1;
  const lastShown = Math.min(page * ACCOUNTS_PER_PAGE, total);

  return (
    <>
      <PageHead
        title="All accounts"
        subtitle="Every account this tool watches. Open one to see who it pays, who pays it, any cases against it, and which of our findings it turns up in."
      >
        <FilterPills
          basePath="/accounts"
          paramName="role"
          active={role ?? null}
          options={[
            { value: null, label: "All types" },
            ...roleFacets.map((facet) => ({
              value: facet.value,
              label: `${roleLabel(facet.value)} · ${thousands(facet.count)}`,
            })),
          ]}
        />
        <div className="filters mt-4">
          <Link
            className="filter"
            href={pageHref(1, role)}
            aria-current={!flaggedOnly ? "true" : undefined}
          >
            All accounts
          </Link>
          <Link
            className="filter"
            href={pageHref(1, role, true)}
            aria-current={flaggedOnly ? "true" : undefined}
          >
            With an open case
          </Link>
        </div>
      </PageHead>

      {rows.length > 0 ? (
        <>
          <TableWrap>
            <thead>
              <tr>
                <th>Account</th>
                <th>Held by</th>
                <th>Bank</th>
                <th>Type</th>
                <th>Status</th>
                <th className="right">Open since</th>
                <th className="right">Cases</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((account) => (
                <tr key={account.id}>
                  <td>
                    <AccountLink id={account.id} />
                    <span className="table__sub mono">{account.reference}</span>
                  </td>
                  <td className="muted">{account.holderName ?? "—"}</td>
                  <td className="nowrap">
                    <span className="eco">{account.bankCode}</span>
                  </td>
                  <td>
                    <RoleBadge role={account.role} />
                  </td>
                  <td>
                    <StatusBadge status={account.status} />
                  </td>
                  <td className="table__num nowrap xs muted">{accountAge(account.ageDays)}</td>
                  <td className="table__num">
                    {account.caseCount > 0 ? (
                      <Badge tone="critical">{account.caseCount}</Badge>
                    ) : (
                      <span className="faint">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>

          {/* Pagination. Plain links, so it works without JavaScript. */}
          <div className="row row--wrap mt-4" style={{ justifyContent: "space-between" }}>
            <p className="xs faint">
              Showing {thousands(firstShown)}–{thousands(lastShown)} of {thousands(total)} accounts.
              References use a <span className="mono">SYN-</span> prefix — synthetic, not valid in
              any real scheme.
            </p>
            {pageCount > 1 && (
              <nav className="row row--tight" aria-label="Pagination">
                {page > 1 ? (
                  <Link className="button" href={pageHref(page - 1, role, flaggedOnly)}>
                    Previous
                  </Link>
                ) : (
                  <span className="button" aria-disabled="true" style={{ opacity: 0.45 }}>
                    Previous
                  </span>
                )}
                <span className="xs muted nowrap">
                  Page {page} of {pageCount}
                </span>
                {page < pageCount ? (
                  <Link className="button" href={pageHref(page + 1, role, flaggedOnly)}>
                    Next
                  </Link>
                ) : (
                  <span className="button" aria-disabled="true" style={{ opacity: 0.45 }}>
                    Next
                  </span>
                )}
              </nav>
            )}
          </div>
        </>
      ) : (
        <EmptyState title="No accounts match that filter" icon="wallet" tone="neutral">
          {role || flaggedOnly ? (
            <>
              Nothing matches this filter.{" "}
              <Link className="inline-link" href="/accounts">
                Clear it
              </Link>{" "}
              to see everything.
            </>
          ) : (
            <>
              The graph is empty. Run <span className="mono">npm run seed</span> to load data.
            </>
          )}
        </EmptyState>
      )}
    </>
  );
}
