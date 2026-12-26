import * as THREE from "three";
import type { DiscSurface } from "./discSurface";

/**
 * A compact disc, in units of its radius: the printed face out to just short of the rim, a clear hub around the
 * hole with a metal band where the print begins, and a dark data side with a sheen that changes colour as it turns.
 */
export const DISC = {
  radius: 1,
  /** The spindle hole (15 mm of 120). */
  hole: 0.125,
  /** Where the clear hub gives way to the metal band, and the band to the print. */
  band: 0.245,
  print: 0.29,
  /** The print stops short of the rim: a clear edge. */
  printEnd: 0.985,
  thickness: 0.016,
} as const;

export interface DiscParts {
  geometry: Record<"print" | "rim" | "hub" | "band" | "data" | "edge" | "bore", THREE.BufferGeometry>;
  material: Record<"data" | "edge" | "hub" | "band", THREE.Material>;
  /** What the faces are made of, and the studio they mirror (./discSurface.ts). */
  surface: DiscSurface;
  dispose(): void;
}

export interface Disc {
  /** Placed, turned and scaled by the stage. */
  group: THREE.Group;
  /** Turned by the disc itself: a flip (y), a tilt (x), a spin about its axis (z). */
  spin: THREE.Group;
  /** The printed face: its `map` is the cover. */
  front: THREE.MeshPhysicalMaterial;
}

/**
 * The printed face: the cover laid on a half-metal ground under a clear lacquer, so it keeps its picture and still
 * catches the studio as it tilts, brightest where its colours are. The lacquer is a mirror; the print under it is
 * grained, rougher in two broad rings than between them, with a scratch or two (./discSurface.ts). How much of
 * the studio it mirrors is set below the rest of the disc's, so a cover keeps its colours.
 */
const PRINT = { roughness: 0.5, metalness: 0.48, relief: 0.18, lacquer: 0.8, mirror: 0.85 } as const;

/**
 * The geometry and the materials every disc shares (the printed face's material is each disc's own), over the
 * surface it is drawn from, which it disposes of with the rest.
 */
export function makeDiscParts(surface: DiscSurface): DiscParts {
  const half = DISC.thickness / 2;
  const edge = new THREE.CylinderGeometry(DISC.radius, DISC.radius, DISC.thickness, 96, 1, true);
  const bore = new THREE.CylinderGeometry(DISC.hole, DISC.hole, DISC.thickness, 40, 1, true);
  for (const g of [edge, bore]) g.rotateX(Math.PI / 2);

  const geometry: DiscParts["geometry"] = {
    // RingGeometry maps its outer circle onto the whole picture: the cover's inscribed circle is the print.
    print: new THREE.RingGeometry(DISC.print, DISC.printEnd, 96, 1).translate(0, 0, half + 0.0006),
    rim: new THREE.RingGeometry(DISC.printEnd, DISC.radius, 96, 1).translate(0, 0, half + 0.0006),
    hub: new THREE.RingGeometry(DISC.hole, DISC.band, 64, 1),
    band: new THREE.RingGeometry(DISC.band, DISC.print, 64, 1),
    data: new THREE.RingGeometry(DISC.print, DISC.radius, 96, 1),
    edge,
    bore,
  };

  const studio = surface.studio;
  const material: DiscParts["material"] = {
    // The data side: a dark metal under a thin film, whose colour turns from green to plum with the angle it is
    // seen at. Just rough enough to blur the studio into a sheen rather than mirror it; its fine rings shimmer.
    data: new THREE.MeshPhysicalMaterial({
      color: 0x1a1e2a,
      roughness: 0.18,
      metalness: 1,
      normalMap: surface.backRelief,
      normalScale: new THREE.Vector2(0.5, 0.5),
      clearcoat: 0.34,
      clearcoatRoughness: 0.06,
      iridescence: 1,
      iridescenceIOR: 1.86,
      iridescenceThicknessMinimum: 140,
      iridescenceThicknessMaximum: 900,
      envMap: studio,
    }),
    edge: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.04,
      metalness: 0.55,
      clearcoat: 0.7,
      clearcoatRoughness: 0.05,
      envMap: studio,
    }),
    // Clear polycarbonate. Drawn as a see-through shell, not with `transmission`, which costs a second pass of
    // the whole scene on every frame.
    hub: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.14,
      metalness: 0,
      clearcoat: 1,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
      envMap: studio,
    }),
    // Brushed metal under lacquer, where the print begins.
    band: new THREE.MeshPhysicalMaterial({
      color: 0xdfe3e9,
      roughness: 0.28,
      metalness: 0.82,
      clearcoat: 0.7,
      clearcoatRoughness: 0.12,
      side: THREE.DoubleSide,
      envMap: studio,
    }),
  };

  return {
    geometry,
    material,
    surface,
    dispose() {
      for (const g of Object.values(geometry)) g.dispose();
      for (const m of Object.values(material)) m.dispose();
      surface.dispose();
    },
  };
}

/** One disc: its face printed with `map`. */
export function makeDisc(parts: DiscParts, map: THREE.Texture): Disc {
  const { geometry: g, material: m, surface: s } = parts;
  const half = DISC.thickness / 2;
  const group = new THREE.Group();
  const spin = new THREE.Group();
  group.add(spin);

  const front = new THREE.MeshPhysicalMaterial({
    map,
    roughness: PRINT.roughness,
    roughnessMap: s.frontGloss,
    metalness: PRINT.metalness,
    normalMap: s.frontRelief,
    normalScale: new THREE.Vector2(PRINT.relief, PRINT.relief),
    clearcoat: PRINT.lacquer,
    clearcoatRoughness: 0,
    envMap: s.studio,
    envMapIntensity: PRINT.mirror,
  });
  const print = new THREE.Mesh(g.print, front);
  const rim = new THREE.Mesh(g.rim, m.edge);
  const data = new THREE.Mesh(g.data, m.data);
  data.rotation.y = Math.PI;
  data.position.z = -half - 0.0006;
  const hub = new THREE.Mesh(g.hub, m.hub);
  hub.renderOrder = 2;
  const bandFront = new THREE.Mesh(g.band, m.band);
  bandFront.position.z = half + 0.0006;
  const bandBack = new THREE.Mesh(g.band, m.band);
  bandBack.position.z = -half - 0.0006;
  const edge = new THREE.Mesh(g.edge, m.edge);
  const bore = new THREE.Mesh(g.bore, m.edge);
  (bore.material as THREE.Material).side = THREE.DoubleSide;

  spin.add(print, rim, data, hub, bandFront, bandBack, edge, bore);
  return { group, spin, front };
}
