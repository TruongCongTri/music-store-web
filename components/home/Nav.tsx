"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { DockPlayer } from "@/components/player/DockPlayer";
import { PageLink } from "@/components/transitions/PageLink";
import { HoverText } from "@/components/ui/Button";
import { pad2 } from "@/lib/format";
import { gsap, reducedMotion } from "@/lib/gsap";
import { CAN_HOVER, DOCK_LAYOUT, useMedia } from "@/lib/media";
import { EASE, MOTION } from "@/lib/motion";
import type { Kind } from "@/lib/music/types";
import { transitioning, watchTransitions } from "@/lib/pageTransition";
import { SHELF_LABEL } from "@/lib/routes";
import { shelfOf, SITE } from "@/lib/site";
import { NavAccount } from "./NavAccount";
import { NavIndex } from "./NavIndex";
import { useLenis } from "./SmoothScroll";
import { useShop } from "./store";

const KINDS: Kind[] = ["album", "song"];
/** What the header says while a page loads: a different word each time. */
const LOADING = ["Cueing", "Spinning", "Flipping", "Rewinding", "Pressing", "Tuning", "Sleeving", "Tracking"];

type Item = "logo" | "account" | "word" | "shelf" | "index";

/** The parts of the list that slide through their items' masks: each named item's own first child. */
function pieces(nav: HTMLElement, ...items: Item[]): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (const item of nav.querySelectorAll<HTMLElement>(items.map((name) => `[data-nav-item="${name}"]`).join(","))) {
    if (item.firstElementChild instanceof HTMLElement) found.push(item.firstElementChild);
  }
  return found;
}

/** Each item of the list clips what slides through it, for as long as something does. */
function mask(nav: HTMLElement, on: boolean) {
  for (const item of nav.querySelectorAll("[data-nav-item]")) item.toggleAttribute("data-nav-clip", on);
}

/** Where an element lies inside `root` as laid out: whatever is sliding it about is left out of account. */
function layoutBox(el: HTMLElement, root: HTMLElement) {
  let left = 0;
  let top = 0;
  for (let node: HTMLElement | null = el; node && node !== root; node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }
  return { left, top, width: el.offsetWidth, height: el.offsetHeight };
}

/**
 * The header: the shop's name, its two shelves, the Index (components/home/NavIndex.tsx) and the Spotify account
 * (components/home/NavAccount.tsx). On a wide screen it stands at the head of the page with nothing behind it,
 * the Index opens downward out of it as a plate, and the account is the row's last item, out of its grid so that
 * the name and the shelves stay in the middle whatever it says; the plate drops behind it too, while a pointer
 * rests on it or the Index is open. Up to 991px it is a dock at the
 * screen's foot in two rows, the name and the account over the shelves and the Index, which grows upward out of
 * it. A dot marks the shelf the page is on. While a page loads (the first load, and every crossing) its links
 * slide out of their masks and a word and a spinner stand in for them, over the room the links keep: nothing else
 * in the header moves. What is playing has a plate of its own.
 */
export function Nav() {
  const shop = useShop();
  const lenis = useLenis();
  const { route, rows, greeted: shown, revealed, path } = shop;
  /** How many the shelf holds in all: said with the count when it is narrowed. */
  const whole = shop.shelves[route.kind].length;
  const dock = useMedia(DOCK_LAYOUT);
  const canHover = useMedia(CAN_HOVER);
  const crossing = useSyncExternalStore(watchTransitions, transitioning, () => false);
  const busy = !revealed || crossing;

  const [open, setOpen] = useState(false);
  /** What the list holds: the links, or the word that stands in for them while a page loads. */
  const [face, setFace] = useState<"links" | "word">("word");
  const [word, setWord] = useState(0);
  /** What lies under it is dark: its text is light (wide screens; the dock has its own plate). */
  const [dark, setDark] = useState(false);
  /** Counts the times the layout has changed under it (a resize, the fonts arriving): it measures itself again. */
  const [laidOut, setLaidOut] = useState(0);

  const navRef = useRef<HTMLElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const itemRef = useRef<HTMLLIElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<{ wordAt: number; dotOn: Kind | null }>({ wordAt: 0, dotOn: null });

  /** The shelf this page is: on a release's page neither link is marked. */
  const current = route.view === "shelf" ? route.kind : null;
  /** A pointer that can hover opens the Index by resting on it (wide screens); otherwise it is pressed. */
  const hoverOpens = canHover && !dock;
  const close = () => setOpen(false);

  // The first load brings the header on (`shown`) as its count shows the shop's mark (components/home/Preloader.tsx).
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!shown || !nav) return;
    stateRef.current.wordAt = performance.now();
    if (reducedMotion()) return;
    const m = MOTION.nav;
    const ease = EASE.energy.gsap;
    if (window.matchMedia(DOCK_LAYOUT).matches) {
      // The dock rises from under the screen's foot.
      gsap.fromTo(nav.querySelector(".nav_container"), { yPercent: 130 }, { yPercent: 0, duration: m.revealPlate, ease, clearProps: "transform" });
    } else {
      mask(nav, true);
      gsap.fromTo(pieces(nav, "logo", "word", "account"), { yPercent: 105 }, { yPercent: 0, duration: m.revealItems, ease, stagger: m.revealStagger });
    }
  }, [shown]);

  // A resize, or the fonts arriving, changes what everything here measures.
  useEffect(() => {
    let alive = true;
    const again = () => alive && setLaidOut((n) => n + 1);
    window.addEventListener("resize", again);
    void document.fonts.ready.then(again);
    return () => {
      alive = false;
      window.removeEventListener("resize", again);
    };
  }, []);

  // While a page loads, the links slide out of their masks and a word stands in for them; then they come back.
  useEffect(() => {
    const nav = navRef.current;
    const dot = dotRef.current;
    if (!nav || !dot || !shown) return;
    const m = MOTION.nav;
    const still = reducedMotion();
    const ease = EASE.energy.gsap;
    const links = pieces(nav, "shelf", "index");
    const sign = pieces(nav, "word");
    const state = stateRef.current;

    if (face === "links" && busy) {
      mask(nav, true);
      const tl = gsap.timeline({
        onComplete: () => {
          gsap.set(sign, { yPercent: still ? 0 : 105 });
          state.wordAt = performance.now();
          setOpen(false);
          setWord((n) => (n + 1) % LOADING.length);
          setFace("word");
        },
      });
      tl.to(links, { yPercent: -105, duration: still ? 0 : m.maskOut, ease, stagger: still ? 0 : m.revealStagger, overwrite: "auto" }, 0);
      tl.to(dot, { scale: 0, duration: still ? 0 : m.dotOut, ease: "power2.in", overwrite: "auto" }, 0);
      return () => void tl.kill();
    }

    if (face === "links") {
      // Back in from below (or back from wherever they had got to on their way out).
      const tl = gsap.timeline({ onComplete: () => mask(nav, false) });
      tl.to(links, { yPercent: 0, duration: still ? 0 : m.revealItems, ease, stagger: still ? 0 : m.revealStagger, overwrite: "auto" }, 0);
      tl.to(dot, { scale: 1, duration: still ? 0 : m.dotIn, ease: "power3.out", overwrite: "auto" }, 0);
      return () => void tl.kill();
    }

    if (busy) {
      mask(nav, true);
      const tween = gsap.to(sign, { yPercent: 0, duration: still ? 0 : m.revealItems, ease, overwrite: "auto" });
      return () => void tween.kill();
    }

    // The page has arrived: the word stays its while, then gives the list back to the links.
    let tween: gsap.core.Tween | null = null;
    const timer = window.setTimeout(
      () => {
        tween = gsap.to(sign, {
          yPercent: -105,
          duration: still ? 0 : m.maskOut,
          ease,
          overwrite: "auto",
          onComplete: () => {
            gsap.set(links, { yPercent: still ? 0 : 105 });
            gsap.set(dot, { scale: still ? 1 : 0 });
            setFace("links");
          },
        });
      },
      still ? 0 : Math.max(m.loadingRevealLagMs, m.loadingMinShownMs - (performance.now() - state.wordAt)),
    );
    return () => {
      window.clearTimeout(timer);
      tween?.kill();
    };
  }, [busy, face, shown]);

  // The dot under the shelf this page is on.
  useEffect(() => {
    const nav = navRef.current;
    const inner = innerRef.current;
    const dot = dotRef.current;
    const state = stateRef.current;
    if (!nav || !inner || !dot) return;
    const label = current && face === "links" ? nav.querySelector<HTMLElement>(`[data-nav-shelf="${current}"] .nav_link-label`) : null;
    if (!label || !current) {
      dot.removeAttribute("data-nav-dot");
      state.dotOn = null;
      return;
    }
    const gap = (parseFloat(getComputedStyle(nav).fontSize) || 16) * 0.3;
    const at = () => {
      const box = layoutBox(label, inner);
      return { x: box.left + box.width / 2, y: box.top + box.height + gap };
    };
    // From one shelf's link to the other's it travels; anywhere else it is simply put.
    const travel =
      state.dotOn && state.dotOn !== current && !reducedMotion() ? gsap.to(dot, { ...at(), duration: MOTION.nav.dotTravel, ease: EASE.energy.gsap, overwrite: "auto" }) : null;
    if (!travel) gsap.set(dot, at());
    state.dotOn = current;
    dot.setAttribute("data-nav-dot", "shown");
    // The header goes on settling for a while after it changes (the dock's plate widens for the Index, and
    // back): the dot is kept under its label meanwhile.
    const until = performance.now() + MOTION.nav.dotGlueMs;
    const glue = () => {
      if (performance.now() > until) return void gsap.ticker.remove(glue);
      if (!travel?.isActive()) gsap.set(dot, at());
    };
    gsap.ticker.add(glue);
    return () => {
      gsap.ticker.remove(glue);
      travel?.kill();
    };
  }, [current, face, open, dock, laidOut]);

  // On a wide screen the header has nothing behind it: over a dark part of the page its text turns light.
  useEffect(() => {
    const inner = innerRef.current;
    if (dock || !inner) return;
    let frame = 0;
    const look = () => {
      frame = 0;
      const box = inner.getBoundingClientRect();
      const under = document.elementsFromPoint(window.innerWidth / 2, box.top + box.height / 2).find((el) => !el.closest(".nav"));
      setDark(under?.closest("[data-theme]")?.getAttribute("data-theme") === "dark");
    };
    const ask = () => {
      frame ||= requestAnimationFrame(look);
    };
    window.addEventListener("scroll", ask, { passive: true });
    ask();
    return () => {
      window.removeEventListener("scroll", ask);
      cancelAnimationFrame(frame);
    };
  }, [dock, path, revealed, laidOut]);

  // Open, the page behind holds still, Escape closes, and so does a press anywhere else.
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    html.setAttribute("data-menu", "");
    lenis?.stop();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    const overlay = overlayRef.current;
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !itemRef.current?.contains(e.target) && e.target !== overlay) setOpen(false);
    };
    // A press on the dimmed page shuts the Index as it is let go, and is the dim's own to the end. Shut on the
    // way down, the dim would be out of the way by then, and a finger's tap would land on the page under it:
    // the disc in front would open.
    const onDim = () => setOpen(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    overlay?.addEventListener("click", onDim);
    return () => {
      html.removeAttribute("data-menu");
      lenis?.start();
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      overlay?.removeEventListener("click", onDim);
    };
  }, [open, lenis]);

  return (
    <nav
      className="nav"
      ref={navRef}
      aria-label="Shop"
      data-menu-status={open ? "open" : "closed"}
      data-nav-shown={shown ? "" : undefined}
      data-nav-face={face}
      data-theme-current={dark ? "dark" : "light"}
    >
      <div className="nav_container">
        <div className="nav_bg" />
        <div className="nav_inner" ref={innerRef}>
          <ul className="nav_list">
            <li className="nav_item" data-nav-item="logo">
              <PageLink href="/" className="nav_logo" aria-label={`${SITE.name}: the albums`} onClick={close}>
                <span className="nav_logo-mark">{SITE.name}</span>
              </PageLink>
            </li>
            {/* Over the links' room, which they keep while it is up (app/globals.css). */}
            <li className="nav_item" data-nav-item="word" hidden={face !== "word"} aria-hidden>
              <span className="nav_loading">
                <span className="nav_loading-word">{LOADING[word]}</span>
                <span className="nav_loading-spinner" />
              </span>
            </li>
            {KINDS.map((kind) => (
              <li className="nav_item" data-nav-item="shelf" data-nav-kind={kind} key={kind}>
                <PageLink
                  href={shelfOf(kind)}
                  className="nav_link"
                  data-nav-shelf={kind}
                  data-nav-page={current === kind ? "current" : "other"}
                  data-hover
                  aria-current={current === kind ? "page" : undefined}
                  onClick={close}
                  onMouseEnter={hoverOpens ? close : undefined}
                >
                  <span className="nav_link-label">
                    <HoverText>{SHELF_LABEL[kind]}</HoverText>
                  </span>
                </PageLink>
              </li>
            ))}
            <li
              className="nav_item"
              data-nav-item="index"
              ref={itemRef}
              onMouseEnter={hoverOpens ? () => setOpen(true) : undefined}
              onMouseLeave={
                hoverOpens
                  ? (e) => {
                      // Left while something is being typed into it, it stays open: the pointer is not what is in use.
                      const typing = document.activeElement instanceof HTMLInputElement && e.currentTarget.contains(document.activeElement);
                      if (!typing) close();
                    }
                  : undefined
              }
              onBlur={(e) => {
                // The keyboard has walked out of the Index: it shuts behind it.
                if (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) close();
              }}
            >
              <button
                type="button"
                ref={toggleRef}
                className="nav_link nav_toggle"
                aria-expanded={open}
                aria-controls="nav-index"
                // A press toggles it; under a pointer that has already opened it by resting there, a press keeps it open.
                onClick={(e) => setOpen((was) => (hoverOpens && e.detail > 0 ? true : !was))}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowDown") return;
                  e.preventDefault();
                  setOpen(true);
                  // The row of the disc in front, or the first: it can take the focus once the Index is no longer inert.
                  const item = e.currentTarget.parentElement;
                  requestAnimationFrame(() => (item?.querySelector<HTMLElement>('.nav_index-link[aria-current="true"]') ?? item?.querySelector<HTMLElement>(".nav_index-link"))?.focus());
                }}
              >
                <span className="nav_label">
                  <span className="nav_label-track">
                    <span className="nav_label-word">Index</span>
                    <span className="nav_label-count tabular" aria-label={rows.length === whole ? `${whole} on the shelf` : `${rows.length} of ${whole} on the shelf`}>
                      {pad2(rows.length)}
                    </span>
                  </span>
                </span>
                <svg className="nav_chevron" viewBox="0 0 17 10" fill="none" aria-hidden>
                  <path d="M1.5 1.5L8.5 8.5L15.5 1.5" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </button>
              <NavIndex
                open={open}
                onClose={(byKey) => {
                  close();
                  // Shut from the keyboard, the focus goes back to what opened it: the rows can no longer hold it.
                  if (byKey) toggleRef.current?.focus();
                }}
              />
            </li>
            <li className="nav_item" data-nav-item="account">
              <div className="nav_account">
                <NavAccount />
              </div>
            </li>
          </ul>
          <span className="nav_dot" ref={dotRef} />
        </div>
        <DockPlayer />
      </div>
      <div className="nav_overlay" ref={overlayRef} aria-hidden />
    </nav>
  );
}
