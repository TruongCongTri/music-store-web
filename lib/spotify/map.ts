import type {
  DeviceInfo,
  PlaybackInfo,
  PlayingItem,
  QueuedTrack,
  SpotifyAlbum,
  SpotifyArtist,
  SpotifyArtistRef,
  SpotifyCopyright,
  SpotifyDevice,
  SpotifyDevices,
  SpotifyEpisode,
  SpotifyImage,
  SpotifyPlayback,
  SpotifyQueue,
  SpotifyRestrictions,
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

/** A page of an album's tracks (GET /albums/{id}/tracks) that starts `offset` tracks in: each one that can be listed. */
export function trackRowsFrom(items: SpotifyTrack[] | undefined, offset: number): TrackRow[] {
  return (Array.isArray(items) ? items : []).map((t, i) => trackRowFrom(t, offset + i + 1)).filter((t): t is TrackRow => t !== null);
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
    // Spotify has one picture of a record, in several sizes: its cover.
    pictures: [],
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
    pictures: [],
    durationMs: row.durationMs,
    trackCount: 1,
    discs: 1,
    albumType: str(t.album?.album_type) || "single",
    album: albumId && str(t.album?.name) ? { id: albumId, title: str(t.album?.name), trackCount: num(t.album?.total_tracks) } : null,
    label: str(t.album?.label) || null,
    // Its record's, which only a record read whole brings with it.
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

/** A device's id, as Spotify gives it and as a command names it: nothing is sent to one shaped otherwise. */
export const DEVICE_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** The longest a device's name is shown at: what is longer is cut. */
const NAME_MAX = 60;

/** One of the visitor's devices; null for one without a name, which could not be told from the others. */
function deviceFrom(d: SpotifyDevice | null | undefined): DeviceInfo | null {
  const name = str(d?.name).replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  if (!d || !name) return null;
  const id = str(d.id);
  const volume = d.volume_percent;
  return {
    id: DEVICE_ID.test(id) ? id : "",
    name,
    type: /^[A-Za-z_]{1,24}$/.test(str(d.type)) ? str(d.type).toLowerCase() : "",
    active: d.is_active === true,
    restricted: d.is_restricted === true,
    volumePercent: typeof volume === "number" && volume >= 0 && volume <= 100 ? Math.round(volume) : null,
    // Taken to be settable unless Spotify says it isn't: a command it then refuses is said in passing.
    supportsVolume: d.supports_volume !== false,
  };
}

/** The visitor's devices that are open just now, each once, twenty at most. */
export function devicesFrom(body: SpotifyDevices | null | undefined, most = 20): DeviceInfo[] {
  const out: DeviceInfo[] = [];
  for (const d of Array.isArray(body?.devices) ? body.devices : []) {
    const device = deviceFrom(d);
    if (!device || (device.id && out.some((o) => o.id === device.id))) continue;
    out.push(device);
    if (out.length >= most) break;
  }
  return out;
}

/** What is on, as the player names it: a track, or a podcast's episode; null for anything else. */
function playingFrom(item: SpotifyTrack | SpotifyEpisode | null | undefined): PlayingItem | null {
  if (!item) return null;
  if (item.type === "episode") {
    const e: SpotifyEpisode = item;
    if (!str(e.uri) || !str(e.name)) return null;
    const show = str(e.show?.name);
    return { uri: str(e.uri), title: str(e.name), artists: show, album: show, cover: pictures(e.images).small, durationMs: num(e.duration_ms) };
  }
  const t: SpotifyTrack = item;
  const song = songFrom(t);
  if (!song) return null;
  // The track that was asked for, where Spotify plays another pressing of it: the page knows it by that address.
  const asked = str(t.linked_from?.uri);
  return {
    uri: /^spotify:track:[A-Za-z0-9]{1,64}$/.test(asked) ? asked : song.uri,
    title: song.title,
    artists: song.artists.map((a) => a.name).join(", "),
    album: song.album?.title ?? "",
    cover: song.coverSmall,
    durationMs: song.durationMs,
  };
}

const KINDS = ["track", "episode", "ad"] as const;

/**
 * What the visitor's account is playing and on which of its devices, as the page follows it; null when Spotify says
 * nothing is playing anywhere (an empty answer). What Spotify won't do just now is kept by its own names, those
 * that are plain words.
 */
export function playbackFrom(body: SpotifyPlayback | null | undefined): PlaybackInfo | null {
  if (!body) return null;
  const refused = body.actions?.disallows;
  const repeat = body.repeat_state;
  const context = str(body.context?.uri);
  return {
    device: deviceFrom(body.device),
    playing: body.is_playing === true,
    progressMs: num(body.progress_ms),
    shuffle: body.shuffle_state === true,
    repeat: repeat === "track" || repeat === "context" ? repeat : "off",
    contextUri: /^spotify:[A-Za-z0-9:_-]{1,200}$/.test(context) ? context : null,
    kind: KINDS.find((k) => k === body.currently_playing_type) ?? "unknown",
    item: playingFrom(body.item),
    disallows: refused && typeof refused === "object" ? Object.keys(refused).filter((k) => refused[k] === true && /^[a-z_]{1,40}$/.test(k)) : [],
  };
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
