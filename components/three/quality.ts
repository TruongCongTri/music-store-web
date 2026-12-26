/**
 * How much the 3D shelf may ask of the device: the pixel ratio it draws at, the size covers are drawn into their
 * textures and the size of the maps a disc's faces are drawn from. A phone with few cores and little memory gets
 * the low tier; `?quality=low` (or `high`) in the address forces one, to check a change on both.
 */
export interface Quality {
  tier: "low" | "high";
  /** The most device pixels per CSS pixel the canvas is drawn at. */
  maxDpr: number;
  /** The side, in pixels, a cover is drawn at on its disc. */
  coverSize: number;
  /** The side, in texels, of the maps of a disc's grain, scratches and rings (./discSurface.ts). */
  surfaceSize: number;
  /** How far either side of the disc in front the shelf keeps discs alive. */
  radius: number;
}

export function pickQuality(): Quality {
  const forced = new URLSearchParams(window.location.search).get("quality");
  const nav = navigator as Navigator & { deviceMemory?: number };
  const weak = (nav.hardwareConcurrency ?? 8) <= 4 && (nav.deviceMemory ?? 8) <= 4;
  const low = forced === "low" || (forced !== "high" && weak);
  return low
    ? { tier: "low", maxDpr: 1.5, coverSize: 384, surfaceSize: 512, radius: 2 }
    : { tier: "high", maxDpr: 2, coverSize: 640, surfaceSize: 1024, radius: 3 };
}
