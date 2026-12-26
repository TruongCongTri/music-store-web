import * as THREE from "three";
import { gsap } from "@/lib/gsap";
import { EASE, MOTION } from "@/lib/motion";
import { CoverTextures } from "./covers";
import { DECK, LID_HINGE, LID_OPEN, makeDeck, type Deck, type DeckButton } from "./deckParts";
import { DiscRoute, HOVER, type Pose, type Way } from "./deckRoute";
import { makeDisc, makeDiscParts, type Disc, type DiscParts } from "./discParts";
import { makeDiscSurface } from "./discSurface";
import { pickQuality } from "./quality";
import { CAMERA, develop, ROOM, studioLights, studioRoom } from "./studio";

/*
 * The player's own 3D stage: a see-through canvas over everything (the header, the sheet), on which the CD
 * player stands and discs are put into it and taken out. It looks through the same camera as the shelf's stage
 * (./DiscScene.ts) and is lit the same, so a disc can leave its place on the page and nobody sees that the one
 * that flies is another: it starts exactly where the page's stands.
 *
 * The player has three places. In the sheet it stands in the sheet's frame, seen from the front and above
 * (`hero`). With the sheet shut it is not drawn at all: a small flat likeness lies on the plate of what is
 * playing (app/globals.css, `.dock-player_deck`). When a disc is to be changed it comes up from there (`mini`)
 * to stand over the plate (`moment`), does it, and goes back.
 *
 * What is in the player is told to it (`setDisc`), and it gets there by itself: the lid opens, the disc that is
 * in rises off the spindle and leaves, the new one flies in from where it was asked for and drops on, the lid
 * shuts, the disc turns. A disc goes round the open lid, never through it, and the page's own disc is behind the
 * player, never over it: ./deckRoute.ts is the way it takes. Asked for something else meanwhile, it hurries, and
 * then does that too. With less motion, or with nowhere to be seen, it simply has the new disc. A change is
 * stepped by the frames that are drawn and not by the clock: the press that asks for one costs the page a long
 * frame or two, and by the clock the player would be seen already risen, the disc already half way in.
 *
 * Nothing is drawn while nothing moves, and nothing at all while the player is not on show.
 */

export type { Pose };

/** What is to be in the player: `id` tells one disc from another, `cover` is printed on it. */
export interface Loaded {
  id: string;
  cover: string;
}

export interface DeckEvents {
  /** Where the page's own disc of this is standing, if it is on the screen (the shelf's stage says). */
  discOnPage(id: string, out: Pose): boolean;
  /** The player has left the plate it lies on (it is drawn here now), or is back on it. */
  onOut(out: boolean): void;
  /** Where the track is, in ms: for the little screen. */
  position(): number;
}

/** What the little screen says. */
export interface DeckReadout {
  /** The track's number and how many there are; 0 with no disc in. */
  track: number;
  of: number;
  status: "empty" | "loading" | "playing" | "paused";
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  /** 0 to 1; the knob is turned to it. */
  volume: number;
}

/** A disc on its way in, in the player, or on its way out. */
interface Flyer {
  id: string;
  disc: Disc;
  /** In: from where it starts (0) to over the spindle (1). */
  come: number;
  /** From over the spindle (0) down onto it (1). */
  seat: number;
  /** Out: from over the spindle (0) to gone (1). */
  away: number;
  from: Pose;
  to: Pose;
  /** How it gets round the lid, and to which side of the lid's middle it passes over its far edge. */
  way: Way;
  lane: number;
  /** How fast it turns on the spindle (radians a second), and how far round it had got when it left. */
  spin: number;
  turned: number;
  gone: boolean;
}

/**
 * How the player is turned in each of its places: turned aside on its base (`turn`), tipped towards the eye
 * (`tip`: 90 is seen from straight above), and the picture of that rolled (`roll`), the way FiiO's own picture
 * of it stands.
 */
const STAND = {
  hero: { tip: 54, turn: -28, roll: 13 },
  moment: { tip: 52, turn: -24, roll: 10 },
  /** Lying flat on its plate, seen from straight above. */
  mini: { tip: 90, turn: 0, roll: 0 },
} as const;

/** How much of its frame the player fills in the sheet: across it, and from its head to its foot. */
const HERO_FILL = { across: 0.96, down: 0.9 };
/** With its lid up in the sheet, the lid keeps this far (px) inside its frame's top: the player draws back by what that takes. */
const LID_CLEAR = 6;
/** Over the plate: how wide it stands (a share of the screen's width, within these pixels) and how far above. */
const MOMENT = { share: 0.6, min: 190, max: 330, gap: 18 };
/** A disc that comes passes over the lid's far edge this far left of its middle, one that goes as far right (in its radii). */
const LANE = 0.6;
/** A disc in the player turns at this pace, and comes to rest this fast when the music stops. */
const SPIN = 2.6;
const SPIN_DOWN = 0.35;
/** The player is shown within this much of its way out of the plate, and gone within as much of its way back. */
const FADE = 0.1;
/** Under a pointer the player leans by this much; dragged by a finger it turns by this much, and swings back. */
const LEAN = { turn: 0.16, tip: 0.09, drag: 0.7, ease: 9 };
/** Shaders not compiled by now are waited for on the frame that needs them. */
const WARM_UP_MS = 8000;
/** How far a button goes in, in the player's own units (seven tenths of a millimetre). */
const PRESS = 0.012;
/** The longest a fade of the sheet's is watched for, should its end never be said. */
const WATCH_MS = 1200;
/** A disc asked for while the stage was still being made is put in before the eye only if that was this lately. */
const LATE_MS = 1500;
/** The longest a change waits for the new disc's cover: a blank disc would be seen leaving the page's own. */
const COVER_WAIT_MS = 700;
/**
 * How far one frame may move a change of disc on, in seconds: little while it sets off (its first `until`
 * seconds, when the frames are long), more after, so that a slow device does not play it out in slow motion.
 */
const STEP = { until: 0.6, early: 0.05, late: 0.25 };
const TAU = Math.PI * 2;

const rad = (deg: number) => (deg * Math.PI) / 180;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const newPose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 });

export class DeckScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 100);
  private readonly parts: DiscParts;
  private readonly covers: CoverTextures;
  private readonly deck: Deck;
  /** A disc that is never shown: for as long as it is kept, the shader a disc's face is drawn with is kept too. */
  private readonly spare: Disc;
  private readonly shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private room: THREE.WebGLRenderTarget;
  private readonly resizer: ResizeObserver;
  private readonly maxDpr: number;

  // Where the page puts it.
  private heroEl: HTMLElement | null = null;
  private miniEl: HTMLElement | null = null;
  /** The part of the sheet the frame is in: as it fades (on a narrow screen, for the queue), so does the player. */
  private veilEl: HTMLElement | null = null;
  private veilStyle: CSSStyleDeclaration | null = null;
  private veil = 1;
  private watchUntil = 0;
  private readonly hero = newPose();
  private readonly moment = newPose();
  private readonly mini = newPose();
  /** The sheet's frame has been measured: the player has a place there. */
  private heroShown = false;
  /** How much smaller it stands there while its lid is up (1: no smaller). */
  private heroDrawBack = 1;

  // Where it is: how far up from its plate (0 to 1), how far into the sheet, how far its lid is open.
  private readonly up = { v: 0 };
  private readonly sheet = { v: 0 };
  private readonly lid = { v: 0 };
  private sheetOpen = false;
  private out = false;
  private shown = -1;

  // What is in it.
  private want: Loaded | null = null;
  private have: Flyer | null = null;
  private readonly flyers = new Set<Flyer>();
  /** The change being played out, and how fast: hurried when something else has been asked for meanwhile. */
  private busy: gsap.core.Timeline | null = null;
  private pace = 1;
  /** The point of the screen it was asked from, and when. */
  private origin: { x: number; y: number } | null = null;
  private askedAt = 0;
  /** What was asked for is waiting for its cover. */
  private awaited = false;
  private playing = false;

  private readout: DeckReadout = { track: 0, of: 0, status: "empty", shuffle: false, repeat: "off", volume: 0.8 };
  private written = "";
  private readonly knobTurn = { v: 0 };
  /** Where each button stands when nothing presses it. */
  private readonly rest = new Map<THREE.Mesh, number>();

  // The pointer: where it is over the player's frame (-1 to 1), and how far a finger has dragged it round.
  private readonly lean = { x: 0, y: 0, turn: 0 };
  private readonly leaning = { x: 0, y: 0, turn: 0 };

  // The frame.
  private width = 1;
  private height = 1;
  private unit = 1;
  private awake = 0;
  private last = performance.now();
  private disposed = false;
  private warm = false;

  // Scratch.
  private readonly euler = new THREE.Euler();
  private readonly quat = new THREE.Quaternion();
  private readonly vec = new THREE.Vector3();
  private readonly seatP = new THREE.Vector3();
  private readonly seatQ = new THREE.Quaternion();
  private readonly hover = new THREE.Vector3();
  private readonly blend = newPose();
  private readonly standing = newPose();
  private readonly carried = newPose();
  /** The way a disc takes round the lid. */
  private readonly route = new DiscRoute(this.camera.position);

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: DeckEvents,
    private readonly reduced: boolean,
  ) {
    const quality = pickQuality();
    this.maxDpr = quality.maxDpr;
    // Where a screen pixel is half a CSS pixel or less, its density does the smoothing: a second, multisampled
    // buffer the size of the screen is not spent on it.
    const dense = (window.devicePixelRatio || 1) >= 2;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !dense, alpha: true, powerPreference: "high-performance" });
    develop(this.renderer);

    this.camera.position.set(0, 0, CAMERA.distance);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.scene.add(...studioLights());
    this.room = studioRoom(this.renderer);
    this.scene.environment = this.room.texture;
    this.scene.environmentIntensity = ROOM.intensity;

    this.parts = makeDiscParts(makeDiscSurface(this.renderer, quality.surfaceSize));
    // The disc that is in, and the one that is leaving or arriving.
    this.covers = new CoverTextures(this.renderer, quality.coverSize, 4);
    this.deck = makeDeck(this.renderer);
    this.scene.add(this.deck.group);
    for (const button of Object.values(this.deck.buttons)) this.rest.set(button, button.position.z);
    this.spare = makeDisc(this.parts, this.covers.placeholder);
    this.shadow = this.makeShadow();
    this.deck.group.add(this.shadow);
    this.write();

    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(canvas);
    document.addEventListener("visibilitychange", this.onVisible);
    window.addEventListener("pageshow", this.onVisible);
    window.addEventListener("scroll", this.onScroll, { passive: true });
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
    this.resize();
    this.show(0);
    gsap.ticker.add(this.tick);
    void this.warmUp();
  }

  /* ---------------------------------------------------------------- set-up */

  /** The shade under it: a soft dark patch a little below its base, which stands it on something. */
  private makeShadow() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
      g.addColorStop(0, "rgb(0 0 0 / 0.55)");
      g.addColorStop(0.55, "rgb(0 0 0 / 0.22)");
      g.addColorStop(1, "rgb(0 0 0 / 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const map = new THREE.CanvasTexture(canvas);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(DECK.width * 1.7, DECK.depth * 1.7), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -DECK.height / 2 - 0.22;
    mesh.renderOrder = -1;
    return mesh;
  }

  /**
   * Has everything's shaders compiled before the player is first shown, off the main thread where the browser
   * can, and then draws one frame nothing of which reaches the canvas, which pays for what else a first frame
   * costs. Until then a change of disc is not played out: it is simply made.
   */
  private async warmUp() {
    const probe = this.spare;
    this.scene.add(probe.group);
    if (this.renderer.extensions.has("KHR_parallel_shader_compile")) {
      try {
        await Promise.race([this.renderer.compileAsync(this.scene, this.camera), new Promise((r) => setTimeout(r, WARM_UP_MS))]);
      } catch (e) {
        console.error("[stage] the player's shaders could not be compiled ahead of its first frame:", e);
      }
    }
    if (!this.disposed) {
      this.renderer.setScissor(0, 0, 1, 1);
      this.renderer.setScissorTest(true);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setScissorTest(false);
      this.warm = true;
      this.wake(3);
    }
    this.scene.remove(probe.group);
    // What was asked for while it was not ready is simply in it, unless it was asked for only now.
    this.direct(performance.now() - this.askedAt > LATE_MS);
  }

  private resize = () => {
    if (this.disposed) return;
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDpr));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.width = w;
    this.height = h;
    // Pixels per unit on the plane the discs stand on: the same as the shelf's stage has.
    this.unit = h / (2 * CAMERA.distance * Math.tan(rad(CAMERA.fov / 2)));
    this.wake(3);
  };

  /* ---------------------------------------------------------------- told by the page */

  /**
   * The sheet's frame the player stands in, the place on the plate of what is playing it lies on, and the part of
   * the sheet (`veil`) whose fading the player fades with.
   */
  setSlots(hero: HTMLElement | null, mini: HTMLElement | null, veil: HTMLElement | null = null) {
    if (hero === this.heroEl && mini === this.miniEl && veil === this.veilEl) return;
    this.heroEl = hero;
    this.miniEl = mini;
    this.veilEl?.removeEventListener("transitionrun", this.onFade);
    this.veilEl = veil;
    this.veilStyle = veil ? window.getComputedStyle(veil) : null;
    veil?.addEventListener("transitionrun", this.onFade);
    this.wake(2);
  }

  /** The sheet is fading part of itself in or out: the player is drawn for as long, to fade with it. */
  private onFade = () => {
    this.watchUntil = performance.now() + WATCH_MS;
    this.wake(2);
  };

  /** The sheet has opened, or shut: the player flies up into it, or back down to its plate. */
  setSheet(open: boolean) {
    if (open === this.sheetOpen) return;
    this.sheetOpen = open;
    // Whatever held it turned in the sheet has let go of it.
    if (!open) this.lean.x = this.lean.y = this.lean.turn = 0;
    gsap.killTweensOf(this.sheet);
    if (this.reduced) this.sheet.v = open ? 1 : 0;
    else gsap.to(this.sheet, { v: open ? 1 : 0, duration: MOTION.deck.sheet, ease: open ? EASE.energy.gsap : EASE.ui.gsap, onUpdate: () => this.wake() });
    this.wake(3);
  }

  /**
   * What is to be in the player, or nothing. `origin`: the point of the screen it was asked from, which a disc
   * comes from when the page has none of it on show.
   */
  setDisc(want: Loaded | null, origin: { x: number; y: number } | null = null) {
    if ((want?.id ?? null) === (this.want?.id ?? null)) return;
    this.want = want;
    this.origin = origin;
    const asked = (this.askedAt = performance.now());
    // What is being done meanwhile is hurried through.
    if (this.busy) this.pace = MOTION.deck.hurry;
    this.awaited = want !== null && want.cover !== "" && !this.covers.peek(want.cover);
    if (!want || !this.awaited) return this.direct();
    void Promise.race([this.covers.load(want.cover), new Promise((r) => setTimeout(r, COVER_WAIT_MS))]).then(() => {
      // Unless something else has been asked for since.
      if (this.askedAt !== asked) return;
      this.awaited = false;
      this.direct();
    });
  }

  /** The music goes, or has stopped: the disc that is in turns, or comes to rest. */
  setPlaying(playing: boolean) {
    if (playing === this.playing) return;
    this.playing = playing;
    this.wake(2);
  }

  setReadout(readout: DeckReadout) {
    const turned = readout.volume !== this.readout.volume;
    this.readout = readout;
    if (turned) {
      gsap.killTweensOf(this.knobTurn);
      // A turn and a quarter from silent to full.
      const to = -readout.volume * Math.PI * 2.5;
      if (this.reduced) this.knobTurn.v = to;
      else gsap.to(this.knobTurn, { v: to, duration: MOTION.duration.ui, ease: MOTION.deck.ease.knob, onUpdate: () => this.wake() });
    }
    this.wake(2);
  }

  /** One of its buttons is pressed: it gives, and comes back. */
  press(name: DeckButton) {
    const button = this.deck.buttons[name];
    const rest = this.rest.get(button);
    if (this.reduced || !this.out || rest === undefined) return;
    gsap.killTweensOf(button.position);
    gsap.fromTo(button.position, { z: rest - PRESS }, { z: rest, duration: MOTION.deck.press * 2, ease: MOTION.deck.ease.press, delay: MOTION.deck.press, onUpdate: () => this.wake() });
    this.wake(2);
  }

  /** The pointer over the player's frame: across and down it, each from -1 to 1 (0, 0: gone). */
  setLean(x: number, y: number) {
    this.lean.x = clamp(x, -1, 1);
    this.lean.y = clamp(y, -1, 1);
    this.wake(2);
  }

  /** A finger drags the player round: `turn` in widths of its frame (0: let go). */
  setTurn(turn: number) {
    this.lean.turn = clamp(turn, -1, 1);
    this.wake(2);
  }

  /* ---------------------------------------------------------------- changing the disc */

  /** Sees to it that what is in the player is what was asked for. `quietly`: without playing the change out. */
  private direct(quietly = false) {
    if (this.disposed || !this.warm || this.busy || this.awaited) return;
    const have = this.have;
    const want = this.want;
    if ((have?.id ?? null) === (want?.id ?? null)) return;
    // Nowhere to be seen doing it: in the sheet, while the sheet shows something else where the player stands;
    // out of it, while the plate it lies on is put away (the header's Index is open over it).
    const hidden = this.sheetOpen ? this.veil < 0.5 : !this.plateShown();
    if (quietly || this.reduced || hidden || document.hidden) this.swap(have, want);
    else this.perform(have, want);
  }

  private plateShown() {
    const plate = this.miniEl;
    if (!plate) return false;
    return typeof plate.checkVisibility === "function" ? plate.checkVisibility({ visibilityProperty: true }) : true;
  }

  /** The change, made at once. */
  private swap(have: Flyer | null, want: Loaded | null) {
    if (have) this.retire(have);
    this.have = want ? this.flyer(want, true) : null;
    this.lid.v = 0;
    this.wake(3);
  }

  /** The change, played out. */
  private perform(old: Flyer | null, want: Loaded | null) {
    const m = MOTION.deck;
    const inSheet = this.sheetOpen;
    this.standFor(inSheet);
    // Held, and moved on by `tick`.
    const tl = gsap.timeline({
      paused: true,
      onComplete: () => {
        tl.kill();
        this.busy = null;
        this.direct();
      },
    });
    this.busy = tl;
    this.pace = 1;
    let t = 0;
    if (!inSheet) {
      tl.to(this.up, { v: 1, duration: m.rise, ease: EASE.energy.gsap }, 0);
      t = m.rise * 0.35;
    }
    tl.to(this.lid, { v: 1, duration: m.lidOpen, ease: m.ease.lidOpen }, t);
    // Most of the way up, the lid is out of a disc's way.
    t += m.lidOpen * 0.4;

    if (old) {
      this.have = null;
      this.leaveTo(old);
      tl.to(old, { seat: 0, duration: m.lift, ease: m.ease.lift }, t);
      // Off the screen it gathers speed; back to its place on the page it settles there.
      tl.to(old, { away: 1, duration: m.out, ease: old.way === "side" ? m.ease.out : m.ease.back }, t + m.lift * 0.6);
      tl.add(() => this.retire(old), t + m.lift * 0.6 + m.out);
      // The one that comes sets off (slowly: `ease.in`) once the one that goes is on its way; with none to come,
      // the lid starts down once it is clear of the lid.
      t += m.lift * 0.6 + m.out * (want ? m.pass : m.clear);
    }
    if (want) {
      const next = this.flyer(want, false);
      this.have = next;
      // Into an empty player it sets off almost at once: the lid is open by the time it is over it.
      const start = old ? t : Math.max(0, t - m.in * 0.3);
      tl.to(next, { come: 1, duration: m.in, ease: m.ease.in }, start);
      // It is held over the spindle for a moment and set down on it, and the lid starts down as it is.
      tl.to(next, { seat: 1, duration: m.seat, ease: m.ease.seat }, start + m.in - m.seat * 0.3);
      t = start + m.in;
    } else t += 0.05;
    tl.to(this.lid, { v: 0, duration: m.lidClose, ease: m.ease.lidClose }, t);
    t += m.lidClose;
    if (!inSheet) tl.to(this.up, { v: 0, duration: m.sink, ease: EASE.ui.gsap }, t + (want ? m.rest : 0.1));
    this.wake(3);
  }

  /** A disc of what was asked for: in the player already (`seated`), or where it is to fly in from. */
  private flyer(want: Loaded, seated: boolean): Flyer {
    const disc = makeDisc(this.parts, this.covers.peek(want.cover) ?? this.covers.placeholder);
    this.scene.add(disc.group);
    const f: Flyer = { id: want.id, disc, come: seated ? 1 : 0, seat: seated ? 1 : 0, away: 0, from: newPose(), to: newPose(), way: "side", lane: -LANE, spin: 0, turned: 0, gone: false };
    if (seated) {
      // In already.
    } else if (!this.sheetOpen && this.events.discOnPage(want.id, f.from)) {
      // Taken up from its place on the page, where that is in sight (under the sheet nothing of the page is).
      f.way = this.route.way(f.from);
    } else {
      // Out of the place that asked for it, from nothing; or in from off the screen's left. In the sheet there is
      // no room over the lid for the first, unless that place is in front of the player.
      if (this.origin) {
        this.toWorld(this.origin.x, this.origin.y, f.from.p);
        f.from.q.setFromEuler(this.euler.set(-0.5, 0.3, 0, "XYZ"));
        f.from.s = 0.02;
        f.way = this.route.way(f.from);
      }
      if (!this.origin || (this.sheetOpen && f.way === "over")) {
        this.route.offstage(-1, this.width / 2 / this.unit, f.from);
        f.way = "side";
      }
    }
    this.flyers.add(f);
    void this.covers.load(want.cover).then((map) => {
      if (!map || f.gone || this.disposed) return;
      disc.front.map = map;
      disc.front.needsUpdate = true;
      this.wake(2);
    });
    return f;
  }

  /** Where a disc that leaves goes: back to its place on the page, if that is in sight; else off the screen's right. */
  private leaveTo(f: Flyer) {
    if (!this.sheetOpen && this.events.discOnPage(f.id, f.to)) f.way = this.route.way(f.to);
    else {
      this.route.offstage(1, this.width / 2 / this.unit, f.to);
      f.way = "side";
    }
    f.lane = LANE;
    // However far round it has turned, it is the right way up again by the time it is there.
    f.turned = ((((f.disc.spin.rotation.z + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  }

  /** Tells the route where the player will stand while a disc is changed: in the sheet's frame, or over its plate. */
  private standFor(inSheet: boolean) {
    this.measure();
    const there = inSheet && this.heroShown;
    const to = there ? this.hero : this.moment;
    this.standing.p.copy(to.p);
    this.standing.q.copy(to.q);
    this.standing.s = there ? this.hero.s * this.heroDrawBack : this.moment.s;
    this.route.stand(this.standing, this.deck.seat.position, this.deck.seat.quaternion);
  }

  private retire(f: Flyer) {
    f.gone = true;
    this.flyers.delete(f);
    gsap.killTweensOf(f);
    this.scene.remove(f.disc.group);
    f.disc.front.dispose();
    this.wake(2);
  }

  /* ---------------------------------------------------------------- where everything goes */

  /** A point of the screen (CSS pixels) on the plane the discs stand on. */
  private toWorld(x: number, y: number, out: THREE.Vector3) {
    return out.set((x - this.width / 2) / this.unit, (this.height / 2 - y) / this.unit, 0);
  }

  /** The player's turn in one of its places. */
  private turned(stand: { tip: number; turn: number; roll: number }, out: THREE.Quaternion) {
    return out.setFromEuler(this.euler.set(rad(stand.tip), rad(stand.turn), rad(stand.roll), "ZXY"));
  }

  /** How wide and tall the player's box is on the screen, turned so and of size 1 (in units). */
  private extent(q: THREE.Quaternion): [number, number] {
    let w = 0;
    let h = 0;
    for (let i = 0; i < 8; i++) {
      this.vec.set(((i & 1 ? 1 : -1) * DECK.width) / 2, ((i & 2 ? 1 : -1) * DECK.height) / 2, ((i & 4 ? 1 : -1) * DECK.depth) / 2).applyQuaternion(q);
      w = Math.max(w, Math.abs(this.vec.x));
      h = Math.max(h, Math.abs(this.vec.y));
    }
    return [w * 2, h * 2];
  }

  /** Reads where the page has put the player's frame and its plate. */
  private measure() {
    // On its plate: flat, its front towards the screen's foot, as wide as its place there.
    const plate = this.miniEl?.getBoundingClientRect();
    const onPlate = plate && plate.width > 0 ? plate : null;
    const px = onPlate ? onPlate.left + onPlate.width / 2 : this.width / 2;
    const py = onPlate ? onPlate.top + onPlate.height / 2 : window.innerHeight - 40;
    this.toWorld(px, py, this.mini.p);
    this.turned(STAND.mini, this.mini.q);
    this.mini.s = (onPlate ? onPlate.width : 40) / (DECK.width * this.unit);

    // Over its plate, in the screen's middle.
    this.turned(STAND.moment, this.moment.q);
    const [mw, mh] = this.extent(this.moment.q);
    this.moment.s = clamp(this.width * MOMENT.share, MOMENT.min, MOMENT.max) / (mw * this.unit);
    const foot = (onPlate ? onPlate.top - onPlate.height * 0.3 : window.innerHeight - 80) - MOMENT.gap;
    this.toWorld(this.width / 2, foot - (mh * this.moment.s * this.unit) / 2, this.moment.p);

    // In the sheet's frame, as large as the frame lets it be.
    const frame = this.heroEl?.getBoundingClientRect();
    this.turned(STAND.hero, this.hero.q);
    if (frame && frame.width > 8 && frame.height > 8) {
      const [hw, hh] = this.extent(this.hero.q);
      this.hero.s = Math.min((frame.width * HERO_FILL.across) / hw, (frame.height * HERO_FILL.down) / hh) / this.unit;
      const middle = frame.top + frame.height / 2;
      this.toWorld(frame.left + frame.width / 2, middle, this.hero.p);
      // Up, the lid's far edge stands over the player's middle, and nearer the eye, which draws it higher still:
      // more than there is room for, on a wide screen. By how much smaller the player must stand for it to fit.
      const top = Math.max(0, frame.top) + LID_CLEAR;
      const room = middle - top;
      let need = 0;
      for (const side of [-1, 1]) {
        this.vec.set((side * DECK.width) / 2, LID_HINGE.y + LID_HINGE.reach * Math.sin(LID_OPEN), LID_HINGE.z + LID_HINGE.reach * Math.cos(LID_OPEN)).applyQuaternion(this.hero.q);
        const over = this.vec.y * this.hero.s * this.unit;
        const nearer = (this.vec.z * this.hero.s) / CAMERA.distance;
        need = Math.max(need, over + (this.height / 2 - top) * nearer);
      }
      this.heroDrawBack = need > 0 ? clamp(room / need, 0.4, 1) : 1;
      this.heroShown = true;
    }
    this.veil = this.veilStyle ? clamp(Number(this.veilStyle.opacity) || 0, 0, 1) : 1;
  }

  /** How far the player is out of its plate: 0 lying on it, 1 standing clear of it. */
  private get presence() {
    return Math.max(this.up.v, this.sheet.v);
  }

  /** Shows the canvas, or takes it away, and says when the player leaves its plate and comes back. */
  private show(alpha: number) {
    const a = Math.round(clamp(alpha, 0, 1) * 100) / 100;
    if (a === this.shown) return;
    this.shown = a;
    this.canvas.style.opacity = String(a);
    this.canvas.style.visibility = a > 0 ? "visible" : "hidden";
    const out = a > 0;
    if (out !== this.out) {
      this.out = out;
      this.events.onOut(out);
    }
  }

  /** Stands the player, its lid and its discs where they are this frame. Returns true while something still moves. */
  private update(dt: number): boolean {
    this.measure();
    const { group } = this.deck;

    // Its place: from its plate up to over it, and from wherever that is into the sheet's frame.
    const b = this.blend;
    b.p.lerpVectors(this.mini.p, this.moment.p, this.up.v);
    b.q.slerpQuaternions(this.mini.q, this.moment.q, this.up.v);
    b.s = mix(this.mini.s, this.moment.s, this.up.v);
    if (this.sheet.v > 0 && this.heroShown) {
      b.p.lerp(this.hero.p, this.sheet.v);
      b.q.slerp(this.hero.q, this.sheet.v);
      // With its lid up it draws back as far as keeps the lid on the screen.
      b.s = mix(b.s, this.hero.s * mix(1, this.heroDrawBack, this.lid.v), this.sheet.v);
    }

    // Under a pointer it leans towards it; dragged, it turns, and swings back when let go.
    const k = 1 - Math.exp(-dt * LEAN.ease);
    let swinging = false;
    for (const axis of ["x", "y", "turn"] as const) {
      const gap = this.lean[axis] - this.leaning[axis];
      if (Math.abs(gap) < 0.0005) this.leaning[axis] = this.lean[axis];
      else {
        this.leaning[axis] += gap * (this.reduced ? 1 : k);
        swinging = true;
      }
    }
    const held = this.sheet.v;
    if (held > 0) {
      this.quat.setFromEuler(this.euler.set(this.leaning.y * LEAN.tip * held, (this.leaning.x * LEAN.turn + this.leaning.turn * LEAN.drag) * held, 0, "XYZ"));
      b.q.multiply(this.quat);
    }

    group.position.copy(b.p);
    group.quaternion.copy(b.q);
    group.scale.setScalar(b.s);
    this.deck.lid.rotation.x = -LID_OPEN * this.lid.v;
    this.deck.knob.rotation.z = this.knobTurn.v;
    const presence = this.presence;
    this.shadow.material.opacity = clamp(presence * 2, 0, 1) * 0.55;
    // In the sheet it is as faint as the part of the sheet it stands in.
    this.show(Math.min(presence / FADE, mix(1, this.veil, this.sheet.v)));

    // The discs. One that is in follows the spindle; one in the air is between where it came from, or goes to, and over it.
    group.updateMatrixWorld(true);
    this.deck.seat.matrixWorld.decompose(this.seatP, this.seatQ, this.vec);
    this.hover.set(0, 0, 1).applyQuaternion(this.seatQ).multiplyScalar(HOVER * b.s).add(this.seatP);
    this.route.stand(b, this.deck.seat.position, this.deck.seat.quaternion);
    const c = this.carried;
    let turning = false;
    for (const f of this.flyers) {
      const g = f.disc.group;
      if (f.away > 0) {
        this.route.at(f.to, f.way, f.lane, 1 - f.away, c);
        g.position.copy(c.p);
        g.quaternion.copy(c.q);
        g.scale.setScalar(c.s);
        f.spin = 0;
        f.disc.spin.rotation.z = f.turned * (1 - smooth(f.away));
        continue;
      } else if (f.come < 1) {
        this.route.at(f.from, f.way, f.lane, f.come, c);
        g.position.copy(c.p).lerp(this.seatP, f.seat);
        g.quaternion.copy(c.q);
        g.scale.setScalar(c.s);
      } else {
        g.position.copy(this.hover).lerp(this.seatP, f.seat);
        g.quaternion.copy(this.seatQ);
        g.scale.setScalar(b.s);
      }
      // On the spindle it turns with the music, the way a disc does: clockwise, seen from above.
      const seated = f.seat >= 1 && f.away === 0;
      const pace = seated && this.playing && !this.reduced ? SPIN : 0;
      f.spin += (pace - f.spin) * (1 - Math.exp(-dt / (pace ? MOTION.deck.spinUp / 3 : SPIN_DOWN / 3)));
      if (Math.abs(f.spin) < 0.002 && !pace) f.spin = 0;
      f.disc.spin.rotation.z -= f.spin * dt;
      if (f.spin !== 0) turning = true;
    }

    // The little screen moves on with the track.
    this.write();
    return this.busy !== null || swinging || (turning && this.out) || performance.now() < this.watchUntil || gsap.isTweening(this.sheet) || gsap.isTweening(this.knobTurn);
  }

  /* ---------------------------------------------------------------- the little screen */

  /** Draws the screen, when what it says has changed: the track, where it is, and what the player is doing. */
  private write() {
    const { track, of, status, shuffle, repeat, volume } = this.readout;
    const open = this.lid.v > 0.5;
    const seconds = Math.floor(Math.max(0, this.events.position()) / 1000);
    const time = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    const word = open ? "OPEN" : status === "empty" ? "NO DISC" : status === "loading" ? "READING" : status === "playing" ? "PLAY" : "PAUSE";
    const middle = open || status === "empty" ? word : `CD ${String(track).padStart(2, "0")}  ${time}`;
    const said = `${middle}|${word}|${of}|${shuffle}|${repeat}|${Math.round(volume * 100)}`;
    if (said === this.written) return;
    this.written = said;

    const { canvas, texture } = this.deck.screen;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const amber = "#ffb13b";
    ctx.fillStyle = "#050302";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = amber;
    ctx.strokeStyle = amber;
    ctx.textBaseline = "middle";
    ctx.font = "600 22px Arial, Helvetica, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`VOL ${Math.round(volume * 60)}`, 14, 26);
    ctx.textAlign = "right";
    ctx.fillText([shuffle ? "SHUF" : "", repeat === "one" ? "RPT 1" : repeat === "all" ? "RPT" : ""].filter(Boolean).join("  "), canvas.width - 14, 26);
    ctx.textAlign = "center";
    ctx.font = "700 50px Arial, Helvetica, sans-serif";
    ctx.fillText(middle, canvas.width / 2, 84);
    ctx.font = "600 22px Arial, Helvetica, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(open || status === "empty" ? "" : word, 14, 136);
    ctx.textAlign = "right";
    ctx.fillText(of ? `${String(track).padStart(2, "0")}/${String(of).padStart(2, "0")}` : "", canvas.width - 14, 136);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, 112);
    ctx.lineTo(canvas.width - 14, 112);
    ctx.stroke();
    texture.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- the frame */

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const elapsed = Math.max(0.001, (now - this.last) / 1000);
    const dt = Math.min(0.05, elapsed);
    this.last = now;
    if (this.awake <= 0) return;
    // A change of disc moves on by what a frame is allowed to take, however long this one took.
    if (this.busy) {
      const at = this.busy.time();
      this.busy.time(at + Math.min(elapsed, at < STEP.until ? STEP.early : STEP.late) * this.pace);
    }
    const moving = this.update(dt);
    if (this.warm && this.out) this.renderer.render(this.scene, this.camera);
    this.awake = moving ? Math.max(this.awake, 2) : this.awake - 1;
  };

  /** Draws the next `frames` frames (and goes on for as long as something moves). */
  wake(frames = 2) {
    this.awake = Math.max(this.awake, frames);
  }

  private onScroll = () => void (this.out && this.wake(2));
  private onVisible = () => void (document.hidden || this.wake(3));
  private onLost = (e: Event) => e.preventDefault();
  private onRestored = () => {
    this.room.dispose();
    this.room = studioRoom(this.renderer);
    this.scene.environment = this.room.texture;
    // What was drawn into the discs' maps and their studio went with the context.
    this.parts.surface.redraw();
    this.written = "";
    this.wake(3);
  };

  dispose() {
    this.disposed = true;
    gsap.ticker.remove(this.tick);
    this.busy?.kill();
    this.busy = null;
    gsap.killTweensOf([this.up, this.sheet, this.lid, this.knobTurn]);
    for (const button of Object.values(this.deck.buttons)) gsap.killTweensOf(button.position);
    for (const f of [...this.flyers]) this.retire(f);
    this.resizer.disconnect();
    document.removeEventListener("visibilitychange", this.onVisible);
    window.removeEventListener("pageshow", this.onVisible);
    window.removeEventListener("scroll", this.onScroll);
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    this.veilEl?.removeEventListener("transitionrun", this.onFade);
    if (this.out) this.events.onOut(false);
    this.canvas.style.visibility = "hidden";
    this.shadow.geometry.dispose();
    this.shadow.material.map?.dispose();
    this.shadow.material.dispose();
    this.deck.dispose();
    this.spare.front.dispose();
    this.covers.dispose();
    this.parts.dispose();
    this.room.dispose();
    this.renderer.dispose();
  }
}
