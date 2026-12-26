import "server-only";
import type { SpotifyAlbum, SpotifyArtist, SpotifyArtistRef, SpotifyImage, SpotifyPaging, SpotifyTrack } from "@/lib/api/contracts";
import { API, apiBaseFor, SITE_API } from "@/lib/api/endpoints";
import { TRACKS_PER_ALBUM } from "@/lib/music/tracks";
import type { Picture } from "@/lib/music/types";
import { coverSvg, hueOf } from "./art";
import covers from "./covers.json";
import { addedAt, ALBUMS, ARTISTS, SONGS, type SeedAlbum, type SeedArtist, type SeedSong, type SeedTrack } from "./seeds";

/*
 * The stand-in backend: answers the paths of Spotify's Web API that the shop's shelf reads (docs/api.md) inside
 * this app, while no Spotify app is configured, so the site runs, and builds, before one exists. It takes and
 * gives real `Request`s and `Response`s (status codes, Spotify's error body), as the network would.
 */

const artistById = new Map(ARTISTS.map((a) => [a.id, a]));
const albumById = new Map(ALBUMS.map((a) => [a.id, a]));
const songById = new Map(SONGS.map((s) => [s.id, s]));

/*
 * A record's cover, as Spotify lists one: the same picture at more than one size, largest first. It is the
 * record's own sleeve where one was to be had (public/covers; covers.json lists them by the record's name, with
 * the width and height of the picture and of its small copy), and a drawing where not (art.ts).
 */
const SLEEVES: Record<"album" | "song", Record<string, number[] | undefined>> = { album: covers.albums, song: covers.songs };

function sleeve(shelf: "album" | "song", id: string): SpotifyImage[] | null {
  const name = id.replace(shelf === "album" ? "demo-al-" : "demo-so-", "");
  const [width, height, smallWidth, smallHeight] = SLEEVES[shelf][name] ?? [];
  if (!width || !height) return null;
  return [
    { url: `/covers/${shelf}/${name}.webp`, width, height },
    { url: `/covers/${shelf}/${name}-s.webp`, width: smallWidth, height: smallHeight },
  ];
}

const drawn = (id: string): SpotifyImage[] => [{ url: SITE_API.art(id), width: 640, height: 640 }];
const credits = (ids: readonly string[]): SpotifyArtistRef[] =>
  ids.flatMap((id) => {
    const artist = artistById.get(id);
    return artist ? [{ id: artist.id, name: artist.name }] : [];
  });

/** A track as Spotify numbers one: by its place on its disc. What the snapshot doesn't know is left unsaid. */
function trackDto(track: SeedTrack, artists: SpotifyArtistRef[]): SpotifyTrack {
  return {
    id: track.id,
    uri: `demo:track:${track.id}`,
    name: track.title,
    duration_ms: track.seconds * 1000,
    track_number: track.number,
    disc_number: track.disc,
    type: "track",
    artists,
  };
}

/** A stretch of an album's tracks. One that is a single on the shelf is credited as the single is (whoever sang on it). */
const tracksOf = (album: SeedAlbum, from: number, to: number): SpotifyTrack[] =>
  album.tracks.slice(from, to).map((t) => trackDto(t, credits(songById.get(t.id)?.artists ?? album.artists)));

function albumDto(album: SeedAlbum): SpotifyAlbum {
  return {
    id: album.id,
    uri: `demo:album:${album.id}`,
    name: album.title,
    album_type: album.type,
    total_tracks: album.tracks.length,
    release_date: album.date,
    label: album.label,
    images: sleeve("album", album.id) ?? drawn(album.id),
    artists: credits(album.artists),
    // As Spotify's album object does, it carries a page of its tracks, not all of a box of five discs, and
    // `total_tracks` says how many there are: the rest are asked for a page at a time (`tracksPage`).
    tracks: { items: tracksOf(album, 0, TRACKS_PER_ALBUM) },
  };
}

/** A whole number a request names (`?limit=`, `?offset=`), kept between two bounds; `fallback` for anything else. */
function wholeOf(value: string | null, fallback: number, least: number, most: number): number {
  const n = value === null || !/^\d{1,6}$/.test(value) ? fallback : Number(value);
  return Math.min(most, Math.max(least, n));
}

/** GET /albums/{id}/tracks: a page of an album's tracks, twenty unless asked otherwise and fifty at most. */
function tracksPage(album: SeedAlbum, query: URLSearchParams): SpotifyPaging<SpotifyTrack> {
  const limit = wholeOf(query.get("limit"), 20, 1, TRACKS_PER_ALBUM);
  const offset = wholeOf(query.get("offset"), 0, 0, album.tracks.length);
  const more = offset + limit < album.tracks.length;
  return {
    items: tracksOf(album, offset, offset + limit),
    next: more ? `${apiBaseFor(true)}${API.albums.tracks(album.id)}?offset=${offset + limit}&limit=${limit}` : null,
    total: album.tracks.length,
  };
}

function songDto(song: SeedSong): SpotifyTrack {
  const album = song.album ? albumById.get(song.album) : undefined;
  // The record a song comes on, as Spotify gives a track's: here always the single's own date, and its own
  // sleeve where there is one (else its album's), under the album's name and id when the song is a track of one
  // on the shelf. A single with no album is, as on Spotify, its own one-track release.
  const record: SpotifyAlbum = {
    id: album?.id ?? "",
    name: album?.title ?? song.title,
    album_type: album?.type ?? "single",
    total_tracks: album?.tracks.length ?? 1,
    release_date: song.date,
    label: song.label,
    images: sleeve("song", song.id) ?? (album ? sleeve("album", album.id) : null) ?? drawn(song.id),
  };
  // Where it stands on that album; a single of its own is the first track of its one disc.
  const place = album?.tracks.find((t) => t.id === song.id);
  const track: SeedTrack = { id: song.id, title: song.title, seconds: song.seconds, disc: place?.disc ?? 1, number: place?.number ?? 1 };
  return { ...trackDto(track, credits(song.artists)), album: record };
}

/** An artist, as Spotify gives one that has no picture: a release's page then shows the record's sleeve instead. */
function artistDto(artist: SeedArtist): SpotifyArtist {
  return { id: artist.id, name: artist.name, images: [] };
}

const json = (body: unknown) => Response.json(body, { headers: { "Content-Type": "application/json; charset=utf-8" } });
const notFound = () => Response.json({ error: { status: 404, message: "Resource not found" } }, { status: 404 });

/** Answers a request to the placeholder base URL (`mock://spotify/v1/...`). */
export async function mockFetch(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const [, , resource, id, part] = url.pathname.split("/").map(decodeURIComponent);
  if (req.method !== "GET" || !id) return notFound();
  if (resource === "albums") {
    const album = albumById.get(id);
    if (!album) return notFound();
    return part === "tracks" ? json(tracksPage(album, url.searchParams)) : json(albumDto(album));
  }
  if (resource === "tracks") {
    const song = songById.get(id);
    return song ? json(songDto(song)) : notFound();
  }
  if (resource === "artists") {
    const artist = artistById.get(id);
    return artist ? json(artistDto(artist)) : notFound();
  }
  return notFound();
}

/** What the stand-in shop puts on its shelves: every album, and every single as a song. */
export const STAND_IN_SHELF = { albums: ALBUMS.map((a) => a.id), songs: SONGS.map((s) => s.id) } as const;

/** When a stand-in release was "saved", for the Recent order; null for an id that isn't one. */
export function standInAddedAt(id: string): string | null {
  return albumById.has(id) || songById.has(id) ? addedAt(id) : null;
}

/*
 * What else there is to see of a record: scans of its back, its disc, its booklet, from the same archive its sleeve
 * came from (public/covers/more; covers.json lists them under `more` by the record's name, each with what it
 * shows and its width and height, in the order of their files' numbers).
 */
const SCANS: Record<"album" | "song", Record<string, (string | number)[][] | undefined>> = { album: covers.more.albums, song: covers.more.songs };

/**
 * The other pictures of a stand-in release, for its page; none for most, and for an id that isn't one. They are
 * not part of what the stand-in answers as Spotify: Spotify's album has one picture, its cover.
 */
export function standInPictures(id: string): Picture[] {
  const shelf = albumById.has(id) ? "album" : songById.has(id) ? "song" : null;
  if (!shelf) return [];
  const name = id.replace(shelf === "album" ? "demo-al-" : "demo-so-", "");
  return (SCANS[shelf][name] ?? []).flatMap(([kind, width, height], i) =>
    typeof kind === "string" && typeof width === "number" && typeof height === "number" ? [{ url: `/covers/more/${shelf}/${name}-${i + 1}.webp`, kind, width, height }] : [],
  );
}

/** The cover drawn for a stand-in release whose sleeve wasn't to be had, as SVG; null for an id that isn't one. */
export function standInArt(id: string): string | null {
  const release = albumById.get(id) ?? songById.get(id);
  if (!release) return null;
  return coverSvg(release.id, release.title, credits(release.artists).map((a) => a.name ?? ""), hueOf(release.id));
}
