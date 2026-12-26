import { gsap, reducedMotion, ScrollTrigger } from "@/lib/gsap";
import { CAN_HOVER, DOCK_LAYOUT } from "@/lib/media";
import { MOTION } from "@/lib/motion";

/*
 * The foot of a release's page. The page is a sheet of paper lying on the picture of who made the record, and
 * its lower edge is not cut straight: it is a shoreline, higher in the middle, that is never still, draws back
 * up the sheet as the page is scrolled, runs ahead of a fast scroll, and gives way to a pointer that sweeps
 * through it (upward, the paper is bitten into; downward, it is pushed out over the picture).
 *
 * How: a grid lies over the foot of the sheet, and every point of it holds a height: its own, moved by two
 * fields of noise that are turned into one another (so the line drifts without ever repeating on the beat), by
 * the hill that lifts its middle, and by the dents the pointer leaves. The line is where those heights cross one
 * level (marching squares), islands and all, and the sheet is clipped to it (`clip-path: path()`).
 *
 * The lengths the layout needs are written on the sheet's parent as `--dissolve-*`, and the sheet is marked
 * `data-dissolve` (app/globals.css): the sheet grows an apron below its foot for the line to fall into, what
 * stands on it keeps above where the line rests, and what lies under is drawn up beneath both.
 */

/** The line's shape. Lengths are shares of the "span": a screen's height, or two thirds of it where the header is a dock. */
const SHAPE = {
  /** How far above the sheet's foot the line rests, and how far it has drawn back once the picture has the screen. */
  peek: 0.19,
  reach: 0.32,
  /** How far the noise carries it, and how much higher its middle stands than its ends. */
  wander: 0.13,
  hill: 0.13,
  /** At the sheet's sides the noise carries this share as far. */
  edge: 0.5,
  /** Downward the noise counts for this much: the line has bays, not tongues. */
  below: 0.4,
  /** How much of the noise turns over in time; at the sides, this share of that. */
  life: 0.85,
  lifeEdge: 0.15,
  /** A fast scroll carries the line this share of `wander` further, and turns it over this much faster. */
  surge: 0.55,
  agitate: 2.2,
  /** Pixels a second that count as a fast scroll. */
  velocityRef: 2600,
  /** The share of the picture's way up the screen over which the line draws back. */
  finish: 0.85,
  /** The noise: the size of its features in pixels, how far it is bent by itself, and a finer grain on top. */
  scale: 230,
  warp: 1.25,
  detail: 0.16,
  /** Its values lie around `noiseMean`, `noiseSpread` to either side: they are spread out to -1…1. */
  noiseMean: 0.478,
  noiseSpread: 0.26,
  seed: 1,
  /** The grid's cell in pixels, and how many cells it runs past the sheet on every side. */
  cell: 16,
  margin: 3,
  /** Islands smaller than this across are left out. */
  minBlob: 45,
  /** Room below the sheet beyond what the line should ever need. */
  safety: 0.12,
  /** How often it is redrawn when only the noise moves. */
  idleFps: 60,
};
type Shape = typeof SHAPE;
/** On a phone: a coarser grid, smaller features, half the frames. */
const SMALL: Partial<Shape> = { scale: 160, cell: 20, idleFps: 30 };
const SMALL_SCREEN = "(max-width: 767px)";

/** What a pointer does to the line. */
const POINTER = {
  /** Room kept for its dents, as a share of `wander`. */
  reserve: 0.35,
  /** The deepest dent, as a share of the band the line lives in. */
  bite: 0.5,
  /** A dent's size in pixels when it is made; it spreads to `spread` times that while it fades, thinning as it goes. */
  drop: 90,
  spread: 2.6,
  thin: 0.9,
  /** How far from round a dent is; more so (`stir`) where the paper is already disturbed. */
  wobble: 0.22,
  wobbleMax: 0.6,
  stir: 1.3,
  /** Paper disturbed by this share of the band keeps the pointer's hold on it, however far the line has gone. */
  wake: 0.15,
  /** Pixels a second for a full dent; this share of that already decides whether it bites or pushes. */
  speed: 900,
  turn: 0.3,
  /** Sideways movement counts for this share of up and down. */
  glide: 0.3,
  /** How far from the line the pointer still reaches it, in pixels. */
  band: 120,
  /** Nothing is bitten out of the paper within this many pixels of a link or a button. */
  guard: 110,
  /** How many dents are kept, and the share of a dent's size the pointer must travel before it leaves another. */
  drops: 28,
  step: 0.3,
  /** How far from the pointer a dent may land, as a share of its size. */
  scatter: 0.35,
  /** Of the positions the browser batched into one event, this many of the last are used. */
  coalesce: 6,
};

const TAU = Math.PI * 2;
const INTERACTIVE = 'a[href], button, input, select, textarea, summary, [role="button"], [role="link"], [tabindex]';
const VARS = ["--dissolve-apron", "--dissolve-lead", "--dissolve-rest"] as const;
/** Heights no level reaches: a point pinned to one is always paper, or never. */
const ALWAYS = -1e9;
const NEVER = 1e9;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const fract = (v: number) => v - Math.floor(v);
/** From 0 to 1, leaving and arriving gently. */
const smoother = (v: number) => {
  const t = clamp(v, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/* ------------------------------------------------------------------ the noise */

/** Smooth noise between 0 and 1, bent by itself so its features run like water, with a finer grain over it. */
function noiseOf(seed: number) {
  const hash = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453);
  const value = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    return hash(xi, yi) * (1 - u) * (1 - v) + hash(xi + 1, yi) * u * (1 - v) + hash(xi, yi + 1) * (1 - u) * v + hash(xi + 1, yi + 1) * u * v;
  };
  const layered = (x: number, y: number) => value(x, y) * 0.66 + value((0.8 * x + 0.6 * y) * 2.03, (-0.6 * x + 0.8 * y) * 2.03) * 0.34;
  return (x: number, y: number) => {
    const a = layered(x, y);
    const b = layered(x + 5.2, y + 1.3);
    const bent = layered(x + SHAPE.warp * a, y + SHAPE.warp * b);
    return bent * (1 - SHAPE.detail) + layered(x * 4.1 + a, y * 4.1 + b) * SHAPE.detail;
  };
}

/** The two fields, kept between pages: every release's sheet is cut from the same noise. */
const noise = { key: "", stride: 0, rows: 0, a: new Float32Array(0), b: new Float32Array(0) };

/** The fields for a grid of at least `stride` points by `rows`, spread to -1…1. */
function noiseFor(shape: Shape, stride: number, rows: number) {
  const key = `${shape.cell}|${shape.scale}`;
  if (noise.key === key && noise.stride >= stride && noise.rows >= rows) return noise;
  const wide = noise.key === key ? Math.max(stride, noise.stride) : stride;
  const deep = noise.key === key ? Math.max(rows, noise.rows) : rows;
  const sampleA = noiseOf(SHAPE.seed);
  const sampleB = noiseOf(SHAPE.seed + 137.13);
  const spread = (v: number) => Math.tanh((v - SHAPE.noiseMean) / SHAPE.noiseSpread);
  const a = new Float32Array(wide * deep);
  const b = new Float32Array(wide * deep);
  const origin = -shape.margin * shape.cell;
  for (let row = 0; row < deep; row++) {
    const y = (origin + row * shape.cell) / shape.scale;
    for (let col = 0; col < wide; col++) {
      const x = (origin + col * shape.cell) / shape.scale;
      a[row * wide + col] = spread(sampleA(x, y));
      b[row * wide + col] = spread(sampleB(x, y));
    }
  }
  Object.assign(noise, { key, stride: wide, rows: deep, a, b });
  return noise;
}

/* ------------------------------------------------------------------ the grid and its line */

/** What tracing the line needs, made once for a grid: a crossing on every edge it could cut, and its two neighbours. */
interface Trace {
  x: Float32Array;
  y: Float32Array;
  first: Int32Array;
  second: Int32Array;
  links: Uint8Array;
  seen: Int32Array;
  walked: Int32Array;
  pass: number;
}

interface Grid {
  /** Cells across and down; there is one more point than cells each way. */
  cols: number;
  rows: number;
  cell: number;
  /** Where its first point is, from the sheet's top left corner. */
  x0: number;
  y0: number;
  /** A height for every point, row by row. */
  values: Float32Array;
  /** The two fields of noise at every point. */
  noiseA: Float32Array;
  noiseB: Float32Array;
  /** Points whose height is fixed: the grid's rim, which closes every outline. */
  pinned: Uint8Array;
  pins: Float32Array;
  /** By row: its height. By column: the hill, how far the noise carries, and how much of it turns over. */
  y: Float32Array;
  hill: Float32Array;
  carry: Float32Array;
  life: Float32Array;
  /** What the pointer has pressed into it. */
  ink: Float32Array;
  /** How much of a bite each point takes: less, down to none, near a link or a button. Null when there is none. */
  guard: Float32Array | null;
  trace: Trace;
}

type Point = [number, number];

function traceFor(cols: number, rows: number): Trace {
  const edges = cols * (rows + 1) + (cols + 1) * rows;
  return {
    x: new Float32Array(edges),
    y: new Float32Array(edges),
    first: new Int32Array(edges),
    second: new Int32Array(edges),
    links: new Uint8Array(edges),
    seen: new Int32Array(edges),
    walked: new Int32Array(edges),
    pass: 0,
  };
}

/** Twice the area a closed outline holds, signed by which way round it runs. */
function area2(loop: Point[]): number {
  let sum = 0;
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i];
    const q = loop[(i + 1) % loop.length];
    if (p && q) sum += p[0] * q[1] - q[0] * p[1];
  }
  return sum;
}

/**
 * The outlines of everything on the grid that lies above `level` (what is cut out of the paper), by marching
 * squares: each cell the line passes through joins the crossings on two of its edges, and the crossings are then
 * walked from one to the next until each outline closes.
 */
function outlines(grid: Grid, level: number, minBlob: number): Point[][] {
  const { values, cols, rows, cell, x0, y0, trace } = grid;
  const { x: edgeX, y: edgeY, first, second, links, seen, walked } = trace;
  const pass = (trace.pass += 1);
  const stride = cols + 1;
  // The edges that run across come first, a row of them above every row of cells and one below the last.
  const upright = cols * (rows + 1);
  const found: number[] = [];

  const cross = (edge: number, ax: number, ay: number, a: number, bx: number, by: number, b: number) => {
    if (seen[edge] === pass) return edge;
    seen[edge] = pass;
    links[edge] = 0;
    found.push(edge);
    let t = (level - a) / (b - a);
    if (!Number.isFinite(t)) t = 0.5;
    t = clamp(t, 0, 1);
    edgeX[edge] = ax + (bx - ax) * t;
    edgeY[edge] = ay + (by - ay) * t;
    return edge;
  };
  const link = (from: number, to: number) => {
    if (links[from] === 0) first[from] = to;
    else second[from] = to;
    links[from] += 1;
  };
  const join = (p: number, q: number) => {
    link(p, q);
    link(q, p);
  };

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const at = row * stride + col;
      const tl = values[at];
      const tr = values[at + 1];
      const bl = values[at + stride];
      const br = values[at + stride + 1];
      const kind = (tl < level ? 8 : 0) | (tr < level ? 4 : 0) | (br < level ? 2 : 0) | (bl < level ? 1 : 0);
      if (kind === 0 || kind === 15) continue;
      const left = x0 + col * cell;
      const right = left + cell;
      const top = y0 + row * cell;
      const bottom = top + cell;
      const above = () => cross(row * cols + col, left, top, tl, right, top, tr);
      const under = () => cross((row + 1) * cols + col, left, bottom, bl, right, bottom, br);
      const before = () => cross(upright + at, left, top, tl, left, bottom, bl);
      const after = () => cross(upright + at + 1, right, top, tr, right, bottom, br);
      switch (kind) {
        case 1:
        case 14:
          join(before(), under());
          break;
        case 2:
        case 13:
          join(under(), after());
          break;
        case 3:
        case 12:
          join(before(), after());
          break;
        case 4:
        case 11:
          join(above(), after());
          break;
        case 6:
        case 9:
          join(above(), under());
          break;
        case 7:
        case 8:
          join(above(), before());
          break;
        default: {
          // Two opposite corners each side of the line: the cell's middle says which pair is joined through it.
          const middle = (tl + tr + bl + br) / 4;
          if ((kind === 5) === middle < level) {
            join(above(), before());
            join(under(), after());
          } else {
            join(above(), after());
            join(before(), under());
          }
        }
      }
    }
  }

  const least = minBlob * minBlob * 0.5;
  const loops: Point[][] = [];
  for (const start of found) {
    if (walked[start] === pass) continue;
    const loop: Point[] = [];
    let at = start;
    let from = -1;
    while (at !== -1 && walked[at] !== pass) {
      walked[at] = pass;
      loop.push([edgeX[at], edgeY[at]]);
      const a = first[at];
      const b = second[at];
      let next = -1;
      if (links[at] > 0 && a !== from && walked[a] !== pass) next = a;
      else if (links[at] > 1 && b !== from && walked[b] !== pass) next = b;
      from = at;
      at = next;
    }
    if (loop.length >= 3 && Math.abs(area2(loop)) >= least) loops.push(loop);
  }
  return loops;
}

const tenth = (v: number) => Math.round(v * 10) / 10;

/** An outline as a closed path, rounded: it runs through the middle of every side, bending at the corners. */
function rounded(loop: Point[]): string {
  const count = loop.length;
  const last = loop[count - 1];
  const head = loop[0];
  if (!last || !head) return "";
  let d = `M${tenth((last[0] + head[0]) / 2)} ${tenth((last[1] + head[1]) / 2)}`;
  for (let i = 0; i < count; i++) {
    const p = loop[i];
    const q = loop[(i + 1) % count];
    if (p && q) d += `Q${tenth(p[0])} ${tenth(p[1])} ${tenth((p[0] + q[0]) / 2)} ${tenth((p[1] + q[1]) / 2)}`;
  }
  return `${d}Z`;
}

/**
 * The sheet's shape: all of it, from above its top to below the grid, with every outline cut out (and, read
 * even-odd, an island inside an outline put back).
 */
function sheetPath(loops: Point[][], grid: Grid): string {
  const left = tenth(grid.x0);
  const right = tenth(grid.x0 + grid.cols * grid.cell);
  const top = tenth(Math.min(grid.y0, -SHAPE.margin * grid.cell));
  const bottom = tenth(grid.y0 + grid.rows * grid.cell);
  let d = `M${left} ${top}L${right} ${top}L${right} ${bottom}L${left} ${bottom}Z`;
  for (const loop of loops) d += rounded(loop);
  return d;
}

/* ------------------------------------------------------------------ the pointer's dents */

/** What a dent needs to know of the line it is pressed into. */
interface Line {
  /** Where the line is now, and how deep the band it lives in. */
  top: number;
  band: number;
  /** What is already pressed into the paper at a point. */
  inkAt(x: number, y: number): number;
  /** A link or a button is there. */
  safe(x: number, y: number): boolean;
}

/**
 * The dents a moving pointer leaves: each a rough blob that goes in fast, spreads and fades. Moving up through
 * the line bites into the paper, moving down pushes it out; the faster, the deeper.
 */
function makeDents() {
  const count = POINTER.drops;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const depth = new Float32Array(count);
  const size = new Float32Array(count);
  const grown = new Float32Array(count);
  const stretch = new Float32Array(count);
  const born = new Float64Array(count).fill(ALWAYS);
  // What makes it less than round: one lobe to a side, and two opposite.
  const oneX = new Float32Array(count);
  const oneY = new Float32Array(count);
  const twoX = new Float32Array(count);
  const twoY = new Float32Array(count);
  let slot = 0;
  let made = 0;
  let lastX = NaN;
  let lastY = NaN;

  return {
    /** The pointer is at (px, py) on the sheet, moving at (vx, vy) pixels a second. */
    leave(px: number, py: number, vx: number, vy: number, line: Line) {
      if (line.safe(px, py)) return;
      const step = POINTER.drop * POINTER.step;
      if (!Number.isNaN(lastX) && (px - lastX) ** 2 + (py - lastY) ** 2 < step * step) return;
      // Its hold on the line: full inside the band, less with distance from it, kept where the paper is still disturbed.
      const away = py < line.top ? line.top - py : py - (line.top + line.band);
      const near = 1 - clamp(away / POINTER.band, 0, 1);
      const pressed = line.inkAt(px, py);
      const hold = Math.max(near, clamp(Math.abs(pressed) / (line.band * POINTER.wake), 0, 1));
      if (hold <= 0) return;
      const up = -vy;
      const pace = clamp((Math.abs(up) + Math.abs(vx) * POINTER.glide) / POINTER.speed, 0, 1);
      const way = clamp(up / (POINTER.speed * POINTER.turn), -1, 1);
      const amount = line.band * POINTER.bite * pace * hold * way;
      if (Math.abs(amount) < 2) return;

      // No two alike, yet the same each time: the numbers come from how many have been made.
      made += 1;
      const r1 = fract(Math.sin(made * 12.9898) * 43758.5453);
      const r2 = fract(Math.sin(made * 78.233) * 24634.6345);
      const r3 = fract(Math.sin(made * 39.425) * 15731.743);
      const r4 = fract(Math.sin(made * 93.719) * 51204.117);
      const r5 = fract(Math.sin(made * 21.317) * 32109.531);
      const stirred = clamp(Math.abs(pressed) / (line.band * 0.5), 0, 1);
      const wobble = Math.min(POINTER.wobbleMax, POINTER.wobble * (1 + stirred * POINTER.stir));
      const share = 0.35 + 0.3 * r1;
      const radius = POINTER.drop * (0.75 + 0.5 * r2);
      const scatter = radius * POINTER.scatter;
      const i = slot;
      slot = (slot + 1) % count;
      x[i] = px + (r4 - 0.5) * scatter;
      y[i] = py + (r5 - 0.5) * scatter;
      depth[i] = amount * (0.7 + 0.3 * r3);
      size[i] = radius;
      grown[i] = radius * POINTER.spread;
      stretch[i] = 1 + wobble;
      born[i] = gsap.ticker.time;
      oneX[i] = wobble * share * Math.cos(r1 * TAU);
      oneY[i] = wobble * share * Math.sin(r1 * TAU);
      twoX[i] = wobble * (1 - share) * Math.cos(r3 * TAU);
      twoY[i] = wobble * (1 - share) * Math.sin(r3 * TAU);
      lastX = px;
      lastY = py;
    },

    /** Something is still pressed in. */
    alive(time: number) {
      for (let i = 0; i < count; i++) {
        const age = time - born[i];
        if (age >= 0 && age < MOTION.dissolve.cursorRelax) return true;
      }
      return false;
    },

    /** Presses every dent still alive into the grid: at most `roomUp` into the paper and `roomDown` out of it. */
    press(time: number, grid: Grid, roomUp: number, roomDown: number): boolean {
      const { ink, guard, cols, rows, cell, x0, y0 } = grid;
      const stride = cols + 1;
      const relax = MOTION.dissolve.cursorRelax;
      const rise = MOTION.dissolve.cursorRise;
      let any = false;
      let minCol = 0;
      let maxCol = 0;
      let minRow = 0;
      let maxRow = 0;
      ink.fill(0);
      for (let i = 0; i < count; i++) {
        const age = time - born[i];
        if (age < 0 || age >= relax) continue;
        const t = age / relax;
        const radius = size[i] + (grown[i] - size[i]) * (1 - (1 - t) * (1 - t));
        if (radius <= 1) continue;
        const deep = depth[i] * (size[i] / radius) ** POINTER.thin * smoother(1 - t) * (rise > 0 ? smoother(age / rise) : 1);
        if (Math.abs(deep) < 0.5) continue;
        // A link or a button is kept from a bite, never from more paper.
        const kept = deep > 0 ? guard : null;
        const reach = radius * stretch[i];
        const fromCol = Math.max(0, Math.ceil((x[i] - reach - x0) / cell));
        const toCol = Math.min(cols, Math.floor((x[i] + reach - x0) / cell));
        const fromRow = Math.max(0, Math.ceil((y[i] - reach - y0) / cell));
        const toRow = Math.min(rows, Math.floor((y[i] + reach - y0) / cell));
        if (toCol < fromCol || toRow < fromRow) continue;
        if (any) {
          minCol = Math.min(minCol, fromCol);
          maxCol = Math.max(maxCol, toCol);
          minRow = Math.min(minRow, fromRow);
          maxRow = Math.max(maxRow, toRow);
        } else {
          minCol = fromCol;
          maxCol = toCol;
          minRow = fromRow;
          maxRow = toRow;
          any = true;
        }
        for (let row = fromRow; row <= toRow; row++) {
          const dy = y0 + row * cell - y[i];
          for (let col = fromCol; col <= toCol; col++) {
            const dx = x0 + col * cell - x[i];
            const at = row * stride + col;
            const d2 = dx * dx + dy * dy;
            let add = deep;
            if (d2 >= 1) {
              const d = Math.sqrt(d2);
              const nx = dx / d;
              const ny = dy / d;
              // How far out of the blob the point is, the blob reaching further where its lobes are.
              const out = d / (radius * (1 + oneX[i] * nx + oneY[i] * ny + twoX[i] * (nx * nx - ny * ny) + twoY[i] * 2 * nx * ny));
              if (out >= 1) continue;
              const fall = 1 - out * out;
              add = deep * fall * fall * fall;
            }
            ink[at] += kept ? add * kept[at] : add;
          }
        }
      }
      if (any) {
        for (let row = minRow; row <= maxRow; row++) {
          for (let col = minCol; col <= maxCol; col++) {
            const at = row * stride + col;
            if (ink[at] > roomUp) ink[at] = roomUp;
            else if (ink[at] < -roomDown) ink[at] = -roomDown;
          }
        }
      }
      return any;
    },

    /** The pointer has gone: where it comes back, it starts afresh. */
    lift() {
      lastX = NaN;
      lastY = NaN;
    },
  };
}

/* ------------------------------------------------------------------ the sheet */

/**
 * Cuts the foot of `sheet` along the line, over `under` (the next thing down the page, drawn up beneath it).
 * `shown` says when the page is on show: the line finds its shape from then. Returns what undoes it all. Does
 * nothing for a visitor who asked for less motion, or where a path can't clip: the sheet then ends straight.
 */
export function dissolve(sheet: HTMLElement, under: HTMLElement, shown: () => boolean): () => void {
  if (reducedMotion() || !CSS.supports("clip-path", 'path("M 0 0 L 1 0 Z")')) return () => undefined;
  const scope = sheet.parentElement ?? sheet;
  const fine = window.matchMedia(CAN_HOVER).matches;
  const dents = makeDents();
  const { intro: introTime, lifeSpeed, velocityEase } = MOTION.dissolve;

  let shape: Shape = SHAPE;
  // Lengths in pixels. Heights are measured down from the sheet's top.
  let foot = 0;
  let width = 0;
  let wander = 0;
  let peek = 0;
  let reach = 0;
  let surge = 0;
  let reserve = 0;
  /** How much higher the line's middle stands than its ends. */
  let crest = 0;
  /** How far below the line's level its ends lie, and the depth of the band it can be found in. */
  let shelf = 0;
  let band = 0;
  let apron = 0;
  let grid: Grid | null = null;
  let zones: [number, number, number, number][] = [];

  /** Sizes everything from the screen, tells the layout, and reads where the sheet's foot then is. */
  function measure(): boolean {
    shape = window.matchMedia(SMALL_SCREEN).matches ? { ...SHAPE, ...SMALL } : SHAPE;
    // The layout's height, not the window's: a phone's address bar comes and goes as the page is scrolled.
    const span = document.documentElement.clientHeight * (window.matchMedia(DOCK_LAYOUT).matches ? 0.66 : 1);
    wander = SHAPE.wander * span;
    peek = SHAPE.peek * span;
    surge = SHAPE.surge * wander;
    reserve = fine ? POINTER.reserve * wander : 0;
    reach = Math.max(SHAPE.reach * span, peek + wander);
    crest = SHAPE.hill * span;
    shelf = wander + crest;
    band = shelf + wander * SHAPE.below;
    apron = Math.max(0, Math.ceil((band + surge + reserve - peek) * (1 + SHAPE.safety)));
    scope.style.setProperty("--dissolve-apron", `${apron}px`);
    // What lies under starts where the line can never be higher.
    scope.style.setProperty("--dissolve-lead", `${Math.ceil(reach + surge + reserve)}px`);
    // How far above the sheet's foot the line can stand while the page is at rest: what stands on the sheet keeps above it.
    scope.style.setProperty("--dissolve-rest", `${Math.ceil(peek)}px`);
    sheet.setAttribute("data-dissolve", "");
    foot = sheet.offsetHeight - apron;
    width = sheet.offsetWidth;
    return foot > 0 && width > 0;
  }

  /** Where the links and buttons on the sheet are: the pointer leaves no dent on one, and bites none out near one. */
  function findZones() {
    zones = [];
    if (!reserve) return;
    sheet.querySelectorAll<HTMLElement>(INTERACTIVE).forEach((el) => {
      if (!el.offsetWidth || !el.offsetHeight) return;
      let x = 0;
      let y = 0;
      let at: Element | null = el;
      while (at instanceof HTMLElement && at !== sheet) {
        x += at.offsetLeft;
        y += at.offsetTop;
        at = at.offsetParent;
      }
      if (at === sheet) zones.push([x, y, x + el.offsetWidth, y + el.offsetHeight]);
    });
  }
  const inZone = (x: number, y: number) => zones.some(([left, top, right, bottom]) => x >= left && x <= right && y >= top && y <= bottom);

  function guardFor(cols: number, rows: number, cell: number, x0: number, y0: number): Float32Array | null {
    if (!zones.length) return null;
    const stride = cols + 1;
    const guard = new Float32Array(stride * (rows + 1)).fill(1);
    const far = POINTER.guard;
    for (const [left, top, right, bottom] of zones) {
      const fromCol = Math.max(0, Math.floor((left - far - x0) / cell));
      const toCol = Math.min(cols, Math.ceil((right + far - x0) / cell));
      const fromRow = Math.max(0, Math.floor((top - far - y0) / cell));
      const toRow = Math.min(rows, Math.ceil((bottom + far - y0) / cell));
      for (let row = fromRow; row <= toRow; row++) {
        const y = y0 + row * cell;
        const dy = y < top ? top - y : y > bottom ? y - bottom : 0;
        for (let col = fromCol; col <= toCol; col++) {
          const x = x0 + col * cell;
          const dx = x < left ? left - x : x > right ? x - right : 0;
          const share = smoother((dx === 0 ? dy : dy === 0 ? dx : Math.hypot(dx, dy)) / far);
          const at = row * stride + col;
          if (share < guard[at]) guard[at] = share;
        }
      }
    }
    return guard;
  }

  /** Lays the grid over the foot of the sheet: from above the highest the line can go to below the apron. */
  function build(): boolean {
    if (!measure()) return false;
    const { cell, margin } = shape;
    const cols = Math.ceil(width / cell) + margin * 2;
    const x0 = -margin * cell;
    const y0 = Math.max(-margin, Math.floor((foot - reach - surge - reserve) / cell) - margin) * cell;
    const rows = Math.ceil((foot + apron - y0) / cell) + margin;
    const stride = cols + 1;
    const points = stride * (rows + 1);
    findZones();

    const pinned = new Uint8Array(points);
    const pins = new Float32Array(points);
    const y = new Float32Array(rows + 1);
    const hill = new Float32Array(stride);
    const carry = new Float32Array(stride);
    const life = new Float32Array(stride);
    for (let row = 0; row <= rows; row++) y[row] = y0 + row * cell;
    for (let col = 0; col <= cols; col++) {
      // 1 in the middle of the sheet, 0 at its sides.
      const middle = Math.max(0, Math.cos(Math.PI * clamp((x0 + col * cell) / width - 0.5, -0.5, 0.5)));
      carry[col] = wander * (SHAPE.edge + (1 - SHAPE.edge) * middle);
      hill[col] = crest * middle * middle;
      life[col] = SHAPE.lifeEdge + (1 - SHAPE.lifeEdge) * middle;
      for (let row = 0; row <= rows; row++) {
        const at = row * stride + col;
        // The rim is paper, so every outline closes; the row inside its foot never is, so the line can't run off the grid.
        if (col === 0 || col === cols || row === 0 || row === rows) {
          pinned[at] = 1;
          pins[at] = ALWAYS;
        } else if (row === rows - 1) {
          pinned[at] = 1;
          pins[at] = NEVER;
        }
      }
    }

    const fields = noiseFor(shape, stride, rows + 1);
    const noiseA = new Float32Array(points);
    const noiseB = new Float32Array(points);
    for (let row = 0; row <= rows; row++) {
      const from = row * fields.stride;
      noiseA.set(fields.a.subarray(from, from + stride), row * stride);
      noiseB.set(fields.b.subarray(from, from + stride), row * stride);
    }

    inked = false;
    grid = {
      cols,
      rows,
      cell,
      x0,
      y0,
      values: new Float32Array(points),
      noiseA,
      noiseB,
      pinned,
      pins,
      y,
      hill,
      carry,
      life,
      ink: new Float32Array(points),
      guard: guardFor(cols, rows, cell, x0, y0),
      trace: traceFor(cols, rows),
    };
    return true;
  }

  /** Every point's height, with the noise turned to `phase` and the line `grown` of the way to its shape. */
  function raise(g: Grid, phase: number, grown: number) {
    const { values, noiseA, noiseB, pinned, pins, y, hill, carry, life, ink, cols, rows } = g;
    const stride = cols + 1;
    const cos = Math.cos(phase);
    const sin = Math.sin(phase);
    for (let row = 0; row <= rows; row++) {
      const from = row * stride;
      const height = y[row];
      for (let col = 0; col <= cols; col++) {
        const at = from + col;
        if (pinned[at]) {
          values[at] = pins[at];
          continue;
        }
        const a = noiseA[at];
        const turned = a + life[col] * SHAPE.life * (a * cos - a + noiseB[at] * sin);
        values[at] = height + grown * (hill[col] + ink[at] + carry[col] * (turned >= 0 ? turned : turned * SHAPE.below));
      }
    }
  }

  let trigger: ScrollTrigger | null = null;
  /** How far the line has drawn back (0 to 1), and the scroll's speed as it is felt (-1 to 1). */
  let drawnBack = 0;
  let speed = 0;
  let phase = 0;
  /** How far the line is into finding its shape (0 to 1). */
  let intro = 0;
  let ticking = false;
  let lastTick = 0;
  let lastDraw = 0;
  let dented = false;
  let inked = false;
  let roomUp = 0;
  let roomDown = 0;
  /** What was last drawn, to tell when nothing has changed. */
  let drawnTop = Infinity;
  let drawnTurn = Infinity;
  let drawnGrown = Infinity;

  /** Where the line is: at the sheet's foot until it has grown, then as far up as the scroll has drawn it. */
  const topAt = (grown: number) => foot - grown * (peek + drawnBack * (reach - peek)) - speed * surge * grown;

  function draw(force = false) {
    if (!grid) return;
    const grown = smoother(intro);
    const top = topAt(grown);
    const turn = phase * SHAPE.life * grown;
    if (reserve) {
      roomUp = Math.max(0, top - (foot - grown * (reach + surge + reserve)));
      roomDown = Math.max(0, foot + apron - (top + grown * band));
    }
    const still = Math.abs(top - drawnTop) < 0.3 && Math.abs(turn - drawnTurn) < 0.004 && Math.abs(grown - drawnGrown) < 0.002;
    if (!force && !dented && !inked && still) return;
    drawnTop = top;
    drawnTurn = turn;
    drawnGrown = grown;
    if (reserve) inked = dents.press(gsap.ticker.time, grid, roomUp, roomDown);
    else if (inked) {
      grid.ink.fill(0);
      inked = false;
    }
    raise(grid, phase, grown);
    const d = sheetPath(outlines(grid, top + shelf * grown, shape.minBlob), grid);
    if (!d.includes("NaN")) sheet.style.clipPath = `path(evenodd, "${d}")`;
  }

  function tick(time: number) {
    if (!trigger) return;
    const dt = Math.min(0.1, Math.max(0, time - lastTick));
    lastTick = time;
    const length = trigger.end - trigger.start;
    const at = length ? (trigger.scroll() - trigger.start) / length : 0;
    drawnBack = clamp(at / SHAPE.finish, 0, 1);
    // Out of sight, and in its shape: nothing to draw until the scroll brings it back.
    if (intro >= 1 && (at < -0.05 || at > 1.05)) {
      stop();
      return;
    }
    speed += (clamp(trigger.getVelocity() / SHAPE.velocityRef, -1, 1) - speed) * velocityEase;
    if (intro < 1 && shown()) intro = Math.min(1, intro + dt / introTime);
    dented = reserve > 0 && dents.alive(time);
    phase += dt * lifeSpeed * (1 + Math.abs(speed) * SHAPE.agitate) * TAU;
    const wait = Math.abs(speed) > 0.004 || intro < 1 || dented || shape.idleFps >= 60 ? 0 : 1 / shape.idleFps;
    if (time - lastDraw < wait) return;
    lastDraw = time;
    draw();
  }

  function start() {
    if (ticking) return;
    ticking = true;
    lastTick = gsap.ticker.time;
    lastDraw = 0;
    gsap.ticker.add(tick);
  }
  function stop() {
    if (!ticking) return;
    ticking = false;
    gsap.ticker.remove(tick);
    tracking = false;
    dents.lift();
  }

  function rebuild() {
    if (!build()) return;
    drawnBack = clamp((trigger?.progress ?? 0) / SHAPE.finish, 0, 1);
    draw(true);
  }

  // The pointer: where it was last, and when, to know how fast it moves.
  let tracking = false;
  let pointerX = 0;
  let pointerY = 0;
  let pointerAt = 0;
  const inkAt = (x: number, y: number) => {
    if (!grid) return 0;
    const col = Math.round((x - grid.x0) / grid.cell);
    const row = Math.round((y - grid.y0) / grid.cell);
    return col < 0 || col > grid.cols || row < 0 || row > grid.rows ? 0 : grid.ink[row * (grid.cols + 1) + col];
  };
  function onPointer(e: PointerEvent) {
    if (!reserve || !ticking || !grid || e.pointerType === "touch") return;
    const box = sheet.getBoundingClientRect();
    const batch = e.getCoalescedEvents?.() ?? [];
    const moves = batch.length > 1 ? batch.slice(-POINTER.coalesce) : [e];
    const line: Line = { top: Number.isFinite(drawnTop) ? drawnTop : foot, band, inkAt, safe: inZone };
    for (const move of moves) {
      const time = move.timeStamp / 1000;
      const x = move.clientX - box.left;
      const y = move.clientY - box.top;
      // After a pause its speed is not known: the first move only says where it is.
      if (tracking && time - pointerAt > 0.12) tracking = false;
      const dt = tracking ? Math.min(0.1, time - pointerAt) : 0;
      const vx = dt > 0.001 ? (x - pointerX) / dt : 0;
      const vy = dt > 0.001 ? (y - pointerY) / dt : 0;
      pointerX = x;
      pointerY = y;
      pointerAt = time;
      if (!tracking) tracking = true;
      else if (x >= -POINTER.drop && x <= box.width + POINTER.drop) dents.leave(x, y, vx, vy, line);
    }
  }

  const undo = () => {
    sheet.removeAttribute("data-dissolve");
    sheet.style.removeProperty("clip-path");
    for (const name of VARS) scope.style.removeProperty(name);
  };
  if (!build()) {
    undo();
    return () => undefined;
  }

  trigger = ScrollTrigger.create({
    trigger: under,
    // From the line's highest reach coming onto the screen to its lowest leaving it.
    start: "clamp(top bottom)",
    end: () => `top top-=${Math.ceil(band + surge + reserve)}`,
    invalidateOnRefresh: true,
    onRefresh: rebuild,
    onToggle: (self) => {
      if (self.isActive) start();
    },
  });
  // The layout's lengths follow the screen: they are set before the page is measured again.
  ScrollTrigger.addEventListener("refreshInit", measure);
  if (fine) window.addEventListener("pointermove", onPointer, { passive: true });
  drawnBack = clamp(trigger.progress / SHAPE.finish, 0, 1);
  start();
  draw(true);

  // The sheet's own size changes (a title wraps, a font arrives): the grid is laid again.
  let frame = 0;
  const observer = new ResizeObserver(() => {
    if (sheet.offsetWidth === width && Math.abs(sheet.offsetHeight - apron - foot) < 1) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(rebuild);
  });
  observer.observe(sheet);

  return () => {
    stop();
    cancelAnimationFrame(frame);
    observer.disconnect();
    ScrollTrigger.removeEventListener("refreshInit", measure);
    window.removeEventListener("pointermove", onPointer);
    trigger?.kill();
    trigger = null;
    grid = null;
    undo();
  };
}
