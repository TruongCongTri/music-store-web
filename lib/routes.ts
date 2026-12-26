import type { Kind } from "@/lib/music/types";

/**
 * Where an address is in the shop: one of the two shelves (`/` albums, `/songs`), or a release's page
 * (`/album/<name>`, `/song/<name>`). The experience in the store's layout draws all four from this, and the page
 * transitions (lib/pageTransition.ts) choose how to cross from one to another by it.
 */
export interface Route {
  view: "shelf" | "detail";
  kind: Kind;
  /**
   * The release of a release's page; null on a shelf. As `routeOf` reads it, what the address calls it (its slug
   * on the shop's shelf, else its id); the experience, which has the shelves, makes that its id.
   */
  id: string | null;
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export function routeOf(path: string): Route {
  const pathname = (path.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") || "/";
  const release = pathname.match(/^\/(album|song)\/([^/]+)$/);
  if (release) return { view: "detail", kind: release[1] as Kind, id: decode(release[2]) };
  return { view: "shelf", kind: pathname === "/songs" ? "song" : "album", id: null };
}

export const sameRoute = (a: Route, b: Route) => a.view === b.view && a.kind === b.kind && a.id === b.id;

/** What each shelf is called, in the header and on its pages. */
export const SHELF_LABEL: Record<Kind, string> = { album: "Albums", song: "Songs" };
