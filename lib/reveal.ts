"use client";

import { gsap, reducedMotion, SplitText } from "./gsap";
import { EASE, MOTION } from "./motion";

/*
 * How copy comes and goes: every line rises out of a mask, every rule draws across, every button pops or draws
 * itself. One vocabulary for the shelf's panel, a release's page and the sections below it.
 *
 * Markup: `data-split` on a block of static text that may wrap (it is cut into lines, each in its own mask);
 * `data-line` on a single line already inside a `.mask`; `data-rule` on a rule; `data-pop` on what pops (a
 * wrapper: never an element with a CSS transition on its transform); `data-button` on what holds a button that
 * draws itself instead (its two rules, then its label, out of its own mask); `data-fade` on what only fades.
 */

export interface Copy {
  lines: Element[];
  rules: Element[];
  pops: Element[];
  /** What holds a button that draws itself. */
  buttons: Element[];
  fades: Element[];
  /** Puts the text back as it was written (uncut), so it wraps naturally again. */
  revert(): void;
}

/** Collects what moves under `root`, cutting `data-split` blocks into masked lines. */
export function prepareCopy(root: Element): Copy {
  const splits: SplitText[] = [];
  const lines: Element[] = [];
  root.querySelectorAll("[data-split], [data-line]").forEach((el) => {
    if (!el.matches("[data-split]")) return void lines.push(el);
    const split = SplitText.create(el, { type: "lines", mask: "lines", linesClass: "line" });
    splits.push(split);
    lines.push(...split.lines);
  });
  return {
    lines,
    rules: [...root.querySelectorAll("[data-rule]")],
    pops: [...root.querySelectorAll("[data-pop]")],
    buttons: [...root.querySelectorAll("[data-button]")],
    fades: [...root.querySelectorAll("[data-fade]")],
    revert: () => splits.forEach((s) => s.revert()),
  };
}

/** A write-in that is still running, by the element it writes: stopped before anything else moves that copy. */
const writing = new WeakMap<Element, { tl: gsap.core.Timeline; copy: Copy }>();

function settle(root: Element) {
  const live = writing.get(root);
  if (!live) return;
  writing.delete(root);
  live.tl.kill();
  live.copy.revert();
}

export interface RevealOptions {
  delay?: number;
  /** Seconds between one line and the next. */
  stagger?: number;
  duration?: number;
}

/** The write-in of the copy under `root`, as `lay` sets it out on a timeline: the text is uncut again when it has landed. */
function writeIn(root: Element, delay: number, lay: (tl: gsap.core.Timeline, copy: Copy) => void): gsap.core.Timeline {
  if (reducedMotion()) return gsap.timeline();
  settle(root);
  const copy = prepareCopy(root);
  const tl = gsap.timeline({
    delay,
    onComplete: () => {
      if (writing.get(root)?.tl === tl) writing.delete(root);
      copy.revert();
    },
  });
  writing.set(root, { tl, copy });
  lay(tl, copy);
  return tl;
}

/**
 * Buttons draw themselves from `at` on, one after another: the two rules from the left, and the label up out of
 * its mask a moment later. Nothing of it is left on a button once it stands: what it does under a pointer is CSS.
 */
function buttonsIn(tl: gsap.core.Timeline, buttons: Element[], at: number) {
  const d = MOTION.detail;
  const ease = EASE.energy.gsap;
  buttons.forEach((button, i) => {
    const from = at + i * d.buttonStagger;
    tl.fromTo(button.querySelectorAll(".button_rule"), { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: d.in, ease, clearProps: "transform,transformOrigin" }, from);
    tl.fromTo(button.querySelectorAll(".button_label"), { yPercent: 120 }, { yPercent: 0, duration: d.in, ease, clearProps: "transform" }, from + d.labelAt);
  });
}

/**
 * Writes the copy under `root` in: lines rise, rules draw from the left, buttons pop or draw themselves.
 * Returns the timeline (already playing; pause it to play it later).
 */
export function copyIn(root: Element, { delay = 0, stagger = MOTION.panel.inLineStagger, duration = MOTION.panel.in }: RevealOptions = {}): gsap.core.Timeline {
  return writeIn(root, delay, (tl, copy) => {
    const d = MOTION.detail;
    if (copy.rules.length) tl.fromTo(copy.rules, { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: d.rule, ease: EASE.energy.gsap, stagger: d.ruleStagger }, 0);
    if (copy.lines.length) tl.fromTo(copy.lines, { yPercent: 120 }, { yPercent: 0, duration, ease: EASE.energy.gsap, stagger }, 0.04);
    if (copy.fades.length) tl.fromTo(copy.fades, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, ease: "power1.out", stagger: 0.04 }, 0.15);
    if (copy.pops.length) tl.fromTo(copy.pops, { scale: 0 }, { scale: 1, duration: d.pop, ease: d.popEase, stagger: d.popStagger }, 0.2);
    buttonsIn(tl, copy.buttons, 0.2);
  });
}

/**
 * Writes the head of a release's page in, to its own measure (lib/motion.ts, `detail`): the lines of its title
 * lead; every other line follows close behind the one before, whatever it belongs to; the rules draw from the
 * left; then its corner marks pop and its buttons draw themselves.
 */
export function headIn(root: Element, delay = 0): gsap.core.Timeline {
  return writeIn(root, delay, (tl, copy) => {
    const d = MOTION.detail;
    const ease = EASE.energy.gsap;
    const text = copy.lines.filter((line) => line.matches("[data-line]"));
    const title = copy.lines.filter((line) => !line.matches("[data-line]"));
    if (title.length) tl.fromTo(title, { yPercent: 120 }, { yPercent: 0, duration: d.in, ease, stagger: d.titleLineStagger }, 0);
    if (text.length) tl.fromTo(text, { yPercent: 120 }, { yPercent: 0, duration: d.in, ease, stagger: d.textStagger }, d.textStart);
    if (copy.rules.length) tl.fromTo(copy.rules, { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: d.rule, ease, stagger: d.ruleStagger }, d.ruleStart);
    if (copy.fades.length) tl.fromTo(copy.fades, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, ease: "power1.out", stagger: 0.04 }, d.textStart);
    if (copy.pops.length) tl.fromTo(copy.pops, { scale: 0 }, { scale: 1, duration: d.pop, ease: d.popEase, stagger: d.popStagger }, d.ctaStart);
    buttonsIn(tl, copy.buttons, d.ctaStart + d.buttonAt);
  });
}

/** Writes the copy under `root` out: lines leave upward, rules collapse to the right, buttons with them. Resolves when it is gone. */
export function copyOut(root: Element, { stagger = MOTION.panel.outStagger, duration = MOTION.panel.out }: RevealOptions = {}): Promise<void> {
  if (reducedMotion()) return Promise.resolve();
  settle(root);
  const copy = prepareCopy(root);
  return new Promise((resolve) => {
    const tl = gsap.timeline({ onComplete: resolve });
    if (copy.lines.length) tl.to(copy.lines, { yPercent: -120, duration, ease: EASE.ui.gsap, stagger, overwrite: true }, 0);
    if (copy.rules.length) tl.to(copy.rules, { scaleX: 0, transformOrigin: "100% 50%", duration, ease: EASE.ui.gsap, stagger: 0.02, overwrite: true }, 0);
    if (copy.fades.length) tl.to(copy.fades, { autoAlpha: 0, duration: duration * 0.7, ease: "power1.in", overwrite: true }, 0);
    if (copy.pops.length) tl.to(copy.pops, { scale: 0, duration: duration * 0.8, ease: "power2.in", stagger: 0.02, overwrite: true }, 0);
    for (const button of copy.buttons) {
      tl.to(button.querySelectorAll(".button_label"), { yPercent: -120, duration, ease: EASE.ui.gsap, overwrite: true }, 0);
      tl.to(button.querySelectorAll(".button_rule"), { scaleX: 0, transformOrigin: "100% 50%", duration, ease: EASE.ui.gsap, overwrite: true }, 0);
    }
    // Nothing to move takes no time at all.
    if (!tl.duration()) resolve();
  });
}
