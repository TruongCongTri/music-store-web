import * as THREE from "three";
import { gsap } from "@/lib/gsap";
import { EASE, MOTION } from "@/lib/motion";
import { CoverTextures } from "./covers";
import { DISC, makeDisc, makeDiscParts, type Disc, type DiscParts } from "./discParts";
import { makeDiscSurface } from "./discSurface";
import { pickQuality, type Quality } from "./quality";
import { HoverRings, PushOutline } from "./scribble";
import { CAMERA, develop, studioLights } from "./studio";
import { wheelDistance, wheelSteps, type WheelSteps } from "./wheelSteps";

/*
 * The shop's one 3D stage: a see-through canvas over the page on which every disc lives. It is made once
 * (components/home/Experience.tsx) and survives every move between the shelves and the releases' pages, which is
 * what lets a disc fly from one to the other.
 *
 * A disc has a role. On the `shelf` it stands in the row, placed by its distance from the disc in front (the
 * row's position is a number that drags, flicks and springs to whole values). On a release's page the disc in
 * front is the `hero`, pinned to an element of the page, and the release after it is `next`, pinned to the
 * element at the page's end. A change of role is a flight: the disc eases from where it is to where its new
 * role puts it. Nothing is drawn while nothing moves.
 *
 * A disc answers the pointer: the one it is on tips towards it, and a pointer that sweeps onto a disc knocks it
 * aside; round the disc that a click would open, loops are drawn as if by hand (./scribble.ts). The wheel turns
 * the shelf a disc at a time (./wheelSteps.ts).
 *
 * The canvas is not fixed to the screen: it lies in the page and is moved to wherever the screen is on every
 * frame it draws. A phone scrolls the page off the main thread, a frame or two ahead of any script; a fixed
 * canvas would trail the text it stands beside by that much, where one that scrolls with the page stays put
 * against it and only its edges (hidden by `OVERSCAN`) are late.
 */

/** The canvas is taller than the screen by this share of it at each end (`.stage` in app/globals.css reads it). */
export const OVERSCAN = 0.12;

export interface DiscItem {
  id: string;
  /** The cover's address: the picture printed on the disc. */
  cover: string;
}

export type StageView = "shelf" | "detail";

export interface StageEvents {
  /** The disc in front changed (an index into the items). */
  onLead(index: number): void;
  /** The disc in front was tapped, or Enter pressed: open its page. */
  onOpen(index: number): void;
  /** A drag began or ended (the panel waits longer before rewriting itself during one). */
  onDrag?(dragging: boolean): void;
}

type Role = "shelf" | "hero" | "next";
type Source = "wheel" | "key" | "click" | "flick" | "snap";

/** A disc's offset from its place: along the row's axes, and tipped about two of its own. */
interface Nudge {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
}
const NUDGE_AXES = ["x", "y", "z", "rx", "ry"] as const;
const noNudge = (): Nudge => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0 });

interface Pose {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  s: number;
}

interface Actor {
  disc: Disc;
  /** Which item it shows; -1 while it waits in the pool, `LEAVING` on its way out of a row dealt again. */
  index: number;
  role: Role;
  /** Where it is drawn. */
  live: Pose;
  /** Its place on the shelf, followed with a little give. */
  shelf: Pose;
  /** A flight: from where it was when its role changed, `u` from 0 to 1. */
  from: Pose;
  blend: { u: number };
  spinX: number;
  spinY: number;
  spinZ: number;
  spinVel: number;
  turn: gsap.core.Tween | null;
  /** How fast it is turning about its axis of its own accord (radians a second): what a scroll or a push left it with. */
  whirl: number;
  hover: number;
  /** Knocked out of place, and on its way back: by a press, or by a pointer sweeping onto it. */
  push: Nudge;
  pushVel: Nudge;
  /** Just taken from the pool: placed, not eased, on its first frame. */
  fresh: boolean;
  /** How far it is out on the row: under 1 while it grows into a row dealt again, or steps back out of one (`redealItems`). */
  come: number;
  visible: boolean;
}

/** The row: how the discs stand, follow a drag and settle. Lengths are in disc radii. */
const ROW = {
  scale: 1.08,
  gap: 2.3,
  depthGap: 1,
  leadY: 0.06,
  rotationX: -30,
  rotationY: -30,
  inactiveScale: 0.8,
  hoverTilt: 0.21,
  dragSensitivity: 0.95,
  dragVelocitySmoothing: 0.32,
  dragMaxVelocity: 0.5,
  friction: 0.89,
  maxSpinAngle: Math.PI,
  dragStartDistance: 5,
  flowLean: 0.055,
  flowLeanMax: 0.3,
  flowBank: 0.32,
  flowDip: 0.014,
  flowDipMax: 0.09,
  followTight: 15,
  followBase: 11,
  followFalloff: 1.15,
  followMin: 6.5,
  snapFrequency: 9.5,
  snapDamping: 12,
  // A pointer that sweeps onto a disc (faster than `wipeMinSpeed` pixels a frame) knocks it along and tips it.
  wipePush: 0.012,
  wipePushMax: 0.5,
  wipeSpin: 0.009,
  wipeSpinMax: 0.4,
  wipeMinSpeed: 9,
  pushDamping: 4.5,
  pushReturn: 3.4,
  pressDepth: 0.55,
  pressTilt: 1.5,
  flightRecede: 2.2,
  flightStagger: 0.45,
  flightStaggerIn: 0.28,
  flightStaggerMax: 4,
  flightPopScale: 0.35,
  flightPopScaleIn: 0.02,
  preloadBoost: 0.8,
  preloadGrowBy: 0.5,
  preloadSpin: 1.1,
  preloadRiseFrom: 3,
  preloadRiseDepth: 0.7,
  // Narrow screens: the disc in front is large, its neighbours peek in from the edges, a step lower and back.
  touchFlickVelocity: 0.035,
  touchPeek: 1,
  touchMinScale: 0.3,
  touchMaxScale: 3,
  touchGap: 2.2,
  touchDepth: 0.5,
  touchLeadMaxHeight: 0.6,
  touchDropY: 1,
  touchActiveScale: 1.85,
  touchInactiveScale: 0.6,
} as const;

/**
 * The disc that waits at a page's end. It comes up from under the page tipped right back, rests at the row's
 * tilt, and leans towards the visitor as they push on past the end; the scroll turns it, and it coasts.
 */
const NEXT = {
  // Tilts, in degrees.
  arrive: { x: -52, y: 10 },
  rest: { x: -30, y: -30 },
  /** On a narrow screen it stands squarer. */
  restTouchY: -14,
  push: { x: -16, y: -10 },
  /** The share of the page's end that must be in view before it comes, and by which it has arrived. */
  arriveStart: 0.3,
  arriveEnd: 0.97,
  /** How far below its place it comes from, and how far a push lifts it, in its own radii. */
  arriveDrop: 0.9,
  lift: 0.1,
  grow: 1.04,
  popScale: 0.35,
  /** Radians a second for each pixel a second of scroll, and the most of it. */
  spinGain: 0.0032,
  spinMax: 7,
  spinFollow: 9,
  spinFriction: 2.4,
  spinIdle: -0.14,
  spinPush: -6,
  velocityDecay: 6,
  /** It is never quite still. */
  breath: 0.022,
  breathRate: 0.5,
  pushFollow: 10,
  /** Leaving for its own page, it whirls and lifts. */
  exitSpin: -16,
  exitLift: 0.35,
} as const;

/** How long a wheel must be quiet before what it does next is decided afresh (the shelf's, or the page's). */
const WHEEL_GESTURE_MS = 150;
const TOUCH_LAYOUT = "(max-width: 991px)";
const TAU = Math.PI * 2;
/** A playing disc turns at a pace the eye can read the cover at. */
const PLAY_SPIN = 1.15;
/** Out of sight, as good as gone. */
const GONE = 0.001;
/** In place of an item's number: a disc on its way out of a row dealt again shows none of the row's. */
const LEAVING = -2;
/** And a disc called out of a row of the page has none yet: its own page gives it one (`land`). */
const CALLED = -3;
/**
 * A disc called out of a row that shows its sleeve (`call`) starts as large as fits in the sleeve (`sleeve` of
 * it), and turns about its axis on its way and while its page is on its own (`spin`, radians a second). One that
 * comes up at a page opened by its address (`rise`) starts `riseScale` of its size, tipped right back (`riseTilt`,
 * degrees).
 */
const CALL = { sleeve: 0.9, spin: -2.4, riseScale: 0.42, riseTilt: { x: -62, y: 12 } } as const;
/** Shaders not compiled by now are waited for on the frame that needs them, as they would be without a warm-up. */
const WARM_UP_MS = 8000;

const rad = (deg: number) => (deg * Math.PI) / 180;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const easeOut = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3;
const newPose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 });
const copyPose = (to: Pose, from: Pose) => {
  to.p.copy(from.p);
  to.q.copy(from.q);
  to.s = from.s;
};

export class DiscScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 100);
  private readonly parts: DiscParts;
  private readonly covers: CoverTextures;
  private readonly quality: Quality;
  private readonly pool: Actor[] = [];
  private readonly byIndex = new Map<number, Actor>();
  /** The discs a row dealt again no longer holds, stepping back from where they stood. */
  private readonly leaving: Actor[] = [];
  private readonly layout = window.matchMedia(TOUCH_LAYOUT);
  private readonly resizer: ResizeObserver;

  private items: DiscItem[] = [];
  private view: StageView = "shelf";
  private lead = 0;
  private nextIndex = -1;
  private playingId: string | null = null;

  // The row's place: a number that drags, coasts and springs to whole values.
  private position = 0;
  private previous = 0;
  private velocity = 0;
  private spring = 0;
  private flow = 0;
  private readonly proxy = { value: 0 };
  private navTarget = -1;

  /** How far the disc in front (`active`) and the rest (`others`) are out: 1 is in place, 0 is gone. */
  private readonly flight = { active: 1, others: 1, inbound: false };
  /** The first load: how far the first disc has turned to face and risen, and how far under its place it starts. */
  private readonly preload: { active: boolean; turn: number; rise: number; riseFrom: number } = { active: false, turn: 0, rise: 0, riseFrom: ROW.preloadRiseFrom };
  private fanned: Promise<void> | null = null;
  /** A release's page, loading: its disc is held back until the counter is done. */
  private held = false;
  /**
   * A disc called out of a row of the page (`call`): what is printed on it, how it stood in its sleeve (`from`),
   * where a release's disc stands when its page is at its top (`to`), and how far it has come from the one to
   * the other (`v`).
   */
  private called: { actor: Actor; cover: string; from: Pose; to: Pose; pop: { v: number } } | null = null;
  private calledWait: gsap.core.Tween | null = null;
  private locked = false;
  private swapId = 0;

  // Where the page puts things.
  private shelfEl: HTMLElement | null = null;
  private anchorEl: HTMLElement | null = null;
  private heroEl: HTMLElement | null = null;
  private nextEl: HTMLElement | null = null;
  private readonly origin = new THREE.Vector3();
  private readonly heroPose = newPose();
  private readonly nextPose = newPose();
  /** The frame the next disc comes up into (its place's parent): the pointer is watched there. */
  private nextFrameEl: HTMLElement | null = null;
  /** The middle of its place, and its radius there. */
  private readonly nextAt = new THREE.Vector3();
  private nextRadius = 1;
  private nextSeen = false;
  private nextInView = false;
  /** The disc at a page's end: how far it has popped in (`v`), and how far it has gone with a page that is left (`out`). */
  private readonly nextPop = { v: 0, out: 0 };
  /** How far it has arrived, and how far it is pushed (each 0 to 1, eased). */
  private nextCome = 0;
  private nextLean = 0;
  /** The turn the scroll has given it (radians a second), and the clock it breathes by. */
  private nextSpin = 0;
  private nextClock = 0;
  /** Leaving for its own page: the whirl and the lift it goes with. */
  private readonly nextExit = { spin: 0, lift: 0 };
  private nextLeaving = false;
  private nextHovered = false;
  /** The pointer is over the page's end: its disc is looked for on every frame, as the page moves under it. */
  private overNext = false;
  private push = 0;
  /** The push as drawn: it follows the push as given. */
  private pushShown = 0;
  private scrollY = 0;
  private scrollVel = 0;

  // The frame.
  private width = 1;
  private height = 1;
  /** The screen's own height, and how far the canvas runs past it at each end. */
  private viewH = 1;
  private over = 0;
  /** Where the canvas's top is on the screen, and where it was last put in the page. */
  private top = 0;
  private anchoredAt = Number.NaN;
  private unit = 1;
  private touch = false;
  private rowScale: number = ROW.scale;
  private touchAcross = 0;
  private readonly rowQ = new THREE.Quaternion();
  private awake = 3;
  private last = performance.now();
  private disposed = false;
  /** The discs' shaders are compiled and a frame has been drawn with them: the stage may draw (`warmUp`). */
  private warm = false;
  private readonly warmed: Promise<void>;

  // The pointer.
  private pointer: { id: number; touch: boolean; x0: number; y0: number; x: number; y: number; t: number; spin: number } | null = null;
  private dragging = false;
  private hovered = -1;
  /** The pointer is over the shelf: the disc under it is looked for on every frame, as the row moves under it. */
  private overShelf = false;
  /** Browsed with the arrow keys: the disc in front is marked as the pointer would mark it. */
  private keyboardBrowse = false;
  private readonly canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  private readonly aimAt = new THREE.Vector2();
  /** Where on a disc the last pick landed, in its own radii from its centre. */
  private readonly hit = new THREE.Vector2();
  private readonly centre = new THREE.Vector2();
  /** The pointer's speed over the shelf, in pixels a frame. */
  private readonly sweep = { x: 0, y: 0, vx: 0, vy: 0, t: 0 };
  private suppressClickUntil = 0;
  private readonly wheel: WheelSteps;
  private wheelAt = 0;
  private wheelMine = false;
  private readonly rings = new HoverRings();
  private readonly outline = new PushOutline();
  private ringTimer = 0;

  // Scratch.
  private readonly euler = new THREE.Euler();
  private readonly quat = new THREE.Quaternion();
  private readonly vec = new THREE.Vector3();
  private readonly across = new THREE.Vector3();
  private readonly target = newPose();
  private readonly ray = new THREE.Ray();
  private readonly inverse = new THREE.Matrix4();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: StageEvents,
    private readonly reduced: boolean,
  ) {
    this.quality = pickQuality();
    canvas.style.setProperty("--overscan", String(OVERSCAN));
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    develop(this.renderer);

    this.camera.position.set(0, 0, CAMERA.distance);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    // The lights are the ones the player's stage has too (./studio.ts).
    this.scene.add(...studioLights());

    this.parts = makeDiscParts(makeDiscSurface(this.renderer, this.quality.surfaceSize));
    this.covers = new CoverTextures(this.renderer, this.quality.coverSize);
    // As many as a row shows, twice over: a row dealt again is on stage with the one it takes the place of.
    for (let i = 0; i < (this.quality.radius * 2 + 3) * 2; i++) {
      const disc = makeDisc(this.parts, this.covers.placeholder);
      disc.group.visible = false;
      this.scene.add(disc.group);
      this.pool.push({
        disc,
        index: -1,
        role: "shelf",
        live: newPose(),
        shelf: newPose(),
        from: newPose(),
        blend: { u: 1 },
        spinX: 0,
        spinY: 0,
        spinZ: 0,
        spinVel: 0,
        whirl: 0,
        turn: null,
        hover: 0,
        push: noNudge(),
        pushVel: noNudge(),
        fresh: true,
        come: 1,
        visible: false,
      });
    }
    this.scene.add(this.rings.group);
    this.outline.mesh.position.z = DISC.thickness + 0.025;
    this.wheel = wheelSteps((way) => this.goTo(this.heading() + way, "wheel"));

    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(canvas);
    this.layout.addEventListener("change", this.resize);
    window.addEventListener("scroll", this.onScroll, { passive: true });
    document.addEventListener("visibilitychange", this.onVisible);
    // Back from the browser's page cache, a canvas may have lost what was drawn on it.
    window.addEventListener("pageshow", this.onVisible);
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
    this.resize();
    gsap.ticker.add(this.tick);
    this.warmed = this.warmUp();
  }

  /* ---------------------------------------------------------------- set-up */

  /**
   * Has the discs' shaders compiled before anything is drawn with them, off the main thread where the browser can
   * (KHR_parallel_shader_compile). A graphics driver can take seconds over them, and the frame that first shows a
   * disc would stop the page dead for as long: in the middle of the first load's count. Then one frame is drawn
   * with a disc in it and nothing let onto the canvas, which pays for what else a first frame costs (uniforms,
   * buffers, the room's map). Where the browser can't say when a shader is done, that frame is drawn at once and
   * waits for them itself: the page stops while nothing on it moves yet.
   */
  private warmUp(): Promise<void> {
    // A disc of its own: the pool's are the shelf's to place.
    const probe = makeDisc(this.parts, this.covers.placeholder);
    probe.group.visible = false;
    this.scene.add(probe.group);
    const prime = () => {
      if (!this.disposed) {
        probe.group.visible = true;
        this.renderer.setScissor(0, 0, 1, 1);
        this.renderer.setScissorTest(true);
        this.renderer.render(this.scene, this.camera);
        this.renderer.setScissorTest(false);
        this.warm = true;
        this.wake(3);
      }
      this.scene.remove(probe.group);
      probe.front.dispose();
    };
    if (!this.renderer.extensions.has("KHR_parallel_shader_compile")) {
      prime();
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      setTimeout(resolve, WARM_UP_MS);
      this.renderer.compileAsync(this.scene, this.camera).then(() => resolve(), reject);
    })
      .catch((e: unknown) => console.error("[stage] the shaders could not be compiled ahead of the first frame:", e))
      .then(prime);
  }

  private resize = () => {
    if (this.disposed) return;
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const full = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.viewH = full / (1 + 2 * OVERSCAN);
    this.over = this.viewH * OVERSCAN;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.maxDpr));
    this.renderer.setSize(w, full, false);
    const tan = Math.tan(rad(CAMERA.fov / 2));
    this.camera.aspect = w / full;
    // The taller canvas sees more of the same picture: a wider angle, everything the size it was.
    this.camera.fov = (2 * Math.atan((tan * full) / this.viewH) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
    this.width = w;
    this.height = full;
    // Pixels per unit on the plane the discs stand on.
    this.unit = this.viewH / (2 * CAMERA.distance * tan);
    this.anchoredAt = Number.NaN;
    this.fit();
    this.wake(3);
  };

  /**
   * Sizes the row. Wide screens: a fixed scale, the discs on an arc. Narrow ones: the scale at which the
   * neighbours' centres sit on the screen's edges, so the disc in front is as large as the width allows (and no
   * taller than `touchLeadMaxHeight` of the screen).
   */
  private fit() {
    this.touch = this.layout.matches;
    this.rowQ.setFromEuler(this.euler.set(rad(ROW.rotationX), rad(ROW.rotationY), 0, "XYZ"));
    if (!this.touch) {
      this.rowScale = ROW.scale;
      this.touchAcross = 0;
      return;
    }
    const tan = Math.tan(rad(CAMERA.fov / 2));
    const k = tan * (this.width / this.viewH) * ROW.touchPeek;
    let s = (CAMERA.distance * k) / Math.max(0.2, ROW.touchGap - ROW.touchDepth * k);
    s = clamp(s, ROW.scale * ROW.touchMinScale, ROW.scale * ROW.touchMaxScale);
    s = Math.min(s, (ROW.touchLeadMaxHeight * CAMERA.distance * tan) / ROW.touchActiveScale);
    this.rowScale = s;
    // A drag across the whole width moves two discs: the disc under the finger follows it.
    this.touchAcross = 2 / ROW.touchPeek;
  }

  /** Puts the canvas where the screen is in the page (see the note at the top). */
  private anchor() {
    const dpr = this.renderer.getPixelRatio();
    const y = Math.round((window.scrollY - this.over) * dpr) / dpr;
    if (y !== this.anchoredAt) {
      this.canvas.style.transform = `translate3d(0,${y}px,0)`;
      this.anchoredAt = y;
    }
    this.top = y - window.scrollY;
  }

  /* ----------------------------------------------------------------- inputs from the page */

  /** The disc in front (an index into the items). */
  get leadIndex() {
    return this.lead;
  }

  /** Replaces what is on the shelf, at once (no flight): the first load, or under a flip. */
  setItems(items: DiscItem[], lead: number) {
    for (const actor of [...this.byIndex.values()]) this.release(actor);
    for (const actor of this.leaving.splice(0)) this.release(actor);
    this.items = items;
    const at = clamp(lead, 0, Math.max(0, items.length - 1));
    gsap.killTweensOf(this.proxy);
    this.position = this.previous = this.proxy.value = at;
    this.velocity = this.spring = this.flow = 0;
    this.navTarget = -1;
    this.lead = at;
    this.hovered = -1;
    this.keyboardBrowse = false;
    this.wheel.reset();
    this.wake(3);
  }

  private wait(seconds: number) {
    return new Promise<void>((resolve) => gsap.delayedCall(seconds, resolve));
  }

  /**
   * The disc in front turns edge-on and is gone, and the others with it: the way out of a shelf, or of a
   * release, that the next page doesn't share.
   */
  async flipOut(): Promise<void> {
    const id = ++this.swapId;
    if (this.reduced || !this.items.length) return;
    const flip = MOTION.transitions.flip;
    this.locked = true;
    this.endPointer(true);
    // The row stops where it is: what is in front now is what leaves.
    gsap.killTweensOf(this.proxy);
    this.velocity = this.spring = 0;
    this.navTarget = -1;
    gsap.killTweensOf(this.flight);
    this.flight.inbound = false;
    const out = this.byIndex.get(this.lead);
    out?.turn?.kill();
    if (out) out.turn = null;
    const tl = gsap.timeline({ onUpdate: () => this.wake() });
    tl.to(this.flight, { others: 0, duration: flip.out, ease: "none" }, 0);
    tl.to(this.flight, { active: flip.boost, duration: flip.out, ease: "power2.in" }, 0);
    if (out) tl.to(out, { spinY: Math.PI / 2, spinX: 0, duration: flip.out, ease: "power2.in" }, 0);
    // The disc that waits at a release's end is not the next page's: it goes too.
    if (this.nextEl) tl.to(this.nextPop, { out: 1, duration: flip.out, ease: "power2.in" }, 0);
    await this.wait(flip.out);
    if (this.disposed || id !== this.swapId) return;
    this.flight.active = GONE;
    this.wake();
  }

  /** The way in after `flipOut`, once the stage holds what comes next: its disc turns in, and its shelf after it. */
  async flipIn(): Promise<void> {
    const id = ++this.swapId;
    this.held = false;
    this.uncall();
    if (this.reduced || !this.items.length) return this.settle();
    const flip = MOTION.transitions.flip;
    this.locked = true;
    gsap.killTweensOf(this.flight);
    Object.assign(this.flight, { others: 0, active: GONE, inbound: true });
    this.sync();
    this.restage();
    const incoming = this.byIndex.get(this.lead);
    if (incoming) incoming.spinY = -Math.PI / 2;
    this.wake(3);
    // The cover is worth a moment's wait, not a stalled shelf.
    await Promise.race([this.covers.load(this.items[this.lead]?.cover ?? ""), new Promise((r) => setTimeout(r, 900))]);
    if (this.disposed || id !== this.swapId) return;
    this.flight.active = flip.boost;
    const tl = gsap.timeline({ onUpdate: () => this.wake() });
    if (incoming) tl.to(incoming, { spinY: 0, duration: flip.in, ease: "power2.out" }, 0);
    tl.to(this.flight, { active: 1, duration: flip.in, ease: EASE.energy.gsap }, 0);
    if (this.view === "shelf") tl.to(this.flight, { others: 1, duration: flip.in * 0.85, ease: "none" }, flip.in * 0.28);
    // Usable before the last disc has landed.
    await this.wait(flip.in * 0.6);
    if (id === this.swapId) this.locked = false;
  }

  /**
   * What a way out has left on the stage is put back as it stands: face up, and placed where its page has it
   * without a flight there. A disc that was turned edge-on to leave may be the next page's too (the one in front,
   * or the one at its end), and one that stood in the row has no flight to make under a page that turns in.
   */
  private restage() {
    for (const actor of this.byIndex.values()) {
      actor.turn?.kill();
      actor.turn = null;
      gsap.killTweensOf(actor, "spinX,spinY");
      actor.spinX = actor.spinY = 0;
      actor.fresh = true;
    }
  }

  /** Sends a disc from `actor.from` to where its role puts it, over `travel`: it turns once on the way, as every flight does. */
  private flyIn(actor: Actor, travel: number) {
    gsap.killTweensOf(actor.blend);
    actor.blend.u = 0;
    actor.fresh = false;
    gsap.to(actor.blend, { u: 1, duration: travel, ease: EASE.energy.gsap, onUpdate: () => this.wake() });
    actor.turn?.kill();
    actor.spinX = 0;
    actor.turn = gsap.fromTo(
      actor,
      { spinY: -TAU },
      { spinY: 0, duration: travel * 0.92, ease: "power3.out", onUpdate: () => this.wake(), onComplete: () => void (actor.turn = null) },
    );
    this.wake(3);
  }

  /**
   * A release is called for from a row of the page that shows its sleeve (`sleeve`; `cover` is what is printed
   * on its disc): the disc comes out of the sleeve edge-on, turns to face, and flies to where a release's disc
   * stands when its page is at its top, where it turns until its own page is here (`land`). False where nothing
   * glides, or no disc is free: the page is then crossed as any other is.
   */
  call(cover: string, sleeve: HTMLElement): boolean {
    if (this.reduced || this.disposed) return false;
    this.uncall();
    const r = sleeve.getBoundingClientRect();
    const half = Math.min(r.width, r.height) / 2;
    const actor = half > 0 ? this.pool.find((a) => a.index === -1) : undefined;
    if (!actor) return false;
    const { pick, flight } = MOTION.transitions;
    const from = newPose();
    const to = newPose();
    this.anchor();
    this.toWorld(r.left + r.width / 2, r.top + r.height / 2, from.p);
    from.q.setFromEuler(this.euler.set(-0.4, -0.44, 0, "XYZ"));
    from.s = (half * CALL.sleeve) / this.unit;
    // The page it goes to is laid out as this one is: its disc stands where this page's does, the scroll undone.
    this.poseHero(to, window.scrollY);
    actor.index = CALLED;
    actor.spinY = -Math.PI / 2;
    copyPose(actor.live, from);
    const pop = { v: 0 };
    this.called = { actor, cover, from, to, pop };
    void this.covers.load(cover).then(() => this.wake(2));
    gsap.to(pop, { v: 1, duration: flight.travel, ease: EASE.energy.gsap, onUpdate: () => this.wake() });
    actor.turn = gsap.to(actor, { spinY: 0, duration: pick.turn, ease: "power2.out", onUpdate: () => this.wake(), onComplete: () => void (actor.turn = null) });
    // A page that never comes must not leave it standing there.
    this.calledWait = gsap.delayedCall(pick.giveUp, () => this.uncall());
    this.wake(3);
    return true;
  }

  /** The called disc is taken off the stage: its page never came, or what came is crossed another way. */
  private uncall() {
    const called = this.called;
    this.calledWait?.kill();
    this.calledWait = null;
    if (!called) return;
    this.called = null;
    gsap.killTweensOf(called.pop);
    this.release(called.actor);
    this.wake(2);
  }

  /**
   * The page of the disc that was called is here (the stage has its shelf, and it is the disc in front): it is
   * this page's disc now, and flies to its place from where it stood, its turn running down. With no disc
   * called, the page's turns in as after any other way out.
   */
  land(): Promise<void> {
    const called = this.called;
    if (!called || this.view !== "detail" || !this.items.length) return this.flipIn();
    ++this.swapId;
    this.called = null;
    this.calledWait?.kill();
    this.calledWait = null;
    this.held = false;
    gsap.killTweensOf(called.pop);
    gsap.killTweensOf(this.flight);
    Object.assign(this.flight, { active: 1, others: 0, inbound: false });
    this.locked = false;
    this.sync();
    this.restage();
    const { actor } = called;
    const had = this.byIndex.get(this.lead);
    if (had) this.release(had);
    actor.index = this.lead;
    actor.role = "hero";
    this.byIndex.set(this.lead, actor);
    copyPose(actor.from, actor.live);
    actor.whirl = CALL.spin;
    this.flyIn(actor, MOTION.transitions.flight.travel);
    return this.wait(MOTION.transitions.flight.travel * 0.6);
  }

  /**
   * A release's page opened by its address: its disc comes up from under the screen's foot, small and tipped
   * right back, and flies to its place while the page writes itself in. Resolves as the page can be used.
   */
  private async rise(): Promise<void> {
    const id = ++this.swapId;
    if (this.reduced || !this.items.length) return this.settle();
    const { rise } = MOTION.transitions;
    this.locked = true;
    gsap.killTweensOf(this.flight);
    Object.assign(this.flight, { others: 0, active: GONE, inbound: true });
    this.wake(3);
    // The cover is worth a moment's wait, not a stalled page.
    await Promise.race([this.covers.load(this.items[this.lead]?.cover ?? ""), new Promise((r) => setTimeout(r, 900))]);
    if (this.disposed || id !== this.swapId) return;
    this.flight.active = 1;
    this.sync();
    const incoming = this.byIndex.get(this.lead);
    if (incoming) {
      this.anchor();
      this.measure();
      const size = this.heroPose.s * CALL.riseScale;
      // From just under the screen's foot, and no nearer its place than twice its size.
      this.toWorld(0, window.innerHeight, this.vec);
      incoming.role = "hero";
      incoming.from.p.copy(this.heroPose.p);
      incoming.from.p.y = Math.min(this.vec.y - size * 1.2, this.heroPose.p.y - this.heroPose.s * 2);
      incoming.from.q.setFromEuler(this.euler.set(rad(CALL.riseTilt.x), rad(CALL.riseTilt.y), 0, "XYZ"));
      incoming.from.s = size;
      this.flyIn(incoming, rise);
    }
    await this.wait(rise * 0.6);
    if (id === this.swapId) this.locked = false;
  }

  /** Replaces what is on the shelf with a flip: a change of order, or the visitor's own library coming in. */
  async swapItems(items: DiscItem[], lead: number): Promise<void> {
    if (this.reduced || !this.items.length || this.view !== "shelf" || this.preload.active) {
      this.setItems(items, lead);
      if (!this.preload.active) this.settle();
      return;
    }
    const id = this.swapId + 1;
    await this.flipOut();
    if (this.disposed || id !== this.swapId) return;
    this.setItems(items, lead);
    await this.flipIn();
  }

  /**
   * Replaces what is on the shelf with more or less of the same shelf, in the same order (it was narrowed, or
   * widened again). The discs both hold keep to the row and close up round the one in front; those it no longer
   * holds step back and are gone; the ones it gains come out between them, the nearest to the front first.
   * Where nothing glides, or while the shelf is turning over, it is replaced as any other shelf is.
   */
  redealItems(items: DiscItem[], lead: number) {
    if (this.reduced || this.locked || this.preload.active || this.view !== "shelf" || !this.items.length || !items.length) return void this.swapItems(items, lead);
    const deal = MOTION.transitions.redeal;
    const at = clamp(lead, 0, items.length - 1);
    const reach = this.quality.radius + 1;
    const places = new Map<string, number>();
    items.forEach((item, i) => places.set(item.id, i));
    this.endPointer(true);
    // A disc whose record is still near the front of the row takes that record's new number.
    const held = [...this.byIndex.values()];
    this.byIndex.clear();
    for (const actor of held) {
      const to = places.get(this.items[actor.index]?.id ?? "");
      if (to === undefined || Math.abs(to - at) > reach || this.byIndex.has(to)) {
        this.dismiss(actor);
      } else {
        actor.index = to;
        this.byIndex.set(to, actor);
      }
    }
    const stayed = new Set(this.byIndex.values());
    this.items = items;
    gsap.killTweensOf(this.proxy);
    this.position = this.previous = this.proxy.value = at;
    this.velocity = this.spring = 0;
    this.navTarget = -1;
    this.lead = at;
    this.hovered = -1;
    this.keyboardBrowse = false;
    this.wheel.reset();
    this.sync();
    for (const actor of this.byIndex.values()) {
      if (stayed.has(actor)) continue;
      actor.come = 0;
      const wait = deal.wait + Math.min(Math.abs(actor.index - at), reach) * deal.stagger;
      gsap.to(actor, { come: 1, duration: deal.in, delay: wait, ease: deal.ease.in, onUpdate: () => this.wake() });
    }
    this.wake(3);
  }

  /** A disc the row no longer holds steps back from where it stands, and is gone; one that is out of sight just goes. */
  private dismiss(actor: Actor) {
    actor.index = LEAVING;
    if (!actor.visible) return this.release(actor);
    actor.turn?.kill();
    actor.turn = null;
    gsap.killTweensOf(actor.blend);
    gsap.killTweensOf(actor);
    this.rings.clear(actor.disc.group);
    if (this.outline.mesh.parent === actor.disc.group) this.outline.hide();
    // From where, and as large as, it was last drawn.
    actor.come = 1;
    this.leaving.push(actor);
    gsap.to(actor, {
      come: 0,
      duration: MOTION.transitions.redeal.out,
      ease: MOTION.transitions.redeal.ease.out,
      onUpdate: () => this.wake(),
      onComplete: () => {
        const i = this.leaving.indexOf(actor);
        if (i >= 0) this.leaving.splice(i, 1);
        this.release(actor);
      },
    });
  }

  /** Everything in place, nothing in flight. */
  private settle() {
    gsap.killTweensOf(this.flight);
    Object.assign(this.flight, { active: 1, others: this.view === "shelf" ? 1 : 0 });
    this.locked = false;
    this.wake(3);
  }

  /** Brings a disc to the front. On a release's page, or `immediate`, at once; on the shelf, with a glide. */
  setLead(index: number, immediate = false) {
    const at = clamp(index, 0, Math.max(0, this.items.length - 1));
    if (immediate || this.view === "detail" || this.reduced) {
      gsap.killTweensOf(this.proxy);
      this.position = this.previous = this.proxy.value = at;
      this.velocity = this.spring = this.flow = 0;
      this.navTarget = -1;
      this.lead = at;
      this.wake(3);
    } else if (at !== this.heading()) {
      this.goTo(at, "click");
    }
  }

  /** The shelf, or a release's page (the disc in front flies to its place there, the others leave). */
  setView(view: StageView, immediate = false) {
    if (view === this.view) return;
    this.view = view;
    this.held = false;
    this.uncall();
    this.endPointer(true);
    this.hovered = -1;
    this.keyboardBrowse = false;
    this.nextHovered = false;
    this.wheel.reset();
    this.locked = false;
    gsap.killTweensOf(this.flight);
    const { flight } = MOTION.transitions;
    if (immediate || this.reduced) {
      Object.assign(this.flight, { active: 1, others: view === "shelf" ? 1 : 0 });
    } else if (view === "detail") {
      this.flight.inbound = false;
      this.flight.active = 1;
      gsap.to(this.flight, { others: 0, duration: flight.others, ease: "none", onUpdate: () => this.wake() });
    } else {
      this.flight.inbound = true;
      this.flight.active = 1;
      gsap.to(this.flight, { others: 1, duration: flight.travel * 0.85, delay: flight.travel * 0.1, ease: "none", onUpdate: () => this.wake() });
    }
    this.wake(3);
  }

  /** A press on the disc in front, and it springs back: it is about to be opened. */
  press() {
    if (this.reduced) return;
    gsap.killTweensOf(this.flight, "active");
    const tl = gsap.timeline({ onUpdate: () => this.wake() });
    tl.to(this.flight, { active: 0.94, duration: MOTION.disc.press, ease: "power2.out" });
    tl.to(this.flight, { active: 1, duration: MOTION.disc.spring * 2, ease: "back.out(3)" });
  }

  /**
   * The shelf's own element, where its discs are dragged, tapped and steered from, and the element inside it
   * that they stand in the middle of.
   */
  setShelf(el: HTMLElement | null, anchor: HTMLElement | null = el) {
    this.anchorEl = anchor;
    if (el === this.shelfEl) return this.wake(2);
    this.unlisten();
    this.shelfEl = el;
    if (el) {
      el.addEventListener("pointerdown", this.onDown);
      el.addEventListener("pointermove", this.onHover, { passive: true });
      el.addEventListener("pointerleave", this.onLeave);
      el.addEventListener("click", this.onClick);
      el.addEventListener("wheel", this.onWheel, { passive: false });
      el.addEventListener("keydown", this.onKey);
      el.addEventListener("blur", this.onBlur);
    }
    this.wake(3);
  }

  /**
   * A release's page: where its disc stands, and where the next release's waits at the page's end (`next`, whose
   * parent is the frame it comes up into).
   */
  setSlots(hero: HTMLElement | null, next: HTMLElement | null, nextIndex: number) {
    this.heroEl = hero;
    // Held back at a first load that had no page to show yet (a visitor's own release, their library still on
    // its way): its disc comes up now that the page is here.
    if (hero && this.held && this.fanned) {
      this.held = false;
      void this.rise();
    }
    const index = next ? nextIndex : -1;
    if (next !== this.nextEl || index !== this.nextIndex) {
      // The disc that waited here keeps the turn it had: it whirls on to wherever it goes next.
      const was = this.byIndex.get(this.nextIndex);
      if (was && this.nextSeen && !this.reduced) was.whirl = this.nextTurn();
      this.watchNext(next?.parentElement ?? null);
      this.nextEl = next;
      this.nextIndex = index;
      this.nextSeen = false;
      this.nextInView = false;
      this.nextLeaving = false;
      gsap.killTweensOf([this.nextPop, this.nextExit]);
      Object.assign(this.nextPop, { v: 0, out: 0 });
      Object.assign(this.nextExit, { spin: 0, lift: 0 });
      this.nextCome = this.nextSpin = 0;
      this.push = this.pushShown = 0;
      this.outline.hide();
    }
    this.wake(3);
  }

  /** How far the visitor has pushed past the page's end (0 to 1): the next disc leans in, and a line goes round it. */
  setPush(push: number) {
    if (push === this.push) return;
    this.push = push;
    this.wake(2);
  }

  /** The visitor is going on to the next release: its disc whirls and lifts on its way to its own page. */
  leaveNext() {
    if (this.nextLeaving || !this.nextEl) return;
    this.nextLeaving = true;
    this.nextHovered = false;
    if (!this.reduced) {
      gsap.to(this.nextExit, { spin: NEXT.exitSpin, lift: NEXT.exitLift, duration: MOTION.scrollNext.exit, ease: "power2.in", onUpdate: () => this.wake() });
    }
    this.wake(2);
  }

  /** How fast the disc at the page's end is turning (radians a second). */
  private nextTurn() {
    return this.nextSpin + NEXT.spinIdle * this.nextCome + NEXT.spinPush * this.nextLean + this.nextExit.spin;
  }

  private watchNext(frame: HTMLElement | null) {
    if (frame === this.nextFrameEl) return;
    this.nextFrameEl?.removeEventListener("pointermove", this.onNextHover);
    this.nextFrameEl?.removeEventListener("pointerleave", this.onNextLeave);
    this.nextFrameEl = frame;
    this.overNext = this.nextHovered = false;
    frame?.addEventListener("pointermove", this.onNextHover, { passive: true });
    frame?.addEventListener("pointerleave", this.onNextLeave);
  }

  /** The release that is playing (its disc turns), or null. */
  setPlaying(id: string | null) {
    if (id === this.playingId) return;
    this.playingId = id;
    this.wake(2);
  }

  /**
   * Where a release's disc stands just now, for the player's stage (./DeckScene.ts), which looks through the same
   * camera and can take a disc of its own up from exactly there: its middle on the plane the discs stand on as
   * the screen has it, its turn and its size. False when no disc of it is on the screen.
   */
  poseOf(id: string, out: { p: THREE.Vector3; q: THREE.Quaternion; s: number }): boolean {
    for (const actor of this.byIndex.values()) {
      if (!actor.visible || this.items[actor.index]?.id !== id) continue;
      const { spin } = actor.disc;
      spin.updateWorldMatrix(true, false);
      spin.matrixWorld.decompose(out.p, out.q, this.vec);
      out.s = this.vec.x;
      const at = this.vec.copy(out.p).project(this.camera);
      const y = this.top + ((1 - at.y) / 2) * this.height;
      if (out.s < 0.05 || Math.abs(at.x) > 1 || y < 0 || y > window.innerHeight) return false;
      // The canvas trails the screen by a pixel's rounding (see `anchor`): said as the screen has it.
      out.p.y -= (this.top + this.over) / this.unit;
      return true;
    }
    return false;
  }

  /** Turns the disc in front over, or back. */
  flip() {
    const actor = this.byIndex.get(this.lead);
    if (!actor || this.locked) return;
    actor.turn?.kill();
    actor.turn = gsap.to(actor, {
      spinY: Math.abs(actor.spinY) > Math.PI / 2 ? 0 : Math.PI,
      spinX: 0,
      duration: this.reduced ? 0.15 : MOTION.disc.flip,
      ease: "power3.inOut",
      onUpdate: () => this.wake(),
      onComplete: () => void (actor.turn = null),
    });
    this.wake();
  }

  /** Resolves when the stage can draw and the disc in front has its cover (or after a moment, without it), and a frame has gone by. */
  async whenReady(timeoutMs = 2500): Promise<void> {
    await Promise.all([this.warmed, Promise.race([this.covers.load(this.items[this.lead]?.cover ?? ""), new Promise((r) => setTimeout(r, timeoutMs))])]);
    this.wake(3);
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  }

  /* ----------------------------------------------------------------- the first load */

  /**
   * The first load. A shelf is held back, its first disc waiting under its place, edge-on and no size at all; a
   * release's disc is kept out of sight, and comes up from under the screen's foot when its page opens (`rise`).
   */
  beginPreload() {
    if (this.reduced) return;
    this.locked = true;
    this.fanned = null;
    if (this.view === "shelf") {
      Object.assign(this.preload, { active: true, turn: 0, rise: 0, riseFrom: ROW.preloadRiseFrom });
      Object.assign(this.flight, { inbound: true, others: 0, active: GONE });
    } else {
      this.held = true;
      this.flight.active = GONE;
    }
    this.wake(3);
  }

  /** As the count climbs: how far the first disc has turned to face and risen (each 0 to 1). */
  posePreload(turn: number, rise: number) {
    if (!this.preload.active) return;
    this.preload.turn = clamp(turn, 0, 1);
    this.preload.rise = clamp(rise, 0, 1);
    this.wake();
  }

  /** True while the first load holds the shelf back. */
  get preloading() {
    return this.preload.active;
  }

  /**
   * Where the first disc is on the screen (CSS pixels): its middle, and its radius across the row's own tilt as
   * it rises (`r`), as it is drawn now (`live`) and once the shelf has fanned out (`rest`). The count is kept
   * beside it (components/home/Preloader.tsx).
   */
  preloadAnchor(): { x: number; y: number; r: number; live: number; rest: number } {
    return this.leadOnScreen(this.preload.active ? this.preload.rise : 1, this.preload.riseFrom);
  }

  /**
   * Has the first disc start from as far under its place as leaves its lower edge on `y` (CSS pixels down the
   * screen), and no further than it otherwise would: it rises from just above whatever stands there.
   */
  floorPreload(y: number) {
    if (!this.preload.active || !Number.isFinite(y)) return;
    this.anchor();
    this.measure();
    const foot = (from: number) => {
      const at = this.leadOnScreen(0, from);
      return at.y + at.r;
    };
    let near = 0;
    let far: number = ROW.preloadRiseFrom;
    if (foot(far) > y) {
      for (let i = 0; i < 14; i++) {
        const mid = (near + far) / 2;
        if (foot(mid) > y) far = mid;
        else near = mid;
      }
      far = near;
    }
    this.preload.riseFrom = far;
    this.wake();
  }

  /** The disc in front, `rise` of the way up from `riseFrom` under its place: where that is on the screen. */
  private leadOnScreen(rise: number, riseFrom: number) {
    const below = 1 - clamp(rise, 0, 1);
    const rest = (this.touch ? ROW.touchActiveScale : 1) * this.rowScale;
    const middle = this.vec.set(0, ROW.leadY, 0);
    if (!this.touch) middle.applyQuaternion(this.rowQ);
    middle.multiplyScalar(this.rowScale).add(this.origin);
    middle.y -= riseFrom * below;
    middle.z -= ROW.preloadRiseDepth * below;
    const cx = middle.x;
    const cy = middle.y;
    const cz = middle.z;
    // Its radius is read across its own face, tilted as the row is.
    const across = this.across.set(1, 0, 0).applyQuaternion(this.rowQ);
    const onScreen = (radius: number) => {
      const v = this.vec.set(cx, cy, cz).addScaledVector(across, radius).project(this.camera);
      return { x: ((v.x + 1) / 2) * this.width, y: this.top + ((1 - v.y) / 2) * this.height };
    };
    const at = onScreen(0);
    const reach = (size: number) => {
      const edge = onScreen(size);
      return Math.hypot(edge.x - at.x, edge.y - at.y);
    };
    const live = this.preload.active ? mix(ROW.preloadBoost, 1, clamp(this.flight.active, 0, 1)) : 1;
    return { x: at.x, y: at.y, r: reach(rest * ROW.preloadBoost), live: reach(rest * live), rest: reach(rest) };
  }

  /** The covers of the discs that will stand round the first one: each settles when its picture is in, or can't be had. */
  coversNear(): Promise<unknown>[] {
    const reach = this.quality.radius + 1;
    const loads: Promise<unknown>[] = [];
    for (let i = Math.max(0, this.lead - reach); i <= Math.min(this.items.length - 1, this.lead + reach); i++) loads.push(this.covers.load(this.items[i].cover));
    return loads;
  }

  /**
   * The count is done: the first disc grows to its size and the shelf fans out from behind it. Asked for twice,
   * it fans once. Resolves as the shelf can be used.
   */
  fanPreload(): Promise<void> {
    this.fanned ??= this.fan();
    return this.fanned;
  }

  private fan(): Promise<void> {
    if (this.held) {
      // No page to stand a disc on yet: it comes up when there is one (`setSlots`).
      if (!this.heroEl) return Promise.resolve();
      this.held = false;
      return this.rise();
    }
    if (!this.preload.active) {
      this.settle();
      return Promise.resolve();
    }
    Object.assign(this.preload, { turn: 1, rise: 1 });
    const fan = MOTION.preloader.fan;
    gsap.killTweensOf(this.flight);
    const tl = gsap.timeline({ onUpdate: () => this.wake() });
    tl.to(this.flight, { active: 1, duration: fan, ease: EASE.energy.gsap }, 0);
    tl.to(this.flight, { others: 1, duration: fan * 0.85, ease: "none" }, fan * 0.1);
    tl.call(
      () => {
        this.preload.active = false;
        this.locked = false;
      },
      undefined,
      fan * 0.85,
    );
    return this.wait(fan * 0.85);
  }

  /* ----------------------------------------------------------------- the row's motion */

  private goTo(index: number, source: Source) {
    const target = clamp(index, 0, Math.max(0, this.items.length - 1));
    const distance = Math.abs(target - this.position);
    const snap = MOTION.disc.snap;
    const energy = EASE.energy.gsap;
    const how =
      source === "wheel"
        ? { duration: snap + 0.05, ease: energy, kick: 2.5 }
        : source === "key"
          ? { duration: Math.min(0.6, snap - 0.04 + distance * 0.05), ease: energy, kick: 4 }
          : source === "click"
            ? { duration: clamp(0.45 + distance * 0.11, snap, 1.05), ease: energy, kick: Math.min(5, distance * 1.4) }
            : source === "flick"
              ? { duration: snap + 0.1, ease: energy, kick: 0 }
              : { duration: snap, ease: "power3.out", kick: 0 };
    this.navTarget = target;
    this.velocity = this.spring = 0;
    gsap.killTweensOf(this.proxy);
    const direction = Math.sign(target - this.position);
    if (!this.reduced && how.kick && direction) this.flow = clamp(this.flow + direction * how.kick, -12, 12);
    if (this.reduced) {
      this.position = this.previous = this.proxy.value = target;
      this.flow = 0;
      this.navTarget = -1;
    } else {
      this.proxy.value = this.position;
      gsap.to(this.proxy, {
        value: target,
        duration: how.duration,
        ease: how.ease,
        overwrite: true,
        onUpdate: () => {
          this.position = this.proxy.value;
          this.wake();
        },
        onComplete: () => {
          this.position = target;
          this.navTarget = -1;
        },
      });
    }
    this.wake(3);
  }

  /** Where the keys and the wheel count from: where the row is heading, not where it happens to be. */
  private heading() {
    return this.navTarget >= 0 ? this.navTarget : clamp(Math.round(this.position), 0, Math.max(0, this.items.length - 1));
  }

  private advance(dt: number) {
    const frames = Math.min(3, dt * 60);
    if (!this.dragging) {
      if (Math.abs(this.velocity) > 1e-5) {
        this.position += this.velocity * frames;
        this.velocity *= this.reduced ? 0 : ROW.friction ** frames;
        if (Math.abs(this.velocity) < 4e-4) this.velocity = 0;
      }
      if (this.velocity === 0 && !gsap.isTweening(this.proxy)) {
        const whole = Math.round(this.position);
        const off = whole - this.position;
        if (off !== 0 || Math.abs(this.spring) > 1e-5) {
          this.spring += off * ROW.snapFrequency * ROW.snapFrequency * dt;
          this.spring *= Math.exp(-ROW.snapDamping * dt);
          this.position += this.spring * dt;
          if (Math.abs(whole - this.position) < 8e-4 && Math.abs(this.spring) < 0.004) {
            this.position = whole;
            this.spring = 0;
          }
        }
      }
    }
    this.position = clamp(this.position, -0.05, Math.max(0, this.items.length - 0.95));
    if (this.reduced || this.locked) {
      this.flow = 0;
    } else {
      const speed = clamp((this.position - this.previous) / Math.max(dt, 0.001), -40, 40);
      this.flow += (speed - this.flow) * Math.min(1, dt * (Math.abs(speed) > Math.abs(this.flow) ? 14 : 6));
      if (Math.abs(this.flow) < 0.01) this.flow = 0;
    }
    this.previous = this.position;
  }

  /* ----------------------------------------------------------------- who is on stage */

  private release(actor: Actor) {
    this.byIndex.delete(actor.index);
    actor.turn?.kill();
    gsap.killTweensOf(actor.blend);
    gsap.killTweensOf(actor);
    Object.assign(actor, { index: -1, role: "shelf", turn: null, spinX: 0, spinY: 0, spinZ: 0, spinVel: 0, whirl: 0, hover: 0, fresh: true, come: 1, visible: false });
    for (const axis of NUDGE_AXES) actor.push[axis] = actor.pushVel[axis] = 0;
    actor.blend.u = 1;
    actor.disc.group.visible = false;
    this.rings.clear(actor.disc.group);
    if (this.outline.mesh.parent === actor.disc.group) this.outline.hide();
    actor.disc.front.map = this.covers.placeholder;
  }

  private roleOf(index: number): Role {
    if (this.view === "detail") {
      if (index === this.lead) return "hero";
      if (index === this.nextIndex) return "next";
    }
    return "shelf";
  }

  /** Keeps a disc for every item near the front (and for the next release), returning the rest to the pool. */
  private sync() {
    const reach = this.view === "shelf" ? this.quality.radius + 1 : 1;
    const from = Math.max(0, Math.ceil(this.position - reach));
    const to = Math.min(this.items.length - 1, Math.floor(this.position + reach));
    const wanted = (i: number) => (i >= from && i <= to) || (this.view === "detail" && i === this.nextIndex);
    for (const actor of [...this.byIndex.values()]) if (!wanted(actor.index)) this.release(actor);
    const spawn = (index: number) => {
      if (index < 0 || index >= this.items.length || this.byIndex.has(index)) return;
      const actor = this.pool.find((a) => a.index === -1);
      if (!actor) return;
      actor.index = index;
      actor.role = this.roleOf(index);
      actor.fresh = true;
      this.byIndex.set(index, actor);
      void this.covers.load(this.items[index].cover).then(() => this.wake(2));
    };
    for (let i = from; i <= to; i++) spawn(i);
    if (this.view === "detail") spawn(this.nextIndex);
  }

  /* ----------------------------------------------------------------- where everything goes */

  /** A point of the screen (CSS pixels) on the plane the discs stand on. */
  private toWorld(x: number, y: number, out: THREE.Vector3) {
    return out.set((x - this.width / 2) / this.unit, (this.top + this.height / 2 - y) / this.unit, 0);
  }

  /** Where the page stands its release's disc, were the page `down` pixels lower on the screen than it is. Writes `out`. */
  private poseHero(out: Pose, down = 0) {
    const h = window.innerHeight;
    if (this.heroEl) {
      const r = this.heroEl.getBoundingClientRect();
      const cy = r.top + down + r.height / 2;
      this.toWorld(r.left + r.width / 2, cy, out.p);
      out.s = Math.min(r.width, r.height) / 2 / this.unit;
      // Scrolled away, it tips back and turns a little: it leaves like something set down.
      const gone = clamp((h * 0.42 - cy) / h, -0.5, 1);
      out.q.setFromEuler(this.euler.set(-0.4 - gone * 0.55, -0.44 + gone * 0.25, 0, "XYZ"));
    } else {
      this.toWorld(this.width / 2, h * 0.45, out.p);
      out.s = 0.5;
      out.q.setFromEuler(this.euler.set(-0.4, -0.44, 0, "XYZ"));
    }
  }

  /** Reads where the page has put the shelf and the release's two discs. */
  private measure() {
    const h = window.innerHeight;
    if (this.anchorEl) {
      const r = this.anchorEl.getBoundingClientRect();
      this.toWorld(r.left + r.width / 2, r.top + r.height / 2, this.origin);
    } else {
      this.toWorld(this.width / 2, h / 2, this.origin);
    }
    this.poseHero(this.heroPose);

    if (this.nextEl) {
      const r = this.nextEl.getBoundingClientRect();
      const frame = this.nextFrameEl?.getBoundingClientRect() ?? r;
      // How much of the page's end has come up into view: all of it when the page can scroll no further.
      const progress = clamp((h - frame.top) / Math.max(1, frame.height), 0, 1);
      this.nextInView = frame.top < h && frame.bottom > 0;
      if (progress >= NEXT.arriveStart && !this.nextSeen) {
        this.nextSeen = true;
        if (this.reduced) this.nextPop.v = 1;
        else gsap.to(this.nextPop, { v: 1, duration: MOTION.scrollNext.popIn, ease: EASE.energy.gsap, onUpdate: () => this.wake() });
      }
      this.nextCome = this.reduced ? 1 : easeOut((progress - NEXT.arriveStart) / (NEXT.arriveEnd - NEXT.arriveStart));
      this.toWorld(r.left + r.width / 2, r.top + r.height / 2, this.nextAt);
      this.nextRadius = r.width / 2 / this.unit;
    } else {
      this.nextInView = false;
    }
  }

  /**
   * The disc at the page's end, this frame: how far it has come up, how it is tipped, how fast it turns. Writes
   * and returns `this.nextPose`.
   */
  private poseNext(actor: Actor, dt: number): Pose {
    const out = this.nextPose;
    const come = this.nextCome;
    const lean = this.reduced ? 0 : easeOut(this.pushShown);
    this.nextLean = lean;
    if (!this.reduced) {
      // The scroll turns it, like a thumb on its edge, and it coasts on; arrived, it is never quite still.
      const want = clamp(-this.scrollVel * NEXT.spinGain, -NEXT.spinMax, NEXT.spinMax);
      if (Math.abs(want) > Math.abs(this.nextSpin) * 0.5) this.nextSpin += (want - this.nextSpin) * Math.min(1, dt * NEXT.spinFollow);
      else this.nextSpin *= Math.exp(-dt * NEXT.spinFriction);
      actor.spinZ = (actor.spinZ + this.nextTurn() * dt) % TAU;
      this.nextClock += dt;
    }
    // Tipped right back as it comes up, at the row's tilt once it is there, and towards the visitor under a push.
    const restY = this.touch ? NEXT.restTouchY : NEXT.rest.y;
    const tiltX = rad(NEXT.arrive.x) * (1 - come) + rad(NEXT.rest.x) * come * (1 - lean) + rad(NEXT.push.x) * come * lean;
    const tiltY = rad(NEXT.arrive.y) * (1 - come) + rad(restY) * come * (1 - lean) + rad(NEXT.push.y) * come * lean;
    // Its highest point, not its middle, stands over the middle of its place: tilted, the two are not the same.
    const m = this.inverse.makeRotationFromEuler(this.euler.set(tiltX, tiltY, 0, "XYZ")).elements;
    const top = Math.atan2(m[5], m[1]);
    const aside = Math.cos(top) * m[0] + Math.sin(top) * m[4];

    actor.hover += ((this.nextHovered ? 1 : 0) - actor.hover) * Math.min(1, dt * 10);
    const tip = actor.hover * ROW.hoverTilt;
    out.q.setFromEuler(this.euler.set(tiltX + tip * this.aimAt.y, tiltY + tip * this.aimAt.x, 0, "XYZ"));
    const breath = this.reduced ? 0 : NEXT.breath * come;
    if (breath) {
      const beat = this.nextClock * NEXT.breathRate * Math.PI;
      out.q.multiply(this.quat.setFromEuler(this.euler.set(Math.sin(beat) * breath, Math.cos(beat * 0.7) * breath, 0, "XYZ")));
    }
    const radius = this.nextRadius;
    out.s = radius * mix(NEXT.popScale, 1, this.nextPop.v) * mix(1, NEXT.grow, lean) * (1 - this.nextPop.out);
    out.p.copy(this.nextAt);
    out.p.x -= aside * out.s;
    out.p.y += radius * (NEXT.lift * lean + this.nextExit.lift - NEXT.arriveDrop * (1 - come));
    return out;
  }

  /** The stretch of a disc's rim that is on the screen, as angles clockwise from twelve o'clock. */
  private rimInSight(group: THREE.Object3D): [number, number] {
    const samples = 96;
    const step = TAU / samples;
    const bottom = window.innerHeight;
    group.updateMatrixWorld();
    const seen = (i: number) => {
      const a = Math.PI / 2 - (i * step - Math.PI);
      this.vec.set(Math.cos(a) * PushOutline.reach, Math.sin(a) * PushOutline.reach, 0).applyMatrix4(group.matrixWorld).project(this.camera);
      const x = ((this.vec.x + 1) / 2) * this.width;
      const y = this.top + ((1 - this.vec.y) / 2) * this.height;
      return x > 0 && x < this.width && y > 0 && y < bottom;
    };
    const mid = samples / 2;
    if (!seen(mid)) return [-Math.PI, Math.PI];
    let first = mid;
    let last = mid;
    while (first > 0 && seen(first - 1)) first -= 1;
    while (last < samples - 1 && seen(last + 1)) last += 1;
    // Where the screen cuts the rim, the line stops a little short of the cut.
    const from = first * step - Math.PI + (first > 0 ? step * 1.5 : 0);
    const to = last * step - Math.PI - (last < samples - 1 ? step * 1.5 : 0);
    return to - from < step * 4 ? [-step * 2, step * 2] : [from, to];
  }

  /** Moves a disc's nudge on by a frame: it swings back to nothing. Returns how much of it is left. */
  private stir(actor: Actor, dt: number): number {
    const { push, pushVel } = actor;
    let left = 0;
    for (const axis of NUDGE_AXES) left += Math.abs(push[axis]) + Math.abs(pushVel[axis]);
    if (left === 0) return 0;
    if (left <= 8e-4 || this.locked) {
      for (const axis of NUDGE_AXES) push[axis] = pushVel[axis] = 0;
      return 0;
    }
    const damp = Math.exp(-ROW.pushDamping * dt);
    const back = Math.min(1, dt * ROW.pushReturn);
    for (const axis of NUDGE_AXES) {
      push[axis] += pushVel[axis] * dt;
      pushVel[axis] *= damp;
      push[axis] -= push[axis] * back;
    }
    return left;
  }

  /** A pointer that sweeps onto a disc knocks it along and tips it. */
  private wipe(index: number) {
    const actor = this.byIndex.get(index);
    const { vx, vy, t } = this.sweep;
    if (!actor || this.reduced || performance.now() - t > 60 || Math.hypot(vx, vy) < ROW.wipeMinSpeed) return;
    actor.pushVel.x += clamp(vx * ROW.wipePush, -ROW.wipePushMax, ROW.wipePushMax);
    actor.pushVel.y -= clamp(vy * ROW.wipePush, -ROW.wipePushMax, ROW.wipePushMax);
    actor.pushVel.ry += clamp(vx * ROW.wipeSpin, -ROW.wipeSpinMax, ROW.wipeSpinMax);
    actor.pushVel.rx += clamp(vy * ROW.wipeSpin, -ROW.wipeSpinMax, ROW.wipeSpinMax);
  }

  /** A disc's place in the row, by how far it is from the front. Writes `this.target`; false when it is out of sight. */
  private shelfPose(actor: Actor, dt: number): boolean {
    const { flight, preload } = this;
    const d = actor.index - this.position;
    const f = Math.abs(d);
    const isLead = actor.index === this.lead;
    const front = 1 - smooth(f);
    const moving = !this.reduced && !this.locked;
    const lean = moving ? clamp(Math.sign(this.flow) * Math.sqrt(Math.abs(this.flow)) * ROW.flowLean, -ROW.flowLeanMax, ROW.flowLeanMax) : 0;
    const dip = moving ? Math.min(ROW.flowDipMax, Math.abs(this.flow) * ROW.flowDip) : 0;
    const out = this.target;

    let turn: number;
    let size: number;
    if (this.touch) {
      // Across the screen, each step a little lower and further back; the discs to the left face the other way.
      const n = Math.min(f, 2.5);
      out.p.set(d * ROW.touchGap, -n * ROW.touchDropY + ROW.leadY * front - dip, -n * ROW.touchDepth);
      turn = clamp(-d, 0, 1) * -2 * rad(ROW.rotationY);
      size = mix(ROW.touchInactiveScale, ROW.touchActiveScale, front);
    } else {
      // On an arc, in the row's own tilted frame (and knocked about in it).
      const a = d * 0.35;
      out.p
        .set(Math.sin(a) * ROW.gap * 2.4 + actor.push.x, ROW.leadY * front - dip + actor.push.y, (1 - Math.cos(a)) * ROW.depthGap * 2.4)
        .applyQuaternion(this.rowQ);
      turn = -a;
      size = mix(Math.max(ROW.inactiveScale, 1 - f * (1 - ROW.inactiveScale) * 0.6), 1, front);
    }

    // The pointer over it tips it: its face turns to follow the pointer across, and its top comes forward under it.
    const hovering = this.hovered === actor.index && !this.dragging ? 1 : 0;
    actor.hover += (hovering - actor.hover) * Math.min(1, dt * 10);
    const tipX = actor.hover * ROW.hoverTilt * this.aimAt.y;
    const tipY = actor.hover * ROW.hoverTilt * this.aimAt.x;
    this.quat.setFromEuler(this.euler.set(tipX, turn + lean * (isLead ? 1 : 1.12) + tipY, -lean * ROW.flowBank * (isLead ? 0.7 : 1), "XYZ"));
    out.q.copy(this.rowQ).multiply(this.quat);

    let visible = true;
    let depth = 0;
    if (isLead) {
      // Loading, it grows as it rises, then to its full size as the shelf fans out.
      const grown = 1 - (1 - clamp(preload.rise / ROW.preloadGrowBy, 0, 1)) ** 2;
      size *= preload.active ? mix(ROW.preloadBoost * grown, 1, clamp(flight.active, 0, 1)) : flight.active;
    } else {
      // The others come and go in turn, the nearest first, from further back.
      const stagger = clamp(flight.inbound ? ROW.flightStaggerIn : ROW.flightStagger, 0, 0.9);
      const delay = (stagger * Math.min(f, ROW.flightStaggerMax)) / ROW.flightStaggerMax;
      const t = clamp((Math.min(1, flight.others) - delay) / Math.max(0.1, 1 - stagger), 0, 1);
      const shown = flight.inbound ? 1 - (1 - t) ** 3 : t * (2 - t);
      visible = shown > (flight.inbound ? ROW.flightPopScaleIn : ROW.flightPopScale);
      size *= shown;
      depth -= (1 - Math.min(1, shown)) * ROW.flightRecede;
    }

    // New to a row dealt again, it grows into its place from further back.
    if (actor.come < 1) {
      visible &&= actor.come > ROW.flightPopScaleIn;
      size *= actor.come;
      depth -= (1 - actor.come) * ROW.flightRecede;
    }

    // A press sends it back, and it comes out again.
    depth += actor.push.z;

    out.p.multiplyScalar(this.rowScale).add(this.origin);
    out.p.z += depth;
    out.s = size * this.rowScale;

    if (preload.active && isLead) {
      const below = 1 - preload.rise;
      out.p.y -= preload.riseFrom * below;
      out.p.z -= ROW.preloadRiseDepth * below;
      // Edge-on at first, it turns to face (and unwinds about its own middle: see `update`).
      actor.spinY = (-Math.PI / 2) * (1 - preload.turn);
    }
    return visible;
  }

  private changeRole(actor: Actor, role: Role) {
    const was = actor.role;
    actor.role = role;
    if (was === "next" && this.outline.mesh.parent === actor.disc.group) this.outline.hide();
    gsap.killTweensOf(actor.blend);
    // Nothing to fly from: just made, or sent back to a shelf nobody is looking at.
    if (actor.fresh || this.reduced || (role === "shelf" && this.view === "detail")) {
      actor.blend.u = 1;
      return;
    }
    copyPose(actor.from, actor.live);
    actor.blend.u = 0;
    const travel = MOTION.transitions.flight.travel;
    gsap.to(actor.blend, { u: 1, duration: travel, ease: EASE.energy.gsap, onUpdate: () => this.wake() });
    // To a release's page and back, it turns once on the way: its data side flashes past.
    if ((was === "shelf" && role === "hero") || (was === "hero" && role === "shelf")) {
      const rest = Math.abs(actor.spinY) > Math.PI / 2 ? 0 : actor.spinY;
      actor.turn?.kill();
      actor.turn = gsap.fromTo(
        actor,
        { spinY: rest + (role === "hero" ? -TAU : TAU) },
        { spinY: rest, duration: travel * 0.92, ease: "power3.out", onUpdate: () => this.wake(), onComplete: () => void (actor.turn = null) },
      );
    }
    if (role === "shelf") copyPose(actor.shelf, actor.live);
  }

  /** One frame: moves the row, places every disc, and says whether anything is still moving. */
  private update(dt: number): boolean {
    this.anchor();
    if (this.view === "shelf" && !this.preload.active) this.advance(dt);
    else {
      this.flow = 0;
      this.previous = this.position;
    }
    const lead = clamp(Math.round(this.position), 0, Math.max(0, this.items.length - 1));
    if (lead !== this.lead) {
      this.lead = lead;
      this.events.onLead(lead);
    }
    this.sync();
    this.measure();
    if (this.overShelf && !this.pointer) {
      const over = this.view === "shelf" && !this.locked ? this.pick() : -1;
      if (over !== this.hovered) {
        this.hovered = over;
        if (over >= 0) this.wipe(over);
        if (this.shelfEl && !this.dragging) this.shelfEl.style.cursor = over >= 0 ? "pointer" : "";
      }
    }
    if (this.overNext) this.nextHovered = this.view === "detail" && !this.nextLeaving && this.pick("next") >= 0;

    const now = performance.now();
    const scrolled = window.scrollY - this.scrollY;
    this.scrollY = window.scrollY;
    // A jump (a new page, a restored scroll) is not a scroll.
    this.scrollVel = Math.abs(scrolled) < 400 ? scrolled / dt : 0;
    let restless = 0;
    if (this.pushShown !== this.push) {
      this.pushShown += (this.push - this.pushShown) * (this.reduced ? 1 : Math.min(1, dt * NEXT.pushFollow));
      if (Math.abs(this.push - this.pushShown) < 0.0015) this.pushShown = this.push;
      restless += 1;
    }

    for (const actor of this.byIndex.values()) {
      const role = this.roleOf(actor.index);
      if (role !== actor.role) this.changeRole(actor, role);
      restless += this.stir(actor, dt);

      let goal: Pose;
      let visible = true;
      if (role === "shelf") {
        visible = this.shelfPose(actor, dt);
        const f = Math.abs(actor.index - this.position);
        const follow = clamp((this.dragging ? ROW.followTight : ROW.followBase) - f * ROW.followFalloff, ROW.followMin, ROW.followTight);
        const k = actor.fresh || this.reduced || this.locked ? 1 : Math.min(1, dt * follow);
        restless += actor.shelf.p.distanceTo(this.target.p) + Math.abs(actor.shelf.s - this.target.s) + actor.shelf.q.angleTo(this.target.q);
        actor.shelf.p.lerp(this.target.p, k);
        actor.shelf.q.slerp(this.target.q, k);
        actor.shelf.s += (this.target.s - actor.shelf.s) * k;
        goal = actor.shelf;
      } else if (role === "hero") {
        copyPose(this.target, this.heroPose);
        this.target.s *= Math.max(GONE, this.flight.active);
        goal = this.target;
      } else {
        goal = this.poseNext(actor, dt);
        visible = this.nextSeen;
        // In sight, it never stops turning.
        if (this.nextSeen && this.nextInView && !this.reduced) restless += 1;
      }

      if (actor.blend.u < 1) {
        const u = actor.blend.u;
        actor.live.p.lerpVectors(actor.from.p, goal.p, u);
        // A flight arcs towards the visitor before it lands.
        actor.live.p.z += Math.sin(u * Math.PI) * 0.35;
        actor.live.q.slerpQuaternions(actor.from.q, goal.q, u);
        actor.live.s = mix(actor.from.s, goal.s, u);
        visible = true;
        restless += 1;
      } else {
        copyPose(actor.live, goal);
      }

      // What it was left turning with at a page's end runs down.
      if (role !== "next" && Math.abs(actor.whirl) > 0.05) {
        actor.spinZ += actor.whirl * dt;
        actor.whirl *= Math.exp(-NEXT.spinFriction * dt);
        restless += 1;
      } else {
        actor.whirl = 0;
      }
      // The disc of what is playing turns; stopped, it comes to rest the right way up.
      const playing = this.playingId !== null && this.items[actor.index]?.id === this.playingId;
      actor.spinVel += ((playing && !this.reduced ? PLAY_SPIN : 0) - actor.spinVel) * Math.min(1, dt * 2.4);
      if (Math.abs(actor.spinVel) > 0.002) {
        actor.spinZ -= actor.spinVel * dt;
        restless += 1;
      } else if (role !== "next" && actor.whirl === 0) {
        const upright = Math.round(actor.spinZ / TAU) * TAU;
        const off = upright - actor.spinZ;
        if (Math.abs(off) > 0.002) {
          actor.spinZ += off * Math.min(1, dt * 4);
          restless += Math.abs(off);
        } else actor.spinZ = upright;
      }
      // A disc that was turned by hand comes back face-up when let go.
      if (this.pointer?.spin !== actor.index && !actor.turn && Math.abs(actor.spinX) > 1e-4) {
        actor.spinX += (0 - actor.spinX) * Math.min(1, dt * 2.5);
        restless += Math.abs(actor.spinX);
      }

      const { group, spin, front } = actor.disc;
      group.position.copy(actor.live.p);
      group.quaternion.copy(actor.live.q);
      group.scale.setScalar(Math.max(1e-4, actor.live.s));
      const unwind = this.preload.active && role === "shelf" && actor.index === this.lead ? ROW.preloadSpin * (1 - this.preload.turn) ** 2 : 0;
      spin.rotation.set(actor.spinX + actor.push.rx, actor.spinY + actor.push.ry, actor.spinZ + unwind);
      actor.visible = visible && actor.live.s > 0.004;
      group.visible = actor.visible;
      group.renderOrder = Math.round(500 + actor.live.p.z * 10);
      const cover = this.covers.peek(this.items[actor.index]?.cover ?? "") ?? this.covers.placeholder;
      if (front.map !== cover) front.map = cover;
      if (actor.turn) restless += 1;
      actor.fresh = false;

      // Pushed on past the page's end, a line goes round as much of its rim as is in sight.
      if (role === "next") {
        const amount = actor.visible ? (this.nextLeaving ? 1 : this.pushShown) : 0;
        if (amount > 0.003 && this.outline.mesh.parent !== group) group.add(this.outline.mesh);
        const [from, to] = amount > 0.003 ? this.rimInSight(group) : [0, 0];
        this.outline.update(amount, from, to, now, !this.reduced);
      }
    }

    // What a row dealt again no longer holds steps back from where it was last drawn, growing smaller.
    for (const actor of this.leaving) {
      const { group } = actor.disc;
      group.position.copy(actor.live.p);
      group.position.z -= (1 - actor.come) * ROW.flightRecede;
      group.scale.setScalar(Math.max(1e-4, actor.live.s * actor.come));
      group.visible = actor.come > ROW.flightPopScale;
    }

    // The disc called out of a row is on its way from its sleeve to the page's head, or turns there.
    const called = this.called;
    if (called) {
      const { actor, from, to } = called;
      const { group, spin, front } = actor.disc;
      const u = called.pop.v;
      actor.spinZ = (actor.spinZ + CALL.spin * dt) % TAU;
      actor.live.p.lerpVectors(from.p, to.p, u);
      // As every flight does, it arcs towards the visitor.
      actor.live.p.z += Math.sin(u * Math.PI) * 0.35;
      actor.live.q.slerpQuaternions(from.q, to.q, u);
      actor.live.s = mix(from.s, to.s, u);
      group.position.copy(actor.live.p);
      group.quaternion.copy(actor.live.q);
      group.scale.setScalar(Math.max(1e-4, actor.live.s));
      spin.rotation.set(0, actor.spinY, actor.spinZ);
      actor.visible = true;
      group.visible = true;
      group.renderOrder = 600;
      const cover = this.covers.peek(called.cover) ?? this.covers.placeholder;
      if (front.map !== cover) front.map = cover;
    }

    // Round the disc a click would open, loops are drawn: the one in front on the shelf, the next one at a page's
    // end (until it is pushed: the line round its rim is then the push's own).
    const row = this.dragging || this.velocity !== 0 || this.spring !== 0 || gsap.isTweening(this.proxy);
    const marked =
      this.view === "shelf"
        ? !this.locked && (this.keyboardBrowse || (this.hovered >= 0 && this.hovered === this.lead))
          ? this.byIndex.get(this.lead)
          : undefined
        : this.nextHovered && this.push <= 0
          ? this.byIndex.get(this.nextIndex)
          : undefined;
    if (this.rings.update(marked?.visible ? marked.disc.group : null, now, dt, row, this.reduced)) restless += 1;

    return (
      called !== null ||
      this.dragging ||
      this.pointer !== null ||
      this.velocity !== 0 ||
      this.spring !== 0 ||
      this.flow !== 0 ||
      restless > 0.0015 ||
      gsap.isTweening(this.proxy) ||
      gsap.isTweening(this.flight) ||
      gsap.isTweening(this.nextPop) ||
      gsap.isTweening(this.nextExit)
    );
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    if (this.awake <= 0) return;
    const moving = this.update(dt);
    if (this.warm) this.renderer.render(this.scene, this.camera);
    this.awake = moving ? Math.max(this.awake, 2) : this.awake - 1;
    // The loops round a disc are redrawn a few times a second: the stage wakes for each, and sleeps between.
    if (this.rings.showing && !this.ringTimer) {
      const wait = this.rings.nextDrawIn(now);
      if (Number.isFinite(wait)) {
        this.ringTimer = window.setTimeout(() => {
          this.ringTimer = 0;
          this.wake(1);
        }, wait);
      }
    }
  };

  /** Draws the next `frames` frames (and goes on for as long as something moves). */
  wake(frames = 2) {
    this.awake = Math.max(this.awake, frames);
  }

  private onScroll = () => this.wake(2);
  private onVisible = () => void (document.hidden || this.wake(3));
  private onLost = (e: Event) => e.preventDefault();
  private onRestored = () => {
    // What was drawn into the discs' maps and their studio went with the context.
    this.parts.surface.redraw();
    this.wake(3);
  };

  /* ----------------------------------------------------------------- the pointer */

  private aim(e: { clientX: number; clientY: number }) {
    this.aimAt.set((e.clientX / this.width) * 2 - 1, -((e.clientY - this.top) / this.height) * 2 + 1);
  }

  /**
   * The disc under the pointer, of those in `role`: the nearest one whose face the pointer's ray crosses, -1 for
   * none. Where on its face is left in `this.hit`.
   */
  private pick(role: Role = "shelf"): number {
    this.scene.updateMatrixWorld();
    let best = -1;
    let nearest = Infinity;
    for (const actor of this.byIndex.values()) {
      if (!actor.visible || actor.role !== role) continue;
      this.ray.origin.setFromMatrixPosition(this.camera.matrixWorld);
      this.ray.direction.set(this.aimAt.x, this.aimAt.y, 0.5).unproject(this.camera).sub(this.ray.origin).normalize();
      this.inverse.copy(actor.disc.spin.matrixWorld).invert();
      this.ray.applyMatrix4(this.inverse);
      const { origin, direction } = this.ray;
      if (Math.abs(direction.z) < 1e-6) continue;
      const t = -origin.z / direction.z;
      if (t <= 0) continue;
      const x = origin.x + direction.x * t;
      const y = origin.y + direction.y * t;
      if (Math.hypot(x, y) > 1.03) continue;
      const distance = this.vec.set(x, y, 0).applyMatrix4(actor.disc.spin.matrixWorld).distanceTo(this.camera.position);
      if (distance < nearest) {
        nearest = distance;
        best = actor.index;
        // As the disc stands, not as it has turned about its axis.
        this.hit.set(x, y).rotateAround(this.centre, actor.spinZ);
      }
    }
    return best;
  }

  private onDown = (e: PointerEvent) => {
    if (this.view !== "shelf" || this.locked || e.button !== 0 || !e.isPrimary) return;
    if (e.target instanceof Element && e.target.closest("a, button, input, select, textarea, [data-disc-no-drag]")) return;
    this.aim(e);
    const hit = this.pick();
    const touch = e.pointerType !== "mouse";
    // With a mouse, a drag that starts on the disc in front turns it over in the hand; anywhere else, it moves the row.
    const spin = !touch && hit >= 0 && Math.abs(hit - this.position) < 0.6 ? hit : -1;
    this.pointer = { id: e.pointerId, touch, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), spin };
    // A finger marks nothing: only a pointer that can hover does.
    this.hovered = touch ? -1 : hit;
    this.keyboardBrowse = false;
    this.wheel.reset();
    window.addEventListener("pointermove", this.onMove, { passive: false });
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onCancel);
    this.wake();
  };

  private onMove = (e: PointerEvent) => {
    const p = this.pointer;
    if (!p || e.pointerId !== p.id) return;
    this.aim(e);
    if (!this.dragging) {
      const dx = e.clientX - p.x0;
      const dy = e.clientY - p.y0;
      if (Math.hypot(dx, dy) < ROW.dragStartDistance) return;
      // A finger moving up or down is scrolling the page: that is the browser's.
      if (p.touch && Math.abs(dy) > Math.abs(dx)) return this.endPointer(true);
      this.dragging = true;
      gsap.killTweensOf(this.proxy);
      this.navTarget = -1;
      this.velocity = this.spring = 0;
      const spun = this.byIndex.get(p.spin);
      spun?.turn?.kill();
      if (spun) spun.turn = null;
      if (this.shelfEl) {
        this.shelfEl.style.cursor = "grabbing";
        this.shelfEl.setAttribute("data-dragging", "");
        try {
          this.shelfEl.setPointerCapture(p.id);
        } catch {
          /* the pointer is already gone */
        }
      }
      this.events.onDrag?.(true);
    }
    if (e.cancelable) e.preventDefault();
    const now = performance.now();
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    const elapsed = Math.max(8, now - p.t);
    Object.assign(p, { x: e.clientX, y: e.clientY, t: now });
    this.wake();

    const spun = this.byIndex.get(p.spin);
    if (spun) {
      // Harder to turn the further it is from its face.
      const limit = (angle: number, by: number) => {
        const over = Math.max(0, Math.abs(angle) - ROW.maxSpinAngle * 0.8) / ROW.maxSpinAngle;
        return angle + by * (Math.sign(by) === Math.sign(angle) || angle === 0 ? 1 / (1 + over * over * 14) : 1);
      };
      const k = ROW.dragSensitivity * 0.0045;
      spun.spinY = limit(spun.spinY, dx * k);
      spun.spinX = limit(spun.spinX, dy * k);
      return;
    }
    const across = p.touch ? this.touchAcross || 1.8 : 6 * ROW.dragSensitivity;
    const step = -(dx / this.width) * across;
    this.position = clamp(this.position + step, 0, Math.max(0, this.items.length - 1));
    const speed = clamp((16.667 / elapsed) * step, -ROW.dragMaxVelocity, ROW.dragMaxVelocity);
    this.velocity += (speed - this.velocity) * ROW.dragVelocitySmoothing;
  };

  private onUp = () => this.endPointer(false);
  private onCancel = () => this.endPointer(true);

  private endPointer(cancelled: boolean) {
    const p = this.pointer;
    if (!p) return;
    this.pointer = null;
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onCancel);
    const dragged = this.dragging;
    this.dragging = false;
    if (this.shelfEl) {
      this.shelfEl.style.cursor = this.hovered >= 0 && this.canHover ? "pointer" : "";
      this.shelfEl.removeAttribute("data-dragging");
      if (this.shelfEl.hasPointerCapture(p.id)) this.shelfEl.releasePointerCapture(p.id);
    }
    this.wake();
    if (!dragged) return;
    this.events.onDrag?.(false);
    this.suppressClickUntil = performance.now() + 140;
    const spun = this.byIndex.get(p.spin);
    if (spun) {
      // Let go past edge-on, it stays turned over; short of it, it comes back to its face.
      spun.turn?.kill();
      const over = Math.abs(spun.spinY) > Math.PI / 2;
      spun.turn = gsap.to(spun, {
        spinX: 0,
        spinY: over ? Math.sign(spun.spinY) * Math.PI : 0,
        duration: this.reduced ? 0.15 : MOTION.disc.reset,
        ease: "power3.out",
        onUpdate: () => this.wake(),
        onComplete: () => void (spun.turn = null),
      });
      this.velocity = 0;
    } else if (cancelled) {
      this.velocity = 0;
      this.goTo(Math.round(this.position), "snap");
    } else if (p.touch) {
      // A flick goes on to the next disc; anything slower settles on the nearest.
      const way = Math.abs(this.velocity) >= ROW.touchFlickVelocity ? Math.sign(this.velocity) : 0;
      const target = way > 0 ? Math.floor(this.position) + 1 : way < 0 ? Math.ceil(this.position) - 1 : Math.round(this.position);
      this.velocity = 0;
      this.goTo(target, "flick");
    }
    // A mouse lets go: the row coasts, then springs to the nearest disc (see `advance`).
  }

  private onHover = (e: PointerEvent) => {
    this.keyboardBrowse = false;
    if (!this.canHover || this.pointer || e.pointerType !== "mouse") return;
    this.aim(e);
    // How fast it is going, in pixels a frame: a sweep knocks the disc it lands on.
    const now = performance.now();
    const frames = Math.max(0.25, (now - this.sweep.t) / 16.667);
    Object.assign(this.sweep, { vx: (e.clientX - this.sweep.x) / frames, vy: (e.clientY - this.sweep.y) / frames, x: e.clientX, y: e.clientY, t: now });
    this.overShelf = true;
    this.wake();
  };

  private onLeave = () => {
    this.overShelf = false;
    if (this.pointer) return;
    this.hovered = -1;
    this.wake();
  };

  private onNextHover = (e: PointerEvent) => {
    if (!this.canHover || e.pointerType !== "mouse") return;
    this.aim(e);
    this.overNext = true;
    this.wake();
  };

  private onNextLeave = () => {
    this.overNext = this.nextHovered = false;
    this.wake();
  };

  private onBlur = () => {
    this.keyboardBrowse = false;
    this.wake();
  };

  private onClick = (e: MouseEvent) => {
    if (this.view !== "shelf" || this.locked) return;
    if (performance.now() < this.suppressClickUntil) return e.preventDefault();
    if (e.target instanceof Element && e.target.closest("a, button, [data-disc-no-open]")) return;
    this.aim(e);
    const hit = this.pick();
    if (hit < 0) return;
    if (hit === this.lead && Math.abs(this.position - hit) < 0.2) {
      this.events.onOpen(hit);
    } else {
      // It gives under the press, tipping away from where it was touched.
      const pressed = this.byIndex.get(hit);
      if (pressed && !this.reduced) {
        pressed.pushVel.z -= ROW.pressDepth;
        pressed.pushVel.ry += this.hit.x * ROW.pressTilt;
        pressed.pushVel.rx -= this.hit.y * ROW.pressTilt;
      }
      this.goTo(hit, "click");
    }
  };

  /**
   * The wheel turns the shelf, a disc a gesture. A gesture is the shelf's or the page's for as long as it lasts:
   * the shelf's if it goes sideways, or if the page is at its top and there are discs left that way; otherwise
   * the page scrolls, which is how the wheel gets past the last disc to what is below.
   */
  private onWheel = (e: WheelEvent) => {
    if (this.view !== "shelf" || e.ctrlKey) return;
    const { delta, sideways } = wheelDistance(e);
    if (!delta) return;
    const now = performance.now();
    if (now - this.wheelAt > WHEEL_GESTURE_MS) {
      const heading = this.heading();
      const room = delta > 0 ? heading < this.items.length - 1 : heading > 0;
      this.wheelMine = sideways || (window.scrollY <= 1 && room);
      this.wheel.reset();
    }
    this.wheelAt = now;
    if (!this.wheelMine) return;
    // Kept from the page (and from the smooth scroll, which listens on the window).
    e.preventDefault();
    e.stopPropagation();
    this.keyboardBrowse = false;
    if (!this.locked) this.wheel.onWheel(delta);
  };

  private onKey = (e: KeyboardEvent) => {
    if (this.view !== "shelf" || this.locked || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.target !== this.shelfEl) return;
    if (e.key === "Enter") {
      e.preventDefault();
      this.events.onOpen(this.lead);
      return;
    }
    if (e.key === " ") {
      e.preventDefault();
      this.flip();
      return;
    }
    const to =
      e.key === "ArrowRight" ? this.heading() + 1 : e.key === "ArrowLeft" ? this.heading() - 1 : e.key === "Home" ? 0 : e.key === "End" ? this.items.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    this.wheel.reset();
    this.keyboardBrowse = true;
    this.goTo(to, "key");
  };

  private unlisten() {
    const el = this.shelfEl;
    if (!el) return;
    this.endPointer(true);
    el.removeEventListener("pointerdown", this.onDown);
    el.removeEventListener("pointermove", this.onHover);
    el.removeEventListener("pointerleave", this.onLeave);
    el.removeEventListener("click", this.onClick);
    el.removeEventListener("wheel", this.onWheel);
    el.removeEventListener("keydown", this.onKey);
    el.removeEventListener("blur", this.onBlur);
    el.style.cursor = "";
    this.overShelf = this.keyboardBrowse = false;
    this.hovered = -1;
    this.wheel.reset();
  }

  dispose() {
    this.disposed = true;
    this.swapId++;
    gsap.ticker.remove(this.tick);
    this.unlisten();
    this.shelfEl = null;
    this.watchNext(null);
    window.clearTimeout(this.ringTimer);
    this.wheel.dispose();
    this.rings.dispose();
    this.outline.dispose();
    this.resizer.disconnect();
    this.layout.removeEventListener("change", this.resize);
    window.removeEventListener("scroll", this.onScroll);
    document.removeEventListener("visibilitychange", this.onVisible);
    window.removeEventListener("pageshow", this.onVisible);
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    gsap.killTweensOf([this.proxy, this.flight, this.nextPop, this.nextExit]);
    this.calledWait?.kill();
    if (this.called) gsap.killTweensOf(this.called.pop);
    for (const actor of this.pool) {
      actor.turn?.kill();
      gsap.killTweensOf(actor.blend);
      gsap.killTweensOf(actor);
      actor.disc.front.dispose();
    }
    this.covers.dispose();
    this.parts.dispose();
    this.renderer.dispose();
  }
}
