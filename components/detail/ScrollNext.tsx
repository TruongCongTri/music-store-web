"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from "react";
import { useShop } from "@/components/home/store";
import { PageLink } from "@/components/transitions/PageLink";
import { useGo } from "@/components/transitions/useGo";
import { artistNames } from "@/lib/format";
import { gsap, reducedMotion, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { DOCK_LAYOUT, useMedia } from "@/lib/media";
import { EASE, MOTION } from "@/lib/motion";
import type { Release } from "@/lib/music/types";
import { copyIn, prepareCopy } from "@/lib/reveal";
import { foldRules, lineCount, linesOf, revealRules, standOnRules } from "./ruled";

export interface ScrollNextHandle {
  /** Plays the page's end out (the next disc lifts, the copy leaves, the rules fold) before the router goes. */
  exit(): Promise<void>;
}

/** Pushing on past the page's end. */
const PUSH = {
  /** How much wheel, and how much finger, it takes to go on (pixels); and what a press of a key is worth. */
  wheel: 620,
  touch: 380,
  key: 0.34,
  /** The most one turn of the wheel counts for. */
  wheelCap: 140,
  /** Let go, it runs out at this much a second. */
  drain: 0.9,
  /** A wheel event this many times the one before (and no smaller than `surgeMin`) is a fresh shove, not a tail. */
  surge: 1.6,
  surgeMin: 6,
} as const;

/** The rules (1 to 5, from the top) the next title's lines stand on, by how many lines it takes. */
const ON_RULES: Record<number, number[]> = { 1: [3], 2: [3, 4], 3: [2, 3, 4] };

/**
 * Says how far the title's lines have come out from the frame's middle (`--travelled`, 0 to 1; ruled.ts): most
 * of the way by the time the frame is up the screen (`into`), the rest as the page is pushed on (`push`). Only
 * lines that were stood from the middle go by it.
 */
function travel(frame: HTMLElement | null, into: number, push: number) {
  const rest = MOTION.scrollNext.travelRest;
  frame?.style.setProperty("--travelled", (into * rest + push * (1 - rest)).toFixed(4));
}

/**
 * The page's end: a frame ruled across, the next release's name standing on its rules (ruled.ts), over its
 * disc, which the 3D stage brings up from under the screen's foot (`data-disc-slot="next"`, far larger than
 * the frame that is its parent, so only its top shows). A name of one word stands on one rule; one of more is
 * cut into lines that start in the frame's middle, one under the other, and come out to both sides as the frame
 * comes up the screen. Scrolling on past the end pushes the page on to it: the disc leans in, the lines go the
 * rest of their way, a line is drawn round the disc's rim as far as the push has got (and the meter fills), and
 * at full it goes. A tap anywhere in the frame does the same.
 */
export function ScrollNext({ next, ref }: { next: Release; ref: Ref<ScrollNextHandle> }) {
  const shop = useShop();
  const { sceneRef, revealed } = shop;
  const go = useGo();
  const root = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const push = useRef({ v: 0, gone: false });
  // How far the frame has come up the screen, 0 to 1: all the way at the page's end.
  const into = useRef(0);
  const dock = useMedia(DOCK_LAYOUT);
  const lines = useMemo(() => linesOf(next.title, lineCount(next.title)), [next.title]);
  const rules = ON_RULES[lines.length] ?? ON_RULES[3];

  // The title's lines find their places along their rules: more than one, and they come out to them from the middle.
  useLayoutEffect(() => {
    if (frame.current) return standOnRules(frame.current, next.title, dock, lines.length > 1 && !reducedMotion());
  }, [next.title, dock, lines]);

  useImperativeHandle(
    ref,
    () => ({
      async exit() {
        const el = root.current;
        const state = push.current;
        state.gone = true;
        if (!el || reducedMotion()) return;
        const m = MOTION.scrollNext;
        sceneRef.current?.leaveNext();
        const copy = prepareCopy(el.querySelector("[data-next-copy]") ?? el);
        gsap.to(state, {
          v: 1,
          duration: m.exitGo,
          ease: "power2.in",
          onUpdate: () => {
            sceneRef.current?.setPush(state.v);
            el.style.setProperty("--push", String(state.v));
            travel(frame.current, into.current, state.v);
          },
        });
        gsap.to(copy.lines, { yPercent: -120, duration: m.exitCopy, ease: EASE.ui.gsap, stagger: 0.03, overwrite: true });
        foldRules(el, { lines: m.exitCopy, rules: m.exitRule });
        gsap.to(el.querySelector("[data-next-hint]"), { autoAlpha: 0, duration: 0.25, overwrite: true });
        await new Promise<void>((resolve) => gsap.delayedCall(m.exitGo, resolve));
      },
    }),
    [sceneRef],
  );

  // The frame is written in a rule at a time as each comes onto the screen; the labels over it, once it is in view.
  useGSAP(
    () => {
      const el = root.current;
      if (!revealed || !el || reducedMotion()) return;
      if (frame.current) revealRules(frame.current);
      if (frame.current && lines.length > 1) {
        const follow = (self: ScrollTrigger) => {
          into.current = self.progress;
          travel(frame.current, into.current, push.current.v);
        };
        follow(ScrollTrigger.create({ trigger: frame.current, start: "top bottom", end: "bottom bottom", onUpdate: follow, onRefresh: follow }));
      }
      const copy = el.querySelector("[data-next-copy]");
      if (copy) {
        const tl = copyIn(copy, { stagger: MOTION.scrollNext.revealStagger, duration: MOTION.scrollNext.reveal }).pause();
        ScrollTrigger.create({ trigger: el, start: "top 80%", once: true, onEnter: () => tl.play() });
      }
    },
    { dependencies: [revealed, lines], scope: root },
  );

  // Pushing on past the end.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const state = push.current;
    const m = MOTION.scrollNext;
    let lastInput = 0;
    let finger: number | null = null;
    // The wheel: when the page came to its end, whether it has been let go since, and its last event.
    let endedAt = 0;
    let armed = false;
    let wheelAt = 0;
    let wheelSize = 0;

    const atEnd = () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    // What is scrolled inside the header's Index, or over the player's sheet, is not the page being pushed on.
    const elsewhere = (e: Event) => e.target instanceof Element && e.target.closest(".nav, .sheet") !== null;
    const set = (v: number) => {
      if (state.gone) return;
      state.v = Math.min(1, Math.max(0, v));
      el.style.setProperty("--push", state.v.toFixed(3));
      sceneRef.current?.setPush(state.v);
      travel(frame.current, into.current, state.v);
      if (state.v >= 1) {
        state.gone = true;
        go(next.href);
      }
    };
    const add = (by: number) => {
      if (state.gone || !atEnd()) return;
      lastInput = performance.now();
      set(state.v + by);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || elsewhere(e)) return;
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
      if (!delta) return;
      const now = performance.now();
      const gap = now - wheelAt;
      const size = Math.abs(delta);
      const surge = size > PUSH.surgeMin && size > wheelSize * PUSH.surge;
      wheelAt = now;
      wheelSize = size;
      if (!atEnd()) return;
      endedAt ||= now;
      if (!armed) {
        // The scroll that brought the page to its end is not a push: that takes a pause first, or a fresh shove.
        if (now - endedAt < m.pushSettleMs || !(gap >= m.pushGapMs || surge)) return;
        armed = true;
      }
      add(Math.min(PUSH.wheelCap, Math.max(-PUSH.wheelCap, delta)) / PUSH.wheel);
    };
    const onTouchStart = (e: TouchEvent) => {
      finger = e.touches.length === 1 && !elsewhere(e) ? e.touches[0].clientY : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (finger === null || e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      add((finger - y) / PUSH.touch);
      finger = y;
    };
    const onTouchEnd = () => {
      finger = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || elsewhere(e)) return;
      // A key that is doing something else (pressing a button, typing) is not pushing the page on.
      if (e.target instanceof Element && e.target.closest("a, button, input, select, textarea, [contenteditable], [role='slider']")) return;
      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") add(PUSH.key);
    };
    // Scrolled back from the end, the push is off.
    const onScroll = () => {
      if (atEnd()) {
        endedAt ||= performance.now();
        return;
      }
      endedAt = 0;
      armed = false;
      if (state.v > 0) set(0);
    };
    // Let go short of the end, it runs out.
    const drain = (_time: number, deltaTime: number) => {
      if (state.gone || finger !== null || state.v <= 0 || performance.now() - lastInput < m.pushHoldMs) return;
      set(state.v - Math.min(0.05, deltaTime / 1000) * PUSH.drain);
    };

    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    gsap.ticker.add(drain);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
      gsap.ticker.remove(drain);
    };
  }, [go, next.href, sceneRef]);

  return (
    <section className="scroll-next" data-theme="grey" ref={root} aria-label="Next release">
      <div className="ruled scroll-next_frame" ref={frame}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span className="ruled_row" key={n} aria-hidden>
            <span className="divider" data-ruled-rule />
          </span>
        ))}
        <p className="scroll-next_bar eyebrow" data-next-copy>
          <span className="mask">
            <span data-line>Next {next.kind === "album" ? "album" : "song"}</span>
          </span>
          <span className="mask">
            <span data-line>{artistNames(next.artists)}</span>
          </span>
        </p>
        <h2 className="ruled_text heading-l">
          <span className="sr-only">{next.title}</span>
          {lines.map((line, i) => (
            <span className="ruled_line" data-ruled-line data-on={rules[i]} aria-hidden key={`${i}-${line}`}>
              {line}
            </span>
          ))}
        </h2>
        {/* The 3D stage stands the next release's disc here, and watches this frame (components/three/DiscScene.ts). */}
        <div className="scroll-next_slot" data-disc-slot="next" />
        <PageLink href={next.href} className="scroll-next_link" aria-label={`Next: ${next.title} by ${artistNames(next.artists)}`} />
        <div className="scroll-next_hint eyebrow" data-next-hint aria-hidden>
          <span>Keep scrolling</span>
          <span className="scroll-next_meter">
            <i />
          </span>
        </div>
      </div>
    </section>
  );
}
