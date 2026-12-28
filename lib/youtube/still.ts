/*
 * The black bars of a trailer's still. YouTube's picture of a video is sixteen by nine, and four by three in its
 * smaller sizes, whatever the film's own shape: a wider film comes with a black bar above it and one below (an
 * eighth of the height each in every four-by-three still, and about as much in a large one of a film in the widest
 * format: measured on what YouTube answered, docs/api.md). Laid as large as its frame, a still would show them at
 * the frame's top and foot. So they are measured here, once the picture has loaded, and the page keeps them outside
 * the frame (`.release-artist_img[data-barred]`). YouTube's picture host lets any page read its pictures.
 */

/** The still is read at this many pixels across and no more than this many down: its bars, not its drawing. */
const ACROSS = 32;
const DOWN = 360;
/** A row is a bar's when every pixel of it is this dark: red, green and blue together, of 765. */
const DARK = 48;
/** The most of a still's height a bar may be: more than this is a dark picture, not a bar. */
const AT_MOST = 0.25;

/**
 * How much of a loaded picture's height each of its two bars is; 0 when it has none. The bars are as tall as each
 * other, so the lesser of the two counts: a night sky under the top bar is the picture's.
 */
export function barOf(img: HTMLImageElement): number {
  const down = Math.min(img.naturalHeight, DOWN);
  if (!img.naturalWidth || !down) return 0;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = ACROSS;
    canvas.height = down;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return 0;
    ctx.drawImage(img, 0, 0, ACROSS, down);
    const { data } = ctx.getImageData(0, 0, ACROSS, down);
    const dark = (row: number) => {
      for (let i = row * ACROSS * 4, end = i + ACROSS * 4; i < end; i += 4) if (data[i] + data[i + 1] + data[i + 2] > DARK) return false;
      return true;
    };
    let top = 0;
    while (top < down / 2 && dark(top)) top += 1;
    let foot = 0;
    while (foot < down / 2 && dark(down - 1 - foot)) foot += 1;
    const rows = Math.min(top, foot);
    // A row more: the bar's edge, half picture, is kept out with it.
    const bar = rows ? (rows + 1) / down : 0;
    return bar > AT_MOST ? 0 : bar;
  } catch (e) {
    // A picture whose pixels can't be read is shown as it is.
    console.warn("[trailer] a still's bars could not be measured:", e instanceof Error ? e.message : e);
    return 0;
  }
}
