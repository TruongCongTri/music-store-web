import "server-only";
import type { SpotifyPaging, SpotifyPlayback, SpotifyPlayHistory, SpotifySavedAlbum, SpotifySavedTrack, SpotifyTrack, SpotifyUser, TracksPage } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { apiAll, apiGet, apiGetOrNull, LIMIT_MAX } from "@/lib/api/http";
import type { Library, LibraryPart, Listen, Release } from "@/lib/music/types";
import { albumFrom, songFrom, trackRowsFrom } from "@/lib/spotify/map";

/*
 * A signed-in visitor's own library, read with their token on every request and never cached: their saved
 * albums and songs (the two shelves), what they played last, and where they left off. A saved album comes with the
 * first fifty of its tracks; the rest of a longer one are read a page at a time when they are wanted
 * (`readAlbumTracks`).
 */

/** What a signed-out visitor gets. */
export const NO_LIBRARY: Library = { connected: false, profile: null, albums: [], songs: [], recent: [], resume: null };

/**
 * A part of the library that may be missing without the rest failing (a scope the visitor didn't grant, a rate
 * limit). A token that is no longer good is not such a case: that fails the whole read. A part that Spotify may
 * well give the next time (no answer, a rate limit, a fault of its own) is noted in `leftOut`, so that it is not
 * taken for an empty shelf.
 */
const optional =
  <T>(leftOut: LibraryPart[], part: LibraryPart, what: string, empty: T) =>
  (e: unknown): T => {
    if (e instanceof ApiError && e.unauthorized) throw e;
    console.error(`[api] library: ${what} left out:`, e instanceof Error ? e.message : e);
    if (!(e instanceof ApiError) || e.retryable) leftOut.push(part);
    return empty;
  };

const unique = <T extends { id: string }>(list: (T | null)[]): T[] => {
  const seen = new Set<string>();
  return list.filter((r): r is T => r !== null && !seen.has(r.id) && !!seen.add(r.id));
};

export async function readLibrary(token: string): Promise<Library> {
  const caller = { token };
  const leftOut: LibraryPart[] = [];
  const [profile, albums, tracks, history, playback] = await Promise.all([
    apiGet<SpotifyUser>(API.me.profile, caller),
    apiAll<SpotifySavedAlbum>(API.me.albums, caller).catch(optional(leftOut, "albums", "saved albums", [])),
    apiAll<SpotifySavedTrack>(API.me.tracks, caller).catch(optional(leftOut, "songs", "saved songs", [])),
    apiGet<{ items?: SpotifyPlayHistory[] }>(API.me.recentlyPlayed, caller, { limit: LIMIT_MAX }).catch(optional(leftOut, "recent", "last listens", null)),
    apiGet<SpotifyPlayback>(API.me.player, caller).catch(optional(leftOut, "resume", "playback state", null)),
  ]);

  // What was played last, each song once (its latest play).
  const listens: Listen[] = [];
  const heard = new Set<string>();
  for (const play of history?.items ?? []) {
    const song = songFrom(play?.track);
    if (!song || heard.has(song.id) || typeof play.played_at !== "string") continue;
    heard.add(song.id);
    listens.push({ song, playedAt: play.played_at });
  }

  const playing: Release | null = songFrom(playback?.item);
  const image = profile?.images?.find((i) => typeof i?.url === "string" && i.url.startsWith("https://"))?.url ?? null;

  return {
    connected: true,
    profile: { name: profile?.display_name || "Spotify listener", image },
    albums: unique(albums.map((a) => albumFrom(a?.album, typeof a?.added_at === "string" ? a.added_at : null))),
    songs: unique(tracks.map((t) => songFrom(t?.track, typeof t?.added_at === "string" ? t.added_at : null))),
    recent: listens.slice(0, 24),
    resume: playing
      ? { song: playing, positionMs: Math.max(0, playback?.progress_ms ?? 0), contextUri: playback?.context?.uri ?? null }
      : null,
    ...(leftOut.length ? { leftOut } : {}),
  };
}

/**
 * A page of an album's tracks (fifty at most) from `offset`: those a long album of the visitor's library didn't
 * come with. Null when Spotify has no such album. Read with their token, never cached.
 */
export async function readAlbumTracks(id: string, offset: number, token: string): Promise<TracksPage | null> {
  const page = await apiGetOrNull<SpotifyPaging<SpotifyTrack>>(API.albums.tracks(id), { token }, { limit: LIMIT_MAX, offset });
  if (!page) return null;
  const items = Array.isArray(page.items) ? page.items : [];
  // The next page starts after every track Spotify sent, listed or not; with none sent, there is no next page.
  return { tracks: trackRowsFrom(items, offset), next: items.length && page.next ? offset + items.length : null };
}
