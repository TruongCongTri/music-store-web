"use client";

import { endSession, fetchLibrary, forgetSession, onSessionAnew, onSessionEnded, sessionToken, signOut, TIMER_AT_MOST_MS } from "@/lib/api/browser";
import { isApiError } from "@/lib/api/errors";
import type { ArtistRef, Library, LibraryPart, Listen, Release, Resume, TrackRow } from "@/lib/music/types";

/*
 * The visitor's own library, as the page holds it: asked for once the site has said that somebody is logged in,
 * and read by the experience with `useSyncExternalStore`. It is kept outside the components, so that it is asked
 * for once however often they are set up again.
 *
 * Whether somebody is logged in is GET /api/auth/token's to say, and nothing else's (lib/api/browser.ts). A
 * library that can't be read (Spotify not answering, a rate limit, a quota spent) says nothing of the session: the
 * visitor stays logged in, the page keeps the library it has, says what is the matter, and asks again later.
 *
 * The library is also kept for the tab (sessionStorage), so that a page loaded again shows it at once and doesn't
 * ask Spotify again for what it gave minutes ago: every read is up to eleven requests against the app's quota.
 * For five minutes a copy is taken as it is; older, it is shown while Spotify is asked again; after a day it is
 * thrown away. Spotify lets what it gives be cached for a while, for performance, and no longer (docs/api.md,
 * "The cache"). Logging out, the session's end, a session made anew after Spotify had ended it, and anybody logging
 * in or out in another tab all forget it.
 */

/** Why the library on show may not be what Spotify has now: it doesn't answer, it asked to be left alone, or it refuses the app itself. */
export type Trouble = "unreachable" | "limited" | "held";

export interface Visitor {
  /** The visitor's own library; null until it is known whether anybody is logged in. `connected: false` when nobody is. */
  library: Library | null;
  /** What keeps the library from being read just now; null when nothing does. The visitor is logged in all the same. */
  trouble: Trouble | null;
  /** While `limited`: when Spotify is asked again, in ms since the epoch; 0 when it didn't say. */
  until: number;
  /** A session that was here is over: Spotify turned the account away (`refused`), or no longer takes the session (`lapsed`). */
  ended: "refused" | "lapsed" | null;
}

export const SIGNED_OUT: Library = { connected: false, profile: null, albums: [], songs: [], recent: [], resume: null };
/** Logged in, with nothing read: the shop's shelves stand in. */
const UNREAD: Library = { ...SIGNED_OUT, connected: true };
const UNKNOWN: Visitor = { library: null, trouble: null, until: 0, ended: null };

/** The library as the tab keeps it, what Spotify asked to be left alone until, and the mark of the session they belong to. */
const COPY = "my-collection:library";
const WAIT = "my-collection:library-wait";
const MARK = "my-collection:session";
/** Changed whenever a `Release` is: a copy of another make is not read. */
const MAKE = 1;
const FRESH_MS = 5 * 60_000;
const KEPT_AT_MOST_MS = 24 * 60 * 60_000;
/** How long after a read that failed the next is tried: later each time, and then every half-hour. `online` tries at once. */
const RETRY_MS = [15_000, 60_000, 5 * 60_000, 15 * 60_000, 30 * 60_000];

const said = (e: unknown) => (e instanceof Error ? e.message : e);
const saysSignedOut = (e: unknown) => isApiError(e) && e.code === "SIGNED_OUT";

/* ---- What the tab keeps ---- */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const has = (v: Record<string, unknown>, type: "string" | "number" | "boolean", keys: readonly string[]) => keys.every((k) => typeof v[k] === type);
const textOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";

const isArtistRef = (v: unknown): v is ArtistRef => isRecord(v) && has(v, "string", ["id", "name"]);
const isTrack = (v: unknown): v is TrackRow =>
  isRecord(v) &&
  has(v, "string", ["id", "uri", "title"]) &&
  has(v, "number", ["durationMs", "number", "disc"]) &&
  has(v, "boolean", ["explicit", "playable"]) &&
  Array.isArray(v.artists) &&
  v.artists.every(isArtistRef);

/** A release as the page takes it for granted everywhere: what a copy has to be before it is put on a shelf. */
function isRelease(v: unknown): v is Release {
  if (!isRecord(v) || (v.kind !== "album" && v.kind !== "song")) return false;
  if (!has(v, "string", ["id", "uri", "slug", "href", "title", "releaseDate", "year", "cover", "coverSmall", "albumType", "externalUrl"])) return false;
  if (!has(v, "number", ["durationMs", "trackCount", "discs"])) return false;
  if (![v.label, v.barcode, v.isrc, v.restricted, v.addedAt].every(textOrNull)) return false;
  if (v.album !== null && !(isRecord(v.album) && has(v.album, "string", ["id", "title"]) && has(v.album, "number", ["trackCount"]))) return false;
  const { artists, pictures, copyrights, tracks } = v;
  return (
    Array.isArray(artists) &&
    artists.every(isArtistRef) &&
    Array.isArray(tracks) &&
    tracks.every(isTrack) &&
    Array.isArray(pictures) &&
    pictures.every((p) => isRecord(p) && has(p, "string", ["url", "kind"]) && has(p, "number", ["width", "height"])) &&
    Array.isArray(copyrights) &&
    copyrights.every((c) => isRecord(c) && (c.type === "C" || c.type === "P") && typeof c.text === "string")
  );
}

const isListen = (v: unknown): v is Listen => isRecord(v) && typeof v.playedAt === "string" && isRelease(v.song);
const isResume = (v: unknown): v is Resume => isRecord(v) && typeof v.positionMs === "number" && textOrNull(v.contextUri) && isRelease(v.song);
const isProfile = (v: unknown): v is NonNullable<Library["profile"]> => isRecord(v) && typeof v.name === "string" && textOrNull(v.image);

/** A library out of what the tab kept, or null when that is not one. */
function libraryFrom(v: unknown): Library | null {
  if (!isRecord(v) || v.connected !== true) return null;
  const { profile, albums, songs, recent, resume } = v;
  if (profile !== null && !isProfile(profile)) return null;
  if (resume !== null && !isResume(resume)) return null;
  if (!Array.isArray(albums) || !albums.every(isRelease) || !Array.isArray(songs) || !songs.every(isRelease)) return null;
  if (!Array.isArray(recent) || !recent.every(isListen)) return null;
  return { connected: true, profile, albums, songs, recent, resume };
}

/** The mark of the session the tab's copy belongs to: another whenever anybody logs in or out, in any tab. */
function mark(): string {
  try {
    return window.localStorage.getItem(MARK) ?? "";
  } catch {
    // Storage is blocked: there is one session as far as this tab can tell.
    return "";
  }
}

function remark() {
  try {
    window.localStorage.setItem(MARK, String(Date.now()));
  } catch {
    /* other tabs find out when they next ask */
  }
}

function hasCopy(): boolean {
  try {
    return window.sessionStorage.getItem(COPY) !== null;
  } catch {
    return false;
  }
}

/**
 * The library the tab kept and when it was read, if it is this session's, not too old, and whole. A copy that
 * isn't is thrown away.
 */
function readCopy(): { library: Library; at: number } | null {
  let raw: string | null;
  try {
    raw = window.sessionStorage.getItem(COPY);
  } catch {
    // Storage is blocked: nothing was kept.
    return null;
  }
  if (raw === null) return null;
  try {
    const kept: unknown = JSON.parse(raw);
    if (isRecord(kept) && kept.make === MAKE && kept.mark === mark() && typeof kept.at === "number") {
      const age = Date.now() - kept.at;
      const library = age >= 0 && age < KEPT_AT_MOST_MS ? libraryFrom(kept.library) : null;
      if (library) return { library, at: kept.at };
    }
  } catch {
    /* it holds something else */
  }
  forgetCopy();
  return null;
}

function writeCopy(library: Library) {
  try {
    window.sessionStorage.setItem(COPY, JSON.stringify({ make: MAKE, mark: mark(), at: Date.now(), library }));
  } catch (e) {
    // Too large for the tab's storage, or storage is blocked: it is read from Spotify on every page, as before.
    console.warn("[library] could not be kept for the tab:", e instanceof Error ? e.name : e);
    forgetCopy();
  }
}

function forgetCopy() {
  try {
    window.sessionStorage.removeItem(COPY);
  } catch {
    /* nothing was kept */
  }
}

/** Until when Spotify asked to be left alone, as the tab kept it; 0 when it didn't, or that is past. */
function readWait(): number {
  try {
    const until = Number(window.sessionStorage.getItem(WAIT));
    return until > Date.now() ? until : 0;
  } catch {
    return 0;
  }
}

function writeWait(until: number) {
  try {
    if (until) window.sessionStorage.setItem(WAIT, String(until));
    else window.sessionStorage.removeItem(WAIT);
  } catch {
    /* asked again on the next page, then */
  }
}

/* ---- The store ---- */

const listeners = new Set<() => void>();
let state = UNKNOWN;
let begun = false;
/** What `state.library` holds was read from Spotify (now, or for the copy): its parts stand in for ones Spotify won't give. */
let known = false;
/** Counts the askings: one that a later has overtaken (somebody logged in or out in another tab) is dropped. */
let askings = 0;
let tries = 0;
let retryTimer = 0;
let retrying = false;
let onlineHeard = false;
/** What becomes of the session is another tab's doing: nothing is said of it here. */
let quiet = false;
let answeredOnce = false;
let tellAnswered: (() => void) | null = null;
let whenAnswered: Promise<void> | null = null;

function set(patch: Partial<Visitor>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function answered() {
  answeredOnce = true;
  tellAnswered?.();
  tellAnswered = null;
}

/** The library on show while Spotify can't be read: the one in hand, or failing that an empty one of a visitor who is logged in. */
const inHand = () => (state.library?.connected ? state.library : UNREAD);

/** Nobody is logged in (any more). `how`: what ended a session that was here, if one was. */
function nobody(how: Visitor["ended"]) {
  window.clearTimeout(retryTimer);
  retrying = false;
  known = false;
  tries = 0;
  forgetCopy();
  writeWait(0);
  if (state.library !== null && !state.library.connected && state.ended === (how ?? state.ended)) return answered();
  set({ library: SIGNED_OUT, trouble: null, until: 0, ended: how ?? state.ended });
  answered();
}

/**
 * Asks again later: at `until` when Spotify said when, else a longer while after each try that failed. A wait of
 * more than a day is looked at again after a day: the tab knows until when, and asks Spotify no sooner.
 */
function retry(until = 0) {
  const wait = until ? Math.max(1000, until - Date.now() + 1000) : RETRY_MS[Math.min(tries, RETRY_MS.length - 1)];
  tries += 1;
  window.clearTimeout(retryTimer);
  retrying = true;
  retryTimer = window.setTimeout(() => void ask(), Math.min(wait, TIMER_AT_MOST_MS));
  if (!onlineHeard) {
    onlineHeard = true;
    // Back on a network, what could not be reached is asked for at once. A wait that Spotify set is waited out.
    window.addEventListener("online", () => {
      if (retrying && state.trouble !== "limited") void ask();
    });
  }
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * A library just read, put together with the one in hand. A part that is as it was stays the very list it was, so
 * that nothing which shows it is set up again (a shelf is turned over when its list is another). A part Spotify
 * would not give just now (`leftOut`) is the one in hand. `whole`: no part is missing.
 */
function settle(next: Library, was: Library | null): { library: Library; whole: boolean } {
  const out = new Set<string>(next.leftOut ?? []);
  if (!was) return { library: next, whole: out.size === 0 };
  const part = <K extends LibraryPart | "profile">(key: K): Library[K] => {
    if (out.has(key)) return was[key];
    return same(was[key], next[key]) ? was[key] : next[key];
  };
  const library: Library = { connected: true, profile: part("profile"), albums: part("albums"), songs: part("songs"), recent: part("recent"), resume: part("resume") };
  const unchanged = (["profile", "albums", "songs", "recent", "resume"] as const).every((key) => library[key] === was[key]);
  return { library: unchanged ? was : library, whole: true };
}

/** The library has been read. */
function take(next: Library) {
  const { library, whole } = settle(next, known ? state.library : null);
  known = true;
  writeWait(0);
  // Only a whole library is kept for the tab: one with a part missing is asked for again on the next page.
  if (whole) writeCopy(library);
  if (!whole) console.error("[library] Spotify gave only part of the library:", (next.leftOut ?? []).join(", "));
  if (library !== state.library || state.trouble !== (whole ? null : "unreachable") || state.ended) {
    set({ library, trouble: whole ? null : "unreachable", until: 0, ended: null });
  }
  if (whole) tries = 0;
  // A part that is missing is asked for once more, soon; after that, by the page that is loaded next.
  else if (tries === 0) retry(Date.now() + RETRY_MS[1]);
  else tries = 0;
}

/** The library could not be read. */
function fail(e: unknown) {
  console.error("[library] could not be read:", said(e));
  // Said by the token route too (lib/api/browser.ts): the session is over.
  if (saysSignedOut(e)) return nobody(quiet ? null : "lapsed");
  // Spotify turned the account away, and the route signed it out: nothing more is asked with it.
  if (isApiError(e) && e.code === "SPOTIFY_ACCOUNT_REFUSED") {
    endSession();
    return nobody("refused");
  }
  // Spotify refusing the shop itself (its owner's Premium not seen yet) is asked about again on the next page.
  if (isApiError(e) && e.ownerPremium) return set({ library: inHand(), trouble: "held", until: 0, ended: null });
  if (isApiError(e) && e.status === 429) {
    // Asked to be left alone: until when is kept for the tab, so that a page loaded again doesn't ask either.
    const until = e.waitMs ? Date.now() + e.waitMs : 0;
    writeWait(until);
    set({ library: inHand(), trouble: "limited", until, ended: null });
    return retry(until);
  }
  set({ library: inHand(), trouble: "unreachable", until: 0, ended: null });
  retry();
}

/** Asks whether anybody is logged in, and then for their library, unless the tab has kept one that will do. */
async function ask(): Promise<void> {
  window.clearTimeout(retryTimer);
  retrying = false;
  const asking = ++askings;
  const overtaken = () => asking !== askings;
  try {
    await sessionToken();
  } catch (e) {
    if (overtaken()) return;
    // Nobody is: how a session that was here ended has been said already, as the token route answered (`begin`).
    if (saysSignedOut(e)) return nobody(null);
    // Neither the site nor Spotify's account service could say. What the tab kept is on show meanwhile; a token that
    // could not be renewed (502) is at least somebody's, so they are logged in.
    console.error("[library] whether anybody is logged in could not be asked:", said(e));
    const kept = known ? null : readCopy();
    if (kept) known = true;
    const library = kept?.library ?? (state.library?.connected || (isApiError(e) && e.status === 502) ? inHand() : null);
    if (library) set({ library, trouble: "unreachable", until: 0, ended: null });
    retry();
    return answered();
  }
  if (overtaken()) return;
  // Somebody is logged in. What the tab kept of their library is on show at once.
  const kept = known ? null : readCopy();
  if (kept) {
    known = true;
    set({ library: kept.library, trouble: null, until: 0, ended: null });
    if (Date.now() - kept.at < FRESH_MS) return answered();
  }
  const wait = readWait();
  if (wait) {
    // Spotify asked to be left alone until then, on an earlier page of this tab's.
    set({ library: inHand(), trouble: "limited", until: wait, ended: null });
    retry(wait);
    return answered();
  }
  try {
    const mine = await fetchLibrary();
    if (overtaken()) return;
    take(mine);
  } catch (e) {
    if (overtaken()) return;
    fail(e);
  }
  answered();
}

/** Somebody has logged in or out in another of the visitor's tabs: what this one knew is another session's. */
function onStorage(e: StorageEvent) {
  if ((e.key !== MARK && e.key !== null) || !begun) return;
  forgetSession();
  forgetCopy();
  writeWait(0);
  known = false;
  tries = 0;
  quiet = true;
  void ask().finally(() => {
    quiet = false;
  });
}

export const visitorLibrary = {
  subscribe(listener: () => void) {
    if (!listeners.size) window.addEventListener("storage", onStorage);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) window.removeEventListener("storage", onStorage);
    };
  },
  get: () => state,
  /** What the server renders, and the browser's first pass over it: not yet known. */
  getServer: () => UNKNOWN,
  /**
   * Begins, once: asks whether anybody is logged in, and for their library. `back`: the page has just come back
   * from Spotify's sign-in, so whatever the tab kept is of a session before this one.
   */
  begin(back: boolean) {
    if (begun) return;
    begun = true;
    if (back) {
      forgetCopy();
      writeWait(0);
      remark();
    }
    // The site saying that nobody is signed in (any more), whenever it does: at the first asking, or hours in.
    onSessionEnded(() => nobody(!quiet && (state.library?.connected || hasCopy()) ? "lapsed" : null));
    // A session that Spotify had ended, made anew without the visitor (lib/api/browser.ts): it is whoever is signed
    // in to Spotify in this browser now. What the tab kept is of the session before, so the library is read again,
    // here and in the visitor's other tabs; what is as it was stays where it is (`settle`).
    onSessionAnew(() => {
      forgetCopy();
      remark();
      void ask();
    });
    void ask();
  },
  /** Resolves once the first asking has been answered, one way or another: the first load waits for it. */
  settled(): Promise<void> {
    whenAnswered ??= new Promise<void>((resolve) => {
      if (answeredOnce) resolve();
      else tellAnswered = resolve;
    });
    return whenAnswered;
  },
  /** Logs out: the tokens are forgotten here and on the server, and so is what the tab kept. */
  logOut() {
    askings += 1;
    window.clearTimeout(retryTimer);
    retrying = false;
    known = false;
    forgetCopy();
    writeWait(0);
    signOut()
      .catch((e: unknown) => console.error("[library] sign-out failed:", said(e)))
      .finally(() => {
        remark();
        set({ library: SIGNED_OUT, trouble: null, until: 0, ended: null });
      });
  },
};
