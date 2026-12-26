import type { Release } from "@/lib/music/types";
import type { EngineSnapshot } from "./types";

/**
 * A track Spotify plays that this page didn't ask for (queued in another of the visitor's Spotify apps, or Spotify's
 * own choice once what was asked for is over), as a release of its own, from what Spotify's player says of it: so
 * the player shows that track, and nothing of the record that was on before. It is a song by its track's id, which
 * is how the visitor's own songs are known: one of theirs is found on its shelf, and its page with it.
 */
export function foreignOf(uri: string, meta: NonNullable<EngineSnapshot["meta"]>, durationMs: number): Release {
  const id = uri.slice(uri.lastIndexOf(":") + 1);
  // Spotify's player names its artists as one line: kept so, as one.
  const artists = meta.artists ? [{ id: "", name: meta.artists }] : [];
  const cover = meta.cover ?? "";
  return {
    kind: "song",
    id,
    uri,
    slug: id,
    href: `/song/${id}`,
    title: meta.title,
    artists,
    releaseDate: "",
    year: "",
    cover,
    coverSmall: cover,
    durationMs,
    trackCount: 1,
    discs: 1,
    albumType: "",
    album: meta.album ? { id: "", title: meta.album, trackCount: 0 } : null,
    label: null,
    copyrights: [],
    barcode: null,
    isrc: null,
    restricted: null,
    tracks: [{ id, uri, title: meta.title, durationMs, number: 1, disc: 1, explicit: false, playable: true, artists }],
    addedAt: null,
    externalUrl: uri.startsWith("spotify:track:") ? `https://open.spotify.com/track/${id}` : "",
  };
}
