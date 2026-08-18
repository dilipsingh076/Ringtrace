/**
 * Things that explain other things.
 *
 * A financial-crime tool is full of words that mean something precise to an
 * analyst and nothing to anyone else. Rather than dumb the vocabulary down — the
 * terms are correct and a reviewer should see them — the UI keeps them and
 * explains them in place.
 *
 * Both components are Server Components and ship no JavaScript. `Term` uses
 * `<abbr>` rather than a scripted popover: it is the semantically correct element
 * for "short form with an expansion", screen readers announce the expansion, and
 * it costs nothing on the client.
 */

import type { ReactNode } from "react";

import { GLOSSARY, type FindingCopy } from "@/lib/wording";

/**
 * A jargon word with its definition attached.
 *
 * `word` selects the definition; the visible text is whatever is nested, so the
 * sentence can inflect naturally ("<Term word="hop">hops</Term>").
 */
export function Term({ word, children }: { word: keyof typeof GLOSSARY | string; children?: ReactNode }) {
  const definition = GLOSSARY[word];
  if (!definition) return <>{children ?? word}</>;
  return (
    <abbr className="term" title={definition}>
      {children ?? word}
    </abbr>
  );
}

/**
 * The header every detection page opens with.
 *
 * Answers three questions in order, because that is the order a reader asks
 * them: what is this, what did we find, and why should I care. The industry term
 * sits alongside the plain name rather than replacing it, so the page teaches the
 * vocabulary instead of hiding it.
 */
export function FindingIntro({
  copy,
  count,
  countLabel,
}: {
  copy: FindingCopy;
  /** How many were found — drives the headline's tone. */
  count: number;
  /** What is being counted, singular ("circular flow", "collector account"). */
  countLabel: string;
}) {
  return (
    <div className="page-head">
      <div className="page-head__top">
        <div>
          <div className="row row--tight row--wrap mb-4">
            <span className="badge badge--neutral">
              also called <em>{copy.term}</em>
            </span>
          </div>
          <h1 className="page-title">{copy.plain}</h1>
          <p className="page-subtitle">{copy.meaning}</p>
        </div>
      </div>

      <div className="explain mt-4">
        <p className="explain__line">
          <strong>
            {count === 0
              ? `No ${countLabel}s found.`
              : `${count} ${countLabel}${count === 1 ? "" : "s"} found.`}
          </strong>{" "}
          {copy.why}
        </p>
      </div>
    </div>
  );
}

/**
 * A numbered walkthrough of how to read the page below it.
 *
 * Used where the table alone is not self-explanatory — the point is that a
 * reader who has never seen the product can act on it without being told
 * anything out of band.
 */
export function HowToRead({ steps }: { steps: Array<{ label: string; text: ReactNode }> }) {
  return (
    <details className="howto">
      <summary className="howto__summary">How to read this page</summary>
      <ol className="howto__list">
        {steps.map((step) => (
          <li key={step.label}>
            <strong>{step.label}</strong> {step.text}
          </li>
        ))}
      </ol>
    </details>
  );
}
