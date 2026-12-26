/*
 * A line drawn round a disc as if by hand: a ribbon along an arc whose radius wavers and whose ends taper. The
 * 3D stage bends a strip of triangles along it (components/three/scribble.ts).
 */

const TAU = Math.PI * 2;

export interface Stroke {
  /** Where it starts and how far round it goes, in radians (anticlockwise from three o'clock). */
  start: number;
  sweep: number;
  /** In units of the disc's radius. */
  radius: number;
  width: number;
  /** How far the radius wavers, as a share of it, and over how many points of a full turn. */
  jitter: number;
  points: number;
}

/**
 * Walks a stroke in `steps` steps and hands `put` the two edges of its ribbon at each of the `steps + 1` stops:
 * the point on the inner edge, then the one on the outer. No two walks are alike: the waver is drawn afresh.
 */
export function traceStroke(stroke: Stroke, steps: number, put: (stop: number, innerX: number, innerY: number, outerX: number, outerY: number) => void) {
  const half = stroke.width / 2;
  const turns = Math.max(1e-4, Math.abs(stroke.sweep) / TAU);
  const waver = Array.from({ length: stroke.points + 1 }, () => 1 + (Math.random() - 0.5) * 2 * stroke.jitter);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = stroke.start + t * stroke.sweep;
    const at = t * stroke.points * turns;
    const a = Math.min(stroke.points, Math.floor(at));
    const b = Math.min(stroke.points, a + 1);
    const f = at - a;
    const ease = f * f * (3 - 2 * f);
    const radius = stroke.radius * ((waver[a] ?? 1) * (1 - ease) + (waver[b] ?? 1) * ease);
    // Thin at both ends, the way a pen lands and lifts.
    const taper = Math.min(1, Math.min(t, 1 - t) * 14 + 0.15);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    put(i, cos * (radius - half * taper), sin * (radius - half * taper), cos * (radius + half * taper), sin * (radius + half * taper));
  }
}
