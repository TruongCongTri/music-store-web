import type {
  QueuedTrack,
  SpotifyAlbum,
  SpotifyArtist,
  SpotifyArtistRef,
  SpotifyCopyright,
  SpotifyImage,
  SpotifyQueue,
  SpotifyRestrictions,
  SpotifySeveralAlbums,
  SpotifyTrack,
} from "@/lib/api/contracts";
import type { Artist, ArtistRef, Copyright, Release, TrackRow } from "@/lib/music/types";
import { hrefOf } from "@/lib/site";

/*
 * Spotify's answers, made into the shop's own shapes. Every field is read defensively: an item without an id or
 * a name is dropped (null), a missing detail becomes its empty value. Nothing here throws.
 */

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** The largest picture, and one for lists (the smallest that is still at least 200 px wide). */
function pictures(images: SpotifyImage[] | undefined): { large: string; small: string } {
  const all = (Array.isArray(images) ? images : [])
    // Spotify's pictures are absolute https; the stand-in's are this site's own (/covers/…, /api/art/…).
    .filter((i) => i && typeof i.url === "string" && /^(https:\/\/|\/covers\/|\/api\/art\/)/.test(i.url))
    .sort((a, b) => num(b.width) - num(a.width));
  const large = str(all[0]?.url);
  const small = str([...all].reverse().find((i) => num(i.width) >= 200)?.url) || large;
  return { large, small };
}

const artistsFrom = (list: SpotifyArtistRef[] | undefined): ArtistRef[] =>
  (Array.isArray(list) ? list : []).filter((a) => a && str(a.name)).map((a) => ({ id: str(a.id), name: str(a.name) }));

/** A barcode or a recording code: letters, digits and hyphens. Anything else isn't taken for one. */
const codeOf = (v: unknown): string | null => (typeof v === "string" && /^[A-Za-z0-9-]{4,32}$/.test(v.trim()) ? v.trim().toUpperCase() : null);

/** Why Spotify won't play something, as it names it (`market`, `product`, `explicit`…); null when it will. */
function reasonOf(restrictions: SpotifyRestrictions | undefined): string | null {
  const reason = str(restrictions?.reason);
  if (!reason) return null;
  return /^[a-z_]{1,40}$/.test(reason) ? reason : "other";
}

/** The longest a copyright line is taken to be: what is longer is something else. */
const LINE_MAX = 300;

/**
 * A record's copyright lines, each without the sign it may or may not open with ("(C) 2019 A Label", "℗ 2019 A
 * Label", "2019 A Label"): the page writes the sign from the line's kind. The same line twice is said once.
 */
function copyrightsFrom(list: SpotifyCopyright[] | undefined): Copyright[] {
  const out: Copyright[] = [];
  for (const line of Array.isArray(list) ? list : []) {
    const type = line?.type === "P" ? "P" : "C";
    const text = str(line?.text)
      .replace(/^\s*(?:\((?:c|p)\)|[\u00a9\u2117\u24b8\u24c5])\s*/i, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text && text.length <= LINE_MAX && !out.some((c) => c.type === type && c.text === text)) out.push({ type, text });
  }
  return out;
}

function trackRowFrom(t: SpotifyTrack | undefined, fallbackNumber: number): TrackRow | null {
  if (!t || !str(t.id) || !str(t.uri) || !str(t.name) || t.is_local) return null;
  return {
    id: str(t.id),
    uri: str(t.uri),
    title: str(t.name),
    durationMs: num(t.duration_ms),
    number: num(t.track_number) || fallbackNumber,
    disc: num(t.disc_number) || 1,
    explicit: t.explicit === true,
    // Said only where a market was named; a track nothing is said about is taken to play.
    playable: t.is_playable !== false && !reasonOf(t.restrictions),
    artists: artistsFrom(t.artists),
  };
}

/** An album with its tracks; null for anything that isn't one. */
export function albumFrom(a: SpotifyAlbum | undefined, addedAt: string | null = null): Release | null {
  if (!a || !str(a.id) || !str(a.name)) return null;
  const { large, small } = pictures(a.images);
  const tracks = (Array.isArray(a.tracks?.items) ? a.tracks.items : [])
    .map((t, i) => trackRowFrom(t, i + 1))
    .filter((t): t is TrackRow => t !== null);
  const releaseDate = str(a.release_date);
  const trackCount = num(a.total_tracks) || tracks.length;
  return {
    kind: "album",
    id: str(a.id),
    uri: str(a.uri) || `spotify:album:${str(a.id)}`,
    // By its id, until the shop's shelf gives it a name (lib/music/slug.ts).
    slug: str(a.id),
    href: hrefOf("album", str(a.id)),
    title: str(a.name),
    artists: artistsFrom(a.artists),
    releaseDate,
    year: releaseDate.slice(0, 4),
    cover: large,
    coverSmall: small,
    // The sum of its tracks' lengths, which an album with more tracks than came with it doesn't have.
    durationMs: trackCount > tracks.length ? 0 : tracks.reduce((sum, t) => sum + t.durationMs, 0),
    trackCount,
    // Its last track's disc, which only an album with all its tracks can say.
    discs: trackCount > tracks.length ? 0 : tracks.reduce((most, t) => Math.max(most, t.disc), 1),
    albumType: str(a.album_type) || "album",
    album: null,
    label: str(a.label) || null,
    copyrights: copyrightsFrom(a.copyrights),
    barcode: codeOf(a.external_ids?.upc) ?? codeOf(a.external_ids?.ean),
    isrc: null,
    restricted: reasonOf(a.restrictions),
    tracks,
    addedAt,
    externalUrl: str(a.external_urls?.spotify) || `https://open.spotify.com/album/${str(a.id)}`,
  };
}

/** The ids of the albums in a list (an artist's), in its order; what has none is left out. */
export const albumIdsFrom = (list: (SpotifyAlbum | null | undefined)[] | undefined): string[] =>
  (Array.isArray(list) ? list : []).map((a) => str(a?.id)).filter(Boolean);

/** A song; null for a podcast episode, a local file, or anything malformed. */
export function songFrom(t: SpotifyTrack | undefined | null, addedAt: string | null = null): Release | null {
  if (!t || (t.type && t.type !== "track")) return null;
  const row = trackRowFrom(t, 1);
  if (!row) return null;
  const { large, small } = pictures(t.album?.images);
  const releaseDate = str(t.album?.release_date);
  const albumId = str(t.album?.id);
  return {
    kind: "song",
    id: row.id,
    uri: row.uri,
    slug: row.id,
    href: hrefOf("song", row.id),
    title: row.title,
    artists: row.artists,
    releaseDate,
    year: releaseDate.slice(0, 4),
    cover: large,
    coverSmall: small,
    durationMs: row.durationMs,
    trackCount: 1,
    discs: 1,
    albumType: str(t.album?.album_type) || "single",
    album: albumId && str(t.album?.name) ? { id: albumId, title: str(t.album?.name), trackCount: num(t.album?.total_tracks) } : null,
    label: str(t.album?.label) || null,
    // Its record's, which only a record read whole brings with it (a single, in `recordFrom`).
    copyrights: copyrightsFrom(t.album?.copyrights),
    barcode: null,
    isrc: codeOf(t.external_ids?.isrc),
    // A track that is only said not to play (`is_playable`) is one its market doesn't have.
    restricted: reasonOf(t.restrictions) ?? (row.playable ? null : "market"),
    tracks: [row],
    addedAt,
    externalUrl: str(t.external_urls?.spotify) || `https://open.spotify.com/track/${row.id}`,
  };
}

/** The most tracks a single has and is still a song on the shelf: more is an EP, which is shelved as an album. */
const SINGLE_TRACKS = 3;

/**
 * A record as an artist's own list has it, read whole: an album, or, for a single, the song on its first side
 * (to Spotify a single is an album of a track or two; to the shop it is a song), with the single's other sides
 * after it, its barcode and its small print. Null for anything malformed.
 */
export function recordFrom(a: SpotifyAlbum | undefined): Release | null {
  const tracks = Array.isArray(a?.tracks?.items) ? a.tracks.items : [];
  const first = tracks[0];
  if (!a || str(a.album_type) !== "single" || (num(a.total_tracks) || tracks.length) > SINGLE_TRACKS || !first) return albumFrom(a);
  const song = songFrom({ ...first, album: { ...a, tracks: undefined } });
  if (!song) return null;
  const sides = tracks.map((t, i) => trackRowFrom(t, i + 1)).filter((t): t is TrackRow => t !== null);
  return {
    ...song,
    // Its record is the single itself: there is no album to say it comes from.
    album: null,
    barcode: codeOf(a.external_ids?.upc) ?? codeOf(a.external_ids?.ean),
    restricted: reasonOf(a.restrictions) ?? song.restricted,
    trackCount: sides.length,
    tracks: sides,
  };
}

/** As many records as were asked for at once, each in its place; null where there is none to be made. */
export function recordsFrom(body: SpotifySeveralAlbums | null | undefined, asked: number): (Release | null)[] {
  const list = Array.isArray(body?.albums) ? body.albums : [];
  return Array.from({ length: asked }, (_, i) => recordFrom(list[i] ?? undefined));
}

/**
 * What the visitor's player will go on to, as its sheet lists it: the first `most` tracks. A podcast's episode, a
 * local file and anything malformed are left out, as they are everywhere.
 */
export function queueFrom(body: SpotifyQueue | null | undefined, most = 30): QueuedTrack[] {
  const out: QueuedTrack[] = [];
  for (const t of Array.isArray(body?.queue) ? body.queue : []) {
    if (out.length >= most) break;
    const song = songFrom(t);
    if (song) out.push({ uri: song.uri, title: song.title, artists: song.artists.map((a) => a.name).join(", "), cover: song.coverSmall, durationMs: song.durationMs });
  }
  return out;
}

export function artistFrom(a: SpotifyArtist | undefined | null): Artist | null {
  if (!a || !str(a.id) || !str(a.name)) return null;
  return {
    id: str(a.id),
    name: str(a.name),
    image: pictures(a.images).large || null,
    externalUrl: str(a.external_urls?.spotify) || `https://open.spotify.com/artist/${str(a.id)}`,
  };
}
