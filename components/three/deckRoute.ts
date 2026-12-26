import * as THREE from "three";
import { DECK, LID_HINGE, LID_OPEN } from "./deckParts";

/*
 * The way a disc takes into the player and out of it. The lid stands open along the player's back, a little past
 * upright, and a disc goes round it as a hand would take it, never through it:
 *
 * - `over`: from the page, which lies behind the player. The disc starts behind the player (pushed back along the
 *   eye's own line and made larger by as much, so it looks as it did), is carried there to over the lid's far
 *   edge, by then no larger than the player's own disc and lying level; is brought forward over that edge; and is
 *   lowered down the spindle's line in front of the glass.
 * - `front`: from below the player on the screen, which is in front of it. It rises in front and comes in over
 *   the player's front edge.
 * - `side`: from off the screen. It comes in along the lid, level with it, and down.
 *
 * A disc that leaves takes the same way back. Everything is worked out in the player's own space, so it holds
 * however the player stands and while it moves. Nothing here draws: ./DeckScene.ts asks where a disc is.
 */

/** A place, a turn and a size. */
export interface Pose {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  s: number;
}

/** How a disc gets round the lid: see above. */
export type Way = "over" | "front" | "side";

/** How high over the spindle a disc hangs before it drops on, in its own radii. */
export const HOVER = 0.42;

/** The lid's far edge when it is up: how high it stands and how far back, in the player's own space. */
const EDGE = { y: LID_HINGE.y + LID_HINGE.reach * Math.sin(LID_OPEN), z: LID_HINGE.z + LID_HINGE.reach * Math.cos(LID_OPEN) };
/** A disc passes over that edge with this much to spare, and is brought forward from this far behind the lid. */
const CLEAR = { over: 0.3, behind: 0.22 };
/** Behind the player: this far beyond the farthest of its corners. */
const BEHIND = 0.12;
/** From the side a disc comes in this high over the spindle, tipped this much (its far edge up) while it is off the screen. */
const SIDE = { up: 1.15, bank: 0.5 };
/** From the front it rises to this high over the spindle, this far in front of the player's front. */
const FRONT = { up: 1.3, before: 1.3 };
/** What counts as in front: clear of the player's front by this much, the disc's own reach allowed for. */
const FRONT_FROM = DECK.depth / 2 + 0.2;
/**
 * When each stop of a way is passed, of the whole. By the second stop a disc is the size of the player's own and
 * lies level, however far it had to come: a short way is taken slowly.
 */
const KNOTS: Record<Way, readonly number[]> = { over: [0, 0.36, 0.56, 0.8, 1], front: [0, 0.55, 1], side: [0, 0.6, 1] };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** How far a disc turned so reaches towards the eye, of its radius. */
const reach = (q: THREE.Quaternion, scratch: THREE.Vector3) => Math.sqrt(Math.max(0, 1 - scratch.set(0, 0, 1).applyQuaternion(q).z ** 2));

export class DiscRoute {
  private readonly eye: THREE.Vector3;
  // How the player stands.
  private readonly world = new THREE.Matrix4();
  private readonly inverse = new THREE.Matrix4();
  private readonly seat = new THREE.Vector3();
  private readonly level = new THREE.Quaternion();
  private scale = 1;
  /** Nothing of the player is farther from the eye than this (a depth), and how far a level disc reaches from its middle. */
  private back = 0;
  private flat = 0;

  // Scratch.
  private readonly stops = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private readonly size = new THREE.Vector3();
  private readonly vec = new THREE.Vector3();
  private readonly m0 = new THREE.Vector3();
  private readonly m1 = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  /** `eye`: where the camera stands. It looks down the z axis, as both stages' cameras do. */
  constructor(eye: THREE.Vector3) {
    this.eye = eye;
  }

  /** The player stands so, its disc's seat at `seat` in it, turned `seatTurn`: what is asked next is for that. */
  stand(at: Pose, seat: THREE.Vector3, seatTurn: THREE.Quaternion) {
    this.world.compose(at.p, at.q, this.size.setScalar(at.s));
    this.inverse.copy(this.world).invert();
    this.scale = at.s;
    this.seat.copy(seat);
    this.level.copy(at.q).multiply(seatTurn);
    let far = Infinity;
    for (let i = 0; i < 8; i++) {
      this.vec.set(((i & 1 ? 1 : -1) * DECK.width) / 2, ((i & 2 ? 1 : -1) * DECK.height) / 2, ((i & 4 ? 1 : -1) * DECK.depth) / 2).applyMatrix4(this.world);
      far = Math.min(far, this.vec.z);
    }
    this.back = far - BEHIND * at.s;
    this.flat = reach(this.level, this.vec);
  }

  /** The way a disc standing at `far` gets in, with the player standing as it was last said to. */
  way(far: Pose): Way {
    const forward = this.vec.copy(far.p).applyMatrix4(this.inverse).z;
    return forward - far.s / this.scale > FRONT_FROM ? "front" : "over";
  }

  /**
   * A place off the screen for a disc to come from (`side` -1: the left) or go to (1: the right): out along the
   * lid, the way a `side` disc travels. `halfWidth`: from the screen's middle to its edge, on the plane the eye
   * looks at.
   */
  offstage(side: number, halfWidth: number, out: Pose) {
    for (let along = 2; along < 40; along += 0.5) {
      out.p.set(this.seat.x + side * along, this.seat.y + SIDE.up, this.seat.z).applyMatrix4(this.world);
      const nearer = this.eye.z / Math.max(0.1, this.eye.z - out.p.z);
      if ((Math.abs(out.p.x) - this.scale * 1.1) * nearer > halfWidth) break;
    }
    out.q.copy(this.level).multiply(this.turn.setFromAxisAngle(this.vec.set(1, 0, 0), SIDE.bank));
    out.s = this.scale;
  }

  /**
   * Where a disc is, `u` of its way from `far` (0) to over the spindle (1). `lane`: to which side of the lid's
   * middle it passes over the far edge, in its own radii (an `over` disc only).
   */
  at(far: Pose, way: Way, lane: number, u: number, out: Pose) {
    const stops = this.stops;
    const knots = KNOTS[way];
    const [first, second, third, fourth, fifth] = stops;
    let size = far.s;
    let last = third;
    if (way === "over") {
      // Behind the player, and no nearer than a disc of either size lying level could be without touching it.
      const turned = Math.max(reach(far.q, this.vec), this.flat);
      const off = this.eye.z - far.p.z;
      const behind = this.eye.z - this.back;
      const k = Math.max(1, behind / Math.max(0.1, off - far.s * turned), (behind + this.scale * turned) / Math.max(0.1, off));
      first.copy(far.p).sub(this.eye).multiplyScalar(k).add(this.eye);
      size = far.s * k;
      const depth = first.z;
      first.applyMatrix4(this.inverse);
      // Over the lid's far edge, behind it; and before that the same place as the eye sees it, as far back as it started.
      third.set(this.seat.x + lane, EDGE.y + CLEAR.over, EDGE.z - 1 - CLEAR.behind);
      second.copy(third).applyMatrix4(this.world);
      const further = Math.max(1, (this.eye.z - depth) / Math.max(0.1, this.eye.z - second.z));
      second.sub(this.eye).multiplyScalar(further).add(this.eye).applyMatrix4(this.inverse);
      // Over the spindle, as high.
      fourth.set(this.seat.x, EDGE.y + CLEAR.over, this.seat.z);
      last = fifth;
    } else {
      first.copy(far.p).applyMatrix4(this.inverse);
      if (way === "front") second.set(this.seat.x, this.seat.y + HOVER + FRONT.up, DECK.depth / 2 + FRONT.before);
      else second.set(this.seat.x, this.seat.y + SIDE.up, this.seat.z);
    }
    last.set(this.seat.x, this.seat.y + HOVER, this.seat.z);

    this.along(stops, knots, u, out.p).applyMatrix4(this.world);
    const shaped = smooth(clamp(u / knots[1], 0, 1));
    out.q.slerpQuaternions(far.q, this.level, shaped);
    out.s = size + (this.scale - size) * shaped;
  }

  /** The point at `u` of a smooth line through the stops, each passed when `knots` says. */
  private along(stops: THREE.Vector3[], knots: readonly number[], u: number, out: THREE.Vector3) {
    const x = clamp(u, 0, 1);
    let i = 0;
    while (i < knots.length - 2 && x > knots[i + 1]) i++;
    const span = knots[i + 1] - knots[i];
    const t = (x - knots[i]) / span;
    this.slope(stops, knots, i, this.m0);
    this.slope(stops, knots, i + 1, this.m1);
    const t2 = t * t;
    const t3 = t2 * t;
    return out
      .copy(stops[i])
      .multiplyScalar(2 * t3 - 3 * t2 + 1)
      .addScaledVector(this.m0, (t3 - 2 * t2 + t) * span)
      .addScaledVector(stops[i + 1], -2 * t3 + 3 * t2)
      .addScaledVector(this.m1, (t3 - t2) * span);
  }

  /** How fast, and which way, the line passes its stop `i`: between how it got there and how it goes on. */
  private slope(stops: THREE.Vector3[], knots: readonly number[], i: number, out: THREE.Vector3) {
    const end = knots.length - 1;
    if (i === 0) return out.subVectors(stops[1], stops[0]).divideScalar(knots[1] - knots[0]);
    if (i === end) return out.subVectors(stops[end], stops[end - 1]).divideScalar(knots[end] - knots[end - 1]);
    const before = knots[i] - knots[i - 1];
    const after = knots[i + 1] - knots[i];
    return out
      .subVectors(stops[i], stops[i - 1])
      .multiplyScalar(after / before)
      .addScaledVector(this.vec.subVectors(stops[i + 1], stops[i]), before / after)
      .divideScalar(before + after);
  }
}
