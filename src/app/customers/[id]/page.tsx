import { notFound } from "next/navigation";

import {
  AccountLink,
  Badge,
  Breadcrumb,
  Callout,
  Card,
  CustomerLink,
  DetailRow,
  EmptyState,
  RoleBadge,
  SectionHead,
  StatCard,
  StatGrid,
  StatusBadge,
  TableWrap,
} from "@/components/ui";
import { accountAge, prettyDate } from "@/lib/format";
import { getCustomer } from "@/lib/services";

export const runtime = "nodejs";
export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = await getCustomer(decodeURIComponent(id));
  if (!view) notFound();
  return { title: view.detail.name, description: `Customer ${view.detail.id}.` };
}

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const view = await getCustomer(decodeURIComponent(id));
  if (!view) notFound();

  const customer = view.detail;
  const deviceLinks = view.identityLinks.filter((l) => l.via === "device");
  const addressLinks = view.identityLinks.filter((l) => l.via === "address");

  return (
    <>
      <Breadcrumb
        items={[
          { label: "Overview", href: "/" },
          { label: "Accounts", href: "/accounts" },
          { label: customer.name },
        ]}
      />

      <div className="page-head">
        <div className="page-head__top">
          <div>
            <div className="row row--tight row--wrap mb-4">
              <Badge tone={customer.riskRating === "high" ? "critical" : "neutral"}>
                {customer.riskRating} risk
              </Badge>
              <Badge tone="neutral">KYC {customer.kycLevel}</Badge>
              <span className="xs faint mono">{customer.id}</span>
            </div>
            <h1 className="page-title">{customer.name}</h1>
            <p className="page-subtitle">
              {customer.occupation} · onboarded {prettyDate(customer.onboarded)}
              {customer.addressCity && ` · ${customer.addressCity}`}
            </p>
          </div>
        </div>
      </div>

      <StatGrid label="Customer summary">
        <StatCard label="Accounts held" value={view.accounts.length} meta="across all banks" />
        <StatCard
          label="Linked by device"
          value={deviceLinks.length}
          tone={deviceLinks.length > 0 ? "danger" : undefined}
          meta="other customers on the same device"
        />
        <StatCard
          label="Linked by address"
          value={addressLinks.length}
          meta="other customers at this address"
        />
      </StatGrid>

      {view.identityLinks.length > 0 && (
        <div className="mt-4">
          <Callout tone="danger" title="Connected to other customers without any payment between them">
            These links come from shared devices and addresses, not from the payment ledger. A
            relational schema can express this join, but it is the same graph that answers the
            variable-depth payment questions — one model, both kinds of question.
          </Callout>
        </div>
      )}

      <div className="split mt-5">
        <div className="stack">
          <section>
            <SectionHead title="Accounts held" hint={String(view.accounts.length)} />
            {view.accounts.length > 0 ? (
              <TableWrap>
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Bank</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="right">Age</th>
                  </tr>
                </thead>
                <tbody>
                  {view.accounts.map((account) => (
                    <tr key={account.id}>
                      <td>
                        <AccountLink id={account.id} />
                        <span className="table__sub mono">{account.reference}</span>
                      </td>
                      <td className="muted xs">{account.bankName}</td>
                      <td>
                        <RoleBadge role={account.role} />
                      </td>
                      <td>
                        <StatusBadge status={account.status} />
                      </td>
                      <td className="table__num nowrap xs muted">
                        {accountAge(account.ageDays)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            ) : (
              <EmptyState title="No accounts" icon="wallet" tone="neutral">
                This customer holds no accounts in the monitored portfolio.
              </EmptyState>
            )}
          </section>

          {view.identityLinks.length > 0 && (
            <section>
              <SectionHead title="Identity links" hint="shared device or address" />
              <TableWrap>
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Linked via</th>
                    <th>Shared</th>
                    <th>Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {view.identityLinks.map((link) => (
                    <tr key={`${link.via}-${link.sharedId}-${link.customerId}`}>
                      <td>
                        <CustomerLink id={link.customerId} name={link.customerName} />
                      </td>
                      <td>
                        <Badge tone={link.via === "device" ? "accent" : "neutral"}>
                          {link.via}
                        </Badge>
                      </td>
                      <td className="mono xs muted">
                        {link.sharedId}
                        <span className="table__sub">{link.detail}</span>
                      </td>
                      <td>
                        <Badge tone={link.riskRating === "high" ? "critical" : "neutral"}>
                          {link.riskRating}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </section>
          )}
        </div>

        <div className="stack">
          <Card title="Customer details">
            <div className="detail-list">
              <DetailRow label="Customer ID">
                <span className="mono xs">{customer.id}</span>
              </DetailRow>
              <DetailRow label="Occupation">{customer.occupation}</DetailRow>
              <DetailRow label="KYC level">{customer.kycLevel}</DetailRow>
              <DetailRow label="Risk rating">
                <Badge tone={customer.riskRating === "high" ? "critical" : "neutral"}>
                  {customer.riskRating}
                </Badge>
              </DetailRow>
              <DetailRow label="Onboarded">{prettyDate(customer.onboarded)}</DetailRow>
            </div>
          </Card>

          {customer.addressLine && (
            <Card title="Registered address">
              <div className="detail-list">
                <DetailRow label="Address">{customer.addressLine}</DetailRow>
                <DetailRow label="City">{customer.addressCity}</DetailRow>
                <DetailRow label="Postcode">
                  <span className="mono xs">{customer.addressPostcode}</span>
                </DetailRow>
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
