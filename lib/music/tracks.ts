import type { Release } from "./types";

/**
 * How many of its tracks an album comes with, at most. Spotify's album object carries a page of them and no
 * more, and a page of an album's tracks is fifty at most: the stand-in sends as many. What tells a whole album
 * from part of one is the number that came against `trackCount`, never this.
 */
export const TRACKS_PER_ALBUM = 50;

/**
 * The most tracks of one album the shop's shelf reads: the page it comes with and nine more. A list holds no
 * more rows open than that while an album's tracks are read.
 */
export const TRACKS_AT_MOST = 500;

/**
 * An album as the shop's shelf lists it on a page: known to have tracks, sent without them
 * (lib/data/catalog.ts). Its page and the player ask for them when they are wanted (`fetchAlbum`).
 */
export const tracksPending = (release: Release): boolean => release.kind === "album" && release.tracks.length === 0 && release.trackCount > 0;

/**
 * An album of a visitor's library that came with fewer of its tracks than it has: Spotify sends a saved album with
 * its first fifty. The rest are read when they are wanted (lib/api/albumTracks.ts), up to `TRACKS_AT_MOST`. The
 * shop's own albums never are: the server reads each one whole (lib/data/catalog.ts).
 */
export const tracksPartial = (release: Release): boolean =>
  release.kind === "album" &&
  release.uri.startsWith("spotify:") &&
  release.tracks.length > 0 &&
  release.tracks.length < Math.min(release.trackCount, TRACKS_AT_MOST);
