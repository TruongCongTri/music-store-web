/*
 * Page transitions. The shop is one persistent experience (app/(store)/layout.tsx): the 3D stage and the header
 * stay, and only what is written around them changes with the address. So a crossing has two halves, either
 * side of the router:
 *
 *  - Leaving. A link (components/transitions/PageLink.tsx) hands its navigation here instead of following it.
 *    Whoever draws the page has said how to leave it (`onLeave`): the copy slides out of its masks, the disc in
 *    front is pressed, or turns edge-on, or the next release's disc lifts, or the disc of a release picked from
 *    a row comes out of that row. When that is done, the router goes.
 *  - Arriving. TransitionDriver says when the address has changed; the experience then flies the disc to its
 *    new place and writes the new page in.
 *
 * Back and forward have no leaving half (the address has already changed): the arrival alone carries them.
 * Reduced motion: the leaving half resolves at once, and the arrival places everything without a flight.
 */

/** How the current page leaves for `href`, asked for from `from` (the link that was pressed, if one was). Resolves when the router may go. */
type Leave = (href: string, from: Element | null) => Promise<void> | void;

/** The longest an arrival is waited for before the next link is listened to again. */
const WAIT_MS = 4000;
/** The longest a page is given to leave: a leaving that stalls must not keep the visitor where they are. */
const LEAVE_MS = 2500;
/** How long a page that has just arrived is held still: a push or a flick that outlives the crossing must not scroll it away. */
const SETTLE_MS = 450;

let leave: Leave | null = null;
let busy = false;
let landed: (() => void) | null = null;
const watchers = new Set<() => void>();

function setBusy(on: boolean) {
  if (on === busy) return;
  busy = on;
  watchers.forEach((watcher) => watcher());
}

/** Tells `watcher` whenever a crossing begins or ends (for `useSyncExternalStore`, with `transitioning`). Returns the undo. */
export function watchTransitions(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

const pathOf = (href: string) => (href.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") || "/";

let letGo = 0;

/**
 * Holds the page still for a crossing, and a moment past it: `html[data-crossing]` stops the page scrolling
 * (app/globals.css), and the smooth scroller looks for it too (components/home/SmoothScroll.tsx). Putting the
 * new page at its top is done by script, which this doesn't stop.
 */
function hold(on: boolean) {
  window.clearTimeout(letGo);
  const html = document.documentElement;
  if (on) html.setAttribute("data-crossing", "");
  else letGo = window.setTimeout(() => html.removeAttribute("data-crossing"), SETTLE_MS);
}

/** Registers how the page on screen leaves. Returns the undo. */
export function onLeave(handler: Leave): () => void {
  leave = handler;
  return () => {
    if (leave === handler) leave = null;
  };
}

/** True while a crossing is under way: a second link pressed meanwhile is ignored. */
export const transitioning = () => busy;

/** Whether `href` is the page already on screen. */
export const isHere = (href: string) => typeof window !== "undefined" && pathOf(href) === pathOf(window.location.pathname);

/**
 * Whether a navigation to `href` should be crossed by us (true) or left to the router (false: nobody has said
 * how to leave this page).
 */
export function planTransition(href: string): boolean {
  return leave !== null && !isHere(href);
}

/** Plays the page's leaving, then lets the router go (`go`), and holds further links until it has arrived. */
export async function runTransition(href: string, go: () => void, from: Element | null = null): Promise<void> {
  if (busy) return;
  setBusy(true);
  hold(true);
  try {
    await Promise.race([leave?.(href, from), new Promise((resolve) => window.setTimeout(resolve, LEAVE_MS))]);
  } catch (e) {
    console.error("[transition] leaving failed:", e);
  }
  const arrived = new Promise<void>((resolve) => {
    landed = resolve;
    window.setTimeout(resolve, WAIT_MS);
  });
  go();
  await arrived;
  landed = null;
  setBusy(false);
  hold(false);
}

/** The address has changed (TransitionDriver). */
export function transitionArrived() {
  landed?.();
}
