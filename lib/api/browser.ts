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
  SessionToken,
  ShuffleRequest,
  TransferRequest,
  VolumeRequest,
} from "./contracts";
import { SITE_API } from "./endpoints";
import { ApiError, problemOf } from "./errors";
import type { Artist, Library, Release } from "@/lib/music/types";

/*
 * The browser's calls to this site's own API routes (never to Spotify's Web API, which the server calls), and
 * the little caches made of them.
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
  if (!res.ok) throw new ApiError(endpoint, await problemOf(res));
  if (res.status === 204) return null;
  return (await res.json()) as T;
}

/** The visitor's library: albums, songs, last listens, where they left off. `connected: false` when signed out. */
export async function fetchLibrary(): Promise<Library> {
  const body = await request<ApiItem<Library>>("GET", SITE_API.library);
  if (!body?.data) throw new ApiError(`GET ${SITE_API.library}`, { status: 502, title: "Malformed response" });
  return body.data;
}

let token: SessionToken | null = null;
let tokenPending: Promise<string> | null = null;

/**
 * A Spotify access token for the Web Playback SDK, which runs in the browser and must be handed one. Kept in
 * memory only (never in storage), reused until a minute before it expires; concurrent callers share one request.
 */
export async function sessionToken(force = false): Promise<string> {
  if (!force && token && token.expiresAt - 60_000 > Date.now()) return token.accessToken;
  tokenPending ??= (async () => {
    try {
      const body = await request<ApiItem<SessionToken>>("GET", SITE_API.token);
      if (!body?.data?.accessToken) throw new ApiError(`GET ${SITE_API.token}`, { status: 502, title: "Malformed response" });
      token = body.data;
      return token.accessToken;
    } finally {
      tokenPending = null;
    }
  })();
  return tokenPending;
}

/** Starts playback on one of the visitor's devices: the browser's own player, or another the page follows. */
export const startPlayback = (play: PlayRequest) => request<null>("PUT", SITE_API.play, play);

/** Puts tracks at the end of the visitor's queue, in order; resolves with how many of them Spotify took. */
export async function addToQueue(order: QueueRequest): Promise<number> {
  const body = await request<ApiItem<QueueAdded>>("POST", SITE_API.queue, order);
  return typeof body?.data?.added === "number" ? body.data.added : 0;
}

/** What the visitor's player will go on to, as Spotify lists it. Asked for afresh each time: it is never kept. */
export async function fetchQueue(): Promise<QueuedTrack[]> {
  const body = await request<ApiItem<QueuedTrack[]>>("GET", SITE_API.queue);
  return Array.isArray(body?.data) ? body.data : [];
}

export const setShuffle = (order: ShuffleRequest) => request<null>("PUT", SITE_API.shuffle, order);
export const setRepeat = (order: RepeatRequest) => request<null>("PUT", SITE_API.repeat, order);

/** What the visitor's account is playing and on which device; null when nothing is playing anywhere. Never kept. */
export async function fetchPlayback(): Promise<PlaybackInfo | null> {
  const body = await request<ApiItem<PlaybackInfo | null>>("GET", SITE_API.state);
  return body?.data ?? null;
}

/** The visitor's Spotify devices that are open just now. Asked for afresh each time: never kept. */
export async function fetchDevices(): Promise<DeviceInfo[]> {
  const body = await request<ApiItem<DeviceInfo[]>>("GET", SITE_API.devices);
  return Array.isArray(body?.data) ? body.data : [];
}

/** Moves what is playing to another of the visitor's devices, or back to the browser's own player. */
export const transferPlayback = (order: TransferRequest) => request<null>("PUT", SITE_API.transfer, order);

// Commands for a device that isn't the browser's own player, which is told directly (the SDK).
export const pausePlayback = (order: DeviceRequest) => request<null>("PUT", SITE_API.pause, order);
export const resumePlayback = (order: DeviceRequest) => request<null>("PUT", SITE_API.resume, order);
export const skipToNext = (order: DeviceRequest) => request<null>("POST", SITE_API.next, order);
export const skipToPrevious = (order: DeviceRequest) => request<null>("POST", SITE_API.previous, order);
export const seekPlayback = (order: SeekRequest) => request<null>("PUT", SITE_API.seek, order);
export const setDeviceVolume = (order: VolumeRequest) => request<null>("PUT", SITE_API.volume, order);

/** Forgets the visitor's tokens, here and on the server. */
export async function signOut(): Promise<void> {
  token = null;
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

const lyrics = new Map<string, Promise<Lyrics | null>>();

/**
 * The words of a track that Spotify plays (from LRCLIB, through this site's server); null when there are none to be
 * had. Asked for once per page load and track; a failure is not kept, so that it can be asked again.
 */
export function fetchLyrics(of: LyricsQuery): Promise<Lyrics | null> {
  const query = new URLSearchParams({ title: of.title, artist: of.artist, album: of.album, durationMs: String(Math.round(of.durationMs)) }).toString();
  let pending = lyrics.get(query);
  if (!pending) {
    pending = request<ApiItem<Lyrics>>("GET", `${SITE_API.lyrics}?${query}`)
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

const artists = new Map<string, Promise<Artist | null>>();

/** A singer's or band's name and picture; null when there is none (asked for once per page load). */
export function fetchArtist(id: string): Promise<Artist | null> {
  let pending = artists.get(id);
  if (!pending) {
    pending = request<ApiItem<Artist>>("GET", SITE_API.artist(id))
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
