/**
 * Every shape the site reads from outside, written by hand from Spotify's Web API reference (docs/api.md has the
 * table). Only the fields the site uses are listed, and every one is optional: Spotify has removed fields before
 * (`label`, `popularity`, an artist's `followers`, the user's `product` in February 2026), so nothing here is
 * trusted to be present.
 * lib/spotify/map.ts turns these into the shop's own shapes (lib/music/types.ts) and drops what is malformed.
 */

export interface SpotifyImage {
  url?: string;
  width?: number | null;
  height?: number | null;
}

export interface SpotifyArtistRef {
  id?: string;
  name?: string;
}

export interface SpotifyArtist extends SpotifyArtistRef {
  images?: SpotifyImage[];
  external_urls?: { spotify?: string };
}

/** Why Spotify won't play something for whoever asks: `market`, `product`, `explicit`… */
export interface SpotifyRestrictions {
  reason?: string;
}

export interface SpotifyTrack {
  id?: string;
  uri?: string;
  name?: string;
  duration_ms?: number;
  /** Its place on its disc, from 1: the numbers start again on each disc. */
  track_number?: number;
  disc_number?: number;
  explicit?: boolean;
  /** Answered when a market is named: false for a track that can't be played there. */
  is_playable?: boolean;
  restrictions?: SpotifyRestrictions;
  /** Marked deprecated in Spotify's reference (read 24 December 2026) and still answered; not on an album's own tracks. */
  external_ids?: { isrc?: string };
  /** `track`; an `episode` (a podcast) is not a song and is left out. */
  type?: string;
  /** A track that was saved from a local file has no page on Spotify and cannot be played here. */
  is_local?: boolean;
  artists?: SpotifyArtistRef[];
  album?: SpotifyAlbum;
  external_urls?: { spotify?: string };
}

/** An album as it comes on its own, with its tracks; in a list (an artist's albums) it comes without them. */
export interface SpotifyAlbum {
  id?: string;
  uri?: string;
  name?: string;
  album_type?: string;
  total_tracks?: number;
  /** `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, as `release_date_precision` says. */
  release_date?: string;
  /** Marked deprecated in Spotify's reference (read 24 December 2026) and still answered: shown when it is there. */
  label?: string;
  /** Deprecated and still answered, like `label`. */
  external_ids?: { upc?: string; ean?: string };
  /** The lines at the foot of the album's page on Spotify. A track's album comes without them. */
  copyrights?: SpotifyCopyright[];
  restrictions?: SpotifyRestrictions;
  images?: SpotifyImage[];
  artists?: SpotifyArtistRef[];
  /** The first page of its tracks; `total_tracks` says how many the album has (`API.albums.tracks` has the rest). */
  tracks?: { items?: SpotifyTrack[] };
  external_urls?: { spotify?: string };
}

/** One of an album's copyright lines: `C` for the copyright, `P` for the sound recording's. */
export interface SpotifyCopyright {
  text?: string;
  type?: string;
}

/** Several albums asked for by id at once, in the order asked; null where Spotify has none by that id. */
export interface SpotifySeveralAlbums {
  albums?: (SpotifyAlbum | null)[];
}

/** A page of a list: `next` is the next page's address, or null on the last. */
export interface SpotifyPaging<T> {
  items?: T[];
  next?: string | null;
  total?: number;
}

export interface SpotifySavedAlbum {
  added_at?: string;
  album?: SpotifyAlbum;
}

export interface SpotifySavedTrack {
  added_at?: string;
  track?: SpotifyTrack;
}

export interface SpotifyPlayHistory {
  played_at?: string;
  track?: SpotifyTrack;
  context?: { uri?: string } | null;
}

export interface SpotifyPlayback {
  is_playing?: boolean;
  progress_ms?: number | null;
  item?: SpotifyTrack | null;
  context?: { uri?: string } | null;
}

/** What the visitor's player is on and will go on to: what they queued first, then the rest of what it plays from. */
export interface SpotifyQueue {
  currently_playing?: SpotifyTrack | null;
  /** Tracks, and podcast episodes, which are left out. */
  queue?: SpotifyTrack[];
}

export interface SpotifyUser {
  id?: string;
  display_name?: string | null;
  images?: SpotifyImage[];
}

/** The account service's answer to a code or a refresh token. A refresh may come without a new refresh token. */
export interface SpotifyTokens {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
}

/** Spotify's error body: `{ "error": { "status": 401, "message": "…", "reason": "…" } }`. */
export interface SpotifyErrorBody {
  error?: { status?: number; message?: string; reason?: string } | string;
  error_description?: string;
}

/* ---- This site's own routes ---- */

/** One item: `{ "data": { … } }`. */
export interface ApiItem<T> {
  data: T;
}

/** An error from this site's routes: an RFC 9457 problem document. Clients branch on `status` and `code`. */
export interface ApiProblem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  code?: string;
}

/** GET /api/auth/token. */
export interface SessionToken {
  accessToken: string;
  /** When it stops working, in ms since the epoch. */
  expiresAt: number;
}

/** PUT /api/player/play: what to play on which of the visitor's devices. */
export interface PlayRequest {
  deviceId: string;
  /** An album (`spotify:album:…`), with `offset` the track to start at (from 0). */
  contextUri?: string;
  offset?: number;
  /** Or tracks on their own (`spotify:track:…`), at most 50. */
  uris?: string[];
  positionMs?: number;
}

/** POST /api/player/queue: tracks to put at the end of the visitor's queue, in this order. */
export interface QueueRequest {
  deviceId: string;
  /** `spotify:track:…`, at most 30: Spotify takes them one request at a time. */
  uris: string[];
}

/** Its answer: how many of them Spotify took, counted from the first. */
export interface QueueAdded {
  added: number;
}

/** GET /api/player/queue: one of the tracks the visitor's player will go on to. */
export interface QueuedTrack {
  uri: string;
  title: string;
  artists: string;
  /** A small picture of its cover; empty when Spotify has none. */
  cover: string;
  durationMs: number;
}

/** PUT /api/player/shuffle. */
export interface ShuffleRequest {
  deviceId: string;
  state: boolean;
}

/** PUT /api/player/repeat: `track` repeats the one that is on, `context` the album or the list it is played from. */
export interface RepeatRequest {
  deviceId: string;
  state: "track" | "context" | "off";
}
