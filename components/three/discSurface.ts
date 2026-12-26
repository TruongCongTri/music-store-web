import * as THREE from "three";

/*
 * What a disc's faces are made of, drawn on each stage's graphics card as the stage is made rather than loaded:
 * the print's grain and the odd scratch, how rough the print is from ring to ring, the fine rings of the data
 * side, and the studio a disc mirrors. The maps are in the disc's own plane, as its rings map it (a
 * texel's place is its place on the face, the rim at the map's edge): a normal map tilts the face, texel by
 * texel; a roughness map scales how rough it is. A lost graphics context loses what was drawn, and `redraw`
 * draws it again into the same textures, so the materials that use them need nothing done.
 */

/**
 * This visit's marks: where the scratches fall and how the grain lies. Both stages draw from it, so a disc taken
 * up by the player's stage from the shelf's keeps its marks.
 */
const SEED = Math.random();

/** Scratches on a print: how many, and how far they tilt the face (a normal map's units). */
const SCRATCHES = { count: 7, depth: [0.5, 0.9] } as const;

/**
 * The studio a disc mirrors, the same all the way round: slate walls, a darker floor, a lighter ceiling, and lights
 * in bands round the room, each at a height above the eye (degrees), so wide (degrees, either side), and so much
 * brighter than the wall there (brightness as the screen shows it, out of 255). A ring of light overhead with a
 * broad skirt under it, and two long strips, one above the eye and one below: the bars of light that slide over a
 * disc as it tilts.
 */
const STUDIO = {
  floor: 32,
  wall: 66,
  ceiling: 105,
  lights: [
    { at: 64, spread: 5, gain: 150 },
    { at: 43, spread: 6, gain: 140 },
    { at: 18, spread: 3.5, gain: 125 },
    { at: -20.5, spread: 2.8, gain: 82 },
  ],
} as const;

export interface DiscSurface {
  /** The print's relief: grain, faint rings, a few scratches. */
  readonly frontRelief: THREE.Texture;
  /** How rough the print is, ring by ring, speckled. */
  readonly frontGloss: THREE.Texture;
  /** The data side's rings, too fine to count, each leaning the other way round from the last. */
  readonly backRelief: THREE.Texture;
  /** The studio, blurred for every roughness (a PMREM). */
  readonly studio: THREE.Texture;
  /** Draws everything again, into the same textures: after the graphics context was lost. */
  redraw(): void;
  dispose(): void;
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** What every map's shader starts with: its texel's place, the map's size, this visit's seed, and noise. */
const COMMON = /* glsl */ `
varying vec2 vUv;
uniform float size;
uniform vec2 seed;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

vec4 tilted(vec2 tilt) {
  return vec4(normalize(vec3(tilt, 1.0)) * 0.5 + 0.5, 1.0);
}
`;

const FRONT_RELIEF = /* glsl */ `
${COMMON}
uniform vec4 scratches[${SCRATCHES.count}];
uniform float depths[${SCRATCHES.count}];

void main() {
  vec2 d = vUv * 2.0 - 1.0;
  float r = max(length(d), 1e-4);
  vec2 outward = d / r;
  vec2 px = vUv * size;
  // The print's grain, fine as sand: a degree or two either way.
  vec2 tilt = vec2(noise(px * 0.7 + seed), noise(px * 0.7 + seed.yx + 57.0)) - 0.5;
  tilt += 0.7 * (vec2(noise(px * 1.6 + seed + 11.0), noise(px * 1.6 + seed.yx + 29.0)) - 0.5);
  tilt *= 0.24;
  // The faint rings a print is laid down in.
  tilt += outward * 0.012 * sin(r * 440.0 + 4.0 * noise(vec2(r * 30.0, 0.5) + seed));
  // Scratches: thin and straight, finer towards their ends.
  for (int i = 0; i < ${SCRATCHES.count}; i++) {
    vec2 a = scratches[i].xy;
    vec2 ab = scratches[i].zw - a;
    float t = clamp(dot(d - a, ab) / dot(ab, ab), 0.0, 1.0);
    vec2 off = d - a - ab * t;
    float k = (1.0 - smoothstep(0.4, 1.6, length(off) * size * 0.5)) * sin(3.14159 * t);
    vec2 across = normalize(vec2(-ab.y, ab.x));
    tilt -= across * sign(dot(off, across)) * k * depths[i];
  }
  gl_FragColor = tilted(tilt);
}`;

const FRONT_GLOSS = /* glsl */ `
${COMMON}
void main() {
  float r = length(vUv * 2.0 - 1.0);
  // Two broad rings rougher than the rest, and between them the print nearly, but not quite, a mirror: the grain
  // on a mirror would break a light into glitter. Speckled throughout.
  float band = 0.3 + 0.5 * (0.5 - 0.5 * cos(6.28318 * (r - 0.1) / 0.45));
  float speck = hash(floor(vUv * size) + seed);
  gl_FragColor = vec4(vec3(band * (0.7 + 0.3 * speck)), 1.0);
}`;

const BACK_RELIEF = /* glsl */ `
${COMMON}
void main() {
  vec2 d = vUv * 2.0 - 1.0;
  float r = max(length(d), 1e-4);
  vec2 outward = d / r;
  vec2 along = vec2(-outward.y, outward.x);
  // Rings two and a half texels apart, not quite even, each leaning round the other way from the last: a faint
  // shimmer as the disc turns. A smaller map can't hold rings as fine, and has fainter ones.
  float phase = 6.28318 * (r * size * 0.2 + 1.5 * noise(vec2(r * 18.0, 0.5) + seed));
  float detail = (0.75 + 0.25 * noise(outward * 24.0 + seed)) * clamp(size / 1024.0, 0.5, 1.0);
  gl_FragColor = tilted(along * (0.24 * detail * sin(phase)) + outward * (0.05 * detail * sin(phase * 1.07 + 1.3)));
}`;

/** A seeded stream of numbers in [0, 1): the same seed, the same marks. */
function stream(seed: number) {
  let s = Math.floor(seed * 2 ** 32) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Where this visit's scratches lie on the print (its rim at 1), and how deep each is. */
function scratches() {
  const next = stream(SEED);
  const lines: THREE.Vector4[] = [];
  const depths: number[] = [];
  for (let i = 0; i < SCRATCHES.count; i++) {
    const r = 0.35 + next() * 0.58;
    const at = next() * Math.PI * 2;
    const turn = next() * Math.PI;
    const half = 0.03 + next() * 0.1;
    const cx = Math.cos(at) * r;
    const cy = Math.sin(at) * r;
    const dx = Math.cos(turn) * half;
    const dy = Math.sin(turn) * half;
    lines.push(new THREE.Vector4(cx - dx, cy - dy, cx + dx, cy + dy));
    depths.push(SCRATCHES.depth[0] + next() * (SCRATCHES.depth[1] - SCRATCHES.depth[0]));
  }
  return { lines, depths };
}

/** The studio as one column of the sky, floor to ceiling: what the PMREM is made from. */
function studioColumn(): THREE.DataTexture {
  const rows = 512;
  const data = new Uint8Array(rows * 4);
  for (let i = 0; i < rows; i++) {
    const at = -90 + (180 * (i + 0.5)) / rows;
    const up = Math.abs(at) / 90;
    let v = at < 0 ? STUDIO.wall + (STUDIO.floor - STUDIO.wall) * up * up : STUDIO.wall + (STUDIO.ceiling - STUDIO.wall) * up * up;
    for (const light of STUDIO.lights) {
      const x = (at - light.at) / light.spread;
      v += light.gain * Math.exp(-0.5 * x * x);
    }
    v = Math.min(255, v);
    // The dark of the room is a little blue; its lights are white.
    const cool = 1 - v / 255;
    data[i * 4] = Math.round(Math.max(0, v - 6 * cool));
    data[i * 4 + 1] = Math.round(Math.max(0, v - 2 * cool));
    data[i * 4 + 2] = Math.round(Math.min(255, v + 12 * cool));
    data[i * 4 + 3] = 255;
  }
  const column = new THREE.DataTexture(data, 1, rows);
  column.colorSpace = THREE.SRGBColorSpace;
  column.magFilter = THREE.LinearFilter;
  column.minFilter = THREE.LinearFilter;
  column.generateMipmaps = false;
  column.needsUpdate = true;
  return column;
}

/** A disc's surfaces for this renderer: the maps `size` texels square (the gloss half that), and the studio. */
export function makeDiscSurface(renderer: THREE.WebGLRenderer, size: number): DiscSurface {
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const target = (side: number) =>
    new THREE.WebGLRenderTarget(side, side, {
      type: THREE.UnsignedByteType,
      colorSpace: THREE.NoColorSpace,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      anisotropy,
    });
  const seed = new THREE.Vector2(SEED * 1000, SEED * 733 + 17);
  const marks = scratches();
  const map = (side: number, fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}) => ({
    target: target(side),
    material: new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader,
      uniforms: { size: { value: side }, seed: { value: seed }, ...uniforms },
      depthTest: false,
      depthWrite: false,
    }),
  });
  const maps = {
    frontRelief: map(size, FRONT_RELIEF, { scratches: { value: marks.lines }, depths: { value: marks.depths } }),
    frontGloss: map(size / 2, FRONT_GLOSS),
    backRelief: map(size, BACK_RELIEF),
  };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), maps.frontRelief.material);
  quad.frustumCulled = false;
  const eye = new THREE.Camera();
  const column = studioColumn();

  /** Sets each map's shader compiling, with its target bound as it will be when drawn (the target is part of the program). */
  const compileMaps = () => {
    const before = renderer.getRenderTarget();
    for (const { target: into, material } of Object.values(maps)) {
      quad.material = material;
      renderer.setRenderTarget(into);
      renderer.compile(quad, eye);
    }
    renderer.setRenderTarget(before);
  };
  const drawMaps = () => {
    const before = renderer.getRenderTarget();
    for (const { target: into, material } of Object.values(maps)) {
      quad.material = material;
      renderer.setRenderTarget(into);
      renderer.render(quad, eye);
    }
    renderer.setRenderTarget(before);
  };
  /** The studio, blurred for every roughness: into `into`, or into a new target the first time. */
  const drawStudio = (into: THREE.WebGLCubeRenderTarget | null) => {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const studio = pmrem.fromEquirectangular(column, into);
    pmrem.dispose();
    return studio;
  };
  // The maps' shaders compile while the page waits for the studio's: where the browser compiles side by side
  // (KHR_parallel_shader_compile), they are ready when the studio is, and drawing the maps does not wait again.
  compileMaps();
  const studio = drawStudio(null);
  drawMaps();

  return {
    frontRelief: maps.frontRelief.target.texture,
    frontGloss: maps.frontGloss.target.texture,
    backRelief: maps.backRelief.target.texture,
    studio: studio.texture,
    redraw() {
      compileMaps();
      drawStudio(studio);
      drawMaps();
    },
    dispose() {
      for (const { target: into, material } of Object.values(maps)) {
        into.dispose();
        material.dispose();
      }
      quad.geometry.dispose();
      column.dispose();
      studio.dispose();
    },
  };
}
