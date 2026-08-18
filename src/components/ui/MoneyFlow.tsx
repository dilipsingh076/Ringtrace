/**
 * The signature visual: a chain of accounts with the amount moved on each hop.
 */

import Link from "next/link";

import { accountHref, money } from "@/lib/format";

/**
 * Renders a chain of accounts with the amount moved on each hop.
 *
 * This is the single most important piece of information the product produces: it
 * answers "what actually happened", which a score alone cannot. `closed` draws
 * the final arrow back to the first account, which is what makes a ring read as a
 * ring rather than a list.
 */
export function MoneyFlow({
  accounts,
  amounts,
  closed = false,
}: {
  accounts: string[];
  amounts?: number[];
  /** True for a cycle: the last hop returns to the first account. */
  closed?: boolean;
}) {
  return (
    <div className="flow">
      {accounts.map((id, index) => {
        const isLast = index === accounts.length - 1;
        const amount = amounts?.[index];
        return (
          <span key={`${id}-${index}`} style={{ display: "contents" }}>
            <Link
              className={`flow__node${index === 0 ? " flow__node--first" : ""}`}
              href={accountHref(id)}
            >
              {id}
            </Link>
            {(!isLast || closed) && (
              <span className="flow__hop">
                <span className="flow__arrow" aria-hidden="true">
                  →
                </span>
                {amount !== undefined && <span className="flow__amount">{money(amount)}</span>}
              </span>
            )}
          </span>
        );
      })}
      {closed && (
        <Link className="flow__node flow__node--first flow__node--return" href={accountHref(accounts[0] ?? "")}>
          {accounts[0]}
          <span className="flow__return-note">back to start</span>
        </Link>
      )}
    </div>
  );
}
