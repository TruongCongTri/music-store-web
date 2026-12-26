import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DISC } from "./discParts";

/*
 * The player the music is put into: a likeness of FiiO's DM15 portable CD player, the white one, modelled from
 * FiiO's own figures and pictures (144 by 137 by 25.5 mm; the README says where they were read). A flat white
 * box of aluminium under a lid of glass in a white frame, hinged along the back; under the glass a silver tray
 * with the disc's well in it, a finger's scoop at the well's front left, the spindle with its three steel balls
 * and the plate over the laser's sled; on the front a strip of black glass with the two headphone sockets, three
 * slide switches, the little screen, six buttons and, proud of it, the knurled volume knob.
 *
 * Everything is in units of a disc's radius (60 mm), so a disc from ./discParts.ts fits its well as it is. The
 * model's middle is the box's middle: x across the front, y up, z towards whoever holds it.
 */

const MM = 1 / 60;

/** The player's measures, in millimetres. Heights are from its base. */
const D = {
  width: 144,
  depth: 137,
  /** The box without its lid, the lid, and the two together (FiiO's 25.5). */
  body: 23.1,
  lid: 2.4,
  corner: 3,
  wall: 1.5,
  /** The lid's frame: its border at the sides and the front, and the fixed strip along the back that carries the hinges. */
  border: 4.5,
  back: 9,
  /** The tray's top, the well's floor, and the turntable the disc lies on. */
  tray: 21.5,
  floor: 16.9,
  platter: 18.3,
  /** The well: a little wider than a disc, set forward of the middle by the back strip's extra. */
  well: 61.2,
  wellZ: 2.25,
  /** The finger's scoop: a small round bay on the well's edge, at its front left. */
  scoop: 11,
  scoopAt: (225 * Math.PI) / 180,
  /** The plate over the laser's sled runs out from the spindle towards the back right. */
  sledAt: (42 * Math.PI) / 180,
  /** The front's strip of black glass: where it starts from the left edge, how long and how tall. */
  panelLeft: 5.2,
  panelWidth: 134.3,
  panelHeight: 18.3,
} as const;

const HALF_W = D.width / 2;
const HALF_D = D.depth / 2;
const TOTAL = D.body + D.lid;
/** A height above the base, in the model's own units about its middle. */
const up = (mm: number) => (mm - TOTAL / 2) * MM;
/** A place across the front, given from the left edge as FiiO's pictures are measured. */
const across = (mm: number) => (mm - HALF_W) * MM;

/** The model's size, for whoever has to fit it on the screen. */
export const DECK = { width: D.width * MM, depth: D.depth * MM, height: TOTAL * MM } as const;

/** How far the lid opens: a little past upright, where it stays up by itself and a disc comes down clear of it. */
export const LID_OPEN = (97 * Math.PI) / 180;

/** The line the lid turns about (its height and how far back it is), and how far the lid reaches from it. */
export const LID_HINGE = { y: up(D.body + D.lid / 2), z: (D.back - HALF_D) * MM, reach: (D.depth - D.back) * MM } as const;

/** The buttons of the front, as FiiO numbers them: play and pause, stop and EQ above; back, on and power below. */
export type DeckButton = "play" | "stop" | "eq" | "previous" | "next" | "power";

export interface Deck {
  /** Placed, turned and scaled by the stage. */
  group: THREE.Group;
  /** The lid, turning about its hinges: `rotation.x` from 0 (shut) to `-LID_OPEN`. */
  lid: THREE.Group;
  /** Where a disc lies when it is in: its middle, face up. A disc put here as a child needs no turning. */
  seat: THREE.Group;
  /** The volume knob, turning about its own axis (`rotation.z`). */
  knob: THREE.Group;
  buttons: Record<DeckButton, THREE.Mesh>;
  /** The little screen: drawn into `canvas`, shown by `texture` (set `needsUpdate` after drawing). */
  screen: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture };
  dispose(): void;
}

/* ------------------------------------------------------------------ outlines, seen from above */

/*
 * Outlines are drawn in plan: x across, y towards the back (a slab made of one is stood up, so that what was
 * drawn up the page is away from the front).
 */

/** Points round an arc, anticlockwise from `from` to `to`. */
function arc(cx: number, cy: number, r: number, from: number, to: number, steps: number): THREE.Vector2[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  });
}

/**
 * An outline's points, without the ones that fall on the one before: an edge of no length has no direction, and
 * a slab's broken edges are worked out from each edge's.
 */
function outline(points: THREE.Vector2[]): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  for (const p of points) {
    if (!out.length || out[out.length - 1].distanceToSquared(p) > 1e-8) out.push(p);
  }
  if (out.length > 1 && out[0].distanceToSquared(out[out.length - 1]) <= 1e-8) out.pop();
  return out;
}

const QUARTER = Math.PI / 2;

function roundedRect(w: number, d: number, r: number, cx = 0, cy = 0, steps = 8): THREE.Vector2[] {
  const x = w / 2 - r;
  const y = d / 2 - r;
  return outline([
    ...arc(cx + x, cy - y, r, -QUARTER, 0, steps),
    ...arc(cx + x, cy + y, r, 0, QUARTER, steps),
    ...arc(cx - x, cy + y, r, QUARTER, QUARTER * 2, steps),
    ...arc(cx - x, cy - y, r, QUARTER * 2, QUARTER * 3, steps),
  ]);
}

/** A slot with round ends: `length` along x, `width` across. */
function stadium(length: number, width: number, cx = 0, cy = 0, steps = 14): THREE.Vector2[] {
  const r = width / 2;
  const half = length / 2 - r;
  return outline([...arc(cx + half, cy, r, -QUARTER, QUARTER, steps), ...arc(cx - half, cy, r, QUARTER, QUARTER * 3, steps)]);
}

/** The well with its scoop: two circles run together, each `grow` larger than it is. */
function wellOutline(grow = 0): THREE.Vector2[] {
  const cy = -D.wellZ;
  const R = D.well + grow;
  const r = D.scoop + grow;
  // The scoop's middle is on the well's own edge.
  const d = D.well;
  const a = Math.acos((d * d + R * R - r * r) / (2 * d * R));
  const b = Math.acos((d * d + r * r - R * R) / (2 * d * r));
  return outline([
    ...arc(0, cy, R, D.scoopAt + a, D.scoopAt - a + Math.PI * 2, 120),
    ...arc(Math.cos(D.scoopAt) * d, cy + Math.sin(D.scoopAt) * d, r, D.scoopAt + b - Math.PI, D.scoopAt + Math.PI - b, 28),
  ]);
}

/** An outline with holes in it. */
function cut(points: THREE.Vector2[], ...holes: THREE.Vector2[][]): THREE.Shape {
  const shape = new THREE.Shape(points);
  for (const hole of holes) shape.holes.push(new THREE.Path(hole));
  return shape;
}

/** Round walls are shaded round; an edge that turns by more than this stays an edge (a broken edge's two steps do). */
const CREASE = (15 * Math.PI) / 180;

/** A plate cut to an outline and given a thickness towards the viewer, its edges broken by `bevel`: as it should measure. */
function plateOf(shape: THREE.Shape, depth: number, bevel: number): THREE.BufferGeometry {
  const made = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: 1,
  }).translate(0, 0, bevel);
  const g = toCreasedNormals(made, CREASE);
  if (g !== made) made.dispose();
  return g;
}

/** A slab cut to an outline drawn in plan, between two heights (mm from the base). */
function slab(shape: THREE.Shape, from: number, to: number, bevel = 0): THREE.BufferGeometry {
  // Stood up, so the drawing's "up the page" is the model's "away from the front".
  return plateOf(shape, to - from, bevel).rotateX(-Math.PI / 2).translate(0, from, 0);
}

/** Millimetres from the base, about the model's side-to-side middle, into the model's own units and place. */
function placed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.translate(0, -TOTAL / 2, 0);
  g.scale(MM, MM, MM);
  return g;
}

/** Several parts of one material as one mesh's geometry. */
function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const plain = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const one = mergeGeometries(plain, false);
  for (const g of new Set([...parts, ...plain])) g.dispose();
  if (!one) throw new Error("the player's parts could not be put together");
  return one;
}

/** A round part standing on the base's plane: a cylinder between two heights. */
function post(radius: number, from: number, to: number, x = 0, z = 0, segments = 40): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radius, radius, to - from, segments).translate(x, (from + to) / 2, z);
}

/** A round part lying on the front: a cylinder out of it, from `from` to `to` in front of the face (mm). */
function stud(radius: number, from: number, to: number, x: number, y: number, segments = 32): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radius, radius, to - from, segments)
    .rotateX(Math.PI / 2)
    .translate(x, y, HALF_D + (from + to) / 2);
}

/* ------------------------------------------------------------------ what is printed and shown */

const INK = "#f1f1ef";

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("the player's printing needs a 2D canvas");
  return [canvas, ctx];
}

function textureOf(canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

/** The front's white printing: what each switch and button is for. Ten pixels to the millimetre. */
function legends(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const S = 10;
  const [canvas, ctx] = canvasOf(Math.round(D.panelWidth * S), Math.round(D.panelHeight * S));
  const mid = canvas.height / 2;
  // Places are given from the player's left edge, as the front is measured.
  const x = (mm: number) => (mm - D.panelLeft) * S;
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const word = (text: string, at: number, y: number, size = 11) => {
    ctx.font = `600 ${size}px Arial, Helvetica, sans-serif`;
    ctx.fillText(text, x(at), mid + y);
  };
  // The sockets.
  word("BAL", 14.1, 54);
  word("PO", 26.8, 46);
  // The three switches: bass, what plays, where it plays to.
  word("2", 32.6, -26, 10);
  word("1", 32.6, 0, 10);
  word("OFF", 35.1, 52, 9);
  word("CD IN", 41.9, -52, 9);
  word("USB IN", 41.9, 52, 9);
  word("PRE OUT", 49.6, -52, 9);
  word("BT", 52.4, 0, 9);
  word("SPDIF", 49.6, 52, 9);
  // The buttons, above the upper row and under the lower.
  ctx.lineWidth = 1.6;
  const top = -72;
  const foot = 72;
  // Play and pause.
  let c = x(98.8);
  ctx.beginPath();
  ctx.moveTo(c - 9, mid + top - 5);
  ctx.lineTo(c - 1, mid + top);
  ctx.lineTo(c - 9, mid + top + 5);
  ctx.closePath();
  ctx.moveTo(c + 3, mid + top - 5);
  ctx.lineTo(c + 3, mid + top + 5);
  ctx.moveTo(c + 8, mid + top - 5);
  ctx.lineTo(c + 8, mid + top + 5);
  ctx.stroke();
  // Stop.
  c = x(106.5);
  ctx.strokeRect(c - 5, mid + top - 5, 10, 10);
  word("EQ", 114.5, top, 11);
  // Back.
  c = x(98.8);
  ctx.beginPath();
  ctx.moveTo(c - 9, mid + foot - 5);
  ctx.lineTo(c - 9, mid + foot + 5);
  for (const dx of [0, 8]) {
    ctx.moveTo(c + dx + 1, mid + foot - 5);
    ctx.lineTo(c + dx - 6, mid + foot);
    ctx.lineTo(c + dx + 1, mid + foot + 5);
    ctx.closePath();
  }
  ctx.stroke();
  // On.
  c = x(106.5);
  ctx.beginPath();
  for (const dx of [-8, 0]) {
    ctx.moveTo(c + dx - 1, mid + foot - 5);
    ctx.lineTo(c + dx + 6, mid + foot);
    ctx.lineTo(c + dx - 1, mid + foot + 5);
    ctx.closePath();
  }
  ctx.moveTo(c + 9, mid + foot - 5);
  ctx.lineTo(c + 9, mid + foot + 5);
  ctx.stroke();
  // Power.
  c = x(114.5);
  ctx.beginPath();
  ctx.arc(c, mid + foot + 1, 5, -Math.PI * 0.32, Math.PI * 1.32);
  ctx.moveTo(c, mid + foot - 6);
  ctx.lineTo(c, mid + foot);
  ctx.stroke();
  return textureOf(canvas, renderer);
}

/** What is engraved on the plate over the laser: the maker's name and the caution every such plate carries. */
function plateMark(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const [canvas, ctx] = canvasOf(256, 128);
  ctx.fillStyle = "rgb(40 42 46 / 0.78)";
  ctx.strokeStyle = ctx.fillStyle;
  ctx.textBaseline = "middle";
  ctx.font = "700 44px Arial, Helvetica, sans-serif";
  ctx.fillText("FiiO", 12, 40);
  ctx.font = "600 13px Arial, Helvetica, sans-serif";
  ctx.fillText("CLASS 1 LASER PRODUCT", 12, 84);
  ctx.fillText("CAUTION  DO NOT STARE INTO BEAM", 12, 104);
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(204, 14);
  ctx.lineTo(236, 66);
  ctx.lineTo(172, 66);
  ctx.closePath();
  ctx.stroke();
  ctx.fillRect(202, 30, 4, 20);
  ctx.fillRect(202, 54, 4, 5);
  return textureOf(canvas, renderer);
}

/* ------------------------------------------------------------------ the player */

export function makeDeck(renderer: THREE.WebGLRenderer): Deck {
  const group = new THREE.Group();
  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T): T => {
    owned.push(thing);
    return thing;
  };
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = group) => {
    const m = new THREE.Mesh(keep(geometry), material);
    parent.add(m);
    return m;
  };

  // Painted aluminium: white, with the least sheen. Darker than it looks: the stage's lights are set for discs,
  // and a white as white as the paint would be one flat patch under them, its sides no different from its top.
  const white = keep(new THREE.MeshStandardMaterial({ color: 0xcfcecb, roughness: 0.5, metalness: 0, envMapIntensity: 0.5 }));
  // Anodised aluminium, bare and matt.
  const silver = keep(new THREE.MeshStandardMaterial({ color: 0x74767a, roughness: 0.56, metalness: 0.5, envMapIntensity: 0.62 }));
  const steel = keep(new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.12, metalness: 1 }));
  const black = keep(new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.08, metalness: 0 }));
  const rubber = keep(new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.55, metalness: 0 }));
  const gold = keep(new THREE.MeshStandardMaterial({ color: 0xc9a24f, roughness: 0.24, metalness: 1 }));
  const optic = keep(new THREE.MeshStandardMaterial({ color: 0x25349a, roughness: 0.04, metalness: 0.5 }));

  /* ---- the box */

  const inside = () => roundedRect(D.width - D.wall * 2, D.depth - D.wall * 2, D.corner - D.wall * 0.6);
  const footprint = cut(roundedRect(D.width, D.depth, D.corner), inside());
  const backStrip = cut(roundedRect(D.width, D.back, 1.2, 0, HALF_D - D.back / 2));
  mesh(placed(merged([slab(footprint, 0, D.body, 0.5), slab(backStrip, D.body, TOTAL, 0.3)])), white);

  /* ---- the tray: a silver plate with the well cut out of it, the well's wall and floor, the spindle, the sled's plate */

  const plate = cut(inside(), wellOutline());
  const wall = cut(wellOutline(1.2), wellOutline());
  const floor = cut(wellOutline(1.2));

  // The plate over the sled, drawn along x and then turned towards the back right: stepped, with the lens's slot in it.
  const step: [number, number][] = [
    [17, -13],
    [41, -13],
    [41, -9.5],
    [58.5, -9.5],
    [58.5, 9.5],
    [41, 9.5],
    [41, 13],
    [17, 13],
  ];
  const sled = cut(
    step.map(([x, y]) => new THREE.Vector2(x, y)),
    stadium(23, 8.4, 32.5, 0),
  );
  const turned = (g: THREE.BufferGeometry) => g.rotateY(D.sledAt).translate(0, 0, D.wellZ);

  mesh(
    placed(
      merged([
        slab(plate, D.tray - 0.7, D.tray, 0.18),
        slab(wall, D.floor, D.tray - 0.7),
        slab(floor, D.floor - 0.6, D.floor),
        turned(slab(sled, D.floor, D.floor + 0.8, 0.15)),
        post(14.5, D.floor, D.platter, 0, D.wellZ, 48),
      ]),
    ),
    silver,
  );

  // The spindle: a cone the disc centres itself on, three sprung balls round it, and the hinges' barrels.
  const cone = new THREE.LatheGeometry(
    [
      [0, D.platter + 3.3],
      [4.4, D.platter + 3.3],
      [6.4, D.platter + 2.6],
      [7.3, D.platter + 1.2],
      [7.3, D.platter],
    ].map(([r, h]) => new THREE.Vector2(r, h)),
    40,
  ).translate(0, 0, D.wellZ);
  const balls = [0, 1, 2].map((i) => {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    return new THREE.SphereGeometry(1, 16, 12).translate(Math.cos(a) * 7.1, D.platter + 1.7, D.wellZ + Math.sin(a) * 7.1);
  });
  const hingeAt = -HALF_D + D.back;
  const barrels = [-46, 46].map((x) =>
    new THREE.CylinderGeometry(1.5, 1.5, 12, 20)
      .rotateZ(Math.PI / 2)
      .translate(x, D.body + D.lid / 2, hingeAt),
  );
  // The three switches' nubs: up, down, up.
  const nubs = [
    [35.1, 1.9],
    [41.9, -1.9],
    [48.8, 1.9],
  ].map(([x, y]) => new THREE.BoxGeometry(1.9, 2.6, 1.1).translate(x - HALF_W, TOTAL / 2 + y, HALF_D + 0.95));
  // The small socket's collar is plain metal.
  const collar = stud(2.6, 0.2, 0.82, 26.8 - HALF_W, TOTAL / 2);
  mesh(placed(merged([cone, ...balls, ...barrels, ...nubs, collar])), steel);

  // The lens in its slot, in a black carrier.
  const lensAt = new THREE.Vector3(30, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), D.sledAt);
  mesh(placed(new THREE.SphereGeometry(2.3, 20, 12).scale(1, 0.45, 1).translate(lensAt.x, D.floor + 0.5, lensAt.z + D.wellZ)), optic);

  const mark = keep(plateMark(renderer));
  const markMesh = mesh(new THREE.PlaneGeometry(15 * MM, 7.5 * MM), keep(new THREE.MeshBasicMaterial({ map: mark, transparent: true, depthWrite: false })));
  markMesh.rotation.set(-Math.PI / 2, 0, D.sledAt);
  const markAt = new THREE.Vector3(49.5, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), D.sledAt);
  markMesh.position.set(markAt.x * MM, up(D.floor + 0.84), (markAt.z + D.wellZ) * MM);

  // Where a disc lies: on the turntable, face up.
  const seat = new THREE.Group();
  seat.position.set(0, up(D.platter) + DISC.thickness / 2, D.wellZ * MM);
  seat.rotation.x = -Math.PI / 2;
  group.add(seat);

  /* ---- the lid: glass in a white frame, turning about the hinges */

  const lid = new THREE.Group();
  lid.position.set(0, up(D.body + D.lid / 2), hingeAt * MM);
  group.add(lid);
  const lidDepth = D.depth - D.back;
  const lidMiddle = -(HALF_D - D.back) + lidDepth / 2;
  const paneDepth = lidDepth - D.border - 1.8;
  const paneMiddle = lidMiddle - (D.border - 1.8) / 2;
  const frame = cut(roundedRect(D.width, lidDepth, 1.6, 0, -lidMiddle), roundedRect(D.width - D.border * 2, paneDepth, 1, 0, -paneMiddle));
  // Its own measures are from the hinge's line, half the lid's thickness up.
  const hung = (g: THREE.BufferGeometry) => {
    g.translate(0, -(D.body + D.lid / 2), -hingeAt);
    g.scale(MM, MM, MM);
    return g;
  };
  // The tab a finger lifts it by, on its right edge near the front.
  const tab = new THREE.BoxGeometry(2, 1.7, 12).translate(HALF_W + 0.8, D.body + D.lid / 2, HALF_D - 24);
  mesh(hung(merged([slab(frame, D.body, TOTAL, 0.3), tab])), white, lid);

  const pane = new THREE.BoxGeometry(D.width - D.border * 2 + 0.4, 1.5, paneDepth + 0.4).translate(0, TOTAL - 0.95, paneMiddle);
  const paneGeometry = hung(pane);
  // Glass, drawn as two see-through shells and not with `transmission`, which costs a second pass of the scene: a
  // faint tint over what is under it, and what it mirrors added on top. The mirroring adds light and no cover (its
  // alpha is left as it was): over the page, with the lid up, the canvas stays as see-through as the glass is.
  const tint = mesh(paneGeometry, keep(new THREE.MeshBasicMaterial({ color: 0x7c8f96, transparent: true, opacity: 0.14, depthWrite: false })), lid);
  tint.renderOrder = 3;
  const sheen = new THREE.Mesh(
    paneGeometry,
    keep(
      new THREE.MeshStandardMaterial({
        color: 0x4d4d4d,
        roughness: 0.04,
        metalness: 1,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    ),
  );
  sheen.renderOrder = 4;
  lid.add(sheen);

  /* ---- the front */

  const panelX = D.panelLeft + D.panelWidth / 2 - HALF_W;
  // Proud of the box by four tenths of a millimetre.
  const glass = plateOf(cut(stadium(D.panelWidth, D.panelHeight)), 0.8, 0.2).translate(panelX, TOTAL / 2, HALF_D - 0.4);
  mesh(placed(glass), black);
  /** In front of the box's face by this much: where what is on the glass stands. */
  const face = 0.62;

  const ring = (inner: number, outer: number, x: number) => new THREE.RingGeometry(inner, outer, 40).translate(x - HALF_W, TOTAL / 2, HALF_D + face);
  const hole = (r: number, x: number) => new THREE.CircleGeometry(r, 32).translate(x - HALF_W, TOTAL / 2, HALF_D + face - 0.01);
  // The balanced socket's collar is gold; the other's is plain.
  mesh(placed(stud(3.4, face - 0.4, face + 0.25, 14.1 - HALF_W, TOTAL / 2)), gold);
  const slots = [35.1, 41.9, 48.8].map((x) => new THREE.ShapeGeometry(cut(stadium(7.4, 2.6))).rotateZ(Math.PI / 2).translate(x - HALF_W, TOTAL / 2, HALF_D + face - 0.1));
  const feet = [
    [-56, -52],
    [56, -52],
    [-56, 52],
    [56, 52],
  ].map(([x, z]) => post(4.6, -0.9, 0.05, x, z, 24));
  mesh(
    placed(
      merged([
        hole(2.25, 14.1).translate(0, 0, 0.3),
        hole(1.75, 26.8).translate(0, 0, 0.25),
        ring(7.35, 8.2, 130).translate(0, 0, 0.1),
        ...slots,
        ...feet,
      ]),
    ),
    rubber,
  );

  // The six buttons, each its own, so each can be pressed.
  const button = keep(stud(2.8, 0, 0.95, 0, 0).scale(MM, MM, MM));
  const at: Record<DeckButton, [number, number]> = {
    play: [98.8, 3.8],
    stop: [106.5, 3.8],
    eq: [114.5, 3.8],
    previous: [98.8, -3.8],
    next: [106.5, -3.8],
    power: [114.5, -3.8],
  };
  const press = (name: DeckButton) => {
    const b = new THREE.Mesh(button, rubber);
    b.position.set(across(at[name][0]), at[name][1] * MM, face * MM);
    group.add(b);
    return b;
  };
  const buttons: Deck["buttons"] = { play: press("play"), stop: press("stop"), eq: press("eq"), previous: press("previous"), next: press("next"), power: press("power") };

  // The knob: white, knurled all round, on a black collar.
  const knob = new THREE.Group();
  knob.position.set(across(130), 0, (HALF_D + face) * MM);
  group.add(knob);
  const teeth = 54;
  const grip = Array.from({ length: teeth * 2 }, (_, i) => {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 ? 7.1 : 7.35;
    return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  });
  mesh(plateOf(cut(grip), 6.6, 0.5).translate(0, 0, 0.4).scale(MM, MM, MM), white, knob);

  // The little screen, and the white printing over the whole strip.
  const [canvas] = canvasOf(320, 160);
  const texture = keep(textureOf(canvas, renderer));
  const screen = mesh(new THREE.PlaneGeometry(22.6 * MM, 11.5 * MM), keep(new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })));
  screen.position.set(across(71.6), 0, (HALF_D + face) * MM);
  const print = mesh(
    new THREE.PlaneGeometry(D.panelWidth * MM, D.panelHeight * MM),
    keep(new THREE.MeshBasicMaterial({ map: keep(legends(renderer)), transparent: true, depthWrite: false, toneMapped: false })),
  );
  print.position.set(panelX * MM, 0, (HALF_D + face + 0.02) * MM);
  print.renderOrder = 1;

  return {
    group,
    lid,
    seat,
    knob,
    buttons,
    screen: { canvas, texture },
    dispose() {
      for (const thing of owned) thing.dispose();
    },
  };
}
