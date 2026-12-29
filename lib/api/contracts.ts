/**
 * Every shape the site reads from outside, written by hand from Spotify's Web API reference (docs/api.md has the
 * table). Only the fields the site uses are listed, and every one is optional: Spotify has removed fields before
 * (`label`, `popularity`, an artist's `followers`, the user's `product` in February 2026), so nothing here is
 * trusted to be present.
 * lib/spotify/map.ts turns these into the shop's own shapes (lib/music/types.ts) and drops what is malformed.
 */

import type { TrackRow } from "@/lib/music/types";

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
  /** The track that was asked for, when Spotify plays another pressing of it in its place. */
  linked_from?: { uri?: string } | null;
  artists?: SpotifyArtistRef[];
  album?: SpotifyAlbum;
  external_urls?: { spotify?: string };
}

/** A podcast's episode, which the player's state names when asked to (`additional_types=episode`). */
export interface SpotifyEpisode {
  id?: string;
  uri?: string;
  name?: string;
  duration_ms?: number;
  /** `episode`. */
  type?: string;
  images?: SpotifyImage[];
  show?: { name?: string };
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

/** One of the account's devices: an app, a speaker, a browser tab that Spotify's player runs in. */
export interface SpotifyDevice {
  /** Not promised to stay the same, and may be missing: such a device can't be named in a command. */
  id?: string | null;
  is_active?: boolean;
  is_private_session?: boolean;
  /** No command of the Web API is taken by it. */
  is_restricted?: boolean;
  name?: string;
  /** `computer`, `smartphone`, `speaker`… */
  type?: string;
  /** 0 to 100; null where it doesn't say. */
  volume_percent?: number | null;
  supports_volume?: boolean;
}

/** GET /me/player/devices. */
export interface SpotifyDevices {
  devices?: SpotifyDevice[];
}

/** GET /me/player: what the account is playing, and on which of its devices. */
export interface SpotifyPlayback {
  device?: SpotifyDevice | null;
  /** `off`, `track` or `context`. */
  repeat_state?: string;
  shuffle_state?: boolean;
  is_playing?: boolean;
  progress_ms?: number | null;
  /** A track; an episode where those were asked for; null for an advertisement, and for what Spotify can't name. */
  item?: SpotifyTrack | SpotifyEpisode | null;
  /** `track`, `episode`, `ad` or `unknown`. */
  currently_playing_type?: string;
  context?: { uri?: string } | null;
  /** What Spotify won't do just now, each by name (`skipping_next`, `seeking`, `toggling_shuffle`…): true for those. */
  actions?: { disallows?: Record<string, boolean | null | undefined> | null } | null;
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

/* ---- Not Spotify's: a song's words ---- */

/**
 * A track's record at LRCLIB (https://lrclib.net/docs), which the site asks for a song's words: Spotify gives
 * developers none. Only what the site uses, every field optional, as above. `syncedLyrics` is LRC: a line to a
 * line of the song, each led by when it is sung (`[mm:ss.xx]`).
 */
export interface LrclibRecord {
  trackName?: string;
  artistName?: string;
  /** In seconds. */
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

/**
 * YouTube's Data API v3 (docs/api.md, "A soundtrack's trailer"): what a soundtrack's trailer is found with. Only
 * what the site uses, every field optional, as above. A search's titles come HTML-escaped; a video's are plain.
 */
export interface YouTubeSearch {
  items?: {
    id?: { kind?: string; videoId?: string };
    snippet?: { title?: string; channelId?: string; channelTitle?: string; publishedAt?: string; liveBroadcastContent?: string };
  }[];
}

export interface YouTubeVideos {
  items?: {
    id?: string;
    snippet?: {
      title?: string;
      channelTitle?: string;
      publishedAt?: string;
      thumbnails?: Record<string, { url?: string; width?: number; height?: number } | undefined>;
    };
    status?: { embeddable?: boolean; privacyStatus?: string };
    /** `ytRating` is "ytAgeRestricted" for a video YouTube shows only to its own signed-in adults. */
    contentDetails?: { contentRating?: { ytRating?: string } };
  }[];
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

/** GET /api/auth/token: the visitor's access token (the route answers `null` in its place when nobody is signed in). */
export interface SessionToken {
  accessToken: string;
  /** When it stops working, in ms since the epoch, by the server's clock. */
  expiresAt: number;
  /** How long it works from when this was answered, in ms: what a browser goes by, whose clock may be another. */
  lastsMs: number;
}

/**
 * GET /api/auth/token's answer. `again`: the session that was here has just been ended by Spotify, and the page may
 * ask to be signed in again unseen (GET /api/auth/login?quiet=1), once: said only where the site has the app's
 * secret, since it is from a sign-in made with it that Spotify sends a visitor straight back.
 */
export interface SessionAnswer extends ApiItem<SessionToken | null> {
  again?: true;
}

/**
 * GET /api/me/albums/{id}/tracks: a page of an album's tracks, and where the next page starts (counted in Spotify's
 * tracks, which may be more than the ones listed here: a local file is left out); null when there are no more.
 */
export interface TracksPage {
  tracks: TrackRow[];
  next: number | null;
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

/** One of the visitor's Spotify devices (GET /api/player/devices, and in GET /api/player/state). */
export interface DeviceInfo {
  /** Empty when Spotify gives none: nothing can then be sent to it. */
  id: string;
  name: string;
  /** Its kind as Spotify names it, in lower case: `computer`, `smartphone`, `speaker`… */
  type: string;
  /** The one the account is playing on. */
  active: boolean;
  /** It takes no commands from the Web API. */
  restricted: boolean;
  /** How loud it is, 0 to 100; null when it doesn't say. */
  volumePercent: number | null;
  /** Whether how loud it is can be set from here. */
  supportsVolume: boolean;
}

/** What is on, as Spotify names it. */
export interface PlayingItem {
  uri: string;
  title: string;
  /** Its artists as one line; for a podcast's episode, the podcast's name. */
  artists: string;
  album: string;
  /** A picture of its cover; empty when Spotify has none. */
  cover: string;
  durationMs: number;
}

/** GET /api/player/state: what the visitor's account is playing, and on which of its devices. */
export interface PlaybackInfo {
  device: DeviceInfo | null;
  playing: boolean;
  progressMs: number;
  shuffle: boolean;
  repeat: RepeatRequest["state"];
  /** What it plays from (`spotify:album:…`, a playlist's…); null when Spotify names nothing. */
  contextUri: string | null;
  /** A track, a podcast's `episode` or an `ad`; `unknown` when Spotify doesn't say. */
  kind: "track" | "episode" | "ad" | "unknown";
  /** The track or episode that is on; null for an advertisement, and when nothing is. */
  item: PlayingItem | null;
  /** What Spotify won't do just now, by its own names: `skipping_next`, `seeking`, `toggling_shuffle`… */
  disallows: string[];
}

/** PUT /api/player/transfer: moves what is playing to another of the visitor's devices. */
export interface TransferRequest {
  deviceId: string;
  /** True: it plays there, whatever it was doing. Left out: it goes on as it was, playing or paused. */
  play?: boolean;
}

/** PUT /api/player/pause and /resume, POST /api/player/next and /previous: the device the command is for. */
export interface DeviceRequest {
  deviceId: string;
}

/** PUT /api/player/seek. */
export interface SeekRequest {
  deviceId: string;
  positionMs: number;
}

/** PUT /api/player/volume. */
export interface VolumeRequest {
  deviceId: string;
  /** 0 to 100. */
  percent: number;
}

/** One line of a song's words, and when in the track it is sung. A line with no words is a stretch without singing. */
export interface LyricLine {
  atMs: number;
  text: string;
}

/**
 * GET /api/lyrics: a track's words. `synced`: each line with its time, so the one being sung can be told; `plain`:
 * the words alone, where nobody has timed them; `instrumental`: the track has none.
 */
export type Lyrics = { kind: "synced"; lines: LyricLine[] } | { kind: "plain"; lines: string[] } | { kind: "instrumental" };

/** What GET /api/lyrics is asked with, in its address: the track as Spotify names it, and how long it is. */
export interface LyricsQuery {
  title: string;
  artist: string;
  album: string;
  durationMs: number;
}

/**
 * GET /api/trailer: a soundtrack's film's trailer on YouTube, from the film's studio's own channel. `still` is
 * YouTube's largest picture of it (on i.ytimg.com); the video plays in YouTube's player, embedded.
 */
export interface Trailer {
  videoId: string;
  title: string;
  /** The channel's name, as YouTube gives it: what the page credits. */
  channel: string;
  publishedAt: string;
  still: { url: string; width: number; height: number };
}

/** What GET /api/trailer is asked with: the record's title, label, copyright lines and year, as Spotify gives them. */
export interface TrailerQuery {
  title: string;
  label: string;
  rights: string[];
  year: string;
}
