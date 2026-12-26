"use client";

import { useEffect, useRef, useState } from "react";
import { gsap, reducedMotion } from "@/lib/gsap";
import { MOTION } from "@/lib/motion";
import { paletteOf, seedOf, type Palette } from "@/lib/player/palette";

/** The picture is drawn this small and stretched over the sheet: it is all soft light, with nothing fine to lose. */
const WIDTH = 48;
const HEIGHT = 80;
/** Each pool goes round at its own pace, as a part of the slowest's round (`MOTION.player.drift`). */
const PACES = [1, 0.8, 0.63];
const TURN = Math.PI * 2;

type Rgb = [number, number, number];
const rgbOf = (css: string): Rgb => {
  const [r = 0, g = 0, b = 0] = (css.match(/\d+/g) ?? []).map(Number);
  return [r, g, b];
};
const copyOf = (c: Rgb): Rgb => [c[0], c[1], c[2]];

/**
 * The light behind the player: three pools of the cover's colours, drifting slowly round one another for as long
 * as the music plays. It stands where Spotify's own apps show a song's moving picture (its "Canvas"), which
 * Spotify gives developers no way to (docs/api.md): this is made here, from the cover's colours alone, and is no
 * picture of the song. Each track starts it at its own place and turns it its own way (`seed`), so two songs of
 * one record don't look alike; a new cover's colours come in over the old one's.
 *
 * It is drawn only while there is something to draw: while it plays, and while colours change. With less motion
 * asked for, the pools stand still. `shown`: the sheet is open. `moving`: something plays.
 */
export function Backdrop({ cover, seed, shown, moving }: { cover: string; seed: string; shown: boolean; moving: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const movingRef = useRef(moving);
  /** The colours it is showing, for the next cover's to come in from. */
  const haveRef = useRef<Rgb[] | null>(null);
  const [tint, setTint] = useState<{ cover: string; palette: Palette } | null>(null);

  useEffect(() => {
    movingRef.current = moving;
  }, [moving]);

  // Read only once the sheet is open: a cover's colours are of no use to a visitor who never opens it.
  useEffect(() => {
    if (!cover || !shown) return;
    let alive = true;
    void paletteOf(cover).then((palette) => {
      if (alive && palette) setTint({ cover, palette });
    });
    return () => {
      alive = false;
    };
  }, [cover, shown]);

  // The colours of the cover before stay until the new cover's are read: one gives way to the other.
  const palette = tint?.palette ?? null;
  const on = shown && Boolean(cover) && palette !== null;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !on || !palette) return;
    const still = reducedMotion();
    const want = palette.map(rgbOf);
    const have = (still ? null : haveRef.current) ?? want.map(copyOf);
    haveRef.current = have;
    const from = seedOf(seed);
    const way = from < 0.5 ? 1 : -1;
    let at = from * MOTION.player.drift;
    let last = performance.now();
    let drawn = false;
    const draw = () => {
      const now = performance.now();
      const passed = Math.min(0.1, (now - last) / 1000);
      last = now;
      const going = movingRef.current && !still;
      let changing = false;
      for (let i = 0; i < 3; i++) {
        for (let c = 0; c < 3; c++) {
          const left = want[i][c] - have[i][c];
          if (Math.abs(left) < 0.5) have[i][c] = want[i][c];
          else {
            have[i][c] += left * Math.min(1, (passed * 3) / MOTION.player.tint);
            changing = true;
          }
        }
      }
      // Nothing moves and nothing changes: what is drawn stands.
      if (drawn && !going && !changing) return;
      drawn = true;
      if (going) at += passed * way;
      ctx.clearRect(0, 0, WIDTH, HEIGHT);
      for (let i = 0; i < 3; i++) {
        const angle = (at / (MOTION.player.drift * PACES[i])) * TURN + from * TURN * (i + 1) + (i * TURN) / 3;
        const x = WIDTH * (0.5 + 0.36 * Math.cos(angle));
        const y = HEIGHT * (0.46 + 0.34 * Math.sin(angle * (i === 1 ? -1 : 1) + i));
        const reach = HEIGHT * (0.62 + 0.1 * Math.sin(angle * 0.5 + i));
        const [r, g, b] = have[i].map(Math.round);
        const pool = ctx.createRadialGradient(x, y, 0, x, y, reach);
        pool.addColorStop(0, `rgb(${r} ${g} ${b} / 0.8)`);
        pool.addColorStop(1, `rgb(${r} ${g} ${b} / 0)`);
        ctx.fillStyle = pool;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
      }
    };
    gsap.ticker.add(draw);
    return () => gsap.ticker.remove(draw);
  }, [on, palette, seed]);

  return (
    <div className="sheet_backdrop" aria-hidden data-on={on ? "" : undefined}>
      <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} />
    </div>
  );
}
