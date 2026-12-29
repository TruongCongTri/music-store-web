/**
 * Every API endpoint the site calls, in one place.
 *
 * The backend here is Spotify's Web API. It is called from the server only (lib/api/http.ts), and only with a
 * signed-in visitor's token: for what is theirs (their library, what they played) and to play it. The browser
 * calls this site's own routes (`SITE_API`), with one exception Spotify imposes: its Web Playback SDK runs in the
 * browser and asks for an access token there (`SITE_API.token` hands it a short-lived one; the refresh token
 * never leaves the server).
 *
 * The shop's own shelf, which every visitor sees, asks Spotify nothing: a call without a token goes to the
 * placeholder base URL `mock://spotify/v1`, a stand-in inside this app (lib/mock-api) that answers the same paths
 * with a catalogue of its own (the records of Ryuichi Sakamoto and Yellow Magic Orchestra), so the site runs and
 * builds with no account at all. docs/api.md describes every call.
 */

import type { TrailerQuery } from "./contracts";

const PLACEHOLDER_API = "mock://spotify/v1";
const SPOTIFY_API = "https://api.spotify.com/v1";

/** The Spotify app's client id (public: it is in every sign-in address). Empty: no Spotify app is configured. */
export const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID?.trim() ?? "";

/** Visitors can sign in with Spotify (needs only the client id: the sign-in is PKCE, with no secret). */
export const signInConfigured = () => SPOTIFY_CLIENT_ID !== "";

/** The API's base URL for a call: Spotify's with a visitor's token, the stand-in's without. */
export const apiBaseFor = (standIn: boolean) => (standIn ? PLACEHOLDER_API : SPOTIFY_API);

const seg = (v: string | number) => encodeURIComponent(String(v));

/**
 * Spotify's Web API (paths under the base URL). Lists take `?limit=` (at most 50) and `?offset=`. The stand-in
 * answers the shop's shelf (`albums`, `tracks` and `artists` by id); Spotify is asked only with a visitor's token.
 */
export const API = {
  albums: {
    /** → `SpotifyAlbum`, with the first page of its tracks (`total_tracks` says how many it has) */
    byId: (id: string) => `/albums/${seg(id)}`,
    /** `?limit=` (at most 50) and `?offset=` → `SpotifyPaging<SpotifyTrack>`: the tracks a long album didn't come with */
    tracks: (id: string) => `/albums/${seg(id)}/tracks`,
  },
  tracks: {
    /** → `SpotifyTrack` */
    byId: (id: string) => `/tracks/${seg(id)}`,
  },
  artists: {
    /** → `SpotifyArtist` (its `images`: the singer's or band's picture) */
    byId: (id: string) => `/artists/${seg(id)}`,
  },
  me: {
    /** → `SpotifyUser`. Since February 2026 without `product`: a Premium account shows only when the player starts. */
    profile: "/me",
    /** scope `user-library-read` → `SpotifyPaging<SpotifySavedAlbum>`, last saved first */
    albums: "/me/albums",
    /** scope `user-library-read` → `SpotifyPaging<SpotifySavedTrack>`, last saved first */
    tracks: "/me/tracks",
    /** scope `user-read-recently-played` → `{ items: SpotifyPlayHistory[] }`, last played first */
    recentlyPlayed: "/me/player/recently-played",
    /**
     * GET, scope `user-read-playback-state`, `?additional_types=episode` → `SpotifyPlayback`, or 204 when nothing is
     * playing anywhere. PUT, scope `user-modify-playback-state`, Premium only: `{ device_ids: [one], play? }` moves
     * what is playing to that device.
     */
    player: "/me/player",
    /** scope `user-read-playback-state` → `SpotifyDevices`: the account's devices that are open just now */
    devices: "/me/player/devices",
    /**
     * PUT, scope `user-modify-playback-state`, Premium only: `?device_id=` and `{ context_uri | uris, offset,
     * position_ms }`; with no body, what was paused goes on.
     */
    play: "/me/player/play",
    /** PUT, scope `user-modify-playback-state`, Premium only: `?device_id=` */
    pause: "/me/player/pause",
    /** POST, scope `user-modify-playback-state`, Premium only: `?device_id=` */
    next: "/me/player/next",
    /** POST, scope `user-modify-playback-state`, Premium only: `?device_id=` */
    previous: "/me/player/previous",
    /** PUT, scope `user-modify-playback-state`, Premium only: `?position_ms=` and `?device_id=` */
    seek: "/me/player/seek",
    /** PUT, scope `user-modify-playback-state`, Premium only: `?volume_percent=` (0 to 100) and `?device_id=` */
    volume: "/me/player/volume",
    /**
     * GET, scope `user-read-playback-state` → `SpotifyQueue`. POST, scope `user-modify-playback-state`, Premium
     * only: `?uri=` (one track) and `?device_id=` puts it at the queue's end. Nothing takes a track out again.
     */
    queue: "/me/player/queue",
    /** PUT, scope `user-modify-playback-state`, Premium only: `?state=true|false` and `?device_id=` */
    shuffle: "/me/player/shuffle",
    /** PUT, scope `user-modify-playback-state`, Premium only: `?state=track|context|off` and `?device_id=` */
    repeat: "/me/player/repeat",
  },
} as const;

/** Spotify's account service: the sign-in and its tokens. */
export const ACCOUNTS = {
  authorize: "https://accounts.spotify.com/authorize",
  token: "https://accounts.spotify.com/api/token",
} as const;

/** The Web Playback SDK's script, loaded when a signed-in visitor first presses play. */
export const PLAYBACK_SDK = "https://sdk.scdn.co/spotify-player.js";

/**
 * LRCLIB (https://lrclib.net/docs), asked from the server for a song's words, which Spotify gives developers none
 * of. Not Spotify's, and no part of its API: docs/api.md, "Lyrics". `LYRICS=off` where the site is run takes the
 * words, and every call for them, away.
 */
export const LYRICS = {
  /** `?track_name=&artist_name=` and, to tell one recording from another, `&album_name=&duration=` (seconds) → `LrclibRecord`; 404 when it has none */
  get: "https://lrclib.net/api/get",
  /** `?track_name=&artist_name=` → `LrclibRecord[]`, twenty at most: asked when the first finds nothing */
  search: "https://lrclib.net/api/search",
} as const;

/** The site shows a song's words (lib/data/lyrics.ts). */
export const lyricsConfigured = () => process.env.LYRICS?.trim().toLowerCase() !== "off";

/**
 * YouTube, for a soundtrack's trailer (lib/data/trailers.ts; docs/api.md, "A soundtrack's trailer"). Its Data API is
 * asked by the server alone, with the site's key (`YOUTUBE_API_KEY`), which is read there and never leaves it; the
 * browser is given the video's id and shows it in YouTube's own player.
 */
export const YOUTUBE = {
  /** `?part=snippet&type=video&videoEmbeddable=true&maxResults=&q=` → `YouTubeSearch`: one of the day's searches */
  search: "https://www.googleapis.com/youtube/v3/search",
  /** `?part=snippet,status,contentDetails&id=<ids, comma-separated>` → `YouTubeVideos`: one unit, for up to fifty videos */
  videos: "https://www.googleapis.com/youtube/v3/videos",
  /** YouTube's player in its privacy-enhanced mode: `<embed>/<videoId>?autoplay=1&playsinline=1&rel=0` */
  embed: "https://www.youtube-nocookie.com/embed",
  /** A video on YouTube itself: `?v=<videoId>` */
  watch: "https://www.youtube.com/watch",
  /** YouTube's Terms of Service, which its API's policies ask a site to link to */
  terms: "https://www.youtube.com/t/terms",
} as const;

/**
 * How long before its end `SITE_API.token` renews the visitor's access token instead of handing it out again, in
 * ms. The page asks a minute inside that (lib/api/browser.ts), so the token it holds always has minutes to run.
 */
export const TOKEN_RENEWED_AHEAD_MS = 6 * 60_000;

/** This site's own routes, which the browser calls (same origin). */
export const SITE_API = {
  /** GET `?returnTo=/path`: starts the sign-in (redirects to Spotify). */
  login: (returnTo: string) => `/api/auth/login?returnTo=${seg(returnTo)}`,
  /**
   * GET, in a frame nobody sees: a sign-in started unseen, with the app's secret, by a page whose session Spotify has
   * just ended and which `token` has given leave (`again`). Nothing is shown; `token` says what came of it. 403
   * `NOT_AGAIN` at any other time, and from any other site.
   */
  loginAgain: "/api/auth/login?quiet=1",
  /** GET: where Spotify sends the visitor back, with `code` and `state`. */
  callback: "/api/auth/callback",
  /** POST: forgets the visitor's tokens. */
  logout: "/api/auth/logout",
  /**
   * GET → `SessionAnswer`: the visitor's short-lived access token, for the Web Playback SDK, and the page's way of
   * knowing that they are signed in; `null` when nobody is. It renews a token that has less than
   * `TOKEN_RENEWED_AHEAD_MS` left, and `?fresh=1` has it renew whatever is left. The one route that ends a session:
   * Spotify refusing the refresh token clears the cookies here, and `again` then says, where the site has the app's
   * secret, that the page may ask for another session unseen (`loginAgain`). 502 `SPOTIFY_UNAVAILABLE` when a token
   * that has run out can't be renewed just now (the session stands).
   */
  token: "/api/auth/token",
  /**
   * GET → `ApiItem<Library>`: the visitor's albums, songs, last listens and where they left off (`leftOut`: the
   * parts Spotify would not give just now). Never cached by the server. 403 `SPOTIFY_ACCOUNT_REFUSED` (and signed
   * out) when Spotify won't let their account use the app; 403 `OWNER_PREMIUM_REQUIRED` (still signed in) when it
   * refuses the app itself, its owner's Premium not seen yet; 429 `RATE_LIMITED` with `Retry-After` when Spotify
   * asks to be left alone; 502 `SPOTIFY_UNAVAILABLE` when it doesn't answer (still signed in, both).
   */
  library: "/api/me/library",
  /**
   * GET → `ApiItem<TracksPage>`: a page (fifty at most) of an album's tracks from `offset`, for a signed-in visitor:
   * the ones a long album of their library didn't come with. Never cached. 401 `SIGNED_OUT`, 404
   * `ALBUM_NOT_FOUND`, 429 `RATE_LIMITED` with `Retry-After`, 502 `SPOTIFY_UNAVAILABLE`.
   */
  albumTracks: (id: string, offset: number) => `/api/me/albums/${seg(id)}/tracks?offset=${offset}`,
  /**
   * GET → `ApiItem<Artist>`: a singer's or band's name and picture. The shop's shelf's own artists for anyone;
   * any other for a signed-in visitor only (401 `SIGNED_OUT` otherwise).
   */
  artist: (id: string) => `/api/artists/${seg(id)}`,
  /** GET → `ApiItem<Release>`: an album on the shop's shelf with its tracks, which the shelf is sent without. */
  album: (id: string) => `/api/albums/${seg(id)}`,
  /**
   * PUT `PlayRequest`: starts playback on one of the visitor's devices: the browser's own player (the SDK's
   * device), or another the page follows. It and the commands below say Spotify's refusals as 401 `SIGNED_OUT`,
   * 403 `OWNER_PREMIUM_REQUIRED`, `PREMIUM_REQUIRED` or `NOT_ALLOWED`, 404 `NO_DEVICE` and 429 `RATE_LIMITED`
   * (lib/spotify/command.ts). A `SIGNED_OUT` from any route but `token` leaves the cookies alone: the page asks
   * `token` whether the session is over.
   */
  play: "/api/player/play",
  /** POST `QueueRequest` → `ApiItem<QueueAdded>`: queues tracks on it. GET → `ApiItem<QueuedTrack[]>`: what it will go on to. */
  queue: "/api/player/queue",
  /** PUT `ShuffleRequest`: shuffles what it plays from, or puts it back in order. */
  shuffle: "/api/player/shuffle",
  /** PUT `RepeatRequest`: what it repeats. */
  repeat: "/api/player/repeat",
  /** GET → `ApiItem<PlaybackInfo | null>`: what the account is playing and on which device; null when nothing is. */
  state: "/api/player/state",
  /** GET → `ApiItem<DeviceInfo[]>`: the visitor's Spotify devices that are open just now. */
  devices: "/api/player/devices",
  /** PUT `TransferRequest`: moves what is playing to another of them, or back to the browser's own player. */
  transfer: "/api/player/transfer",
  /** PUT `DeviceRequest`: pauses a device that isn't the browser's own player (that one is told directly). */
  pause: "/api/player/pause",
  /** PUT `DeviceRequest`: and has it go on. */
  resume: "/api/player/resume",
  /** POST `DeviceRequest`: on to what it has next. */
  next: "/api/player/next",
  /** POST `DeviceRequest`: back to the track before. */
  previous: "/api/player/previous",
  /** PUT `SeekRequest`: to a place in the track that is on. */
  seek: "/api/player/seek",
  /** PUT `VolumeRequest`: how loud it is. */
  volume: "/api/player/volume",
  /**
   * GET `?title=&artist=&album=&durationMs=` (`LyricsQuery`) → `ApiItem<Lyrics>`: the words of a track Spotify
   * plays, from LRCLIB. For a signed-in visitor only (401 `SIGNED_OUT`); 404 `LYRICS_NOT_FOUND` when there are none.
   */
  lyrics: "/api/lyrics",
  /**
   * GET `?title=&label=&rights=&year=` (`TrailerQuery`; `rights` once for each copyright line) → `ApiItem<Trailer |
   * null>`: a soundtrack's film's trailer, from its studio's channel on YouTube; null when there is none. For a
   * signed-in visitor only (401 `SIGNED_OUT`); 404 `TRAILERS_OFF` on a site without a YouTube key.
   */
  trailer: (q: TrailerQuery) => {
    const query = new URLSearchParams({ title: q.title, label: q.label, year: q.year });
    for (const line of q.rights) query.append("rights", line);
    return `/api/trailer?${query.toString()}`;
  },
  /** GET: the cover drawn, as SVG, for a stand-in release that has no sleeve of its own under `/covers`. */
  art: (id: string) => `/api/art/${seg(id)}`,
} as const;
