import type {
  ApiItem,
  DeviceInfo,
  DeviceRequest,
  Lyrics,
  LyricsQuery,
  PlaybackInfo,
  PlayRequest,
  QueueAdded,
  QueuedTrack,
  QueueRequest,
  RepeatRequest,
  SeekRequest,
  SessionAnswer,
  ShuffleRequest,
  TracksPage,
  Trailer,
  TrailerQuery,
  TransferRequest,
  VolumeRequest,
} from "./contracts";
import { SITE_API, TOKEN_RENEWED_AHEAD_MS } from "./endpoints";
import { ApiError, problemOf, waitAsked } from "./errors";
import type { Artist, Library, Release } from "@/lib/music/types";

/*
 * The browser's calls to this site's own API routes (never to Spotify's Web API, which the server calls), and
 * the little caches made of them.
 *
 * What is the visitor's own goes with their session, which the browser knows through GET /api/auth/token alone
 * (its cookies are httpOnly). That route is where a token is renewed and where a session ends, so it is asked one
 * request at a time, in this tab and across the visitor's others, and before anything else that needs a token
 * which is running out. The token is asked for again minutes before its end, while the one in hand still works;
 * if that can't be done (offline, Spotify not answering) it is tried again, and nothing is taken to be over. Only
 * the route answering that nobody is signed in ends the session here; and where it says that the session Spotify
 * has just ended may be asked for again, that is tried first, in a frame nobody sees (`signInUnseen`). A session
 * that ends leaves its last token for a minute, for Spotify's player to let go of the tab with (`partingToken`).
 */

const TIMEOUT_MS = 15_000;

async function request<T>(method: "GET" | "PUT" | "POST", path: string, body?: unknown): Promise<T | null> {
  const endpoint = `${method} ${path.split("?")[0]}`;
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      credentials: "same-origin",
    });
  } catch (cause) {
    throw new ApiError(endpoint, { status: 0, title: "No response" }, { cause });
  }
  if (!res.ok) throw new ApiError(endpoint, await problemOf(res), { waitMs: waitAsked(res.headers.get("retry-after")) });
  if (res.status === 204) return null;
  return (await res.json()) as T;
}

/* ---- The visitor's session ---- */

/** The token in hand, and until when it is used, by this browser's clock. */
interface Held {
  accessToken: string;
  until: number;
}

const TOKEN = `GET ${SITE_API.token}`;
/** How long before its end the token is asked for again: a minute inside the time in which the route renews it. */
const RENEW_AT_MS = TOKEN_RENEWED_AHEAD_MS - 60_000;
/** How far the asking is spread from tab to tab, so that a visitor's tabs don't all ask in the same moment. */
const SPREAD_MS = 20_000;
/** A token with less than this left to run is not sent a call with: a new one is waited for first. */
const TOO_LATE_MS = 45_000;
/** How long after a renewal that failed the next is tried: longer each time, and then every minute. */
const RENEW_RETRY_MS = [5000, 10_000, 20_000, 40_000, 60_000];
/** The lock the visitor's tabs take turns at the token route with, and how long a tab waits for its turn. */
const TOKEN_LOCK = "my-collection:token";
const TURN_WAIT_MS = 20_000;
/** How long a sign-in started unseen is given to come back, before what the token route says is taken as it is. */
const UNSEEN_WAIT_MS = 8000;
/** How long after a session has ended its last token may still be handed to Spotify's player (`partingToken`)... */
const PARTING_MS = 60_000;
/** ...while it has at least this left to run: what the player wants it for is a request made at once. */
const PARTING_LEFT_MS = 30_000;
/**
 * The longest a timer is set for. A browser counts a wait in 32 bits of milliseconds (some 24 days) and takes a
 * longer one for none at all: a token said to last for months would be asked for again at once, over and over.
 */
export const TIMER_AT_MOST_MS = 24 * 60 * 60_000;

let token: Held | null = null;
/** The token that was in hand when the session ended, and when that was (`partingToken`). */
let parting: (Held & { endedAt: number }) | null = null;
/** The site has said that nobody is signed in: nothing more is asked with a session. */
let nobody = false;
let asking: { fresh: boolean; answer: Promise<Held | null> } | null = null;
let renewTimer = 0;
/** How many renewals have failed in a row, and until when a call that could do with one goes without. */
let renewFailures = 0;
let quietUntil = 0;
let onlineHeard = false;
const endings = new Set<() => void>();
const beginnings = new Set<() => void>();
/** A session has been asked for again unseen (`signInUnseen`), and no token has come since: one that does is a new session's. */
let askedAnew = false;

const signedOut = (endpoint: string) => new ApiError(endpoint, { status: 401, title: "Unauthorized", detail: "Not signed in with Spotify", code: "SIGNED_OUT" });
const saysSignedOut = (e: unknown): e is ApiError => e instanceof ApiError && e.code === "SIGNED_OUT";

/**
 * One request to the token route at a time across the visitor's tabs (Web Locks, where the browser has them).
 * Two that arrived together with the same refresh token could each spend it, where the site runs as several
 * copies of the server: Spotify takes it once, and would turn the other away as if the session were over.
 */
async function inTurn<T>(run: () => Promise<T>): Promise<T> {
  if (!("locks" in navigator)) return run();
  let begun = false;
  try {
    return await navigator.locks.request(TOKEN_LOCK, { signal: AbortSignal.timeout(TURN_WAIT_MS) }, () => {
      begun = true;
      return run();
    });
  } catch (e) {
    // Never given its turn (the tab that has it is frozen): asked all the same.
    if (!begun) return run();
    throw e;
  }
}

function renewIn(ms: number) {
  window.clearTimeout(renewTimer);
  // What comes of it is kept, or said and tried again, in `readToken`.
  renewTimer = window.setTimeout(() => void askToken(false).catch(() => undefined), Math.min(ms, TIMER_AT_MOST_MS));
}

const onOnline = () => {
  if (!token || nobody || !renewFailures) return;
  quietUntil = 0;
  renewIn(0);
};

/** A renewal has failed (`e`), or brought a token with little left to run: it is tried again, later each time. */
function renewLater(e: unknown) {
  const wait = Math.max(RENEW_RETRY_MS[Math.min(renewFailures, RENEW_RETRY_MS.length - 1)], e instanceof ApiError ? (e.waitMs ?? 0) : 0);
  renewFailures += 1;
  quietUntil = Date.now() + wait;
  if (e) console.warn(`[api] the session's token could not be asked for (tried again in ${Math.round(wait / 1000)} s):`, e instanceof Error ? e.message : e);
  if (!onlineHeard) {
    onlineHeard = true;
    window.addEventListener("online", onOnline);
  }
  // A session that is known of is kept going from here. Before there is one, whoever asked says when to ask again.
  if (token) renewIn(wait);
}

/** The session is over, as this page was told some other way (logged out, or the account turned away): nothing more is asked with it. */
export function endSession() {
  if (token) {
    const last = { ...token, endedAt: Date.now() };
    parting = last;
    window.setTimeout(() => {
      if (parting === last) parting = null;
    }, PARTING_MS);
  }
  token = null;
  nobody = true;
  askedAnew = false;
  window.clearTimeout(renewTimer);
  renewFailures = 0;
  quietUntil = 0;
}

/** Another of the visitor's tabs has logged in or out: what this one knew of the session no longer holds, and it asks again. */
export function forgetSession() {
  endSession();
  nobody = false;
}

/**
 * The token that was in hand when the session ended, for Spotify's player to let go of the tab with. Disconnected,
 * the player takes the tab off the visitor's devices with a request that needs a token, and asks for one if its own
 * has run out; a session that is over gives none (lib/player/spotifyEngine.ts, `handToken`). Given for a minute
 * after the end, while it has half a minute left to run, and no more once a session is held again. Logging out
 * forgets the tokens on the server and tells Spotify nothing, so this one works until its end all the same.
 */
export function partingToken(): string | null {
  if (!parting || Date.now() - parting.endedAt > PARTING_MS || parting.until - PARTING_LEFT_MS < Date.now()) return null;
  return parting.accessToken;
}

/** Tells `listener` when the site says that nobody is signed in (any more). Returns how to stop listening. */
export function onSessionEnded(listener: () => void): () => void {
  endings.add(listener);
  return () => void endings.delete(listener);
}

/**
 * Tells `listener` when a session that Spotify had ended has been made anew without the visitor (`signInUnseen`).
 * It is whoever is signed in to Spotify in this browser now: as a rule the same visitor, but they may have changed
 * accounts there since. Returns how to stop listening.
 */
export function onSessionAnew(listener: () => void): () => void {
  beginnings.add(listener);
  return () => void beginnings.delete(listener);
}

/**
 * Signs in again where nobody sees it: a frame goes to the site's sign-in, and Spotify sends a browser that is
 * still signed in to it, and still allows the app, straight back with a code, which the site's callback turns into
 * a new session (docs/api.md, "Staying logged in"). Whatever Spotify would ask the visitor instead is its own page,
 * which no frame may show: the attempt then ends there, with nothing seen. Resolves once the frame has loaded
 * something, or has taken too long; what came of it is the token route's to say.
 */
function signInUnseen(): Promise<void> {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.hidden = true;
    let timer = 0;
    const done = () => {
      window.clearTimeout(timer);
      frame.remove();
      resolve();
    };
    timer = window.setTimeout(done, UNSEEN_WAIT_MS);
    frame.addEventListener("load", done);
    frame.addEventListener("error", done);
    frame.src = SITE_API.loginAgain;
    document.body.append(frame);
  });
}

/** What the token route says; a refusal for want of a session is its saying that nobody is signed in. */
async function tokenAnswer(fresh: boolean): Promise<SessionAnswer | null> {
  try {
    return await request<SessionAnswer>("GET", fresh ? `${SITE_API.token}?fresh=1` : SITE_API.token);
  } catch (e) {
    if (!saysSignedOut(e)) {
      renewLater(e);
      throw e;
    }
    return { data: null };
  }
}

/** Asks the token route, and keeps what it says: a token and when to ask again, or that nobody is signed in. */
async function readToken(fresh: boolean): Promise<Held | null> {
  let answer = await tokenAnswer(fresh);
  if (answer?.data === null && answer.again === true) {
    // Spotify has ended the session, and the site lets the page ask for another: unseen, and before anything of the
    // visitor's is put away. The route is then asked again, and its word is the last.
    console.warn("[api] Spotify has ended the session: it is asked for again, unseen");
    askedAnew = true;
    await signInUnseen();
    answer = await tokenAnswer(false);
  }
  const data = answer?.data;
  if (data === null) {
    endSession();
    endings.forEach((l) => l());
    return null;
  }
  // How long it lasts, as the route says it: this browser's clock need not be the server's.
  const lasts = data ? (typeof data.lastsMs === "number" ? data.lastsMs : data.expiresAt - Date.now()) : NaN;
  if (!data || typeof data.accessToken !== "string" || !data.accessToken || !Number.isFinite(lasts)) {
    const e = new ApiError(TOKEN, { status: 502, title: "Malformed response" });
    renewLater(e);
    throw e;
  }
  token = { accessToken: data.accessToken, until: Date.now() + lasts };
  parting = null;
  nobody = false;
  if (lasts > RENEW_AT_MS) {
    renewFailures = 0;
    quietUntil = 0;
    renewIn(lasts - RENEW_AT_MS + Math.random() * SPREAD_MS);
  } else {
    // Little left to run: the route could not renew it just now, and handed it out as it was.
    renewLater(null);
  }
  if (askedAnew) {
    askedAnew = false;
    beginnings.forEach((l) => l());
  }
  return token;
}

/** One asking of the token route at a time; a `fresh` one waits for a plain one that is out, then asks itself. */
function askToken(fresh: boolean): Promise<Held | null> {
  if (asking && (asking.fresh || !fresh)) return asking.answer;
  const before = asking?.answer;
  const answer = (async () => {
    await before?.catch(() => undefined);
    return inTurn(() => readToken(fresh));
  })().finally(() => {
    if (asking?.answer === answer) asking = null;
  });
  asking = { fresh, answer };
  return answer;
}

/**
 * A Spotify access token: for the Web Playback SDK, which runs in the browser and must be handed one, and the
 * page's way of knowing that the visitor is signed in. Kept in memory only (never in storage) and used until a
 * minute before its end; `fresh` has it renewed whatever is left of it. Throws a 401 `SIGNED_OUT` when nobody is
 * signed in, and whatever kept the route from answering otherwise.
 */
export async function sessionToken(fresh = false): Promise<string> {
  if (nobody) throw signedOut(TOKEN);
  if (!fresh && token && token.until - 60_000 > Date.now()) return token.accessToken;
  const held = await askToken(fresh);
  if (!held) throw signedOut(TOKEN);
  return held.accessToken;
}

/**
 * A call that goes with the visitor's session. A token that is about to run out is renewed first: the route sets
 * the cookies the call is then sent with. And a call that is refused for want of a session is not believed by
 * itself (the route may have been sent cookies that a renewal has replaced since): the token route is asked for a
 * new token, which ends the session only if it says so too; if it gives one, the call is made once more.
 */
async function withSession<T>(call: () => Promise<T>): Promise<T> {
  if (nobody) throw signedOut(TOKEN);
  if (!(token && token.until - TOO_LATE_MS > Date.now()) && Date.now() >= quietUntil) {
    try {
      if (!(await askToken(false))) throw signedOut(TOKEN);
    } catch (e) {
      if (saysSignedOut(e)) throw e;
      // No token to be had just now: the call is made all the same, and the server says how things stand.
    }
  }
  try {
    return await call();
  } catch (e) {
    if (!saysSignedOut(e)) throw e;
    if (!(await askToken(true))) throw e;
    try {
      return await call();
    } catch (again) {
      if (!saysSignedOut(again)) throw again;
      // The token route vouches for a session that this route still can't find: a fault, not a sign-out.
      throw new ApiError(again.endpoint, { status: 502, title: "Bad Gateway", detail: "the session could not be used", code: "SPOTIFY_UNAVAILABLE" }, { cause: again });
    }
  }
}

/** A request that goes with the visitor's session (`withSession`). */
const sessionRequest = <T>(method: "GET" | "PUT" | "POST", path: string, body?: unknown) => withSession(() => request<T>(method, path, body));

/**
 * The visitor's library: albums, songs, last listens, where they left off. Throws a 401 `SIGNED_OUT` when nobody
 * is signed in (which the route says as an empty library, not as an error).
 */
export function fetchLibrary(): Promise<Library> {
  return withSession(async () => {
    const body = await request<ApiItem<Library>>("GET", SITE_API.library);
    if (!body?.data) throw new ApiError(`GET ${SITE_API.library}`, { status: 502, title: "Malformed response" });
    if (!body.data.connected) throw signedOut(`GET ${SITE_API.library}`);
    return body.data;
  });
}

/** Starts playback on one of the visitor's devices: the browser's own player, or another the page follows. */
export const startPlayback = (play: PlayRequest) => sessionRequest<null>("PUT", SITE_API.play, play);

/** Puts tracks at the end of the visitor's queue, in order; resolves with how many of them Spotify took. */
export async function addToQueue(order: QueueRequest): Promise<number> {
  const body = await sessionRequest<ApiItem<QueueAdded>>("POST", SITE_API.queue, order);
  return typeof body?.data?.added === "number" ? body.data.added : 0;
}

/** What the visitor's player will go on to, as Spotify lists it. Asked for afresh each time: it is never kept. */
export async function fetchQueue(): Promise<QueuedTrack[]> {
  const body = await sessionRequest<ApiItem<QueuedTrack[]>>("GET", SITE_API.queue);
  return Array.isArray(body?.data) ? body.data : [];
}

export const setShuffle = (order: ShuffleRequest) => sessionRequest<null>("PUT", SITE_API.shuffle, order);
export const setRepeat = (order: RepeatRequest) => sessionRequest<null>("PUT", SITE_API.repeat, order);

/** What the visitor's account is playing and on which device; null when nothing is playing anywhere. Never kept. */
export async function fetchPlayback(): Promise<PlaybackInfo | null> {
  const body = await sessionRequest<ApiItem<PlaybackInfo | null>>("GET", SITE_API.state);
  return body?.data ?? null;
}

/** The visitor's Spotify devices that are open just now. Asked for afresh each time: never kept. */
export async function fetchDevices(): Promise<DeviceInfo[]> {
  const body = await sessionRequest<ApiItem<DeviceInfo[]>>("GET", SITE_API.devices);
  return Array.isArray(body?.data) ? body.data : [];
}

/** Moves what is playing to another of the visitor's devices, or back to the browser's own player. */
export const transferPlayback = (order: TransferRequest) => sessionRequest<null>("PUT", SITE_API.transfer, order);

// Commands for a device that isn't the browser's own player, which is told directly (the SDK).
export const pausePlayback = (order: DeviceRequest) => sessionRequest<null>("PUT", SITE_API.pause, order);
export const resumePlayback = (order: DeviceRequest) => sessionRequest<null>("PUT", SITE_API.resume, order);
export const skipToNext = (order: DeviceRequest) => sessionRequest<null>("POST", SITE_API.next, order);
export const skipToPrevious = (order: DeviceRequest) => sessionRequest<null>("POST", SITE_API.previous, order);
export const seekPlayback = (order: SeekRequest) => sessionRequest<null>("PUT", SITE_API.seek, order);
export const setDeviceVolume = (order: VolumeRequest) => sessionRequest<null>("PUT", SITE_API.volume, order);

/** Forgets the visitor's tokens, here and on the server. */
export async function signOut(): Promise<void> {
  endSession();
  await request<null>("POST", SITE_API.logout);
}

const albums = new Map<string, Promise<Release | null>>();

/**
 * An album on the shop's shelf with its tracks, which the shelf itself is sent without; null when the shelf
 * doesn't hold it. Asked for once per page load, however many ask (its page, the player).
 */
export function fetchAlbum(id: string): Promise<Release | null> {
  let pending = albums.get(id);
  if (!pending) {
    pending = request<ApiItem<Release>>("GET", SITE_API.album(id))
      .then((body) => body?.data ?? null)
      .catch((e: unknown) => {
        albums.delete(id);
        if (e instanceof ApiError && e.notFound) return null;
        throw e;
      });
    albums.set(id, pending);
  }
  return pending;
}

/**
 * A page of a visitor's album's tracks, from `offset`: the ones a long album of their library didn't come with. Not
 * kept here: lib/api/albumTracks.ts keeps what was read, for the album's list and for the player alike.
 */
export async function fetchTracksPage(id: string, offset: number): Promise<TracksPage> {
  const body = await sessionRequest<ApiItem<TracksPage>>("GET", SITE_API.albumTracks(id, offset));
  const page = body?.data;
  if (!page || !Array.isArray(page.tracks) || !(page.next === null || (typeof page.next === "number" && page.next > offset))) {
    throw new ApiError(`GET ${SITE_API.albumTracks(id, offset).split("?")[0]}`, { status: 502, title: "Malformed response" });
  }
  return page;
}

const lyrics = new Map<string, Promise<Lyrics | null>>();

/**
 * The words of a track that Spotify plays (from LRCLIB, through this site's server); null when there are none to be
 * had. Asked for once per page load and track; a failure is not kept, so that it can be asked again.
 */
export function fetchLyrics(of: LyricsQuery): Promise<Lyrics | null> {
  const query = new URLSearchParams({ title: of.title, artist: of.artist, album: of.album, durationMs: String(Math.round(of.durationMs)) }).toString();
  let pending = lyrics.get(query);
  if (!pending) {
    pending = sessionRequest<ApiItem<Lyrics>>("GET", `${SITE_API.lyrics}?${query}`)
      .then((body) => body?.data ?? null)
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.notFound) return null;
        lyrics.delete(query);
        throw e;
      });
    lyrics.set(query, pending);
  }
  return pending;
}

const trailers = new Map<string, Promise<Trailer | null>>();

/** Checks the shape of what the site's route sent: an id and a still on YouTube's image servers. */
const isTrailer = (t: Trailer) =>
  /^[A-Za-z0-9_-]{11}$/.test(t.videoId) && typeof t.title === "string" && typeof t.channel === "string" && /^https:\/\/i\d?\.ytimg\.com\//.test(t.still?.url ?? "");

/**
 * A soundtrack's film's trailer on YouTube (found by this site's server); null when there is none. Asked for once per
 * page load and record; a failure is not kept, so that it can be asked again.
 */
export function fetchTrailer(of: TrailerQuery): Promise<Trailer | null> {
  const address = SITE_API.trailer(of);
  let pending = trailers.get(address);
  if (!pending) {
    pending = sessionRequest<ApiItem<Trailer | null>>("GET", address)
      .then((body) => {
        const trailer = body?.data ?? null;
        if (trailer && !isTrailer(trailer)) throw new ApiError("GET /api/trailer", { status: 502, title: "Malformed response" });
        return trailer;
      })
      .catch((e: unknown) => {
        trailers.delete(address);
        throw e;
      });
    trailers.set(address, pending);
  }
  return pending;
}

const artists = new Map<string, Promise<Artist | null>>();

/**
 * A singer's or band's name and picture; null when there is none (asked for once per page load). The shop's own
 * artists are anybody's to ask for; any other goes with the visitor's session.
 */
export function fetchArtist(id: string): Promise<Artist | null> {
  let pending = artists.get(id);
  if (!pending) {
    pending = (id.startsWith("demo-") ? request<ApiItem<Artist>>("GET", SITE_API.artist(id)) : sessionRequest<ApiItem<Artist>>("GET", SITE_API.artist(id)))
      .then((body) => body?.data ?? null)
      .catch((e: unknown) => {
        artists.delete(id);
        if (e instanceof ApiError && e.notFound) return null;
        throw e;
      });
    artists.set(id, pending);
  }
  return pending;
}
