import { TRACKS_AT_MOST, tracksPartial } from "@/lib/music/tracks";
import type { Release, TrackRow } from "@/lib/music/types";
import { fetchTracksPage } from "./browser";

/*
 * The tracks a long album of the visitor's library didn't come with. Spotify sends a saved album with its first
 * fifty (GET /api/me/library); the rest are read a page at a time when they are wanted: as the album's list is
 * scrolled near them (components/detail/Tracklist.tsx), or all of them before the album is played or queued whole
 * (lib/player/store.ts). Asking only then spares Spotify's rate limit a page for every long album of a library that
 * is never opened that far. What is read is kept for the page's life, the same for the list and the player; the list
 * reads it as a store.
 */

/** What has been read of an album's later tracks. */
export interface Later {
  /** The tracks read after those the album came with, in order. */
  tracks: TrackRow[];
  /** A page is being read. */
  reading: boolean;
  /** The last page could not be read: no more is asked for until `readLaterAgain` (or a press that plays the album). */
  failed: boolean;
  /** There are no more: Spotify has said so, or the list holds as many as it ever does (`TRACKS_AT_MOST`). */
  done: boolean;
}

interface Entry {
  /** How many tracks the album came with: its later tracks start there. */
  from: number;
  /** Where the next page starts, in Spotify's count of the album's tracks. */
  next: number;
  /** As many tracks as its list ever holds. */
  most: number;
  later: Later;
  reading: Promise<void> | null;
}

/** Nothing read: what an album that came whole is, too. */
export const NOTHING_LATER: Later = { tracks: [], reading: false, failed: false, done: false };

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();

function entryOf(album: Release): Entry {
  let entry = entries.get(album.id);
  if (!entry) {
    // The first to ask has the album as it came (no later track is anywhere before this entry exists).
    entry = { from: album.tracks.length, next: album.tracks.length, most: Math.min(album.trackCount, TRACKS_AT_MOST), later: NOTHING_LATER, reading: null };
    entries.set(album.id, entry);
  }
  return entry;
}

function change(entry: Entry, to: Partial<Later>) {
  entry.later = { ...entry.later, ...to };
  listeners.forEach((listener) => listener());
}

/** The list holds as many as it ever does, or the next page would start past them (this site asks no further). */
const full = (entry: Entry, tracks: readonly TrackRow[]) => entry.from + tracks.length >= entry.most || entry.next >= TRACKS_AT_MOST;

/** What has been read of `album`'s later tracks: the same object for as long as nothing changes. */
export const laterOf = (album: Release): Later => entries.get(album.id)?.later ?? NOTHING_LATER;

/** `album` with the later tracks read for it so far: the album itself while there are none. */
export function withLater(album: Release): Release {
  const entry = entries.get(album.id);
  if (!entry?.later.tracks.length) return album;
  return { ...album, tracks: [...album.tracks.slice(0, entry.from), ...entry.later.tracks] };
}

/**
 * Some of `album`'s tracks are still to read: it came with its first ones (`tracksPartial`), and Spotify hasn't said
 * there are no more (an album with a track that can't be listed, a local file, never has all `trackCount` of them).
 */
export const laterToRead = (album: Release): boolean => tracksPartial(album) && !entries.get(album.id)?.later.done;

/** Tells `listener` whenever more of any album's tracks has been read (or failed to be). Returns how to stop. */
export function onLater(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Reads the next page of `album`'s later tracks. A page that is being read is waited for instead; nothing is asked
 * when the last page failed or there are no more. Never rejects: a failure is logged, and kept as `failed`.
 */
export function readLater(album: Release): Promise<void> {
  const entry = entryOf(album);
  if (entry.reading) return entry.reading;
  if (entry.later.done || entry.later.failed) return Promise.resolve();
  if (full(entry, entry.later.tracks)) {
    change(entry, { done: true });
    return Promise.resolve();
  }
  change(entry, { reading: true });
  const reading = fetchTracksPage(album.id, entry.next)
    .then((page) => {
      // A track that is listed already is not listed twice: the first page asked for starts at the number of tracks
      // the album came with, which is fewer than Spotify sent when one of them could not be listed (a local file).
      const listed = new Set([...album.tracks.slice(0, entry.from), ...entry.later.tracks].map((t) => t.id));
      const tracks = [...entry.later.tracks, ...page.tracks.filter((t) => !listed.has(t.id))].slice(0, entry.most - entry.from);
      if (page.next !== null) entry.next = page.next;
      change(entry, { tracks, reading: false, done: page.next === null || full(entry, tracks) });
    })
    .catch((e: unknown) => {
      console.error("[library] an album's later tracks could not be read:", e instanceof Error ? e.message : e);
      change(entry, { reading: false, failed: true });
    })
    .finally(() => {
      entry.reading = null;
    });
  entry.reading = reading;
  return reading;
}

/** Asks again for the page that could not be read. */
export function readLaterAgain(album: Release): Promise<void> {
  const entry = entryOf(album);
  if (entry.later.failed) change(entry, { failed: false });
  return readLater(album);
}

/**
 * `album` with every one of its tracks that can be had: the later ones not read yet are read, page after page. A
 * page that can't be read ends it there, and the album comes back with what there is (still `tracksPartial`).
 * Asked by a press, which is a new try: what failed before is asked again.
 */
export async function readWhole(album: Release): Promise<Release> {
  const entry = entryOf(album);
  if (entry.later.failed) change(entry, { failed: false });
  while (!entry.later.done && !entry.later.failed) await readLater(album);
  return { ...album, tracks: [...album.tracks.slice(0, entry.from), ...entry.later.tracks] };
}
