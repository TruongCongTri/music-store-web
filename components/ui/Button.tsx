import type { ButtonHTMLAttributes, ReactNode } from "react";
import { PageLink } from "@/components/transitions/PageLink";

/*
 * The shop's button: its label, in the display face, between two thick rules. Under a pointer it swells and
 * tips, its label rolls over to a copy of itself, and its rules shudder for as long as it is held
 * (app/globals.css, `.button`). A button, a link to one of the shop's pages, or a link out.
 */

/** A label that rolls over to a copy of itself when its link (`data-hover`) is pointed at. */
export function HoverText({ children }: { children: string }) {
  return (
    <span className="hover-text" data-text={children}>
      <span>{children}</span>
    </span>
  );
}

/**
 * Words that take turns on one button (Play and Pause), all in the one place and the ones not said unseen: the
 * button is as wide as the widest whichever it says, so that nothing beside it moves when they change.
 */
export function OneOf({ words, said }: { words: readonly string[]; said: string }) {
  return (
    <span className="button_words">
      {words.map((word) => (
        <span key={word} data-said={word === said ? "" : undefined}>
          <HoverText>{word}</HoverText>
        </span>
      ))}
    </span>
  );
}

const face = (children: ReactNode) => (
  <>
    <span className="button_rule" />
    <span className="button_mask">
      {/* Words roll over; anything else (there is nothing else yet) would simply stand. */}
      <span className="button_label heading-s">{typeof children === "string" ? <HoverText>{children}</HoverText> : children}</span>
    </span>
    <span className="button_rule" />
  </>
);

const cx = (...names: (string | undefined)[]) => names.filter(Boolean).join(" ");

export function Button({ children, className, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={cx("button", className)} data-hover {...rest}>
      {face(children)}
    </button>
  );
}

/**
 * A link dressed as a button. `external`: another site, opened in a new tab. `plain`: followed by the browser
 * in this tab, without the shop's own crossing (the error page's way back to the shelves, a page loaded anew).
 */
export function ButtonLink({ href, external, plain, children, className }: { href: string; external?: boolean; plain?: boolean; children: ReactNode; className?: string }) {
  if (external) {
    return (
      <a className={cx("button", className)} href={href} target="_blank" rel="noopener noreferrer" data-hover>
        {face(children)}
      </a>
    );
  }
  if (plain) {
    return (
      <a className={cx("button", className)} href={href} data-hover>
        {face(children)}
      </a>
    );
  }
  return (
    <PageLink className={cx("button", className)} href={href} data-hover>
      {face(children)}
    </PageLink>
  );
}
