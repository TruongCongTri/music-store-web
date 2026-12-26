/**
 * How long the server keeps the shop's shelf and its artists (the stand-in's) and the words of songs (LRCLIB's),
 * and the tags that let a deploy or a script expire the shelf (`revalidateTag`). The profiles are in next.config.ts
 * (`cacheLife`).
 *
 * Only what is the same for every visitor is cached. A visitor's library, their listens and their tokens are
 * read on every request and never stored.
 */

export const PROFILES = {
  /** The shop's shelf: its albums and songs. */
  catalog: "catalog",
  /** Artists' names and pictures. */
  artists: "artists",
  /** A song's words, from LRCLIB (lib/data/lyrics.ts): found, and not found. */
  lyrics: "lyrics",
  lyricsMissing: "lyricsMissing",
} as const;

/** Cache tags, one per resource and one per item. */
export const TAGS = {
  shelf: "shelf",
  album: (id: string) => `album:${id}`,
  track: (id: string) => `track:${id}`,
  artist: (id: string) => `artist:${id}`,
} as const;
