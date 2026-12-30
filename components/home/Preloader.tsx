"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { DiscScene } from "@/components/three/DiscScene";
import { gsap, reducedMotion, useGSAP } from "@/lib/gsap";
import { MOTION } from "@/lib/motion";
import { useShop } from "./store";

/** The shop's mark, a letter to a cell: what the count shows on its first beat. */
const MARK = ["M", "–", "C"];
/** A drum: the ten figures twice over, so that a roll always goes forward (from 9 on to 0, never back). */
const FIGURES = Array.from({ length: 20 }, (_, i) => i % 10).join("\n");
/** A figure's share of its drum, in percent. */
const STEP = 5;
const between = (low: number, high: number) => () => String(low + Math.round(Math.random() * (high - low)));
/** What the count shows in turn (null: the mark), and how far the load must have got for each (0 to 1). */
const BEATS: { at: number; figures: (() => string) | null }[] = [
  { at: 0.05, figures: null },
  { at: 0.5, figures: between(40, 52) },
  { at: 0.75, figures: between(68, 80) },
  { at: 1, figures: () => "100" },
];
/** The stage being ready is this much of the load; the covers round the first disc are the rest. */
const STAGE_SHARE = 0.18;
/** The disc starts to rise this far into the load after the stage is ready, and faces by `FACING_BY` of it. */
const RISE_LAG = 0.03;
const FACING_BY = 0.8;
/** The count has left by the time the disc has done this much of its growing. */
const PUSHED_BY = 0.7;
/** A cover that never answers must not keep the count from 100. */
const GIVE_UP_MS = 8000;
/**
 * Before the count's first beat, a frame this late means the page was held up (the stage's first frame can take a
 * while) and not that the count went on: that time is not counted, up to `HELD_UP_MOST_MS` of it in all, so a
 * device that is merely slow is not kept waiting.
 */
const HELD_UP_MS = 250;
const HELD_UP_MOST_MS = 4000;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const inOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const turnEase = (t: number) => 1 - (1 - t) ** 2.4;
const riseEase = (t: number) => 1 - (1 - t) ** 3;

/** A cell of the count, or a drum of the years: what moves in it, and what it shows. */
interface Cell {
  cell: HTMLElement;
  shell: HTMLElement;
  inner: HTMLElement;
  /** As wide as what it holds, in pixels: always its width as laid out. */
  width: number;
  /** How far it has unfolded (0 to 1): its mask and its place in the row, drawn by `lay`, never laid out. */
  open: number;
  shown: boolean;
  /** A drum: the place on it of the figure it shows (0 to 19). */
  pos: number;
}

function cellsIn(root: HTMLElement, selector: string): Cell[] {
  const found: Cell[] = [];
  for (const cell of root.querySelectorAll<HTMLElement>(selector)) {
    const shell = cell.querySelector<HTMLElement>(".preloader_shell");
    const inner = cell.querySelector<HTMLElement>("[data-inner]");
    if (shell && inner) found.push({ cell, shell, inner, width: 0, open: 0, shown: false, pos: 0 });
  }
  return found;
}

/** Where an element's top edge lies on the screen as laid out: whatever is sliding it about is left out of account. */
function restingTop(el: HTMLElement): number {
  let top = 0;
  let node: HTMLElement = el;
  while (node.offsetParent instanceof HTMLElement) {
    top += node.offsetTop;
    node = node.offsetParent;
  }
  return top + node.getBoundingClientRect().top;
}

function Drum({ year }: { year?: number }) {
  return (
    <span className="preloader_cell" data-cell={year === undefined ? "drum" : undefined} data-year={year}>
      <span className="preloader_shell">
        <span className="preloader_drum" data-inner>
          {FIGURES}
        </span>
      </span>
    </span>
  );
}

interface PreloaderProps {
  /** A shelf's first load, which is counted; a release's page simply opens when it is ready. */
  counted: boolean;
  /** What stands at the screen's left on a wide screen: the shop's name and the shelf's. */
  label: string;
  /** The year of the oldest record on the shelf: the years at the screen's right roll from it to this one. */
  since: number;
  /** Resolves when the page is ready to be shown (the visitor's library has answered, the first cover is in). */
  ready(): Promise<unknown>;
  /** The header may come on. */
  onGreet(): void;
  /** The page opens: its header takes its links back, its copy writes itself in. */
  onDone(): void;
  /** There is nothing left of the first load to show. */
  onGone(): void;
}

/**
 * A shelf's first load. A count comes up as a nought at the screen's foot, shows the shop's mark on its first
 * beat (the header comes on with it), and climbs to 100 over three more as it goes round the first disc, from
 * under it to over it, while that disc rises and turns to face; on a wide screen the shelf's name stands at one
 * side and the years of its records roll by at the other. Then the disc grows to its size, pushing the count
 * out of its masks, and the shelf fans out behind it. The count follows what has in fact loaded (the stage, then
 * the covers round the first disc), so it never finishes ahead of the page.
 *
 * Where nothing is counted (a release's page, a visitor who asked for less motion, no 3D stage) the page opens as
 * soon as it is ready, and the header's word and spinner say the rest (components/home/Nav.tsx).
 */
export function Preloader(props: PreloaderProps) {
  const shop = useShop();
  // Decided by the page the visit began on: a crossing while the count leaves does not take it down.
  const [counted] = useState(props.counted);
  const rootRef = useRef<HTMLDivElement>(null);
  // Set up once; it calls whatever the props are by then.
  const latestRef = useRef(props);
  useLayoutEffect(() => {
    latestRef.current = props;
  });

  useGSAP(
    () => {
      const now = () => latestRef.current;
      const root = rootRef.current;
      const count = root?.querySelector<HTMLElement>(".preloader_count");
      const letters = root ? cellsIn(root, '.preloader_count [data-cell="glyph"]') : [];
      const drums = root ? cellsIn(root, '.preloader_count [data-cell="drum"]') : [];
      const units = drums[drums.length - 1];
      const waiting = now().ready();
      let over = false;
      const open = () => {
        if (over) return;
        over = true;
        now().onGreet();
        now().onDone();
      };

      if (!counted || reducedMotion() || !root || !count || !units) {
        now().onGreet();
        // Lines are cut where the display face breaks them, so a page that is written in waits for that face.
        const faces = reducedMotion() ? null : Promise.race([document.fonts.ready, new Promise((r) => window.setTimeout(r, 2000))]);
        void Promise.all([waiting, faces]).then(open);
        return () => void (over = true);
      }

      const m = MOTION.preloader;
      const cells = [...letters, ...drums];
      const sides = gsap.utils.toArray<HTMLElement>("[data-side]", root);
      const sideTexts = gsap.utils.toArray<HTMLElement>(".preloader_side-text", root);
      const years = cellsIn(root, "[data-year]");
      const calls: gsap.core.Tween[] = [];
      const thisYear = new Date().getFullYear();
      const since = clamp(Math.round(now().since) || thisYear, 0, thisYear);
      let yearShown = since;

      /* ---------------------------------------------------------------- how it starts */

      // Only the last drum stands open, its nought a step under its mask; the letters wait under theirs.
      units.open = 1;
      gsap.set(
        letters.map((c) => c.inner),
        { yPercent: 100 },
      );
      gsap.set(units.inner, { yPercent: STEP });
      units.shown = true;
      gsap.set(sideTexts, { yPercent: 120 });
      const from = String(since).padStart(years.length, "0");
      years.forEach((drum, i) => {
        drum.pos = Number.parseInt(from[i] ?? "0", 10) || 0;
        drum.shown = true;
        gsap.set(drum.inner, { yPercent: -drum.pos * STEP });
      });
      root.setAttribute("data-live", "");

      /* ---------------------------------------------------------------- where it may stand */

      const range = document.createRange();
      const natural = (el: HTMLElement) => {
        range.selectNodeContents(el);
        return range.getBoundingClientRect().width;
      };
      /** The count at its widest and its height; its place as laid out (`top`, `mid`); the room it has (`low` to `high`, `left` to `right`). */
      const box = { wide: 0, tall: 0, top: 0, mid: 0, low: 0, high: 0, left: 0, right: 0 };
      /**
       * Every cell keeps its full width in the row as laid out, so nothing in it is moved by layout while it unfolds
       * (Chrome would count that as a shift): its mask is a clip, and the cells close up to the left of it, round the
       * row's middle, by a slide.
       */
      const lay = () => {
        const full = cells.reduce((sum, c) => sum + c.width, 0);
        const shown = cells.reduce((sum, c) => sum + c.width * c.open, 0);
        let closed = 0;
        for (const c of cells) {
          gsap.set(c.cell, { x: (full - shown) / 2 - closed, clipPath: `inset(0 ${c.width * (1 - c.open)}px 0 0)` });
          closed += c.width * (1 - c.open);
        }
      };
      const measure = () => {
        const em = Number.parseFloat(getComputedStyle(count).fontSize) || 16;
        for (const c of cells) c.width = natural(c.inner);
        lay();
        box.wide = Math.max(
          letters.reduce((sum, c) => sum + c.width, 0),
          units.width * drums.length,
        );
        box.tall = count.offsetHeight || em;
        box.top = count.offsetTop;
        // The overlay is as wide as the page is laid out (a scrollbar's room is not part of it).
        box.mid = root.clientWidth / 2;
        // Clear of the notch, wherever the screen has one (the stylesheet pads the overlay by it).
        const safe = getComputedStyle(root);
        box.low = box.top + (Number.parseFloat(safe.paddingTop) || 0);
        box.high = window.innerHeight - box.top;
        box.left = (Number.parseFloat(safe.paddingLeft) || 0) + em / 2 + box.wide / 2;
        box.right = root.clientWidth - (Number.parseFloat(safe.paddingRight) || 0) - em / 2 - box.wide / 2;
        // And of the header: at the head of a wide screen, a dock at the foot of a narrow one.
        const list = document.querySelector<HTMLElement>(".nav_list");
        if (!list?.offsetHeight) return;
        const gap = box.tall * m.navGap;
        const top = restingTop(list);
        if (top < window.innerHeight / 2) box.low = Math.max(box.low, top + list.offsetHeight + gap);
        else box.high = Math.min(box.high, top - gap);
      };
      measure();

      /** How far round the disc the count has gone: under it at 0, beside it at a quarter turn, over it at a half. */
      const orbit = { theta: 0 };
      /** The disc on the screen, and how much the count's place is the disc's to decide. */
      const disc = { x: 0, y: 0, r: 0 };
      const joined = { share: 0 };
      /** The disc's radius as drawn and at rest, and what it was when it set off. */
      const size: { live: number; rest: number; from: number | null } = { live: 0, rest: 0, from: null };

      const beside = (x: number, y: number, r: number) => {
        const gap = box.tall * m.discGap;
        return {
          x: clamp(x - Math.sin(orbit.theta) * (r + box.wide / 2 + gap), box.left, Math.max(box.left, box.right)),
          y: clamp(y + Math.cos(orbit.theta) * (r + box.tall / 2 + gap), box.low + box.tall / 2, Math.max(box.low, box.high - box.tall) + box.tall / 2),
        };
      };
      const place = () => {
        // With no disc to stand by, it stands as if one were far below the screen.
        const alone = beside(box.mid, window.innerHeight * 2, 0);
        const by = joined.share > 0 ? beside(disc.x, disc.y, disc.r) : alone;
        gsap.set(count, { x: mix(alone.x, by.x, joined.share) - box.mid, y: mix(alone.y, by.y, joined.share) - box.top - box.tall / 2 });
      };
      place();

      /* ---------------------------------------------------------------- what it shows */

      const rollTo = (drum: Cell, figure: number, delay: number, duration: number) => {
        if (drum.pos >= 10) {
          drum.pos -= 10;
          gsap.set(drum.inner, { yPercent: -drum.pos * STEP });
        }
        const to = figure > drum.pos % 10 ? figure : 10 + figure;
        drum.pos = to;
        gsap.to(drum.inner, { yPercent: -to * STEP, duration, ease: m.ease.roll, delay, overwrite: true });
      };
      const unfold = (c: Cell) => {
        if (c.shown) return;
        c.shown = true;
        gsap.to(c, { open: 1, duration: m.letter, ease: m.ease.unfold, overwrite: true, onUpdate: lay });
      };
      const fold = (c: Cell) => {
        if (!c.shown) return;
        c.shown = false;
        gsap.to(c, { open: 0, duration: m.letter, ease: m.ease.fold, overwrite: true, onUpdate: lay });
      };
      /** Writes the mark (no figures) or a number: cells unfold for what is new, and fold on what leaves upward. */
      const write = (figures: string | null, roll: number) => {
        for (const c of letters) {
          if (figures === null) {
            unfold(c);
            gsap.to(c.inner, { yPercent: 0, duration: m.letter, ease: m.ease.unfold, overwrite: true });
          } else if (c.shown) {
            fold(c);
            gsap.to(c.inner, { yPercent: -100, duration: m.letter, ease: m.ease.letterOut, overwrite: true });
          }
        }
        const text = (figures ?? "").slice(-drums.length).padStart(drums.length, " ");
        drums.forEach((drum, i) => {
          const figure = Number.parseInt(text[i] ?? " ", 10);
          if (Number.isNaN(figure)) {
            if (drum.shown) gsap.to(drum.shell, { yPercent: -110, duration: m.letter, ease: m.ease.letterOut, overwrite: true });
            return fold(drum);
          }
          if (!drum.shown) {
            // It opens on the figure before its own, and rolls on to it.
            const first = Math.max(0, figure - 1);
            drum.pos = first;
            gsap.set(drum.inner, { yPercent: -first * STEP });
            gsap.set(drum.shell, { yPercent: 0, overwrite: true });
            unfold(drum);
            if (first === figure) return;
          }
          rollTo(drum, figure, (drums.length - 1 - i) * m.rollStagger, roll);
        });
      };
      const yearTo = (year: number) => {
        const to = clamp(Math.round(year), since, thisYear);
        if (to <= yearShown) return;
        yearShown = to;
        const text = String(to).padStart(years.length, "0");
        years.forEach((drum, i) => {
          const figure = Number.parseInt(text[i] ?? "0", 10) || 0;
          if (figure !== drum.pos % 10) rollTo(drum, figure, 0, m.yearRoll);
        });
      };

      /* ---------------------------------------------------------------- how it leaves */

      /** Each cell's turn to go, as a share of the disc's growing (those in sight, left to right). */
      let turns: number[] = [];
      let pushing = false;
      let pushed = false;
      const startPush = () => {
        const seen = cells.filter((c) => c.width * c.open > 0.5);
        const steps = Math.max(1, seen.length - 1);
        const spread = clamp(m.pushStagger, 0, 0.8);
        turns = cells.map((c) => {
          const i = seen.indexOf(c);
          return i < 0 ? 0 : (spread * i) / steps;
        });
        gsap.killTweensOf(cells.map((c) => c.shell));
        size.from = size.live;
        pushing = true;
      };
      /** The growing disc pushes the count up out of its masks. */
      const push = () => {
        if (!pushing || pushed || size.from === null) return;
        const room = size.rest - size.from;
        const done = clamp((room > 0.5 ? clamp((size.live - size.from) / room, 0, 1) : 1) / PUSHED_BY, 0, 1);
        const span = 1 - Math.max(0, ...turns);
        cells.forEach((c, i) => gsap.set(c.shell, { yPercent: -110 * clamp((done - (turns[i] ?? 0)) / Math.max(0.05, span), 0, 1) }));
        if (done >= 1) pushed = true;
      };

      /** When the count began: on its first frame, by which the stage has been made; put off by whatever holds the page up before the first beat. */
      let began = 0;
      let stage: DiscScene | null = null;
      let total = 0;
      let loaded = 0;
      /** How far the count had got when the stage was ready, and when that was. */
      let readyAt = 0;
      let readyTime = 0;
      let late = false;
      let got = 0;
      let beat = 0;
      let leaving = false;
      let faces = false;
      void document.fonts.ready.then(() => {
        faces = true;
        if (!over) measure();
      });

      const finish = () => {
        if (over) return;
        gsap.ticker.remove(tick);
        window.removeEventListener("resize", measure);
        for (const call of calls) call.kill();
        open();
        now().onGone();
      };

      const leave = (scene: DiscScene) => {
        leaving = true;
        const wait = Math.max(0, m.setOff);
        calls.push(
          gsap.delayedCall(wait, () => {
            if (over) return;
            startPush();
            yearTo(thisYear);
            void scene.fanPreload().then(() => {
              if (over) return;
              gsap.set(
                cells.map((c) => c.shell),
                { yPercent: -110 },
              );
              finish();
            });
          }),
          gsap.delayedCall(wait + m.navAfter, () => {
            if (!over) now().onDone();
          }),
        );
        gsap.to(sideTexts, { yPercent: -120, duration: m.exit, ease: m.ease.letterOut, delay: wait, stagger: m.side.outStagger, overwrite: true });
        gsap.to(sides, { y: `-${m.lift * 0.6}em`, duration: m.side.drift, ease: m.ease.drift, delay: wait });
      };

      /** How much has loaded (0 to 1). */
      const load = (time: number) => {
        let share = STAGE_SHARE * clamp((time - began) / (m.sceneCreep * 1000), 0, 1);
        if (stage) share = total && time - began < GIVE_UP_MS ? STAGE_SHARE + (loaded / total) * (1 - STAGE_SHARE) : 1;
        // The figures are not shown at 100 in a face that is still on its way.
        return faces ? share : Math.min(share, 0.9);
      };

      const openEase = gsap.parseEase(m.ease.open);
      let last = 0;
      let held = 0;
      function tick() {
        if (over) return;
        const time = performance.now();
        if (!began) {
          began = last = time;
          // Measured once more when the header has had time to be laid out, and once it has come on.
          calls.push(gsap.delayedCall(0.5, measure), gsap.delayedCall(1.2, measure));
        }
        // Until its first beat the count stands still while the page is held up: the nought has its rise all the same.
        if (beat === 0 && time - last > HELD_UP_MS && held < HELD_UP_MOST_MS) {
          began += time - last;
          held += time - last;
        }
        const dt = clamp((time - last) / 1000, 0, 0.1);
        last = time;
        const elapsed = (time - began) / 1000;
        const scene = shop.sceneRef.current;
        // The nought comes up into its mask.
        if (beat === 0) gsap.set(units.inner, { yPercent: STEP * (1 - openEase(clamp((elapsed - m.openAt) / m.open, 0, 1))) });

        // The stage has the shelf: the disc is to start from just over the count, and the count's place is its to decide.
        if (scene?.preloading && joined.share === 0 && !gsap.isTweening(joined)) {
          scene.floorPreload(box.high - box.tall - box.tall * m.discGap);
          if (elapsed > m.openAt) gsap.to(joined, { share: 1, duration: m.travel, ease: m.ease.travel });
          else joined.share = 1;
        }

        let goal = Math.min(load(time), clamp(elapsed / m.minDuration, 0, 1));
        if (late) goal = Math.min(goal, readyAt + (1 - readyAt) * clamp((time - readyTime) / (m.rise * 1000), 0, 1));
        got += (goal - got) * (1 - Math.exp(-m.chase * dt));
        if (goal >= 1 && got > 0.995) got = 1;

        if (stage) {
          const start = readyAt + RISE_LAG;
          stage.posePreload(turnEase(clamp((got - start) / (FACING_BY - start), 0, 1)), riseEase(clamp((got - start) / (1 - start), 0, 1)));
        }
        if (scene && joined.share > 0) {
          const at = scene.preloadAnchor();
          Object.assign(disc, { x: at.x, y: at.y, r: at.r });
          size.live = at.live;
          size.rest = at.rest;
        }
        if (stage) {
          push();
          yearTo(since + Math.floor(inOut(got) * (thisYear - since - 1) + 1e-6));
        }
        place();

        const next = BEATS[beat];
        const timing = m.beats[beat];
        if (next && timing && got >= next.at && elapsed >= timing.after) {
          write(next.figures ? next.figures() : null, timing.roll);
          gsap.to(orbit, { theta: Math.PI * ((beat + 1) / BEATS.length), duration: timing.travel, ease: m.ease.travel, overwrite: true });
          beat += 1;
          // The mark is up: the header comes on with it.
          if (beat === 1) now().onGreet();
        }
        if (stage && got >= 1 && beat >= BEATS.length && !leaving) leave(stage);
      }

      gsap.ticker.add(tick);
      window.addEventListener("resize", measure, { passive: true });

      void waiting.then(() => {
        if (over) return;
        const scene = shop.sceneRef.current;
        // No stage to count round: the page simply opens.
        if (!scene?.preloading) return finish();
        stage = scene;
        const covers = scene.coversNear();
        total = covers.length;
        readyAt = got;
        readyTime = performance.now();
        late = m.minDuration - (readyTime - (began || readyTime)) / 1000 < m.rise;
        for (const side of sides) {
          gsap.to(side.querySelectorAll(".preloader_side-text"), { yPercent: 0, duration: m.side.in, ease: m.ease.unfold, stagger: m.side.inStagger, overwrite: true });
        }
        for (const cover of covers) void cover.then(() => (loaded += 1));
      });

      return () => {
        over = true;
        gsap.ticker.remove(tick);
        window.removeEventListener("resize", measure);
        for (const call of calls) call.kill();
        gsap.killTweensOf([orbit, joined, count, ...sides, ...sideTexts, ...cells, ...[...cells, ...years].flatMap((c) => [c.cell, c.shell, c.inner])]);
        root.removeAttribute("data-live");
      };
    },
    { scope: rootRef },
  );

  if (!counted) return null;
  const from = String(props.since).padStart(4, "0").slice(-4);
  return (
    <div className="preloader" ref={rootRef} role="status" aria-label="Loading the shelf">
      <div className="preloader_count heading-l" aria-hidden>
        {MARK.map((letter, i) => (
          <span className="preloader_cell" data-cell="glyph" key={i}>
            <span className="preloader_shell">
              <span className="preloader_glyph" data-inner>
                {letter}
              </span>
            </span>
          </span>
        ))}
        <Drum />
        <Drum />
        <Drum />
      </div>
      <div className="preloader_left" data-side aria-hidden>
        <div className="preloader_side-line">
          <div className="preloader_side-text paragraph-m">{props.label}</div>
        </div>
      </div>
      <div className="preloader_right" data-side aria-hidden>
        <div className="preloader_side-line">
          <div className="preloader_side-text paragraph-m">
            <span className="preloader_years">
              {[...from].map((figure, i) => (
                <Drum year={Number(figure) || 0} key={i} />
              ))}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
