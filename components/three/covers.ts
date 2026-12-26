import * as THREE from "three";

/**
 * Covers as textures, one per picture address, shared by every disc that shows it. A cover is drawn into a
 * square canvas (cropped to fill it) and uploaded once; until it is in, a disc wears the placeholder. Spotify's
 * picture host allows cross-origin reads, which WebGL requires; the stand-in's covers are this site's own.
 */
export class CoverTextures {
  readonly placeholder: THREE.Texture;
  private readonly cache = new Map<string, { texture: THREE.Texture | null; pending: Promise<THREE.Texture | null>; used: number }>();
  private disposed = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly size: number,
    /** At most this many covers stay uploaded; the least recently worn go first. */
    private readonly keep = 28,
  ) {
    this.placeholder = this.blank();
  }

  /** A plain disc label: warm grey, lighter towards one corner. */
  private blank(): THREE.Texture {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const g = ctx.createLinearGradient(0, 0, 64, 64);
      g.addColorStop(0, "#e4e1dd");
      g.addColorStop(1, "#b9b5b0");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    }
    return this.finish(new THREE.CanvasTexture(canvas));
  }

  private finish(texture: THREE.Texture): THREE.Texture {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    texture.needsUpdate = true;
    return texture;
  }

  /** The cover if it is in already, else null (and it starts loading). */
  peek(url: string): THREE.Texture | null {
    const entry = this.cache.get(url);
    if (entry) entry.used = performance.now();
    else void this.load(url);
    return entry?.texture ?? null;
  }

  /** Loads a cover (once); resolves with its texture, or null when the picture can't be had. */
  load(url: string): Promise<THREE.Texture | null> {
    if (!url) return Promise.resolve(null);
    const known = this.cache.get(url);
    if (known) {
      known.used = performance.now();
      return known.pending;
    }
    const entry = { texture: null as THREE.Texture | null, pending: Promise.resolve<THREE.Texture | null>(null), used: performance.now() };
    entry.pending = new Promise<THREE.Texture | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        if (this.disposed || this.cache.get(url) !== entry) return resolve(null);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = this.size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(null);
        // Cropped to fill the square, as a sleeve is.
        const w = img.naturalWidth || this.size;
        const h = img.naturalHeight || this.size;
        const side = Math.min(w, h);
        ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, this.size, this.size);
        entry.texture = this.finish(new THREE.CanvasTexture(canvas));
        // Uploaded now, off the frame that first shows it.
        this.renderer.initTexture(entry.texture);
        resolve(entry.texture);
      };
      img.onerror = () => {
        console.warn(`[disc] no cover at ${url}`);
        resolve(null);
      };
      img.src = url;
    });
    this.cache.set(url, entry);
    this.prune();
    return entry.pending;
  }

  private prune() {
    if (this.cache.size <= this.keep) return;
    const oldest = [...this.cache.entries()].sort(([, a], [, b]) => a.used - b.used).slice(0, this.cache.size - this.keep);
    for (const [url, entry] of oldest) {
      entry.texture?.dispose();
      this.cache.delete(url);
    }
  }

  dispose() {
    this.disposed = true;
    for (const entry of this.cache.values()) entry.texture?.dispose();
    this.cache.clear();
    this.placeholder.dispose();
  }
}
