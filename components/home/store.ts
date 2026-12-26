"use client";

import { createContext, useContext, useSyncExternalStore, type RefObject } from "react";
import type { DiscScene } from "@/components/three/DiscScene";
import type { Credits } from "@/lib/music/credits";
import { filtersFrom, readFilters, UNFILTERED, type Facet, type FacetKey, type Filters } from "@/lib/music/filter";
import { readSort } from "@/lib/music/sort";
import type { Kind, Library, Release, Sort, SortMode } from "@/lib/music/types";
import { routeOf, type Route } from "@/lib/routes";
import { stored } from "@/lib/storage";

/**
 * How the shelves are ordered: the visitor's choice, kept between visits as `readSort` reads it (lib/music/sort.ts).
 * Empty until they have made one: each shelf then stands in its own order.
 */
export const sortPref = stored<string>("my-collection:sort", "", (v): v is string => typeof v === "string" && readSort(v) !== null);

/**
 * How each shelf is narrowed (lib/music/filter.ts). A shelf's own address has the first word: a page that loads
 * on one is narrowed as its address says. From then on this is what is so, for the length of the visit: the
 * experience writes it back into the shelf's address as it changes, and it is kept for the tab, so that a
 * release's page reloaded still knows which records come after it.
 */
export const shelfFilters = (() => {
  const KEY = "my-collection:filters";
  const NONE: Record<Kind, Filters> = { album: UNFILTERED, song: UNFILTERED };
  const listeners = new Set<() => void>();
  let loaded = false;
  let value = NONE;
  /** What is so is not yet what is kept. */
  let unkept = false;

  const keep = () => {
    unkept = false;
    try {
      window.sessionStorage.setItem(KEY, JSON.stringify(value));
    } catch {
      /* kept for this page only */
    }
  };

  const read = () => {
    loaded = true;
    try {
      const kept: unknown = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null");
      const shelves = new Map<string, unknown>(typeof kept === "object" && kept !== null ? Object.entries(kept) : []);
      value = { album: filtersFrom(shelves.get("album")), song: filtersFrom(shelves.get("song")) };
    } catch {
      // Storage is blocked or holds something else: nothing was kept.
      value = NONE;
    }
    const at = routeOf(window.location.pathname);
    if (at.view !== "shelf") return;
    value = { ...value, [at.kind]: readFilters(window.location.search) };
    // What was kept for this shelf is out of date; it is put right once the page is up (reading is no time to write).
    unkept = true;
  };

  return {
    subscribe(listener: () => void) {
      if (!loaded) read();
      if (unkept) keep();
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get() {
      if (!loaded) read();
      return value;
    },
    /** What the server renders, and the browser's first pass over it: the whole shelves. */
    getServer: () => NONE,
    set(kind: Kind, filters: Filters) {
      if (!loaded) read();
      value = { ...value, [kind]: filters };
      keep();
      listeners.forEach((l) => l());
    },
  };
})();

/**
 * How a crossing to another page goes (lib/pageTransition.ts):
 *  - `flight`: shelf to a release and back, the disc in front flying between its two places;
 *  - `next`: from a release to the one after it, whose disc is already waiting at the page's end;
 *  - `flip`: anything else (the other shelf, a release picked from a list): the disc turns edge-on and another turns in.
 */
export type Plan = "flight" | "next" | "flip";

/** How the page on screen leaves: each view says how its own copy goes. */
export interface ViewHandle {
  leave(plan: Plan): Promise<void>;
}

/** What the experience knows, for the parts drawn inside it. */
export interface Shop {
  /** The page's address, and where that is in the shop. */
  path: string;
  route: Route;
  /** A Spotify app is configured: the visitor can connect an account. */
  signIn: boolean;
  /** The stand-in catalogue is on the shelves (no Spotify app, or no shelf chosen yet). */
  standIn: boolean;
  /** The visitor's own library; null until it has been asked for. `connected: false` when signed out. */
  library: Library | null;
  /** Both shelves, whole and in order: the visitor's library when it holds something, else the shop's own. */
  shelves: Record<Kind, Release[]>;
  /**
   * The shelf this page belongs to, and the release in front of it. On a shelf's page, the shelf as it is
   * narrowed; on a release's, that too if it holds the release, else the whole of the shelf that does.
   */
  list: Release[];
  lead: number;
  /** The shelf on show as it is narrowed: what the Index lists and counts. `current`: this page's release among them, -1 when it is not. */
  rows: Release[];
  current: number;
  /** That shelf is the visitor's own library (not the shop's). */
  mine: boolean;
  /** The 3D stage could not be made (no WebGL): the discs are drawn flat instead. */
  noStage: boolean;
  /** The order the shelf on show stands in, the orders it can be put in, and whose each of its records is. */
  sort: Sort;
  sorts: SortMode[];
  credits: Credits;
  /** Puts the shelves in an order; asked for the order they are in, turns it the other way round. */
  setSort(mode: SortMode): void;
  /** What the shelf on show can be asked (lib/music/filter.ts), how many answers are picked, and those in words. */
  facets: Facet[];
  narrowedBy: number;
  narrowedTo: string[];
  /** Picks an answer, or lets go of it; and lets go of them all. */
  toggleFilter(key: FacetKey, id: string): void;
  clearFilters(): void;
  /** Brings a release of the shelf on screen to the front. */
  bringToFront(index: number): void;
  /** A release on either shelf by its id; null when the shelves don't hold it. */
  find(kind: Kind, id: string): Release | null;
  /**
   * Where the visitor logs in with Spotify to hear `release` here, coming back to its page; null when it plays as
   * it is (the stand-in's, which the synthesiser plays, or a visitor already logged in, or not known yet).
   */
  signInFor(release: Release): string | null;
  /** The first load has shown the shop's mark (or has nothing to show): the header may come on. */
  greeted: boolean;
  /** The first load has played: copy may write itself in. */
  revealed: boolean;
  disconnect(): void;
  sceneRef: RefObject<DiscScene | null>;
  viewRef: RefObject<ViewHandle | null>;
  /** True while the shelf is being dragged. */
  draggingRef: RefObject<boolean>;
}

export const ShopContext = createContext<Shop | null>(null);

export function useShop(): Shop {
  const shop = useContext(ShopContext);
  if (!shop) throw new Error("useShop must be used inside the store's experience");
  return shop;
}

/*
 * The time, for "2 hr ago". Read through a store, not `Date.now()` in a render: the server and the browser's
 * first pass agree (0: no time yet), and it moves on by the minute after.
 */
let now = 0;
const clockListeners = new Set<() => void>();
let clockTimer: number | null = null;

function subscribeClock(listener: () => void) {
  clockListeners.add(listener);
  if (clockTimer === null) {
    now = Date.now();
    clockTimer = window.setInterval(() => {
      now = Date.now();
      clockListeners.forEach((l) => l());
    }, 60_000);
  }
  return () => {
    clockListeners.delete(listener);
    if (!clockListeners.size && clockTimer !== null) {
      window.clearInterval(clockTimer);
      clockTimer = null;
    }
  };
}

/** Milliseconds since the epoch, to the minute; 0 on the server and before the page has come alive. */
export function useNow(): number {
  return useSyncExternalStore(
    subscribeClock,
    () => now || (now = Date.now()),
    () => 0,
  );
}
