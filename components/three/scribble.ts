import * as THREE from "three";
import { traceStroke, type Stroke } from "@/lib/scribble";

/*
 * Lines drawn round a disc as if by hand (lib/scribble.ts): a ribbon along an arc whose radius wavers and whose
 * ends taper, redrawn a few times a second so it boils like a flip-book. Two things are drawn this way: the loops
 * round a disc the pointer is on (`HoverRings`), and the outline that goes round the next release's disc as the
 * visitor pushes on past a page's end (`PushOutline`).
 */

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A strip of `segments` quads, to be bent into a stroke by `drawStroke`. */
function makeRibbon(segments: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array((segments + 1) * 2 * 3), 3));
  const index: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geometry.setIndex(index);
  return geometry;
}

function drawStroke(geometry: THREE.BufferGeometry, stroke: Stroke) {
  const position = geometry.getAttribute("position");
  traceStroke(stroke, position.count / 2 - 1, (stop, innerX, innerY, outerX, outerY) => {
    position.setXYZ(stop * 2, innerX, innerY, 0);
    position.setXYZ(stop * 2 + 1, outerX, outerY, 0);
  });
  position.needsUpdate = true;
  geometry.computeBoundingSphere();
}

const ink = () => new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });

/* ------------------------------------------------------------------ the loops round a disc under the pointer */

const RINGS = {
  fps: 10,
  points: 24,
  jitter: 0.028,
  loops: 2,
  loopGap: 0.045,
  padding: 0.06,
  width: 0.012,
  /** How much of a turn a loop covers, give or take. */
  sweep: 0.68,
  sweepJitter: 0.4,
  /** Drawn in over these shares of its length, a redraw each, and out again. */
  in: [0.3, 0.5, 0.72],
  out: [0.72, 0.5, 0.3],
  /** How closely the loops keep up with a disc that moves. */
  lag: 15,
} as const;

/**
 * Two loose loops round one disc at a time. They are drawn in over a few redraws when given a disc, keep
 * boiling while it is theirs, and are drawn out again when it is taken away. They follow the disc's place, tilt
 * and size a little late, like something hanging on to it.
 */
export class HoverRings {
  readonly group = new THREE.Group();
  private readonly material = ink();
  private readonly loops: THREE.BufferGeometry[] = [];
  private readonly interval = 1000 / RINGS.fps;
  private state: "hidden" | "in" | "on" | "out" = "hidden";
  private step = 0;
  private drawnAt = 0;
  private target: THREE.Object3D | null = null;
  /** Nothing left to redraw (less motion, and already in place). */
  private still = false;

  constructor() {
    for (let i = 0; i < RINGS.loops; i++) {
      const geometry = makeRibbon(RINGS.points * 3);
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.renderOrder = 900;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.loops.push(geometry);
    }
    this.group.visible = false;
  }

  get showing() {
    return this.state !== "hidden";
  }

  /** How long until the next redraw is due: the stage sleeps between them. */
  nextDrawIn(now: number) {
    return this.still ? Infinity : Math.max(16, this.interval - (now - this.drawnAt));
  }

  private redraw(share: number) {
    this.loops.forEach((geometry, i) => {
      const sweep = clamp(RINGS.sweep * (1 + (Math.random() - 0.5) * RINGS.sweepJitter), 0.12, 1) * share;
      drawStroke(geometry, {
        start: Math.random() * TAU,
        sweep: TAU * sweep,
        radius: 1 + RINGS.padding + i * RINGS.loopGap,
        width: RINGS.width,
        jitter: RINGS.jitter,
        points: RINGS.points,
      });
    });
  }

  private follow(target: THREE.Object3D, snap: boolean, dt: number) {
    const k = snap ? 1 : 1 - Math.exp(-RINGS.lag * dt);
    this.group.position.lerp(target.position, k);
    this.group.quaternion.slerp(target.quaternion, k);
    this.group.scale.lerp(target.scale, k);
  }

  private reached(target: THREE.Object3D) {
    return (
      this.group.position.distanceToSquared(target.position) < 1e-8 &&
      this.group.quaternion.angleTo(target.quaternion) < 1e-4 &&
      this.group.scale.distanceToSquared(target.scale) < 1e-8
    );
  }

  /**
   * One frame. `target` is the disc they go round (its placed group), or null for none. `snap` keeps them glued
   * to a disc that is being moved, where otherwise they trail it. Returns true while they are still catching up
   * with their disc: the next frame is wanted too.
   */
  update(target: THREE.Object3D | null, now: number, dt: number, snap: boolean, reduced: boolean): boolean {
    this.still = false;
    if (target && (this.state === "hidden" || this.target !== target)) {
      // A disc of their own: they start on it, where it is.
      this.target = target;
      this.state = reduced ? "on" : "in";
      this.step = 1;
      this.drawnAt = now;
      this.follow(target, true, dt);
      this.redraw(reduced ? 1 : RINGS.in[0]);
      this.group.visible = true;
      this.still = reduced;
      return false;
    }
    const round = this.target;
    if (!round || this.state === "hidden") return false;
    if (!target && this.state !== "out") {
      this.state = "out";
      this.step = 0;
    } else if (target && this.state === "out") {
      this.state = "in";
      this.step = 0;
    }
    this.follow(round, snap, dt);
    const trailing = !this.reached(round);
    // Less motion: drawn once, whole, and gone at once.
    if (reduced) {
      if (!target) this.clear();
      else this.still = !trailing;
      return trailing;
    }
    if (now - this.drawnAt < this.interval) return trailing;
    this.drawnAt = now;
    const shares: readonly number[] | null = this.state === "in" ? RINGS.in : this.state === "out" ? RINGS.out : null;
    if (shares && this.step < shares.length) {
      this.redraw(shares[this.step]);
      this.step += 1;
    } else if (this.state === "out") {
      this.clear();
      return false;
    } else {
      this.state = "on";
      this.redraw(1);
    }
    return trailing;
  }

  /** Gone at once. With `target`, only if that is the disc they are round (it has left the stage). */
  clear(target?: THREE.Object3D) {
    if (target && target !== this.target) return;
    this.state = "hidden";
    this.target = null;
    this.group.visible = false;
  }

  dispose() {
    this.loops.forEach((geometry) => geometry.dispose());
    this.material.dispose();
    this.group.removeFromParent();
  }
}

/* ------------------------------------------------------------------ the outline of a push */

const OUTLINE = { fps: 10, padding: 0.09, width: 0.02, jitter: 0.018, points: 40 } as const;

/**
 * One heavier line that goes round a disc from one end of its rim to the other as a push grows (0 to 1): it
 * says how far there is to go. It hangs on the disc it is given (not on its spin), just above the face.
 */
export class PushOutline {
  readonly mesh: THREE.Mesh;
  private readonly geometry = makeRibbon(OUTLINE.points * 3);
  private readonly material = ink();
  private readonly interval = 1000 / OUTLINE.fps;
  private drawnAt = 0;
  private drawn = -1;

  /** How far past the rim the line runs, for whoever works out how much of it is in sight. */
  static readonly reach = 1 + OUTLINE.padding;

  constructor() {
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.renderOrder = 901;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /**
   * `from` and `to`: the ends of the rim that are in sight, as angles clockwise from twelve o'clock. `amount`:
   * how much of that stretch is drawn. `boil` redraws it even when nothing has changed. Returns true when it was
   * redrawn.
   */
  update(amount: number, from: number, to: number, now: number, boil: boolean): boolean {
    if (amount <= 0.003) {
      if (!this.mesh.visible) return false;
      this.mesh.visible = false;
      this.drawn = -1;
      return true;
    }
    if (this.mesh.visible && (now - this.drawnAt < this.interval || (!boil && Math.abs(amount - this.drawn) < 0.004))) return false;
    drawStroke(this.geometry, {
      start: Math.PI / 2 - from,
      sweep: -Math.max(0.02, (to - from) * clamp(amount, 0, 1)),
      radius: PushOutline.reach,
      width: OUTLINE.width,
      jitter: OUTLINE.jitter,
      points: OUTLINE.points,
    });
    this.drawnAt = now;
    this.drawn = amount;
    this.mesh.visible = true;
    return true;
  }

  hide() {
    this.mesh.visible = false;
    this.drawn = -1;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}
