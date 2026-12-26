/**
 * How long the server keeps what Spotify says, and the tags that let a deploy or a script expire it
 * (`revalidateTag`). The profiles are in next.config.ts (`cacheLife`). Spotify's answers themselves are kept on
 * disk for the same times (lib/api/kept.ts): an entry expired early is made again from those while they last.
 *
 * Only what is the same for every visitor is cached. A visitor's library, their listens and their tokens are
 * read on every request and never stored.
 */

export const PROFILES = {
  /** The shop's shelf: its albums and songs. */
  catalog: "catalog",
  /** Artists' names and pictures. */
  artists: "artists",
} as const;

/** Cache tags, one per resource and one per item. */
export const TAGS = {
  shelf: "shelf",
  album: (id: string) => `album:${id}`,
  track: (id: string) => `track:${id}`,
  artist: (id: string) => `artist:${id}`,
} as const;
