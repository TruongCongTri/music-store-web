import { addToQueue, fetchQueue, sessionToken, setRepeat, setShuffle, startPlayback } from "@/lib/api/browser";
import { PLAYBACK_SDK } from "@/lib/api/endpoints";
import { isApiError, saysOwnerPremium } from "@/lib/api/errors";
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
 * A Personal-tier app is refused too, every call of it, until Spotify sees that its owner has Premium: that 403 says
 * so, and the visitor is told it is not their account (`OWNER_PREMIUM_REQUIRED`).
 *
 * The tab keeps one player while it is open. One that drops (offline, or the tab asleep) is asked to connect again
 * rather than a second made beside it; one that Spotify no longer knows, or that can't connect, is let go and a new
 * one made. After a while unused, or once playing has moved to another device, it may hold nothing to resume: then
 * what was playing starts again from where it was (`holds`). Spotify's own words go to the console only.
 *
 * The order of play is Spotify's own: an album plays as itself, so Spotify runs through it without a gap, and
 * goes on, back, shuffles, repeats and queues by its own rules. Its player is told to go on or back directly;
 * shuffle, repeat and the queue are asked of Spotify through this site's routes (PUT /api/player/shuffle and
 * /repeat, POST and GET /api/player/queue), and what its player then says of itself is what the page shows.
 * Spotify can add to its queue but never take from it, so the page keeps the visitor's queue and hands Spotify
 * one track of it at a time (lib/player/store.ts).
 */

/** The device's name in the visitor's Spotify apps. */
const DEVICE_NAME = SITE.name;
const READY_TIMEOUT_MS = 20_000;
/** How long a player that dropped is waited for before a new one is made in its place. */
const BACK_TIMEOUT_MS = 8000;
/** How long the player is given to say what it holds before it is taken to hold nothing. */
const STATE_WAIT_MS = 1500;

interface SdkTrack {
  uri: string;
  name: string;
  duration_ms: number;
  artists: { name: string }[];
  album: { name?: string; images: { url: string }[] };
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
  /** What it holds; null when nothing is playing through it. */
  getCurrentState(): Promise<SdkState | null>;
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
  OWNER_PREMIUM_REQUIRED: "Spotify isn't letting this shop play yet: its owner's Premium hasn't come through. Try again later, or open this in Spotify.",
  UNSUPPORTED: "This browser can't run Spotify's player. You can still open this in Spotify.",
  NO_DEVICE: "Spotify lost sight of this tab. Press play again.",
  RATE_LIMITED: "Spotify is asking us to slow down. Try again in a moment.",
};

/** What Spotify's player says when told to resume, seek or skip with nothing loaded (seen on 26 December 2026). */
const NO_LIST = /no list was loaded/i;
const LET_GO = "Spotify had let go of this in the meantime. Press play to start it again.";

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
  if (code === "SIGNED_OUT" || code === "OWNER_PREMIUM_REQUIRED" || code === "PREMIUM_REQUIRED" || code === "NO_DEVICE" || code === "RATE_LIMITED") {
    return failure(code, MESSAGES[code] ?? "");
  }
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
  /** Told when the player that dropped is ready again (`again`), or null when it won't be. */
  private back: ((deviceId: string | null) => void) | null = null;
  /** The player has let go of what it played (it said so, or playing moved elsewhere): there is nothing to resume. */
  private lost = false;
  private last: SdkState | null = null;
  private volume = 0.8;

  constructor(private readonly events: EngineEvents) {}

  /**
   * Makes this tab a Spotify device; resolves with its id. Safe to call early, so the first tap is quick. A player
   * that has dropped is brought back, not another made beside it.
   */
  prepare(): Promise<string> {
    if (!this.device) {
      const device: Promise<string> = (this.player ? this.again(this.player) : this.connect()).catch((e: unknown) => {
        if (this.device === device) this.device = null;
        throw e;
      });
      this.device = device;
    }
    return this.device;
  }

  /**
   * The player that dropped, asked to connect again: its `ready` gives the device's id. Spotify's reference doesn't
   * say whether a player comes back by itself, nor with which id. If it doesn't come back, it is let go and a new
   * one made.
   */
  private async again(player: SdkPlayer): Promise<string> {
    const id = await new Promise<string | null>((resolve) => {
      let timer = 0;
      const done = (deviceId: string | null) => {
        window.clearTimeout(timer);
        if (this.back === done) this.back = null;
        resolve(deviceId);
      };
      this.back = done;
      timer = window.setTimeout(() => done(null), BACK_TIMEOUT_MS);
      player.connect().then(
        (ok) => {
          if (!ok) done(null);
        },
        (e: unknown) => {
          console.warn("[player] Spotify's player could not connect again:", e instanceof Error ? e.message : e);
          done(null);
        },
      );
    });
    if (id) return id;
    console.warn("[player] Spotify's player did not come back: a new one is made.");
    if (this.player === player) this.letGo(player);
    return this.connect();
  }

  /** Disconnects a player that is no more use, so that it isn't left among the visitor's devices. */
  private letGo(player: SdkPlayer) {
    if (this.player === player) {
      this.player = null;
      this.last = null;
    }
    this.back?.(null);
    player.disconnect();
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
    this.last = null;
    return new Promise<string>((resolve, reject) => {
      // A player that has been let go is no longer listened to.
      const mine = () => this.player === player;
      let timer = 0;
      // One that can't connect, or is refused, is let go.
      const fail = (e: unknown) => {
        window.clearTimeout(timer);
        if (mine()) this.letGo(player);
        reject(e);
      };
      const refuse = (code: PlayerErrorCode, e: { message: string }) => {
        if (!mine()) return;
        console.warn(`[player] Spotify's player was refused (${code}):`, e.message);
        const error = { code, message: MESSAGES[code] ?? "" };
        // Its device is no more use; while it is being brought back, that wait ends and a new one is made.
        if (!this.back) this.device = null;
        this.events.onError(error);
        fail(new PlayerFailure(error));
      };
      player.addListener("ready", ({ device_id }) => {
        if (!mine()) return;
        window.clearTimeout(timer);
        resolve(device_id);
        // Back after a drop: whoever waits is told; with nobody waiting, the next play finds it ready.
        if (this.back) this.back(device_id);
        else this.device ??= Promise.resolve(device_id);
      });
      player.addListener("not_ready", () => {
        // Offline, or the tab was asleep: the next play waits for it to be back.
        if (mine() && !this.back) this.device = null;
      });
      player.addListener("initialization_error", (e) => refuse("UNSUPPORTED", e));
      player.addListener("authentication_error", (e) => refuse("SIGNED_OUT", e));
      player.addListener("account_error", (e) => refuse(saysOwnerPremium(e.message) ? "OWNER_PREMIUM_REQUIRED" : "PREMIUM_REQUIRED", e));
      player.addListener("playback_error", (e) => {
        if (!mine()) return;
        console.warn("[player] Spotify's player could not play:", e.message);
        const forgot = NO_LIST.test(e.message);
        if (forgot) this.lost = true;
        this.events.onError({ code: "FAILED", message: forgot ? LET_GO : "Spotify couldn't play that. Try again in a moment." });
      });
      player.addListener("autoplay_failed", () => {
        if (mine()) this.events.onError({ code: "BLOCKED", message: "Your browser is holding the sound back. Press play once more." });
      });
      player.addListener("player_state_changed", (state) => {
        if (mine()) this.onState(state);
      });
      player.connect().then((ok) => {
        if (!ok) fail(failure("FAILED", "Spotify's player could not connect."));
      }, fail);
      timer = window.setTimeout(() => fail(failure("FAILED", "Spotify's player did not answer.")), READY_TIMEOUT_MS);
    });
  }

  /**
   * Whether the player still holds something to resume. After a while unused, or once playing has moved to another
   * device, it may hold nothing, and a resume would end in "no list was loaded": the record is started again instead.
   */
  async holds(): Promise<boolean> {
    const player = this.player;
    if (!player || !this.device || this.lost) return false;
    try {
      const state = await Promise.race([player.getCurrentState(), sleep(STATE_WAIT_MS).then(() => null)]);
      return Boolean(state?.track_window?.current_track);
    } catch (e) {
      console.warn("[player] Spotify's player could not say what it holds:", e instanceof Error ? e.message : e);
      return false;
    }
  }

  private onState(state: SdkState | null) {
    const before = this.last;
    this.last = state;
    if (!state) {
      // Playing has moved to another of the visitor's devices: nothing is left here to resume.
      this.lost = true;
      this.events.onState({ playing: false, loading: false, positionMs: 0, at: performance.now(), durationMs: 0, uri: null });
      return;
    }
    const track = state.track_window.current_track;
    if (track && !state.paused) this.lost = false;
    this.events.onState({
      playing: !state.paused,
      loading: state.loading === true,
      positionMs: state.position,
      at: performance.now(),
      durationMs: state.duration,
      uri: track?.linked_from?.uri ?? track?.uri ?? null,
      meta: track
        ? { title: track.name, artists: track.artists.map((a) => a.name).join(", "), cover: picture(track.album.images[0]?.url) || null, album: typeof track.album.name === "string" ? track.album.name : "" }
        : undefined,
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
        this.lost = false;
        return;
      } catch (e) {
        const code = isApiError(e) ? e.code : undefined;
        // A device Spotify has only just met is sometimes not there yet: once more, after a breath.
        if (code === "NO_DEVICE" && attempt === 0) {
          await sleep(900);
          continue;
        }
        // Still unknown to Spotify (the tab slept too long, say): the player is let go, and the next press makes a new one.
        if (code === "NO_DEVICE" && this.player) {
          this.letGo(this.player);
          this.device = null;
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

  /** Silent for a moment (a track taken out of the queue is being passed over), and back to the volume set. */
  hush(on: boolean) {
    void this.player?.setVolume(on ? 0 : this.volume).catch(() => undefined);
  }

  stop() {
    void this.player?.pause().catch(() => undefined);
  }
}
