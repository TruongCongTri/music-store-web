import { addToQueue, fetchQueue, sessionToken, setRepeat, setShuffle, startPlayback } from "@/lib/api/browser";
import { PLAYBACK_SDK } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { SITE } from "@/lib/site";
import { PlayerFailure, type Engine, type EngineEvents, type EngineOrder, type PlayerErrorCode, type PlayOrder, type RepeatMode, type UpNext } from "./types";

/*
 * Spotify's Web Playback SDK: the browser tab becomes one of the visitor's Spotify devices (named after the site), and the
 * music plays here. The SDK is Spotify's own script, loaded from Spotify when a signed-in visitor first needs it.
 * It asks for an access token (GET /api/auth/token hands over a short-lived one; the refresh token stays on the
 * server), and playback is started through this site's own route (PUT /api/player/play), which tells Spotify to
 * play on this device.
 *
 * Spotify plays in a browser only for Premium accounts: anything else is refused (`account_error`, or a 403 from
 * the play route), which is the only way left to find out, since Spotify no longer says what plan an account has.
 *
 * The order of play is Spotify's own: an album plays as itself, so Spotify runs through it without a gap, and
 * goes on, back, shuffles, repeats and queues by its own rules. Its player is told to go on or back directly;
 * shuffle, repeat and the queue are asked of Spotify through this site's routes (PUT /api/player/shuffle and
 * /repeat, POST and GET /api/player/queue), and what its player then says of itself is what the page shows.
 */

/** The device's name in the visitor's Spotify apps. */
const DEVICE_NAME = SITE.name;
const READY_TIMEOUT_MS = 20_000;

interface SdkTrack {
  uri: string;
  name: string;
  duration_ms: number;
  artists: { name: string }[];
  album: { images: { url: string }[] };
  /** The track that was asked for, when Spotify plays another pressing of it in its place. */
  linked_from?: { uri: string | null } | null;
}

interface SdkState {
  paused: boolean;
  loading?: boolean;
  position: number;
  duration: number;
  shuffle?: boolean;
  /** 0: nothing repeats; 1: what it plays from; 2: the track. */
  repeat_mode?: number;
  /** What Spotify won't do just now. */
  disallows?: { skipping_next?: boolean };
  /** `next_tracks`: the couple of tracks that come next ("number can vary", says Spotify). */
  track_window: { current_track: SdkTrack | null; next_tracks?: SdkTrack[] };
}

interface SdkEvents {
  ready: { device_id: string };
  not_ready: { device_id: string };
  player_state_changed: SdkState | null;
  autoplay_failed: void;
  initialization_error: { message: string };
  authentication_error: { message: string };
  account_error: { message: string };
  playback_error: { message: string };
}

interface SdkPlayer {
  connect(): Promise<boolean>;
  disconnect(): void;
  addListener<K extends keyof SdkEvents>(event: K, listener: (payload: SdkEvents[K]) => void): boolean;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(positionMs: number): Promise<void>;
  setVolume(volume: number): Promise<void>;
  nextTrack(): Promise<void>;
  previousTrack(): Promise<void>;
  activateElement(): Promise<void>;
}

interface SdkPlayerOptions {
  name: string;
  getOAuthToken(give: (token: string) => void): void;
  volume?: number;
  enableMediaSession?: boolean;
}

declare global {
  interface Window {
    Spotify?: { Player: new (options: SdkPlayerOptions) => SdkPlayer };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

const failure = (code: PlayerErrorCode, message: string) => new PlayerFailure({ code, message });

const MESSAGES: Partial<Record<PlayerErrorCode, string>> = {
  SIGNED_OUT: "Your Spotify session has ended. Log in again to keep listening.",
  PREMIUM_REQUIRED: "Spotify plays in a browser only for Premium accounts. You can still open this in Spotify.",
  UNSUPPORTED: "This browser can't run Spotify's player. You can still open this in Spotify.",
  NO_DEVICE: "Spotify lost sight of this tab. Press play again.",
  RATE_LIMITED: "Spotify is asking us to slow down. Try again in a moment.",
};

let sdk: Promise<void> | null = null;

/** Loads Spotify's player script, once. */
function loadSdk(): Promise<void> {
  sdk ??= new Promise<void>((resolve, reject) => {
    if (window.Spotify) return resolve();
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const script = document.createElement("script");
    script.src = PLAYBACK_SDK;
    script.async = true;
    script.onerror = () => {
      sdk = null;
      script.remove();
      reject(failure("UNSUPPORTED", MESSAGES.UNSUPPORTED ?? ""));
    };
    document.head.append(script);
  });
  return sdk;
}

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** A refusal from one of this site's player routes, as what to tell the visitor; `otherwise` for any other failure. */
function refusal(e: unknown, otherwise: string): PlayerFailure {
  const code = isApiError(e) ? e.code : undefined;
  if (code === "SIGNED_OUT" || code === "PREMIUM_REQUIRED" || code === "NO_DEVICE" || code === "RATE_LIMITED") return failure(code, MESSAGES[code] ?? "");
  return failure("FAILED", otherwise);
}

/** A picture's address from Spotify's player: taken only as an https one. */
const picture = (url: unknown): string => (typeof url === "string" && url.startsWith("https://") ? url : "");

/** One of the tracks Spotify's player says comes next, as the sheet lists it; null when it is not a whole track. */
function upNextFrom(track: SdkTrack | null | undefined, at: number): UpNext | null {
  if (!track || typeof track.uri !== "string" || typeof track.name !== "string") return null;
  return {
    key: `s${at}:${track.uri}`,
    uri: track.linked_from?.uri ?? track.uri,
    title: track.name,
    artists: (Array.isArray(track.artists) ? track.artists : []).map((a) => a.name).join(", "),
    cover: picture(track.album?.images?.[0]?.url),
    durationMs: typeof track.duration_ms === "number" ? track.duration_ms : 0,
  };
}

/** The order of play as Spotify's player says it stands. */
function orderFrom(state: SdkState): EngineOrder {
  const next = (Array.isArray(state.track_window.next_tracks) ? state.track_window.next_tracks : []).map(upNextFrom).filter((t): t is UpNext => t !== null);
  return {
    shuffle: state.shuffle === true,
    repeat: state.repeat_mode === 2 ? "one" : state.repeat_mode === 1 ? "all" : "off",
    canNext: state.disallows?.skipping_next !== true,
    next,
  };
}

export class SpotifyEngine implements Engine {
  readonly id = "spotify" as const;
  private player: SdkPlayer | null = null;
  private device: Promise<string> | null = null;
  private last: SdkState | null = null;
  private volume = 0.8;

  constructor(private readonly events: EngineEvents) {}

  /** Makes this tab a Spotify device; resolves with its id. Safe to call early, so the first tap is quick. */
  prepare(): Promise<string> {
    this.device ??= this.connect().catch((e: unknown) => {
      this.device = null;
      throw e;
    });
    return this.device;
  }

  private async connect(): Promise<string> {
    await loadSdk();
    const Player = window.Spotify?.Player;
    if (!Player) throw failure("UNSUPPORTED", MESSAGES.UNSUPPORTED ?? "");
    const player = new Player({
      name: DEVICE_NAME,
      volume: this.volume,
      enableMediaSession: true,
      getOAuthToken: (give) => {
        sessionToken().then(give, () => this.events.onError({ code: "SIGNED_OUT", message: MESSAGES.SIGNED_OUT ?? "" }));
      },
    });
    this.player = player;
    return new Promise<string>((resolve, reject) => {
      const refuse = (code: PlayerErrorCode) => (e: { message: string }) => {
        const error = { code, message: MESSAGES[code] ?? e.message };
        this.events.onError(error);
        reject(new PlayerFailure(error));
      };
      player.addListener("ready", ({ device_id }) => resolve(device_id));
      player.addListener("not_ready", () => {
        // Offline, or the tab was asleep: the next play connects afresh.
        this.device = null;
      });
      player.addListener("initialization_error", refuse("UNSUPPORTED"));
      player.addListener("authentication_error", refuse("SIGNED_OUT"));
      player.addListener("account_error", refuse("PREMIUM_REQUIRED"));
      player.addListener("playback_error", (e) => this.events.onError({ code: "FAILED", message: e.message || "Spotify couldn't play that." }));
      player.addListener("autoplay_failed", () => this.events.onError({ code: "BLOCKED", message: "Your browser is holding the sound back. Press play once more." }));
      player.addListener("player_state_changed", (state) => this.onState(state));
      player.connect().then((ok) => {
        if (!ok) reject(failure("FAILED", "Spotify's player could not connect."));
      }, reject);
      window.setTimeout(() => reject(failure("FAILED", "Spotify's player did not answer.")), READY_TIMEOUT_MS);
    });
  }

  private onState(state: SdkState | null) {
    const before = this.last;
    this.last = state;
    if (!state) {
      // Playing has moved to another of the visitor's devices.
      this.events.onState({ playing: false, loading: false, positionMs: 0, at: performance.now(), durationMs: 0, uri: null });
      return;
    }
    const track = state.track_window.current_track;
    this.events.onState({
      playing: !state.paused,
      loading: state.loading === true,
      positionMs: state.position,
      at: performance.now(),
      durationMs: state.duration,
      uri: track?.linked_from?.uri ?? track?.uri ?? null,
      meta: track ? { title: track.name, artists: track.artists.map((a) => a.name).join(", "), cover: picture(track.album.images[0]?.url) || null } : undefined,
      order: orderFrom(state),
    });
    // Played out, Spotify leaves the last track paused at its start.
    if (before && !before.paused && before.position > 0 && state.paused && state.position === 0) this.events.onEnded();
  }

  unlock() {
    // iOS only lets a page start sound from a tap; this ties the player to the one that is happening.
    void this.player?.activateElement().catch(() => undefined);
  }

  async play({ release, index, positionMs }: PlayOrder) {
    const track = release.tracks[index];
    if (!track) return;
    // An album plays as itself, from this track. A song plays by its own address, and a single's other sides
    // (those Spotify will play) after it.
    const sides = release.tracks.slice(index).filter((t, i) => i === 0 || t.playable);
    const what = release.kind === "album" ? { contextUri: release.uri, offset: index } : { uris: sides.map((t) => t.uri) };
    for (let attempt = 0; ; attempt++) {
      const deviceId = await this.prepare();
      try {
        await startPlayback({ deviceId, ...what, positionMs: Math.max(0, Math.round(positionMs)) });
        return;
      } catch (e) {
        const code = isApiError(e) ? e.code : undefined;
        // A device Spotify has only just met is sometimes not there yet: once more, after a breath.
        if (code === "NO_DEVICE" && attempt === 0) {
          await sleep(900);
          continue;
        }
        throw refusal(e, "Spotify couldn't start that. Try again in a moment.");
      }
    }
  }

  /** On to what Spotify has next: what was queued, then the rest of what it plays from. */
  async next() {
    await this.player?.nextTrack();
  }

  /** Back to the track before. */
  async previous() {
    await this.player?.previousTrack();
  }

  async setShuffle(on: boolean) {
    const deviceId = await this.prepare();
    try {
      await setShuffle({ deviceId, state: on });
    } catch (e) {
      throw refusal(e, "Spotify couldn't change the order. Try again in a moment.");
    }
  }

  async setRepeat(mode: RepeatMode) {
    const deviceId = await this.prepare();
    try {
      await setRepeat({ deviceId, state: mode === "one" ? "track" : mode === "all" ? "context" : "off" });
    } catch (e) {
      throw refusal(e, "Spotify couldn't change what repeats. Try again in a moment.");
    }
  }

  /** Puts tracks at the end of Spotify's queue, in order; resolves with how many of them it took. */
  async enqueue(uris: string[]): Promise<number> {
    const deviceId = await this.prepare();
    try {
      return await addToQueue({ deviceId, uris });
    } catch (e) {
      throw refusal(e, "Spotify couldn't queue that. Try again in a moment.");
    }
  }

  /** What Spotify will go on to: what was queued (here or anywhere), then the rest of what it plays from. */
  async queue(): Promise<UpNext[]> {
    const list = await fetchQueue();
    return list.map((t, i) => ({ key: `s${i}:${t.uri}`, uri: t.uri, title: t.title, artists: t.artists, cover: t.cover, durationMs: t.durationMs }));
  }

  async pause() {
    await this.player?.pause();
  }

  async resume() {
    await this.player?.resume();
  }

  async seek(positionMs: number) {
    await this.player?.seek(Math.max(0, Math.round(positionMs)));
  }

  setVolume(volume: number) {
    this.volume = volume;
    void this.player?.setVolume(volume).catch(() => undefined);
  }

  stop() {
    void this.player?.pause().catch(() => undefined);
  }
}
