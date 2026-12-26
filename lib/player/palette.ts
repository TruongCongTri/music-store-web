/*
 * A cover's colours, for the light that moves behind the player (components/player/Backdrop.tsx). Spotify gives
 * developers no moving picture of a song (its "Canvas" is its own apps' alone: docs/api.md), and its design rules
 * keep a cover as it is, not to be blurred, cropped or animated, while a background may take its colours. So the
 * cover is read once, small, and three colours are kept of it: nothing of the picture itself is shown.
 */

/** Three colours, as CSS: where most of the cover is first. */
export type Palette = readonly [string, string, string];

type Rgb = [number, number, number];

/** The cover is read at this many pixels a side: its colours, not its drawing. */
const SIDE = 24;
const ROUNDS = 6;
/** A colour shows over black, under light text: its brightest part is brought to no less than this, and no more. */
const DIMMEST = 96;
const BRIGHTEST = 208;

const known = new Map<string, Promise<Palette | null>>();

const brightness = ([r, g, b]: Rgb) => 0.299 * r + 0.587 * g + 0.114 * b;
const copyOf = (c: Rgb): Rgb => [c[0], c[1], c[2]];
const distance = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** A colour as it is shown: as it is in the cover, but neither lost in the black nor glaring under the words. */
function shown(colour: Rgb): string {
  const top = Math.max(...colour);
  const scale = top < 1 ? 0 : top < DIMMEST ? DIMMEST / top : top > BRIGHTEST ? BRIGHTEST / top : 1;
  const [r, g, b] = top < 1 ? [DIMMEST / 2, DIMMEST / 2, DIMMEST / 2] : colour.map((c) => Math.round(c * scale));
  return `rgb(${r} ${g} ${b})`;
}

/** The pixels gathered into three colours: each pixel to the nearest, each colour the mean of its own, a few times over. */
function gather(pixels: Rgb[]): Palette | null {
  if (pixels.length < 3) return null;
  const byLight = [...pixels].sort((a, b) => brightness(a) - brightness(b));
  // To begin with: a dark, a middling and a light one of the cover's own.
  let centres: Rgb[] = [0.15, 0.5, 0.85].map((at) => copyOf(byLight[Math.floor(at * (byLight.length - 1))]));
  let counts = [0, 0, 0];
  for (let round = 0; round < ROUNDS; round++) {
    const sums: Rgb[] = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    counts = [0, 0, 0];
    for (const pixel of pixels) {
      let nearest = 0;
      for (let i = 1; i < 3; i++) if (distance(pixel, centres[i]) < distance(pixel, centres[nearest])) nearest = i;
      counts[nearest] += 1;
      for (let c = 0; c < 3; c++) sums[nearest][c] += pixel[c];
    }
    centres = centres.map((centre, i): Rgb => (counts[i] ? [sums[i][0] / counts[i], sums[i][1] / counts[i], sums[i][2] / counts[i]] : centre));
  }
  const order = [0, 1, 2].sort((a, b) => counts[b] - counts[a]);
  return [shown(centres[order[0]]), shown(centres[order[1]]), shown(centres[order[2]])];
}

function read(url: string): Promise<Palette | null> {
  return new Promise((resolve) => {
    const img = new Image();
    // Spotify's picture host allows cross-origin reads; the stand-in's covers are this site's own.
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = SIDE;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, SIDE, SIDE);
        const { data } = ctx.getImageData(0, 0, SIDE, SIDE);
        const pixels: Rgb[] = [];
        for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 127) pixels.push([data[i], data[i + 1], data[i + 2]]);
        resolve(gather(pixels));
      } catch (e) {
        // A picture from a host that doesn't allow its pixels to be read: the player keeps its plain black.
        console.warn("[player] a cover's colours could not be read:", e instanceof Error ? e.message : e);
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** The colours of a cover, by its address (read once a page load); null when it can't be read. */
export function paletteOf(url: string): Promise<Palette | null> {
  let pending = known.get(url);
  if (!pending) {
    pending = read(url);
    known.set(url, pending);
  }
  return pending;
}

/** A number from 0 up to (not including) 1 that a text always gives: what sets one song's light apart from another's. */
export function seedOf(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0) / 4294967296;
}
