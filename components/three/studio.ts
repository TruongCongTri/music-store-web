import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";

/*
 * What the site's two 3D stages share: the camera they look through and the lights. The shelf's stage
 * (./DiscScene.ts) lies under the page's raised parts; the player's (./DeckScene.ts) is drawn over everything.
 * Lit and seen alike, a disc drawn by the one can be taken up by the other where it stands, and nobody sees it
 * change hands. A disc mirrors a studio of its own, on both (./discSurface.ts); the room here is the player's.
 */

/** The camera: its angle of view up the screen's height, and how far it stands from the plane the discs are on. */
export const CAMERA = { fov: 40, distance: 4.4 };

/** How brightly the player mirrors its room. */
export const ROOM = { intensity: 0.9 };

/** The colours on the screen: a cover's as printed, where a filmic curve would wash them out. */
export function develop(renderer: THREE.WebGLRenderer) {
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.08;
}

/** The lights: a warm key from in front and below, a fill, a blue rim from behind, and a long strip overhead. */
export function studioLights(): THREE.Light[] {
  RectAreaLightUniformsLib.init();
  const key = new THREE.DirectionalLight(0xfff9e8, 0.75);
  key.position.set(3.5, -8, 6);
  const fill = new THREE.DirectionalLight(0xffffff, 0.3);
  fill.position.set(-5, -2, 4);
  const rim = new THREE.DirectionalLight(0x499ff5, 0.75);
  rim.position.set(0, 3, -6);
  // The bar of light that slides across a disc's lacquer as it tilts.
  const strip = new THREE.RectAreaLight(0xffffff, 1.35, 6, 0.4);
  strip.position.set(0, 3.2, 3);
  strip.lookAt(0, 0, 0);
  return [new THREE.AmbientLight(0xffffff, 0.8), key, fill, rim, strip];
}

/** The room the player mirrors: a small studio, blurred into an environment map. Whoever asks for it disposes of it. */
export function studioRoom(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  return environment;
}
