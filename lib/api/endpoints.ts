/**
 * Every API endpoint the site calls, in one place.
 *
 * The backend here is Spotify's Web API. It is called from the server only (lib/api/http.ts): with the app's own
 * token for what every visitor sees (the shop's shelf), and with a signed-in visitor's token for what is theirs
 * (their library, what they played). The browser calls this site's own routes (`SITE_API`), with one exception
 * Spotify imposes: its Web Playback SDK runs in the browser and asks for an access token there
 * (`SITE_API.token` hands it a short-lived one; the refresh token never leaves the server).
 *
 * Until a Spotify app is configured (`SPOTIFY_CLIENT_ID`), the base URL is the placeholder `mock://spotify/v1`:
 * a stand-in inside this app (lib/mock-api) that answers the same paths with a catalogue of its own (the records
 * of Ryuichi Sakamoto and Yellow Magic Orchestra), so the site runs and builds with no account at all.
 * docs/api.md describes every call.
 */

const PLACEHOLDER_API = "mock://spotify/v1";
const SPOTIFY_API = "https://api.spotify.com/v1";

const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** The Spotify app's client id (public: it is in every sign-in address). Empty: no Spotify app is configured. */
export const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID?.trim() ?? "";

/**
 * What the shop itself puts on its shelves, by Spotify id: albums and songs one by one, and artists whole
 * (every album, compilation and single Spotify lists as theirs). Read with the app's own token.
 */
export const SHELF = {
  albums: list(process.env.SPOTIFY_SHELF_ALBUMS),
  songs: list(process.env.SPOTIFY_SHELF_TRACKS),
  artists: list(process.env.SPOTIFY_SHELF_ARTISTS),
} as const;

const market = process.env.SPOTIFY_MARKET?.trim() ?? "";

/**
 * The country the shop's shelf is read for (ISO 3166-1 alpha-2, `SPOTIFY_MARKET`; `US` unset). The app's own
 * token has no account behind it whose country Spotify could go by, and Spotify counts what is asked for with
 * neither as unavailable.
 */
export const SHELF_MARKET = /^[A-Za-z]{2}$/.test(market) ? market.toUpperCase() : "US";

/** Visitors can sign in with Spotify (needs only the client id: the sign-in is PKCE, with no secret). */
export const signInConfigured = () => SPOTIFY_CLIENT_ID !== "";

/** True while the shop's own shelf comes from the stand-in: no app secret, or no shelf chosen yet. */
export const usesStandInShelf = () =>
  !(SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET && (SHELF.albums.length || SHELF.songs.length || SHELF.artists.length));

/** The API's base URL for a call: Spotify's with a token of ours, the stand-in's without. */
export const apiBaseFor = (standIn: boolean) => (standIn ? PLACEHOLDER_API : SPOTIFY_API);

const seg = (v: string | number) => encodeURIComponent(String(v));

/**
 * Spotify's Web API (paths under the base URL). Lists take `?limit=` (at most 50; an artist's albums, at most 10)
 * and `?offset=`. What is read for the shop's shelf takes `?market=` (`SHELF_MARKET`).
 */
export const API = {
  albums: {
    /** → `SpotifyAlbum`, with the first page of its tracks (`total_tracks` says how many it has) */
    byId: (id: string) => `/albums/${seg(id)}`,
    /** `?limit=` (at most 50) and `?offset=` → `SpotifyPaging<SpotifyTrack>`: the tracks a long album didn't come with */
    tracks: (id: string) => `/albums/${seg(id)}/tracks`,
    /** `?ids=` (at most 20) → `SpotifySeveralAlbums`: each as `byId` gives it. Not every app is answered here (docs/api.md). */
    several: "/albums",
  },
  tracks: {
    /** → `SpotifyTrack` */
    byId: (id: string) => `/tracks/${seg(id)}`,
  },
  artists: {
    /** → `SpotifyArtist` (its `images`: the singer's or band's picture) */
    byId: (id: string) => `/artists/${seg(id)}`,
    /** `?include_groups=album,single,compilation` → `SpotifyPaging<SpotifyAlbum>`: what an artist has out, each without its tracks or label */
    albums: (id: string) => `/artists/${seg(id)}/albums`,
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
    /** scope `user-read-playback-state` → `SpotifyPlayback`, or 204 when nothing is playing anywhere */
    player: "/me/player",
    /** PUT, scope `user-modify-playback-state`, Premium only: `?device_id=` and `{ context_uri | uris, offset, position_ms }` */
    play: "/me/player/play",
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

/** This site's own routes, which the browser calls (same origin). */
export const SITE_API = {
  /** GET `?returnTo=/path`: starts the sign-in (redirects to Spotify). */
  login: (returnTo: string) => `/api/auth/login?returnTo=${seg(returnTo)}`,
  /** GET: where Spotify sends the visitor back, with `code` and `state`. */
  callback: "/api/auth/callback",
  /** POST: forgets the visitor's tokens. */
  logout: "/api/auth/logout",
  /** GET → `ApiItem<{ accessToken, expiresAt }>`: a short-lived token for the Web Playback SDK. 401 when signed out. */
  token: "/api/auth/token",
  /**
   * GET → `ApiItem<Library>`: the visitor's albums, songs, last listens and where they left off. Never cached. 403
   * `SPOTIFY_ACCOUNT_REFUSED` (and signed out) when Spotify won't let their account use the app.
   */
  library: "/api/me/library",
  /**
   * GET → `ApiItem<Artist>`: a singer's or band's name and picture. The shop's shelf's own artists for anyone;
   * any other for a signed-in visitor only (401 `SIGNED_OUT` otherwise).
   */
  artist: (id: string) => `/api/artists/${seg(id)}`,
  /** GET → `ApiItem<Release>`: an album on the shop's shelf with its tracks, which the shelf is sent without. */
  album: (id: string) => `/api/albums/${seg(id)}`,
  /** PUT `PlayRequest`: starts playback on the browser's own player (the SDK's device). */
  play: "/api/player/play",
  /** POST `QueueRequest` → `ApiItem<QueueAdded>`: queues tracks on it. GET → `ApiItem<QueuedTrack[]>`: what it will go on to. */
  queue: "/api/player/queue",
  /** PUT `ShuffleRequest`: shuffles what it plays from, or puts it back in order. */
  shuffle: "/api/player/shuffle",
  /** PUT `RepeatRequest`: what it repeats. */
  repeat: "/api/player/repeat",
  /** GET: the cover drawn, as SVG, for a stand-in release that has no sleeve of its own under `/covers`. */
  art: (id: string) => `/api/art/${seg(id)}`,
} as const;
