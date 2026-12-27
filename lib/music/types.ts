/**
 * The shop's own shapes: what its pages and its browser code pass around. They are made from Spotify's answers
 * (lib/spotify/map.ts) and from the stand-in's (lib/mock-api); nothing outside lib/api and lib/spotify reads
 * Spotify's shapes directly.
 */

/** The two shelves: albums, and songs (singles and saved tracks). */
export type Kind = "album" | "song";

export interface ArtistRef {
  id: string;
  name: string;
}

/** One track of a release, as the tracklist and the player's queue read it. */
export interface TrackRow {
  id: string;
  /** `spotify:track:…`; `demo:track:…` in the stand-in (played by the in-browser synth). */
  uri: string;
  title: string;
  durationMs: number;
  /** Its place on its disc, from 1: the numbers start again on each disc. */
  number: number;
  /** The disc it is on, from 1. */
  disc: number;
  explicit: boolean;
  /** False when Spotify says it can't be played in the country the shelf is read for. */
  playable: boolean;
  artists: ArtistRef[];
}

/** One of the lines at the foot of a record: `C` the copyright, `P` the sound recording's. */
export interface Copyright {
  type: "C" | "P";
  text: string;
}

/**
 * A picture of a record other than its cover: a scan of its back, its disc, its booklet. The stand-in has them for
 * some of its records (lib/mock-api, public/covers/more). Spotify gives a record one picture, its cover, and a
 * track none of its own, so a release read from Spotify has none.
 */
export interface Picture {
  url: string;
  /** What it shows: `back`, `disc`, `booklet`, `obi`, `tray`, `liner`, `poster` or `panel`. */
  kind: string;
  width: number;
  height: number;
}

/** An album or a song: one disc on a shelf, one page. */
export interface Release {
  kind: Kind;
  id: string;
  /** `spotify:album:…` or `spotify:track:…` (`demo:…` in the stand-in). */
  uri: string;
  /** Its name in its page's address: a readable one on the shop's own shelf (lib/music/slug.ts), its id anywhere else. */
  slug: string;
  /** Its page on this site: `/album/<slug>` or `/song/<slug>`. */
  href: string;
  title: string;
  artists: ArtistRef[];
  /** `YYYY-MM-DD`, or as precise as Spotify knows it (`YYYY`, `YYYY-MM`). */
  releaseDate: string;
  year: string;
  /** The cover, largest first: on the disc and on its page. `coverSmall` for lists. */
  cover: string;
  coverSmall: string;
  /** What else there is to see of it, for its page; empty for anything read from Spotify (see `Picture`). */
  pictures: Picture[];
  /** A song's length; an album's, as the sum of its tracks' (0 when it has more tracks than it came with). */
  durationMs: number;
  /** An album's number of tracks; a song's is 1, or as many as its single has when it came with its other sides. */
  trackCount: number;
  /** How many discs an album's tracks are on (1 for a song); 0 for an album that came without all its tracks. */
  discs: number;
  /** `album`, `single` or `compilation`. */
  albumType: string;
  /** A song's album, when it has one, and how many tracks that album has (0 when Spotify didn't say). */
  album: { id: string; title: string; trackCount: number } | null;
  label: string | null;
  /**
   * The record's copyright lines. Empty when Spotify gave none (a song read by itself comes without its record's),
   * and for an album on the shop's own shelf as a page is sent it: they come with its tracks.
   */
  copyrights: Copyright[];
  /** A record's barcode (UPC, or EAN), and a song's recording code (ISRC), when Spotify gives them. */
  barcode: string | null;
  isrc: string | null;
  /** Why Spotify won't play it (`market`, `product`, `explicit`…); null when it will. */
  restricted: string | null;
  /**
   * An album's tracks, in order: all of them on the shop's own shelf (up to `TRACKS_AT_MOST`), the first page of
   * them for one from a visitor's library (see `trackCount`). Empty on the shop's own shelf as a page is sent
   * it: the browser asks for an album's when it is opened or played (lib/music/tracks.ts). A song's is itself,
   * followed by the other sides of its single when it came with them.
   */
  tracks: TrackRow[];
  /** When it was saved to the library (ISO 8601), if it comes from one. */
  addedAt: string | null;
  /** Its page on Spotify. */
  externalUrl: string;
}

/** The shop's shelves, as the server sends them to the page: the stand-in's, a catalogue kept in this app, played by a synth. */
export interface Catalog {
  albums: Release[];
  songs: Release[];
}

/** A song the visitor played, and when. */
export interface Listen {
  song: Release;
  playedAt: string;
}

/** Where the visitor left off. */
export interface Resume {
  song: Release;
  positionMs: number;
  /** The album or playlist it was played from, if any (`spotify:album:…`). */
  contextUri: string | null;
}

/** A part of a visitor's library that is read by itself, and may be missing without the rest failing. */
export type LibraryPart = "albums" | "songs" | "recent" | "resume";

/**
 * A signed-in visitor's own library (GET /api/me/library). Never cached by the server; the visitor's browser keeps
 * it for the tab, a little while (components/home/library.ts).
 */
export interface Library {
  connected: boolean;
  profile: { name: string; image: string | null } | null;
  albums: Release[];
  songs: Release[];
  recent: Listen[];
  resume: Resume | null;
  /**
   * The parts Spotify would not give just now (no answer, a rate limit): empty here, and not to be taken for
   * empty there. Absent when every part came.
   */
  leftOut?: LibraryPart[];
}

export interface Artist {
  id: string;
  name: string;
  /** The singer's or band's picture, largest; null when Spotify has none. */
  image: string | null;
  externalUrl: string;
}

/** How a shelf is ordered: by release date, by when it was added, by singer, by title or by length. */
export type SortMode = "date" | "recent" | "artist" | "title" | "length";

/** Which way round an order runs: `desc` is newest, last added or longest first; `asc` is the other way, and A to Z. */
export type SortDir = "asc" | "desc";

export interface Sort {
  mode: SortMode;
  dir: SortDir;
}
