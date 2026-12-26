import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { TAGS } from "@/lib/api/cache";
import type { SpotifyAlbum, SpotifyPaging, SpotifyTrack } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { apiGet, apiGetOrNull, LIMIT_MAX, type Caller } from "@/lib/api/http";
import { withSlugs } from "@/lib/music/slug";
import { TRACKS_AT_MOST } from "@/lib/music/tracks";
import type { Catalog, Kind, Release } from "@/lib/music/types";
import { albumFrom, songFrom } from "@/lib/spotify/map";

/*
 * The shop's own shelf, as the server reads it: the stand-in's records (lib/mock-api), each album and song cached
 * on its own for an hour (profile `catalog`), then put together into what the pages send. It is the same for every
 * visitor, and Spotify is asked nothing for it: Spotify is asked only with a signed-in visitor's token, for their
 * own library, which replaces it in the browser (lib/data/library.ts, never cached).
 *
 * An album is kept whole. The stand-in answers as Spotify does, with the first page of an album's tracks; the rest
 * of a long one is asked for a page at a time and kept with it (`wholeAlbum`).
 */

/** The stand-in is asked without a token. */
const STAND_IN: Caller = { token: null };

/** When the stand-in "saved" a release, for its Recent order. */
async function savedAt(id: string): Promise<string | null> {
  const { standInAddedAt } = await import("@/lib/mock-api");
  return standInAddedAt(id);
}

/** A release with what else the stand-in has to show of it (scans of its back, its disc, its booklet), for its page. */
async function pictured(release: Release | null): Promise<Release | null> {
  if (!release) return null;
  const { standInPictures } = await import("@/lib/mock-api");
  return { ...release, pictures: standInPictures(release.id) };
}

/**
 * An album as the stand-in answered for it, with the tracks it didn't come with: asked for a page at a time from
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
      const query = { limit: LIMIT_MAX, offset: items.length };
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

async function shelfAlbum(id: string): Promise<Release | null> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.shelf, TAGS.album(id));
  const dto = await apiGetOrNull<SpotifyAlbum>(API.albums.byId(id), STAND_IN);
  return pictured(albumFrom(await wholeAlbum(dto, STAND_IN), await savedAt(id)));
}

async function shelfSong(id: string): Promise<Release | null> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.shelf, TAGS.track(id));
  const dto = await apiGetOrNull<SpotifyTrack>(API.tracks.byId(id), STAND_IN);
  return pictured(songFrom(dto, await savedAt(id)));
}

/** The releases of a list that are to be had, in its order. */
async function present(ids: readonly string[], read: (id: string) => Promise<Release | null>): Promise<Release[]> {
  return (await Promise.all(ids.map(read))).filter((r): r is Release => r !== null);
}

/** Both shelves, in the order the shop lists them. Once per request, however many components ask. */
export const getCatalog = cache(async (): Promise<Catalog> => {
  const { STAND_IN_SHELF } = await import("@/lib/mock-api");
  const [albums, songs] = await Promise.all([present(STAND_IN_SHELF.albums, shelfAlbum), present(STAND_IN_SHELF.songs, shelfSong)]);
  // Each gets the name it goes by in its page's address.
  return { albums: withSlugs(albums), songs: withSlugs(songs) };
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
