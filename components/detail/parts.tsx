import type { ReactNode } from "react";

/*
 * What every section of a release's page is set in: a credit under a heading (a small label and what it names),
 * and a row of a list (a rule, a label at one end, what it names at the other). Every line sits in a mask it
 * rises out of (lib/reveal.ts).
 */

export function Credit({ label, value }: { label: string; value: string }) {
  return (
    <span className="credit">
      <span className="credit_label eyebrow">
        <span className="mask">
          <span data-line>{label}</span>
        </span>
      </span>
      <span className="credit_value">
        <span className="mask">
          <span data-line>{value}</span>
        </span>
      </span>
    </span>
  );
}

/** One row of a `<dl>`. */
export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="detail-row">
      <span className="divider" data-rule />
      <dt className="eyebrow">
        <span className="mask">
          <span data-line>{label}</span>
        </span>
      </dt>
      <dd className="detail-row_value">
        <span className="mask">
          <span data-line>{children}</span>
        </span>
      </dd>
    </div>
  );
}
