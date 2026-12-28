"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Detail } from "@/components/detail/Detail";
import { Deck } from "@/components/player/Deck";
import { PlayerSheet } from "@/components/player/PlayerSheet";
import { DiscScene, type DiscItem } from "@/components/three/DiscScene";
import { useGo } from "@/components/transitions/useGo";
import { ButtonLink } from "@/components/ui/Button";
import { dayTime } from "@/lib/format";
import { gsap, reducedMotion, ScrollTrigger } from "@/lib/gsap";
import { MOTION } from "@/lib/motion";
import { facetsOf, narrow, nearestLeft, sameFilters, toggle, UNFILTERED, writeFilters, type FacetKey, type Narrowed } from "@/lib/music/filter";
import { arrange, keepSort, readSort, SORTS, type Arranged } from "@/lib/music/sort";
import type { Catalog, Kind, Release, SortMode } from "@/lib/music/types";
import { onLeave } from "@/lib/pageTransition";
import { player } from "@/lib/player/store";
import { routeOf, SHELF_LABEL, type Route } from "@/lib/routes";
import { shelfOf, SITE } from "@/lib/site";
import { Highlights } from "./Highlights";
import { SIGNED_OUT, visitorLibrary } from "./library";
import { Nav } from "./Nav";
import { PageScrollbar } from "./PageScrollbar";
import { Preloader } from "./Preloader";
import { Shelf } from "./Shelf";
import { SmoothScroll, useLenis } from "./SmoothScroll";
import { shelfFilters, ShopContext, sortPref, type Plan, type Shop, type ViewHandle } from "./store";

/*
 * The shop, as one persistent experience. It lives in the store's layout (app/(store)/layout.tsx), so the 3D
 * stage, the header and the player stay while the address changes, and a move between a shelf and a release's
 * page is a flight of the same disc, not a reload. The pages under it add only metadata.
 *
 * What it draws is decided by the address (lib/routes.ts): a shelf (`/`, `/songs`) or a release
 * (`/album/<name>`, `/song/<name>`, the name being the release's slug on the shop's shelf, or an id). What is
 * on the shelves is the visitor's own Spotify library once it has answered and holds something; until then, and
 * for visitors without an account, the shop's own shelf, which the server sends with the page. A shelf stands in
 * an order (lib/music/sort.ts) and can be narrowed to some of its records (lib/music/filter.ts): its page, the
 * Index and the 3D row all show what is left of it.
 *
 * Whether the visitor is logged in, and their library, are kept in a store of their own (./library.ts). A library
 * that can't be read just now leaves them logged in, with the shelves they had: the shop says what is the matter.
 */

type Intro = "pending" | "running" | "done";

/** What the shop says about logging in with Spotify. */
const SAYS = {
  connected: "Logged in with Spotify.",
  denied: "Spotify login was cancelled.",
  failed: "Spotify could not be reached. Try again in a moment.",
  refused: "Spotify didn't let this account in: only accounts the shop's owner has added can log in for now.",
  held: "Spotify isn't letting this shop show your library yet: its owner's Premium hasn't come through. Try again later.",
  lapsed: "Your Spotify session has ended. Log in again to see your library and to listen.",
  unreachable: "Spotify isn't answering just now. You're still logged in: your library is read again as soon as it does.",
} as const;
/**
 * Spotify has asked to be left alone, until `until` if it said when (ms since the epoch; 0 when it didn't). What
 * it limits is what the shop asks of it for everybody it lets in, its owner too: the words say so, as logging in
 * again changes nothing.
 */
const saysLimited = (until: number) =>
  `Spotify limits this shop's requests, whoever is logged in. Your library is read again ${until ? `after ${dayTime(until)}` : "in a while"}. You're still logged in.`;
/** What is said only in passing: the rest takes longer to read, and stays longer. */
const BRIEF: readonly string[] = [SAYS.connected, SAYS.denied, SAYS.failed];
const KINDS: Kind[] = ["album", "song"];

const keyOf = (r: Route) => `${r.view}:${r.kind}:${r.id ?? ""}`;
const playingRelease = () => {
  const s = player.getState();
  return s.status === "playing" && s.release ? s.release.id : null;
};
const sheetOpen = () => player.getState().sheet;
// The plate of what is playing is up: something is loaded, or was a moment ago and is being put away.
const playerOut = () => player.getState().release !== null || player.getState().leaving !== null;
const playerSays = () => player.getState().notice;
const no = () => false;
const none = () => null;

/** What the stage was last told, to tell what has changed since. */
interface Staged {
  scene: DiscScene;
  items: DiscItem[];
  /** The whole shelf they were taken from. */
  shelf: Release[];
  routeKey: string;
  view: Route["view"];
  kind: Kind;
  leadId: string | null;
}

/**
 * Puts a new page at its top. An earlier sibling of the page itself, so its layout effect runs before anything
 * on the page measures where it is (the scroll-driven reveals, the stage).
 */
function ToTop({ page }: { page: string }) {
  const lenis = useLenis();
  const shownRef = useRef(page);
  useLayoutEffect(() => {
    if (shownRef.current === page) return;
    shownRef.current = page;
    window.scrollTo(0, 0);
    lenis?.scrollTo(0, { immediate: true, force: true });
  }, [page, lenis]);
  return null;
}

function Missing({ kind }: { kind: Kind }) {
  return (
    <section className="missing">
      <p className="eyebrow">Not on the shelf</p>
      <h1 className="heading-l">Nothing filed here</h1>
      <p className="paragraph-m">
        This {kind} isn&rsquo;t on the shelves. It may have been taken down, or it belongs to a Spotify library that isn&rsquo;t connected in this browser.
      </p>
      <ButtonLink href={shelfOf(kind)}>{`Back to the ${SHELF_LABEL[kind].toLowerCase()}`}</ButtonLink>
    </section>
  );
}

export function Experience({ catalog, signIn, lyrics, trailers, children }: { catalog: Catalog; signIn: boolean; lyrics: boolean; trailers: boolean; children: ReactNode }) {
  return (
    <SmoothScroll>
      <Shopfront catalog={catalog} signIn={signIn} lyrics={lyrics} trailers={trailers}>
        {children}
      </Shopfront>
    </SmoothScroll>
  );
}

function Shopfront({ catalog, signIn, lyrics, trailers, children }: { catalog: Catalog; signIn: boolean; lyrics: boolean; trailers: boolean; children: ReactNode }) {
  const pathname = usePathname();
  // An address calls one of the shop's records by its name (lib/music/slug.ts); everything here goes by ids.
  const resolve = useMemo(() => {
    const ids = new Map<string, string>();
    for (const r of [...catalog.albums, ...catalog.songs]) ids.set(`${r.kind}:${r.slug}`, r.id);
    return (at: Route): Route => (at.id === null ? at : { ...at, id: ids.get(`${at.kind}:${at.id}`) ?? at.id });
  }, [catalog]);
  const route = useMemo(() => resolve(routeOf(pathname)), [resolve, pathname]);
  const routeKey = keyOf(route);
  const kind = route.kind;
  const lenis = useLenis();
  const go = useGo();
  const keptSort = useSyncExternalStore(sortPref.subscribe, sortPref.get, sortPref.getServer);
  const chosen = useMemo(() => readSort(keptSort), [keptSort]);
  const picked = useSyncExternalStore(shelfFilters.subscribe, shelfFilters.get, shelfFilters.getServer);
  const sheet = useSyncExternalStore(player.subscribe, sheetOpen, no);
  const loaded = useSyncExternalStore(player.subscribe, playerOut, no);
  const playingId = useSyncExternalStore(player.subscribe, playingRelease, none);
  const notice = useSyncExternalStore(player.subscribe, playerSays, none);

  // Whether the visitor is logged in, and their library (./library.ts). Without a Spotify app there is none to ask for.
  const visitor = useSyncExternalStore(visitorLibrary.subscribe, visitorLibrary.get, visitorLibrary.getServer);
  const library = signIn ? visitor.library : SIGNED_OUT;
  const theirs = library?.connected ? library : null;
  const connected = theirs !== null;
  // The release in front of each shelf, by its id (an index would not survive another order).
  const [front, setFront] = useState<Record<Kind, string | null>>({ album: null, song: null });
  const [intro, setIntro] = useState<Intro>("pending");
  // The first load has shown the shop's mark: the header may come on.
  const [greeted, setGreeted] = useState(false);
  const [noStage, setNoStage] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  // What Spotify's sign-in said on the way back (`?spotify=`), read once.
  const [outcome] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("spotify")));

  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<DiscScene | null>(null);
  const viewRef = useRef<ViewHandle | null>(null);
  const draggingRef = useRef(false);
  const stagedRef = useRef<Staged | null>(null);
  const planRef = useRef<{ to: string; plan: Plan } | null>(null);

  /* ------------------------------------------------------------------ what is on the shelves */

  // The shop's own shelves, and the ones on show (the visitor's library, where it holds something), each put in
  // order: the visitor's choice where the shelf can be put in it, else the shelf's own (lib/music/sort.ts).
  const stocked = useMemo<Record<Kind, Arranged>>(
    () => ({ album: arrange(catalog.albums, chosen, false), song: arrange(catalog.songs, chosen, false) }),
    [catalog, chosen],
  );
  // By the lists themselves, not the library: the rest of it changing (what was played last) is no other shelf.
  const theirAlbums = theirs?.albums;
  const theirSongs = theirs?.songs;
  const shelved = useMemo<Record<Kind, Arranged>>(() => {
    if (!theirAlbums || !theirSongs) return stocked;
    return {
      album: theirAlbums.length ? arrange(theirAlbums, chosen, true) : stocked.album,
      song: theirSongs.length ? arrange(theirSongs, chosen, true) : stocked.song,
    };
  }, [theirAlbums, theirSongs, stocked, chosen]);
  const stock = useMemo<Record<Kind, Release[]>>(() => ({ album: stocked.album.list, song: stocked.song.list }), [stocked]);
  const shelves = useMemo<Record<Kind, Release[]>>(() => ({ album: shelved.album.list, song: shelved.song.list }), [shelved]);
  // Each shelf on show, asked what it can be narrowed by, and narrowed by what is picked of that.
  const narrowed = useMemo<Record<Kind, Narrowed>>(
    () => ({
      album: narrow(facetsOf(shelved.album.list, "album", shelved.album.credits), picked.album),
      song: narrow(facetsOf(shelved.song.list, "song", shelved.song.credits), picked.song),
    }),
    [shelved, picked],
  );
  const rows = narrowed[kind].list;

  // A shelf's page shows what is left of its shelf. A release's page belongs to the shelf that holds it: what is
  // left of the one on show, the whole of that one, or failing that the shop's own (a link to one of the shop's
  // records still opens for a visitor whose library is on the shelves).
  const list = useMemo(() => {
    if (route.view !== "detail") return rows;
    const holds = (shelf: Release[]) => shelf.some((r) => r.id === route.id);
    if (holds(rows)) return rows;
    const shown = shelves[kind];
    const own = stock[kind];
    return shown === own || holds(shown) || !holds(own) ? shown : own;
  }, [rows, shelves, stock, kind, route]);

  // A release that is opened is the one in front of its shelf from then on: going back, its disc flies home.
  if (route.view === "detail" && route.id && front[kind] !== route.id && shelves[kind].some((r) => r.id === route.id)) {
    setFront({ ...front, [kind]: route.id });
  }
  // A shelf narrowed until it no longer holds its disc in front brings round the nearest one it still does.
  const inFront = front[kind];
  if (route.view === "shelf" && inFront !== null && rows !== shelves[kind]) {
    const near = nearestLeft(shelves[kind], rows, inFront);
    if (near !== null && near !== inFront) setFront({ ...front, [kind]: near });
  }

  const leadId = route.view === "detail" ? route.id : front[kind];
  const lead = useMemo(() => Math.max(0, list.findIndex((r) => r.id === leadId)), [list, leadId]);
  // Where this page's release is in the Index: nowhere, when the shelf is narrowed past it.
  const current = useMemo(() => (route.view === "shelf" ? lead : rows.findIndex((r) => r.id === route.id)), [route, lead, rows]);
  const release = route.view === "detail" && list[lead]?.id === route.id ? list[lead] : null;
  const nextIndex = release && list.length > 1 ? (lead + 1) % list.length : -1;
  const next = nextIndex >= 0 ? list[nextIndex] : null;
  // Not on a shelf: said only once the visitor's library has had its say.
  const missing = route.view === "detail" && !release && library !== null;
  const items = useMemo<DiscItem[]>(() => list.map((r) => ({ id: r.id, cover: r.cover })), [list]);

  const byId = useMemo(() => {
    const map = new Map<string, Release>();
    for (const k of KINDS) {
      for (const r of stock[k]) map.set(`${k}:${r.id}`, r);
      for (const r of shelves[k]) map.set(`${k}:${r.id}`, r);
    }
    return map;
  }, [stock, shelves]);

  // An address that calls one of the shop's records by its id (a link from before they had names) is put right,
  // without going anywhere.
  useEffect(() => {
    if (route.view !== "detail") return;
    const own = stock[kind].find((r) => r.id === route.id);
    if (own && routeOf(pathname).id !== own.slug) window.history.replaceState(null, "", `${own.href}${window.location.search}${window.location.hash}`);
  }, [stock, kind, route, pathname]);

  // A shelf's address says how it is narrowed, so that it can be passed on and come back to; and what was picked
  // is let go of where the shelf can't take it. Not before the visitor's library has had its say (what was
  // picked may be an answer of its own), nor on a pass that is behind what is kept.
  useEffect(() => {
    if (library === null || shelfFilters.get() !== picked) return;
    const settled = narrowed[kind].picked;
    if (!sameFilters(picked[kind], settled)) {
      shelfFilters.set(kind, settled);
      return;
    }
    if (route.view !== "shelf") return;
    const url = new URL(window.location.href);
    if (writeFilters(url.searchParams, settled)) window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [library, picked, narrowed, kind, route]);

  /* ------------------------------------------------------------------ the stage */

  const onLead = useEffectEvent((index: number) => {
    if (route.view !== "shelf") return;
    const id = list[index]?.id;
    if (id) setFront((f) => (f[kind] === id ? f : { ...f, [kind]: id }));
  });
  const onOpen = useEffectEvent((index: number) => {
    const opened = list[index];
    if (opened) go(opened.href);
  });

  // Made once, for the whole visit.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let scene: DiscScene;
    try {
      scene = new DiscScene(canvas, { onLead: (i) => onLead(i), onOpen: (i) => onOpen(i), onDrag: (on) => void (draggingRef.current = on) }, reducedMotion());
    } catch (e) {
      // No WebGL: the discs are drawn flat instead (`.fallback-disc`).
      console.error("[stage] the 3D stage could not be made:", e);
      const timer = window.setTimeout(() => setNoStage(true), 0);
      return () => window.clearTimeout(timer);
    }
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      if (sceneRef.current === scene) sceneRef.current = null;
    };
  }, []);

  // After every render: tells the stage where the page has put things and, when the page or what is on its
  // shelf has changed, how to get from the one to the other.
  useLayoutEffect(() => {
    const scene = sceneRef.current;
    const root = rootRef.current;
    if (!scene || !root) return;
    const was = stagedRef.current?.scene === scene ? stagedRef.current : null;
    const leadIs = items[lead]?.id ?? null;
    stagedRef.current = { scene, items, shelf: shelves[kind], routeKey, view: route.view, kind, leadId: leadIs };

    const place = () => {
      scene.setShelf(root.querySelector<HTMLElement>("[data-shelf]"), root.querySelector<HTMLElement>("[data-shelf-anchor]"));
      scene.setSlots(root.querySelector<HTMLElement>('[data-disc-slot="hero"]'), root.querySelector<HTMLElement>('[data-disc-slot="next"]'), nextIndex);
      // Under the player's sheet nothing of the shelf is seen: its disc need not turn there.
      scene.setPlaying(sheet ? null : playingId);
    };

    // The first load.
    if (!was) {
      scene.setItems(items, lead);
      scene.setView(route.view, true);
      place();
      if (intro === "pending") scene.beginPreload();
      return;
    }

    const restocked = was.items !== items;
    if (was.routeKey === routeKey) {
      // The same page with something else on its shelf. Narrowed or widened, what stays keeps its place in the
      // row; another order, or the visitor's library arriving, is another shelf, and is turned over.
      if (restocked) {
        if (route.view !== "shelf") scene.setItems(items, lead);
        else if (was.shelf === shelves[kind]) scene.redealItems(items, lead);
        else void scene.swapItems(items, lead);
      }
      place();
      return;
    }

    // Another page. A link said how it would cross (`leave`, below); back and forward say nothing, and are
    // crossed by the look of it.
    if (mainRef.current) gsap.set(mainRef.current, { clearProps: "opacity,visibility" });
    const planned = planRef.current?.to === routeKey ? planRef.current.plan : null;
    planRef.current = null;
    const sameDisc = !restocked && was.kind === kind && was.leadId !== null && was.leadId === leadIs;
    const plan: Plan = planned ?? (was.view !== route.view && sameDisc ? "flight" : "flip");
    if (plan === "flight" && sameDisc) {
      scene.setLead(lead, true);
      scene.setView(route.view);
    } else if (plan === "next" && !restocked && was.view === "detail" && route.view === "detail") {
      // The disc that waited at the last page's end is this page's: it flies up to its place.
      scene.setLead(lead, true);
    } else if (plan === "pick" && release && was.view === "detail") {
      // So is the disc that came out of a row of the last page, whichever shelf it is on.
      if (restocked) scene.setItems(items, lead);
      else scene.setLead(lead, true);
      void scene.land();
    } else {
      if (restocked) scene.setItems(items, lead);
      else scene.setLead(lead, true);
      scene.setView(route.view, true);
      void scene.flipIn();
    }
    place();
  });

  // How the page on screen is left for another (lib/pageTransition.ts): the plan is chosen here, each view plays
  // its own copy out, and the stage does its part.
  const leave = useEffectEvent(async (href: string, from: Element | null) => {
    const to = resolve(routeOf(href));
    // The same release under its other address: there is nothing to leave.
    if (keyOf(to) === routeKey) return;
    const scene = sceneRef.current;
    const slot = rootRef.current?.querySelector('[data-disc-slot="next"]');
    let plan: Plan = "flip";
    if (to.kind === kind) {
      if (route.view === "shelf" && to.view === "detail" && to.id === list[lead]?.id) plan = "flight";
      else if (route.view === "detail" && to.view === "shelf" && release && list === rows) plan = "flight";
      else if (route.view === "detail" && to.view === "detail" && next && to.id === next.id && slot && slot.getBoundingClientRect().top < window.innerHeight) plan = "next";
    }
    // A release named by a row that shows its sleeve (`data-sleeve`): its disc comes out of it and goes to where
    // the page's head will be, to wait for its page there.
    if (plan === "flip" && route.view === "detail" && to.view === "detail" && to.id) {
      const sleeve = from?.querySelector<HTMLElement>("[data-sleeve]");
      const picked = sleeve ? byId.get(`${to.kind}:${to.id}`) : undefined;
      if (sleeve && picked && scene?.call(picked.cover, sleeve)) plan = "pick";
    }
    planRef.current = { to: keyOf(to), plan };

    const jobs: (PromiseLike<unknown> | null | undefined)[] = [];
    // Read well past the shelf, its copy is out of sight: the page dims instead.
    if (route.view === "shelf" && window.scrollY > window.innerHeight * 0.7 && mainRef.current && !reducedMotion()) {
      jobs.push(gsap.to(mainRef.current, { autoAlpha: 0, duration: MOTION.transitions.fade, ease: "power1.in" }).then());
    } else {
      jobs.push(viewRef.current?.leave(plan));
    }
    if (plan === "flight" && route.view === "shelf") scene?.press();
    if (plan === "flip" || plan === "pick") jobs.push(scene?.flipOut());
    await Promise.all(jobs);
  });
  useEffect(() => onLeave((href, from) => leave(href, from)), []);

  /* ------------------------------------------------------------------ the visitor's library */

  // Asked for once, however often this is set up again (the store sees to that); back from Spotify's sign-in,
  // whatever the tab had kept is of the session before.
  useEffect(() => {
    if (signIn) visitorLibrary.begin(outcome === "connected");
  }, [signIn, outcome]);

  // Logged in for as long as the site says so: a library that can't be read just now takes nothing from the player.
  useEffect(() => {
    player.setConnected(connected);
  }, [connected]);

  // Back from Spotify's sign-in: tidy the address.
  useEffect(() => {
    if (!outcome) return;
    const url = new URL(window.location.href);
    if (url.searchParams.has("spotify")) {
      url.searchParams.delete("spotify");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, [outcome]);

  // And say how it went. What ended a session, or keeps the library from being read, is said whenever it happens;
  // a sign-in that went through, once the library has answered, as only that says whether Spotify let the account in.
  const { ended, trouble, until } = visitor;
  const says = useMemo(() => {
    if (!signIn) return null;
    if (ended) return ended === "refused" ? SAYS.refused : SAYS.lapsed;
    if (trouble === "held") return SAYS.held;
    if (trouble === "limited") return saysLimited(until);
    if (trouble === "unreachable") return SAYS.unreachable;
    if (outcome === "connected") return library === null ? null : connected ? SAYS.connected : SAYS.failed;
    if (outcome === "denied") return SAYS.denied;
    return outcome ? SAYS.failed : null;
  }, [signIn, ended, trouble, until, outcome, library, connected]);
  // A word stays its time once it is up, whatever becomes of what it was about. And how a sign-in went is said
  // once: it is no news again when a notice after it has gone, or when they log out.
  const hideRef = useRef(0);
  const toldRef = useRef(false);
  useEffect(() => {
    if (!says) return;
    const brief = BRIEF.includes(says);
    if (brief && toldRef.current) return;
    const show = window.setTimeout(() => {
      if (brief) toldRef.current = true;
      setToast(says);
      window.clearTimeout(hideRef.current);
      hideRef.current = window.setTimeout(() => setToast(null), brief ? 7000 : 10_000);
    }, 900);
    return () => window.clearTimeout(show);
  }, [says]);

  /* ------------------------------------------------------------------ the first load */

  const ready = useCallback(async () => {
    // Until it is known who is here, and their library has answered one way or another; but not for long.
    if (signIn) await Promise.race([visitorLibrary.settled(), new Promise((r) => window.setTimeout(r, 3500))]);
    // The visitor's shelf, if there is one, is on the stage a frame or two after it has answered.
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    await sceneRef.current?.whenReady();
  }, [signIn]);
  const greet = useCallback(() => setGreeted(true), []);
  const begin = useCallback(() => setIntro((i) => (i === "pending" ? "running" : i)), []);
  const end = useCallback(() => setIntro("done"), []);
  // The oldest record on the shop's shelf: the first load counts the years from it (0 when no date can be read).
  const since = useMemo(() => {
    let first = 0;
    for (const r of kind === "album" ? catalog.albums : catalog.songs) {
      const year = Number.parseInt(r.releaseDate.slice(0, 4), 10);
      if (year > 999 && (!first || year < first)) first = year;
    }
    return first;
  }, [catalog, kind]);

  // Until the count is done the page holds still.
  useLayoutEffect(() => {
    if (intro !== "pending") return;
    const html = document.documentElement;
    html.setAttribute("data-lock", "");
    lenis?.stop();
    return () => {
      html.removeAttribute("data-lock");
      lenis?.start();
    };
  }, [intro, lenis]);

  useEffect(() => {
    if (intro === "done") return;
    // A shelf's count has set its stage off already (asked twice, it fans once); a release's disc turns in here.
    if (intro === "running") void sceneRef.current?.fanPreload();
    // The count says when it has gone; a first load that never finishes must not keep the shop shut.
    const timer = window.setTimeout(() => setIntro(intro === "pending" ? "running" : "done"), intro === "pending" ? 10_000 : 1600);
    return () => window.clearTimeout(timer);
  }, [intro]);

  // The page grows and shrinks as things arrive (pictures, the library): the scroll-driven reveals are measured again.
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    let height = main.offsetHeight;
    let timer = 0;
    const observer = new ResizeObserver(() => {
      if (main.offsetHeight === height) return;
      height = main.offsetHeight;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => ScrollTrigger.refresh(), 200);
    });
    observer.observe(main);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  /* ------------------------------------------------------------------ what the parts inside may do */

  const sort = shelved[kind].sort;
  const setSort = useCallback(
    (mode: SortMode) => {
      // Asked for the order it is in, the shelf turns round.
      const dir = mode === sort.mode ? (sort.dir === "asc" ? "desc" : "asc") : (SORTS.find((s) => s.mode === mode)?.dir ?? "desc");
      sortPref.set(keepSort({ mode, dir }));
      // Another order starts from its first disc.
      setFront({ album: null, song: null });
    },
    [sort],
  );

  // The disc in front of a shelf is held on to while the shelf is narrowed: it stays there for as long as the
  // shelf still holds it.
  const held = route.view === "shelf" ? (list[lead]?.id ?? null) : null;
  const toggleFilter = useCallback(
    (key: FacetKey, id: string) => {
      if (held) setFront((f) => (f[kind] === held ? f : { ...f, [kind]: held }));
      shelfFilters.set(kind, toggle(narrowed[kind].picked, key, id));
    },
    [held, kind, narrowed],
  );
  const clearFilters = useCallback(() => {
    if (held) setFront((f) => (f[kind] === held ? f : { ...f, [kind]: held }));
    shelfFilters.set(kind, UNFILTERED);
  }, [held, kind]);

  const bringToFront = useCallback(
    (index: number) => {
      const scene = sceneRef.current;
      const id = list[index]?.id;
      // The stage says when its row has come round; where nothing glides, there is nothing to wait for.
      if (id && (!scene || reducedMotion())) setFront((f) => ({ ...f, [kind]: id }));
      scene?.setLead(index);
      if (window.scrollY < 4) return;
      if (lenis) lenis.scrollTo(0);
      else window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
    },
    [list, kind, lenis],
  );

  const find = useCallback((k: Kind, id: string) => byId.get(`${k}:${id}`) ?? null, [byId]);

  const disconnect = useCallback(() => visitorLibrary.logOut(), []);

  const revealed = intro !== "pending";
  const headerOn = greeted || revealed;
  const mine = connected && shelves[kind] !== stock[kind] && list !== stock[kind];
  const { sorts, credits } = shelved[kind];
  const { facets, count: narrowedBy, words: narrowedTo } = narrowed[kind];
  const shop = useMemo<Shop>(
    () => ({
      path: pathname,
      route,
      signIn,
      lyrics,
      trailers,
      library,
      shelves,
      list,
      lead,
      rows,
      current,
      mine,
      noStage,
      sort,
      sorts,
      credits,
      setSort,
      facets,
      narrowedBy,
      narrowedTo,
      toggleFilter,
      clearFilters,
      bringToFront,
      find,
      greeted: headerOn,
      revealed,
      disconnect,
      sceneRef,
      viewRef,
      draggingRef,
    }),
    [
      pathname,
      route,
      signIn,
      lyrics,
      trailers,
      library,
      shelves,
      list,
      lead,
      rows,
      current,
      mine,
      noStage,
      sort,
      sorts,
      credits,
      setSort,
      facets,
      narrowedBy,
      narrowedTo,
      toggleFilter,
      clearFilters,
      bringToFront,
      find,
      headerOn,
      revealed,
      disconnect,
    ],
  );

  return (
    <ShopContext value={shop}>
      <div
        className="experience"
        ref={rootRef}
        data-intro={intro}
        data-view={route.view}
        data-kind={kind}
        data-sheet={sheet ? "" : undefined}
        data-player={loaded ? "" : undefined}
        data-missing={missing ? "" : undefined}
        data-no-stage={noStage ? "" : undefined}
      >
        <ToTop page={routeKey} />
        <canvas className="stage" ref={canvasRef} aria-hidden />
        <Nav />
        <PageScrollbar />
        <main ref={mainRef}>
          {route.view === "shelf" ? (
            <>
              <Shelf key={kind} />
              <Highlights key={`highlights:${kind}`} />
            </>
          ) : release ? (
            <Detail key={`${kind}:${release.id}`} release={release} next={next} />
          ) : missing ? (
            <Missing kind={kind} />
          ) : null}
        </main>
        <PlayerSheet />
        <Deck />
        {intro === "done" ? null : (
          <Preloader counted={route.view === "shelf"} label={`${SITE.name} ${SHELF_LABEL[kind]}`} since={since} ready={ready} onGreet={greet} onDone={begin} onGone={end} />
        )}
        {/* A word from the shop, or failing that from the player (a new one comes in afresh). A longer word from
            the player goes first: a press asked for it, and it takes longer to read. */}
        {notice?.long || (notice && !toast) ? (
          <p className="toast" role="status" key={notice.id} data-long={notice.long || undefined}>
            {notice.text}
          </p>
        ) : toast ? (
          <p className="toast" role="status">
            {toast}
          </p>
        ) : null}
        <div className="grain" aria-hidden />
        {children}
      </div>
    </ShopContext>
  );
}
