import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { TAGS } from "@/lib/api/cache";
import type { SpotifyAlbum, SpotifyPaging, SpotifySeveralAlbums, SpotifyTrack } from "@/lib/api/contracts";
import { API, SHELF, SHELF_MARKET, usesStandInShelf } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { apiAll, apiGet, apiGetOrNull, appCaller, LIMIT_MAX, type Caller } from "@/lib/api/http";
import { withSlugs } from "@/lib/music/slug";
import { TRACKS_AT_MOST } from "@/lib/music/tracks";
import type { Catalog, Kind, Release } from "@/lib/music/types";
import { albumFrom, albumIdsFrom, recordFrom, recordsFrom, songFrom } from "@/lib/spotify/map";

/*
 * The shop's own shelf, as the server reads it: each album and song cached on its own for an hour (profile
 * `catalog`), then put together into what the pages send. It is the same for every visitor: read with the app's
 * token, or from the stand-in while no Spotify app is configured. A signed-in visitor's own library replaces it
 * in the browser (lib/data/library.ts, never cached). What the app reads from Spotify for it is also kept on disk
 * for the same times (lib/api/kept.ts), so that a build or a restart doesn't read the shelf again.
 *
 * The cache is `use cache: remote`: one copy for every instance of the server. Where the host runs many short-
 * lived ones (Vercel, whose Runtime Cache is that copy), each would otherwise start with nothing in memory and no
 * disk to write to, and every page made again there would read the whole shelf from Spotify, a day's quota in a
 * few hours. Where no host provides a remote cache (`next start`), it is kept in memory, as `use cache` is.
 *
 * With Spotify, the shelf is what was listed by id (`SPOTIFY_SHELF_ALBUMS`, `SPOTIFY_SHELF_TRACKS`) and then
 * whole artists (`SPOTIFY_SHELF_ARTISTS`): everything Spotify lists as theirs, an album or a compilation on the
 * albums' shelf, a single on the songs'. An artist's list and the records on it are kept for a day (profile
 * `artists`): what an artist has out seldom changes, and a shelf of them is hundreds of records. They are read
 * twenty to a request where Spotify answers such a request, and one by one where it doesn't.
 *
 * An album is kept whole. Spotify's answer for one carries the first page of its tracks; the rest of a long one
 * (a box of several discs) is asked for a page at a time and kept with it (`wholeAlbum`).
 */

/** A page of an artist's albums holds ten at most (Spotify's reference, read 24 December 2026). */
const ARTIST_PAGE = 10;
/** The most pages of them that are asked for: six hundred records of one artist. */
const ARTIST_PAGES = 60;
/** The most albums Spotify answers for in one request. */
const AT_ONCE = 20;

const callerFor = async (standIn: boolean): Promise<Caller> => (standIn ? { token: null } : appCaller("catalog"));

/** When the stand-in "saved" a release, for its Recent order. The shop's real shelf keeps its listed order. */
async function savedAt(id: string, standIn: boolean): Promise<string | null> {
  if (!standIn) return null;
  const { standInAddedAt } = await import("@/lib/mock-api");
  return standInAddedAt(id);
}

/**
 * An album as Spotify answered for it, with the tracks it didn't come with: asked for a page at a time from
 * where the last stopped, until there are as many as `total_tracks` says (or `TRACKS_AT_MOST`). If a page can't
 * be read the album keeps what it has, and its page says how many of its tracks those are.
 */
async function wholeAlbum(dto: SpotifyAlbum | null, caller: Caller): Promise<SpotifyAlbum | undefined> {
  if (!dto) return undefined;
  const first = Array.isArray(dto.tracks?.items) ? dto.tracks.items : [];
  const total = Math.min(typeof dto.total_tracks === "number" ? dto.total_tracks : 0, TRACKS_AT_MOST);
  if (typeof dto.id !== "string" || !dto.id || !first.length || first.length >= total) return dto;
  const items = [...first];
  try {
    for (let page = 0; page < TRACKS_AT_MOST / LIMIT_MAX && items.length < total; page++) {
      const query = { market: SHELF_MARKET, limit: LIMIT_MAX, offset: items.length };
      const more = (await apiGet<SpotifyPaging<SpotifyTrack>>(API.albums.tracks(dto.id), caller, query))?.items;
      if (!Array.isArray(more) || !more.length) break;
      items.push(...more);
    }
  } catch (e) {
    if (!isApiError(e)) throw e;
    console.error(`[api] an album's later tracks could not be read (${items.length} of ${total} kept): ${e.message}`);
  }
  return { ...dto, tracks: { items } };
}

async function shelfAlbum(id: string, standIn: boolean): Promise<Release | null> {
  "use cache: remote";
  cacheLife("catalog");
  cacheTag(TAGS.shelf, TAGS.album(id));
  const caller = await callerFor(standIn);
  const dto = await apiGetOrNull<SpotifyAlbum>(API.albums.byId(id), caller, { market: SHELF_MARKET });
  return albumFrom(await wholeAlbum(dto, caller), await savedAt(id, standIn));
}

async function shelfSong(id: string, standIn: boolean): Promise<Release | null> {
  "use cache: remote";
  cacheLife("catalog");
  cacheTag(TAGS.shelf, TAGS.track(id));
  const dto = await apiGetOrNull<SpotifyTrack>(API.tracks.byId(id), await callerFor(standIn), { market: SHELF_MARKET });
  return songFrom(dto, await savedAt(id, standIn));
}

/**
 * What Spotify lists as an artist's own (not what they only appear on), by id, in its order. Null for an artist
 * it doesn't know, or an id it can't read: that is an answer too, and is kept like one (a cached function that
 * throws keeps nothing, and a page being prerendered may not ask twice).
 */
async function artistAlbumIds(artist: string): Promise<string[] | null> {
  "use cache: remote";
  cacheLife("artists");
  cacheTag(TAGS.shelf, TAGS.artist(artist));
  const query = { include_groups: "album,single,compilation", market: SHELF_MARKET };
  try {
    return albumIdsFrom(await apiAll<SpotifyAlbum>(API.artists.albums(artist), await appCaller("artists"), ARTIST_PAGES, query, ARTIST_PAGE));
  } catch (e) {
    if (isApiError(e) && (e.notFound || e.status === 400)) return null;
    throw e;
  }
}

/** One record of an artist's, read whole: an album, or a single as the song it is. */
async function artistRecord(id: string): Promise<Release | null> {
  "use cache: remote";
  cacheLife("artists");
  cacheTag(TAGS.shelf, TAGS.album(id));
  const caller = await appCaller("artists");
  const dto = await apiGetOrNull<SpotifyAlbum>(API.albums.byId(id), caller, { market: SHELF_MARKET });
  return recordFrom(await wholeAlbum(dto, caller));
}

/**
 * Up to twenty of them in one request, each in its place. Null when Spotify refuses the request itself: it took
 * this endpoint away in February 2026 and gave it back to Personal-tier apps in December, so an app may be
 * answered or not. That, too, is kept as an answer.
 */
async function artistRecordsAtOnce(ids: string[]): Promise<(Release | null)[] | null> {
  "use cache: remote";
  cacheLife("artists");
  cacheTag(TAGS.shelf, ...ids.map(TAGS.album));
  try {
    const caller = await appCaller("artists");
    const body = await apiGet<SpotifySeveralAlbums>(API.albums.several, caller, { ids: ids.join(","), market: SHELF_MARKET });
    // A long one among them is made whole, one after another: few are, and each is a request or two.
    const albums: (SpotifyAlbum | null)[] = [];
    for (const album of Array.isArray(body?.albums) ? body.albums : []) albums.push((await wholeAlbum(album, caller)) ?? null);
    return recordsFrom({ albums }, ids.length);
  } catch (e) {
    if (isApiError(e) && e.status >= 400 && e.status < 500 && !e.unauthorized && !e.retryable) return null;
    throw e;
  }
}

/** A few at a time: Spotify rate-limits an app that asks for thirty things at once. */
async function inBatches<T>(ids: readonly string[], read: (id: string) => Promise<T | null>, size = 6): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += size) {
    const batch = await Promise.all(ids.slice(i, i + size).map(read));
    for (const item of batch) if (item !== null) out.push(item);
  }
  return out;
}

/** The artists the log has already said Spotify doesn't know: once each, not once a page. */
const unknown = new Set<string>();
/** Whether Spotify answers for several albums at once: taken to, until it has refused. */
let atOnce = true;

/**
 * Every record of the shelf's artists, one artist after another; a record that is on the shelf already, or that
 * two of them share, is read once. An artist Spotify doesn't know is left out, and the log says so.
 */
async function artistRecords(artists: readonly string[], listed: readonly string[]): Promise<Release[]> {
  const ids = new Set<string>();
  for (const artist of artists) {
    const theirs = await artistAlbumIds(artist);
    if (!theirs && !unknown.has(artist)) {
      unknown.add(artist);
      console.error(`[api] SPOTIFY_SHELF_ARTISTS names an artist Spotify doesn't know (${artist}); left out`);
    }
    for (const id of theirs ?? []) if (!listed.includes(id)) ids.add(id);
  }
  const all = [...ids];
  const out: Release[] = [];
  for (let i = 0; i < all.length; i += AT_ONCE) {
    const some = all.slice(i, i + AT_ONCE);
    const read = atOnce ? await artistRecordsAtOnce(some) : null;
    if (atOnce && !read) {
      atOnce = false;
      console.error("[api] Spotify doesn't answer for several albums at once for this app; reading them one by one");
    }
    for (const record of read ?? (await inBatches(some, artistRecord))) if (record) out.push(record);
  }
  return out;
}

const unique = (list: readonly Release[]): Release[] => {
  const seen = new Set<string>();
  return list.filter((r) => !seen.has(r.id) && !!seen.add(r.id));
};

async function readShelf(standIn: boolean): Promise<Catalog> {
  const ids = standIn ? (await import("@/lib/mock-api")).STAND_IN_SHELF : SHELF;
  const [albums, songs] = await Promise.all([
    inBatches(ids.albums, (id) => shelfAlbum(id, standIn)),
    inBatches(ids.songs, (id) => shelfSong(id, standIn)),
  ]);
  // After those, so the app never asks for more than a few things at once.
  const theirs = standIn ? [] : await artistRecords(SHELF.artists, SHELF.albums);
  // Each gets the name it goes by in its page's address, which only a whole shelf can settle.
  return {
    source: standIn ? "stand-in" : "spotify",
    albums: withSlugs(unique([...albums, ...theirs.filter((r) => r.kind === "album")])),
    songs: withSlugs(unique([...songs, ...theirs.filter((r) => r.kind === "song")])),
  };
}

/**
 * Both shelves, in the order the shop lists them. Once per request, however many components ask. If Spotify
 * can't be read (a wrong secret, an outage with nothing cached), the stand-in's shelf is served instead of an
 * error page, and the server log says why.
 */
export const getCatalog = cache(async (): Promise<Catalog> => {
  const standIn = usesStandInShelf();
  if (standIn) return readShelf(true);
  try {
    const shelf = await readShelf(false);
    if (shelf.albums.length || shelf.songs.length) return shelf;
    console.error("[api] the configured shelf is empty (SPOTIFY_SHELF_ALBUMS, SPOTIFY_SHELF_TRACKS, SPOTIFY_SHELF_ARTISTS); serving the stand-in");
  } catch (e) {
    console.error("[api] the shelf could not be read from Spotify; serving the stand-in:", e instanceof Error ? e.message : e);
  }
  return readShelf(true);
});

/**
 * The shelves as a page is sent them: every album without its tracks and its small print. A shelf of two hundred
 * albums would put some three thousand tracks into every page otherwise; the browser asks for one album's when
 * that album is opened or played (GET /api/albums/<id>, lib/music/tracks.ts). A song is its own one track (or
 * its single's two or three), and keeps it.
 */
export function shelfForPage(catalog: Catalog): Catalog {
  return { ...catalog, albums: catalog.albums.map((album) => ({ ...album, tracks: [], copyrights: [] })) };
}

/**
 * Whether a release on the shop's shelf credits this artist. Only those are read with the app's own token for
 * whoever asks (GET /api/artists/{id}): any other id would spend the app's quota on nothing the shop shows.
 */
export async function creditedOnShelf(id: string): Promise<boolean> {
  const { albums, songs } = await getCatalog();
  return albums.some((r) => r.artists.some((a) => a.id === id)) || songs.some((r) => r.artists.some((a) => a.id === id));
}

/**
 * A release on the shop's shelf by what its page's address calls it: its name (`slug`), or its id, which is what
 * the browser asks by and what an address from before the names still says. Null when the shelf doesn't hold it.
 */
export async function findOnShelf(kind: Kind, name: string): Promise<Release | null> {
  let key = name;
  try {
    key = decodeURIComponent(name);
  } catch {
    /* a malformed address finds nothing */
  }
  const { albums, songs } = await getCatalog();
  const shelf = kind === "album" ? albums : songs;
  return shelf.find((r) => r.slug === key) ?? shelf.find((r) => r.id === key) ?? null;
}
