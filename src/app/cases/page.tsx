import {
  AccountLink,
  CaseStatusBadge,
  EmptyState,
  FilterPills,
  PageHead,
  SeverityBadge,
  StatCard,
  StatGrid,
  TableWrap,
} from "@/components/ui";
import { isSeverity } from "@/lib/domain";
import { prettyDate } from "@/lib/format";
import { getCaseSeverityFacets, listCases } from "@/lib/services";

export const runtime = "nodejs";
export const revalidate = 60;

export const metadata = { title: "Cases already opened" };

export default async function CasesPage({
  searchParams,
}: {
  searchParams: Promise<{ severity?: string }>;
}) {
  const params = await searchParams;
  const severity = isSeverity(params.severity) ? params.severity : undefined;
  // Severity options come from the cases that exist, not from a written-out list.
  const [cases, severityFacets] = await Promise.all([
    listCases({ severity }),
    getCaseSeverityFacets(),
  ]);

  const confirmed = cases.filter((c) => c.status === "confirmed").length;
  const open = cases.filter((c) => c.status === "open").length;

  return (
    <>
      <PageHead
        title="Cases already opened"
        subtitle="Alerts that other checks raised before this tool ever looked — automated transaction monitoring, identity review, news screening. This app cross-references its own findings against them, and a case marked confirmed is what it uses as a known-bad starting point."
      >
        <FilterPills
          basePath="/cases"
          paramName="severity"
          active={severity ?? null}
          options={[
            { value: null, label: "All" },
            ...severityFacets.map((facet) => ({
              value: facet.value,
              label: `${facet.value} · ${facet.count}`,
            })),
          ]}
        />
      </PageHead>

      <StatGrid label="Case summary">
        <StatCard label="Cases" value={cases.length} meta="in the current view" />
        <StatCard
          label="Confirmed"
          value={confirmed}
          tone={confirmed > 0 ? "danger" : undefined}
          meta="findings upheld after review"
        />
        <StatCard label="Still open" value={open} meta="awaiting an analyst" />
      </StatGrid>

      {cases.length > 0 ? (
        <>
          <div className="mt-5">
            <TableWrap>
              <thead>
                <tr>
                  <th>Case</th>
                  <th>How serious</th>
                  <th>Status</th>
                  <th>Accounts involved</th>
                  <th>Opened</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((caseRow) => (
                  <tr key={caseRow.id}>
                    <td style={{ minWidth: 220 }}>
                      <span className="table__link">{caseRow.kind}</span>
                      <span className="table__sub mono">{caseRow.id}</span>
                    </td>
                    <td>
                      <SeverityBadge severity={caseRow.severity} />
                    </td>
                    <td>
                      <CaseStatusBadge status={caseRow.status} />
                    </td>
                    <td>
                      <div className="row row--wrap row--tight">
                        {(caseRow.accountIds ?? []).filter(Boolean).map((accountId) => (
                          <AccountLink key={accountId} id={accountId} />
                        ))}
                      </div>
                    </td>
                    <td className="nowrap xs muted">{prettyDate(caseRow.raised)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
          <p className="xs faint mt-4">
            All case records are synthetic and exist so the detection queries have realistic
            anchors to work from.
          </p>
        </>
      ) : (
        <EmptyState title="No cases match that filter" icon="search" tone="neutral">
          Nothing is rated <strong>{severity}</strong> in the current data.
        </EmptyState>
      )}
    </>
  );
}
