import "server-only";
import { seeded } from "./seeds";

/*
 * The cover drawn, as SVG, for a stand-in release whose own sleeve wasn't to be had (index.ts says which have
 * one). It is a drawing made here, not the record's sleeve. Every one is made from its id alone, so it is the
 * same on every request (GET /api/art/<id> caches it for good).
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hsl = (h: number, s: number, l: number) => `hsl(${((h % 360) + 360) % 360} ${s}% ${l}%)`;

const PAPER = "#f2ede4";
const INK = "#141210";

/** The hue (0–360) a picture is drawn around: its own, from its id, so one artist's covers don't all look alike. */
export const hueOf = (id: string) => Math.floor(seeded(`hue:${id}`)() * 360);

/** Words on as many lines as they need, `most` at the most (the last then ends in an ellipsis). */
function wrap(text: string, width: number, most: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.length <= most ? lines : [...lines.slice(0, most - 1), `${lines[most - 1].slice(0, width - 1)}…`];
}

/** A cover: 640 × 640, one of four layouts, in two colours around a hue, with the title and who it is by. */
export function coverSvg(id: string, title: string, artists: readonly string[], hue: number): string {
  const rnd = seeded(id);
  const layout = Math.floor(rnd() * 4);
  const deep = hsl(hue, 48, 26);
  const mid = hsl(hue + 18, 62, 52);
  const light = hsl(hue + 168, 74, 80);
  let art = "";
  let ground = PAPER;
  let ink = INK;

  if (layout === 0) {
    // A low sun cut by widening bands of the paper.
    const cx = 250 + rnd() * 140;
    art = `<circle cx="${cx}" cy="370" r="215" fill="${mid}"/>`;
    for (let i = 0; i < 7; i++) art += `<rect x="0" y="${392 + i * 36}" width="640" height="${6 + i * 4}" fill="${PAPER}"/>`;
    art += `<circle cx="${cx + 150}" cy="170" r="34" fill="${deep}"/>`;
  } else if (layout === 1) {
    // Rings off-centre on a deep ground.
    ground = deep;
    ink = PAPER;
    const cx = 380 + rnd() * 90;
    const cy = 250 + rnd() * 80;
    for (let i = 9; i > 0; i--) art += `<circle cx="${cx}" cy="${cy}" r="${i * 46}" fill="${i % 2 ? light : mid}" opacity="${i % 2 ? 0.92 : 1}"/>`;
    art += `<circle cx="${cx}" cy="${cy}" r="14" fill="${deep}"/>`;
  } else if (layout === 2) {
    // Quarter circles on a four-by-four grid.
    const colours = [deep, mid, light, INK];
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const corner = Math.floor(rnd() * 4);
        const px = x * 160 + (corner % 2 ? 160 : 0);
        const py = y * 160 + (corner > 1 ? 160 : 0);
        art += `<g clip-path="url(#c${x}${y})"><clipPath id="c${x}${y}"><rect x="${x * 160}" y="${y * 160}" width="160" height="160"/></clipPath><circle cx="${px}" cy="${py}" r="160" fill="${colours[Math.floor(rnd() * colours.length)]}"/></g>`;
      }
    }
  } else {
    // Layered swells, light to deep.
    ground = light;
    for (let i = 0; i < 7; i++) {
      const y = 190 + i * 66;
      const a = 26 + rnd() * 34;
      const shift = rnd() * 160;
      art += `<path d="M-40 ${y} C ${120 + shift} ${y - a}, ${280 + shift} ${y + a}, ${440 + shift} ${y - a / 2} S 700 ${y + a}, 720 ${y} V 700 H -40 Z" fill="${hsl(hue + i * 5, 55, 58 - i * 6.5)}"/>`;
    }
    art += `<circle cx="${470 + rnd() * 80}" cy="120" r="44" fill="${PAPER}"/>`;
  }

  // A long title takes up to three lines, the names under it two. Each letter is edged in the ground's colour, so
  // it reads where the drawing runs under it.
  const heading = wrap(title.toUpperCase(), 26, 3);
  const by = wrap(artists.join(", ").toUpperCase(), 40, 2);
  const under = 62 + (heading.length - 1) * 32 + 30;
  const words = [
    ...heading.map((line, i) => `<text x="36" y="${62 + i * 32}" font-size="27" letter-spacing="1.5">${esc(line)}</text>`),
    ...by.map((line, i) => `<text x="36" y="${under + i * 22}" font-size="15" letter-spacing="3.2" font-family="Helvetica, Arial, sans-serif">${esc(line)}</text>`),
  ].join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
<rect width="640" height="640" fill="${ground}"/>${art}
<g font-family="Georgia, 'Times New Roman', serif" fill="${ink}" stroke="${ground}" stroke-width="5" stroke-linejoin="round" paint-order="stroke">
${words}
</g>
<rect x="0.5" y="0.5" width="639" height="639" fill="none" stroke="#000" stroke-opacity="0.08"/>
</svg>`;
}
