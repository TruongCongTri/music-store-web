import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Not found",
  robots: { index: false, follow: true },
};

/** An address the shop doesn't have. (A release the shelves don't hold is answered inside the experience.) */
export default function NotFound() {
  return (
    <main className="missing">
      <p className="eyebrow">404</p>
      <h1 className="heading-l">Nothing filed here</h1>
      <p className="paragraph-m">That address isn&rsquo;t one of the shop&rsquo;s. The shelves are this way.</p>
      <Link className="button" href="/" data-hover>
        <span className="button_rule" />
        <span className="button_mask">
          <span className="button_label heading-s">
            <span className="hover-text" data-text="Back to the albums">
              <span>Back to the albums</span>
            </span>
          </span>
        </span>
        <span className="button_rule" />
      </Link>
    </main>
  );
}
