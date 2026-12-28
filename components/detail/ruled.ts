import { gsap, reducedMotion, ScrollTrigger } from "@/lib/gsap";
import { EASE, MOTION } from "@/lib/motion";

/*
 * Words standing on rules. A frame is ruled across five times at even steps (`.ruled`, app/globals.css), and a
 * short text, a name or a title, is set on some of those rules, a line to a rule: every line's baseline a little
 * above its rule, and every line somewhere else along it, one to the left and the next to the right. Where each
 * stands is drawn from the text itself, so a name is always set the same way. A button can hang from a rule too
 * (`data-ruled-button`), and a line on its rule keeps to one side of it. Lines can also start in the frame's
 * middle, one under the other, and come out to those places: each is told how far that is (`--line-travel`), and
 * whoever owns the frame says how much of it is done (`--travelled` on the frame, 0 to 1).
 *
 * Markup: `data-ruled-rule` on the five rules, in order; `data-ruled-line` on each line, with the rule it stands
 * on (1 to 5) as `--rule`; `data-ruled-button` on what hangs from a rule, its rule likewise.
 */

/** How lines are scattered. Lengths are shares of the frame's width unless said otherwise. */
const SCATTER = {
  /** How far from the frame's middle a line's own middle is put: between these, each line in its own part of the range. */
  near: 0.12,
  far: 0.46,
  /** How much of its part a line may take at random. */
  jitter: 0.5,
  /** A line alone keeps this close to the middle. */
  alone: 0.16,
  /** Two neighbouring lines' middles are never closer than this. */
  apart: 0.12,
  /** Room kept on either side of a button, in the lines' font size. */
  clear: 1.25,
  /** Lines too wide for their place are set smaller, a step at a time, down to this share of their size. */
  step: 0.92,
  least: 0.5,
} as const;

/** How a line is cut away before it is written in, and when it stands: a little room above and below for accents and tails. */
const CUT = "inset(-35% 0% 100% 0%)";
const WHOLE = "inset(-35% 0% -12% 0%)";

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** How many lines a name or a title is set in: one for a single word, three for a long one, otherwise two. */
export function lineCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words <= 1) return 1;
  return words >= 4 && text.trim().length > 24 ? 3 : 2;
}

/** Cuts `text` into `count` lines of whole words (fewer, if it has fewer words), as even in length as they can be. */
export function linesOf(text: string, count: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const wanted = Math.max(1, Math.min(count, words.length));
  if (wanted <= 1) return [words.join(" ")];
  // Every way of cutting the words into that many runs: the one whose longest line is shortest, and then the most even.
  let best: string[] = [words.join(" ")];
  let least = Infinity;
  const cut = (from: number, left: number, lines: string[]) => {
    if (left === 1) {
      const all = [...lines, words.slice(from).join(" ")];
      const longest = Math.max(...all.map((line) => line.length));
      const score = longest * 1000 + all.reduce((sum, line) => sum + (longest - line.length) ** 2, 0);
      if (score < least) {
        least = score;
        best = all;
      }
      return;
    }
    for (let to = from + 1; to <= words.length - (left - 1); to++) cut(to, left - 1, [...lines, words.slice(from, to).join(" ")]);
  };
  cut(0, wanted, []);
  return best;
}

/** Numbers from 0 to 1 that are always the same for the same text (FNV-1a to start, then mulberry32). */
function drawnFrom(text: string): () => number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far from the frame's middle each of `count` lines is put, as a share of its width: left and right by turns. */
function offsets(count: number, random: () => number): number[] {
  if (count === 1) return [(random() * 2 - 1) * SCATTER.alone];
  const part = (SCATTER.far - SCATTER.near) / count;
  const sizes = Array.from({ length: count }, (_, i) => SCATTER.near + part * (i + 0.5 + (random() - 0.5) * SCATTER.jitter));
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [sizes[i], sizes[j]] = [sizes[j], sizes[i]];
  }
  const first = random() < 0.5 ? -1 : 1;
  return sizes.map((size, i) => size * (i % 2 ? -first : first));
}

const ruleOf = (el: Element) => Number.parseInt(getComputedStyle(el).getPropertyValue("--rule"), 10) || 0;

/** Where a line's baseline is below its top, as a share of its font size: read from the page, since every face differs. */
function baselineOf(line: HTMLElement): number {
  const size = Number.parseFloat(getComputedStyle(line).fontSize);
  if (!size) return 0;
  const probe = document.createElement("span");
  probe.style.cssText = "display:inline-block;width:0;height:0";
  line.append(probe);
  // Both are moved alike by whatever moves the line, so the difference is the line's own.
  const at = probe.getBoundingClientRect().top - line.getBoundingClientRect().top;
  probe.remove();
  return at / size;
}

/**
 * Stands the lines of a ruled frame along their rules, and keeps them there as the frame changes size and as
 * the fonts arrive. `seed` is what their places are drawn from; `calm` keeps a single line in the middle (a
 * narrow frame); `fromMiddle` starts every line in the frame's middle, to come out to its place. Returns what
 * undoes it.
 */
export function standOnRules(host: HTMLElement, seed: string, calm = false, fromMiddle = false): () => void {
  const lines = [...host.querySelectorAll<HTMLElement>("[data-ruled-line]")];
  const text = lines[0]?.parentElement;
  if (!text) return () => undefined;
  const random = drawnFrom(seed);
  const shares = offsets(lines.length, random);
  if (calm && lines.length === 1) shares[0] = 0;

  const lay = () => {
    // At their own size first: that is what is measured.
    text.style.removeProperty("font-size");
    const style = getComputedStyle(host);
    const size = Number.parseFloat(getComputedStyle(text).fontSize) || 16;
    // The rules end at the frame's padding; lines keep as much again inside them.
    const left = Number.parseFloat(style.paddingLeft) * 2;
    const right = host.clientWidth - Number.parseFloat(style.paddingRight) * 2;
    const width = right - left;
    if (width <= 0) return;
    const widths = lines.map((line) => line.offsetWidth);
    const rules = lines.map(ruleOf);
    const button = host.querySelector<HTMLElement>("[data-ruled-button]");
    const buttonRule = button ? ruleOf(button) : 0;
    const buttonLeft = button ? button.offsetLeft : 0;
    const buttonRight = button ? buttonLeft + button.offsetWidth : 0;

    /** Every line's left edge with the lines at `fit` of their size, or null if one of them has no room. */
    const place = (fit: number, anyway: boolean): number[] | null => {
      const middles: number[] = [];
      for (let i = 0; i < lines.length; i++) {
        const w = widths[i] * fit;
        const lo = left + w / 2;
        const hi = right - w / 2;
        if (lo > hi && !anyway) return null;
        let middle = lo > hi ? (left + right) / 2 : clamp(left + width * (0.5 + shares[i]), lo, hi);
        if (i > 0 && lo <= hi && Math.abs(middle - middles[i - 1]) < width * SCATTER.apart) {
          // Too nearly under its neighbour: further out on its own side, as far as there is room.
          const side = shares[i] < 0 ? -1 : 1;
          middle = clamp(middles[i - 1] + side * width * SCATTER.apart, lo, hi);
        }
        if (button && rules[i] === buttonRule) {
          const clear = SCATTER.clear * size * fit;
          const before = buttonLeft - clear - w / 2;
          const after = buttonRight + clear + w / 2;
          if (middle > before && middle < after) {
            const onLeft = before >= lo ? Math.min(hi, before) : null;
            const onRight = after <= hi ? Math.max(lo, after) : null;
            const first = shares[i] < 0 ? onLeft : onRight;
            const beside = first ?? onLeft ?? onRight;
            if (beside === null && !anyway) return null;
            if (beside !== null) middle = beside;
          }
        }
        middles.push(middle);
      }
      return middles.map((middle, i) => middle - (widths[i] * fit) / 2);
    };

    let fit = 1;
    let places = place(fit, false);
    while (!places && fit > SCATTER.least) {
      fit = Math.max(SCATTER.least, fit * SCATTER.step);
      places = place(fit, fit <= SCATTER.least);
    }
    if (!places) return;
    const lefts = places;
    if (fit < 1) text.style.fontSize = `${(size * fit).toFixed(2)}px`;
    text.style.setProperty("--line-baseline", baselineOf(lines[0]).toFixed(4));
    lines.forEach((line, i) => {
      line.style.setProperty("--line-x", `${lefts[i].toFixed(1)}px`);
      // How far that is from where the line would be in the frame's middle.
      if (fromMiddle) line.style.setProperty("--line-travel", `${(lefts[i] - (host.clientWidth - widths[i] * fit) / 2).toFixed(1)}px`);
    });
    text.setAttribute("data-set", "");
  };

  lay();
  let frame = 0;
  const again = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(lay);
  };
  const observer = new ResizeObserver(again);
  observer.observe(host);
  // So is a button that changes its words (Listen, Pause).
  const button = host.querySelector<HTMLElement>("[data-ruled-button]");
  if (button) observer.observe(button);
  // A face that arrives late is a different width.
  document.fonts.addEventListener("loadingdone", again);

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    document.fonts.removeEventListener("loadingdone", again);
    text.removeAttribute("data-set");
    text.style.removeProperty("font-size");
    text.style.removeProperty("--line-baseline");
    for (const line of lines) {
      line.style.removeProperty("--line-x");
      line.style.removeProperty("--line-travel");
    }
  };
}

/**
 * Writes a ruled frame in, a rule at a time, as each comes onto the screen: the rule is drawn out from its
 * middle, the lines standing on it rise into view, and a button hanging from it draws its own two rules and
 * raises its label. Call it inside a GSAP context (useGSAP), which undoes it. Nothing moves for a visitor who
 * asked for less motion.
 */
export function revealRules(host: HTMLElement) {
  if (reducedMotion()) return;
  const m = MOTION.ruled;
  const ease = EASE.energy.gsap;
  const lines = [...host.querySelectorAll<HTMLElement>("[data-ruled-line]")];
  const buttons = [...host.querySelectorAll<HTMLElement>("[data-ruled-button]")];
  host.querySelectorAll<HTMLElement>("[data-ruled-rule]").forEach((rule, index) => {
    const mine = lines.filter((line) => ruleOf(line) === index + 1);
    const hung = buttons.filter((button) => ruleOf(button) === index + 1);
    const bars = hung.flatMap((button) => [...button.querySelectorAll(".button_rule")]);
    const labels = hung.flatMap((button) => [...button.querySelectorAll(".button_label")]);
    const tl = gsap.timeline({ paused: true });
    tl.fromTo(rule, { scaleX: 0, transformOrigin: "50% 50%" }, { scaleX: 1, duration: m.rule, ease }, 0);
    if (mine.length) {
      tl.fromTo(mine, { clipPath: CUT, "--line-rise": `${m.rise}em` }, { clipPath: WHOLE, "--line-rise": "0em", duration: m.line, ease, stagger: m.lineStagger }, m.lineStart);
    }
    // The button's own motion under a pointer is CSS: nothing of this is left on it once it stands.
    if (bars.length) tl.fromTo(bars, { scaleX: 0, transformOrigin: "50% 50%" }, { scaleX: 1, duration: m.button, ease, clearProps: "transform" }, m.buttonStart);
    if (labels.length) tl.fromTo(labels, { yPercent: 120 }, { yPercent: 0, duration: m.button, ease, clearProps: "transform" }, m.buttonStart + m.labelAt);
    ScrollTrigger.create({ trigger: rule, start: "top bottom", once: true, onEnter: () => tl.play() });
  });
}

/**
 * Writes in a button that hangs from a rule without `data-ruled-button`, one that comes after its frame was
 * written in (a soundtrack's trailer, found later): its two rules drawn and its label raised as its rule comes onto
 * the screen, or at once when it has. Call it inside a GSAP context. Nothing moves for a visitor who asked for less motion.
 */
export function revealButton(button: HTMLElement) {
  if (reducedMotion()) return;
  const m = MOTION.ruled;
  const ease = EASE.energy.gsap;
  const tl = gsap.timeline({ paused: true });
  tl.fromTo(button.querySelectorAll(".button_rule"), { scaleX: 0, transformOrigin: "50% 50%" }, { scaleX: 1, duration: m.button, ease, clearProps: "transform" }, m.buttonStart);
  tl.fromTo(button.querySelectorAll(".button_label"), { yPercent: 120 }, { yPercent: 0, duration: m.button, ease, clearProps: "transform" }, m.buttonStart + m.labelAt);
  ScrollTrigger.create({ trigger: button, start: "top bottom", once: true, onEnter: () => tl.play() });
}

/** Writes a ruled frame out: its lines leave upward and its rules fold, the last first. Call it as the page goes. */
export function foldRules(host: HTMLElement, duration: { lines: number; rules: number }) {
  const ease = EASE.ui.gsap;
  gsap.to(host.querySelectorAll("[data-ruled-line]"), { clipPath: CUT, "--line-rise": `${-MOTION.ruled.rise}em`, duration: duration.lines, ease, stagger: 0.03, overwrite: true });
  gsap.to(host.querySelectorAll("[data-ruled-rule]"), { scaleX: 0, transformOrigin: "100% 50%", duration: duration.rules, ease, stagger: { each: 0.04, from: "end" }, overwrite: true });
}
