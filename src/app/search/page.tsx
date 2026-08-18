import Link from "next/link";

import { Badge, EmptyState, PageHead, TableWrap } from "@/components/ui";
import { accountHref, customerHref, plural } from "@/lib/format";
import { search } from "@/lib/services";

export const runtime = "nodejs";

export const metadata = { title: "Search" };

/**
 * Server-rendered search results.
 *
 * The header search box has a type-ahead dropdown, but its form also submits here
 * as a plain GET. So search works with JavaScript disabled, results are linkable,
 * and pressing Enter always lands somewhere useful.
 */
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = (q ?? "").trim();
  const results = query ? await search(query, 25) : [];

  return (
    <>
      <PageHead
        title="Search"
        subtitle={
          query ? (
            <>
              {results.length} {plural(results.length, "result")} for{" "}
              <span className="mono">{query}</span>
            </>
          ) : undefined
        }
      />

      {!query ? (
        <EmptyState title="Search the portfolio" icon="search" tone="neutral">
          Find any account, customer or case. Try <span className="mono">ACC-0384</span>,{" "}
          <span className="mono">CASE-2026</span>, or a customer name.
        </EmptyState>
      ) : results.length > 0 ? (
        <TableWrap>
          <thead>
            <tr>
              <th>Name</th>
              <th>Type</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {results.map((row) => (
              <tr key={`${row.kind}-${row.id}`}>
                <td>
                  {row.kind === "account" ? (
                    <Link className="table__link mono" href={accountHref(row.id)}>
                      {row.label}
                    </Link>
                  ) : row.kind === "customer" ? (
                    <Link className="table__link" href={customerHref(row.id)}>
                      {row.label}
                    </Link>
                  ) : (
                    <>
                      <span className="table__link">{row.label}</span>
                      <span className="table__sub mono">{row.id}</span>
                    </>
                  )}
                </td>
                <td>
                  <Badge>{row.kind}</Badge>
                </td>
                <td className="muted xs">{row.detail}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      ) : (
        <EmptyState title="Nothing found" icon="search" tone="neutral">
          No account, customer or case matches <span className="mono">{query}</span>. Search matches
          on identifier and name, so try a shorter fragment.
        </EmptyState>
      )}
    </>
  );
}
