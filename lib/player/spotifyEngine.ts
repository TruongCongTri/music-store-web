import {
  addToQueue,
  fetchDevices,
  fetchPlayback,
  fetchQueue,
  partingToken,
  pausePlayback,
  resumePlayback,
  seekPlayback,
  sessionToken,
  setDeviceVolume,
  setRepeat,
  setShuffle,
  skipToNext,
  skipToPrevious,
  startPlayback,
  transferPlayback,
} from "@/lib/api/browser";
import type { DeviceInfo, PlaybackInfo } from "@/lib/api/contracts";
import { PLAYBACK_SDK } from "@/lib/api/endpoints";
import { isApiError, saysOwnerPremium } from "@/lib/api/errors";
import { SITE } from "@/lib/site";
import {
  PlayerFailure,
  type Engine,
  type EngineEvents,
  type EngineOrder,
  type PlayerDevice,
  type PlayerErrorCode,
  type PlayOrder,
  type Refusal,
  type RepeatMode,
  type UpNext,
} from "./types";

/*
 * Spotify's Web Playback SDK: the browser tab becomes one of the visitor's Spotify devices (named after the site), and the
 * music plays here. The SDK is Spotify's own script, loaded from Spotify when a signed-in visitor first needs it.
 * It asks for an access token (GET /api/auth/token hands over a short-lived one; the refresh token stays on the
 * server), and playback is started through this site's own route (PUT /api/player/play), which tells Spotify to
 * play on this device. The token is renewed ahead of its end (lib/api/browser.ts), so the one handed over when the
 * player asks again has most of an hour to run. A token that can't be had just now is asked for again, and a token
 * that Spotify's player refuses says nothing of the session: only this site saying that nobody is signed in does.
 *
 * Spotify plays in a browser only for Premium accounts: anything else is refused (`account_error`, or a 403 from
 * the play route), which is the only way left to find out, since Spotify no longer says what plan an account has.
 * A Personal-tier app is refused too, every call of it, until Spotify sees that its owner has Premium: that 403 says
 * so, and the visitor is told it is not their account (`OWNER_PREMIUM_REQUIRED`).
 *
 * The tab has one player for as long as the page is open, and never makes a second: Spotify's script has one frame
 * a page for every player made there, and one made after the first is named a device that Spotify's servers don't
 * have. One that drops (offline, or the tab asleep) is asked to connect again. One that then says nothing, that
 * can't connect or is refused, or whose device Spotify no longer knows, is put away (`putAside`): disconnected, and
 * kept. So is the player of a visitor who logs out, or whose session is over (`release`): the tab is then no longer
 * one of their devices, and should the player ask for a token to see to that, it is handed the session's last. One
 * that is still connecting is disconnected once that is done and its device registered, since Spotify's script
 * would finish both all the same.
 * A player put away is connected again at the next press, or for whoever logs in next, and its device is registered
 * anew under the same id. After a while unused, or once playing has moved to another device, it may hold nothing to
 * resume: then what was playing starts again from where it was (`holds`). Spotify's own words go to the
 * console only.
 *
 * The order of play is the page's (lib/player/store.ts): Spotify is asked for one track at a time, by the track's
 * own address, and plays after it whatever is in its own queue, which can be added to but never taken from (POST
 * and GET /api/player/queue). So the page keeps the queue and hands Spotify the next track of it a little ahead.
 * Played like that, Spotify stops at a track's end when its queue is empty, and its own "previous" goes back to the
 * track it was last asked for, whatever has played since (both seen on 27 December 2026): going back is the page's
 * to do. Shuffle and repeat are told to Spotify as well (PUT /api/player/shuffle and /repeat), so that the visitor's
 * other apps show them; of the two, Spotify itself only does the repeating of one track.
 *
 * The music need not play here (Spotify Connect). The visitor's other devices, their apps and their speakers, are
 * listed (GET /api/player/devices), and what is playing can be moved to one of them and back (PUT
 * /api/player/transfer). While it plays on another device, this tab follows it: the SDK says nothing of what plays
 * elsewhere, so Spotify is asked every few seconds what the account is playing (GET /api/player/state), and what
 * the visitor presses goes to that device through the Web API (this site's routes to pause, go on, skip, seek and
 * set the volume; play, shuffle, repeat and the queue then name that device). Playing that moves away by itself
 * (the visitor took it over in one of their apps) is followed the same way, while it plays there; playing that
 * comes back is this tab's player's again.
 */

/** The device's name in the visitor's Spotify apps. */
const DEVICE_NAME = SITE.name;
const READY_TIMEOUT_MS = 20_000;
/** How long a player asked to connect again is waited for, before it is disconnected and asked once more. */
const BACK_TIMEOUT_MS = 8000;
/** How long a player that the page has disconnected is left to finish that, before it is asked to connect again. */
const LET_GO_MS = 1000;
/**
 * How long a connect() that the player answered yes is still taken to be under way without the `ready` that its
 * device's registration brings: a connection that was up already registers nothing, and says nothing more.
 */
const REGISTER_MS = 5000;
/** How long the player is given to say what it holds before it is taken to hold nothing. */
const STATE_WAIT_MS = 1500;
/** How often another device is asked what it is doing: while it plays, while it is paused, and while the page isn't seen. */
const FOLLOW_MS = 5000;
const FOLLOW_PAUSED_MS = 10_000;
const FOLLOW_UNSEEN_MS = 20_000;
/** How long after a command another device is asked what came of it; and once more, this long after that. */
const SETTLE_MS = 700;
const SETTLE_AGAIN_MS = 1300;
/** How long after a track should have ended another device is asked what came on. */
const AFTER_END_MS = 600;
/** How long after this tab's player let go Spotify is asked where the music went; and when once more. */
const MOVED_MS = 300;
const MOVED_AGAIN_MS = 1200;
/** How long this tab's player is given to say that the music is back, before Spotify is asked where it is. */
const HERE_WAIT_MS = 2500;
/** How long a track just asked of another device is waited for, before what the device says instead is believed. */
const ASKED_WAIT_MS = 3000;
/** How long how loud it was just set is believed over what the player, or the device, says. */
const VOLUME_SETTLE_MS = 2000;
/** The least time between two requests to set another device's volume: a drag asks many times. */
const VOLUME_EVERY_MS = 250;
/** How long Spotify is left alone once it has asked the page to slow down. */
const SLOW_MS = 30_000;
/** How long after a token could not be had for Spotify's player it is asked for again: longer each time, then every half-minute. */
const TOKEN_RETRY_MS = [2000, 5000, 10_000, 20_000, 30_000];

interface SdkTrack {
  uri: string;
  name: string;
  duration_ms: number;
  /** `track`, `episode` (a podcast's) or `ad`. */
  type?: string;
  artists: { name: string }[];
  album: { name?: string; images: { url: string }[] };
  /** The track that was asked for, when Spotify plays another pressing of it in its place. */
  linked_from?: { uri: string | null } | null;
}

interface SdkState {
  /** What it plays from: an album's or a playlist's address; none for tracks asked for on their own. */
  context?: { uri?: string | null } | null;
  paused: boolean;
  loading?: boolean;
  position: number;
  duration: number;
  shuffle?: boolean;
  /** 0: nothing repeats; 1: what it plays from; 2: the track. */
  repeat_mode?: number;
  /**
   * What Spotify won't do just now, true for each: `pausing`, `peeking_next`, `peeking_prev`, `resuming`,
   * `seeking`, `skipping_next`, `skipping_prev`.
   */
  disallows?: Record<string, boolean | undefined>;
  /** `next_tracks`: the couple of tracks that come next ("number can vary", says Spotify). */
  track_window: { current_track: SdkTrack | null; next_tracks?: SdkTrack[] };
  /**
   * Its name for this playing of the track: not in Spotify's reference, but there, and another each time a track
   * begins, the same one over again included (seen on 27 December 2026).
   */
  playback_id?: string;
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
  /** How loud this tab is, 0 to 1. On an iPhone, where a page can't set it, always 1. */
  getVolume(): Promise<number>;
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
  NOT_ALLOWED: "Spotify won't do that just now.",
};

/** What an advertisement on a device that is followed is known by here: the Web API gives it no address. */
const AD_URI = "spotify:ad:followed";

/** What Spotify's player says when told to resume, seek or skip with nothing loaded (seen on 26 December 2026). */
const NO_LIST = /no list was loaded/i;
const LET_GO = "Spotify had let go of this in the meantime. Press play to start it again.";
/** Said when Spotify's player has refused its token though the visitor is still signed in. */
const CUT_OFF = "Spotify's player lost its connection. Press play to go on.";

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
const said = (e: unknown) => (e instanceof Error ? e.message : e);
/** An iPhone, or an iPad (which may call itself a Mac): where the sound's level is the device's own buttons' to set. */
const appleTouch = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** A refusal from one of this site's player routes, as what to tell the visitor; `otherwise` for any other failure. */
function refusal(e: unknown, otherwise: string): PlayerFailure {
  const code = isApiError(e) ? e.code : undefined;
  if (code === "SIGNED_OUT" || code === "OWNER_PREMIUM_REQUIRED" || code === "PREMIUM_REQUIRED" || code === "NO_DEVICE" || code === "RATE_LIMITED" || code === "NOT_ALLOWED") {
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

/**
 * Spotify's names for what it won't do just now, as far as the page acts on them. Of the others, pausing and going
 * on are always asked of it (its answer decides), and so is moving to another device; what "peeking" and
 * "interrupting" keep from, its reference doesn't say.
 */
const REFUSALS: readonly (readonly [string, Refusal])[] = [
  ["skipping_prev", "back"],
  ["seeking", "seek"],
  // Said only by the Web API, so only of a device that is followed.
  ["toggling_shuffle", "shuffle"],
  ["toggling_repeat_context", "repeat-all"],
  ["toggling_repeat_track", "repeat-one"],
];
const refusalsFrom = (no: (name: string) => boolean): Refusal[] => REFUSALS.filter(([name]) => no(name)).map(([, refused]) => refused);

/** The order of play as Spotify's player says it stands. */
function orderFrom(state: SdkState): EngineOrder {
  const next = (Array.isArray(state.track_window.next_tracks) ? state.track_window.next_tracks : []).map(upNextFrom).filter((t): t is UpNext => t !== null);
  const no = state.disallows;
  return {
    shuffle: state.shuffle === true,
    repeat: state.repeat_mode === 2 ? "one" : state.repeat_mode === 1 ? "all" : "off",
    canNext: no?.skipping_next !== true,
    refuses: refusalsFrom((name) => no?.[name] === true),
    next,
  };
}

export class SpotifyEngine implements Engine {
  readonly id = "spotify" as const;
  private player: SdkPlayer | null = null;
  private device: Promise<string> | null = null;
  /** This tab's device as its player last named it: known at once, where `device` has to be waited for. */
  private deviceId: string | null = null;
  /**
   * Whoever waits for the player to say that it is ready (`readied`): told its device's id, null when it has said
   * nothing in time, or why it won't be ready.
   */
  private waiter: { come: (deviceId: string | null) => void; fail: (why: unknown) => void } | null = null;
  /** Counts the times the player was put away for a visitor who is gone (`release`): a connecting that began before the last is given up. */
  private releases = 0;
  /** The player is put away (`cut`): disconnected, and not listened to until it is asked to connect again. */
  private putAway = false;
  /** When the page last disconnected the player (`performance.now()`): it is left a moment to finish that. */
  private cutAt = 0;
  /**
   * How many of the page's `connect()` calls to the player are under way: not answered yet, or answered yes and their
   * device not yet registered (`readied`).
   */
  private connecting = 0;
  /** The player was put away while one was: it is disconnected once they are all through (`disconnect`). */
  private heldBack = false;
  /** What waits for the device's registration to be over: the player's next `ready`, or its refusal of the account. */
  private registering: (() => void)[] = [];
  /** Spotify's player has said that it can't play in this browser: it says so once a page, and it stays so. */
  private unsupported = false;
  /**
   * What Spotify's script still waits to be handed a token: it asked when nobody was signed in, too late for the
   * session's last (`handToken`).
   */
  private owed: ((token: string) => void)[] = [];
  /** The player has let go of what it played (it said so, or playing moved elsewhere): there is nothing to resume. */
  private lost = false;
  private last: SdkState | null = null;
  private volume = 0.8;
  /** Whether how loud this tab is can be set from the page: not on an iPhone. */
  private canVolume = true;
  /** When the page last set how loud it is: what the player says of that is not believed over it for a moment. */
  private loudAt = 0;
  private hushed = false;

  // The music on another of the visitor's devices (Spotify Connect).
  /** The device it plays on, which this tab follows and sends what is pressed; null when it plays here. */
  private remote: DeviceInfo | null = null;
  /** This tab's player has said that it holds nothing: what it says next is of the music being back here. */
  private away = false;
  /** What the device followed last said, and when (`performance.now()`). */
  private heard: { info: PlaybackInfo; at: number } | null = null;
  private followTimer = 0;
  /** Counts what puts an answer on its way out of date (a command, a move): such an answer is not acted on. */
  private asks = 0;
  /** One more look soon after the next: what a command did may not show at the first. */
  private twice = false;
  /** The track just asked of the device followed, until that says it is on (or long enough has passed). */
  private awaited: { uri: string; until: number } | null = null;
  /** Stops listening for the page being seen again, once no device is followed. */
  private seen: AbortController | null = null;
  /** How loud the device followed is to be, on its way there; and whether a request for it is out. */
  private wanted: number | null = null;
  private sending = false;

  constructor(private readonly events: EngineEvents) {}

  /**
   * Makes this tab a Spotify device; resolves with its id. Safe to call early, so the first tap is quick. The tab's
   * player is made at the first call; from then on it is that one that is connected again, whatever became of it.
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
   * The tab's player asked to connect again: one that dropped, as it stands; one that was put away, once it has had
   * a moment to finish disconnecting. Its `ready` gives the device's id, the same as before (seen on Spotify itself
   * on 29 December 2026). Should it say nothing, it is disconnected and asked once more, given as long as when the
   * page made it: connecting from nothing registers its device anew. Failing that too it stays put away, and the
   * next press asks it again. No other player is made in its place.
   */
  private async again(player: SdkPlayer): Promise<string> {
    const n = this.releases;
    // It can't play in this browser, and would not say so twice.
    if (this.unsupported) throw failure("UNSUPPORTED", MESSAGES.UNSUPPORTED ?? "");
    const silent = failure("FAILED", "Spotify's player did not answer.");
    for (const wait of [BACK_TIMEOUT_MS, READY_TIMEOUT_MS]) {
      await this.repay();
      // Disconnected only just now, it is left to finish that first; so it is if a disconnect that was held back for
      // a connect() under way is made meanwhile (`disconnect`).
      while (this.putAway && performance.now() < this.cutAt + LET_GO_MS) await sleep(this.cutAt + LET_GO_MS - performance.now());
      // Put away meanwhile for a visitor who is gone: it is not asked.
      if (n !== this.releases) throw failure("SIGNED_OUT", MESSAGES.SIGNED_OUT ?? "");
      // One that was put away is listened to again.
      this.putAway = false;
      const id = await this.readied(player, wait);
      if (id) return id;
      console.warn("[player] Spotify's player said nothing when asked to connect: it is disconnected.");
      this.cut();
    }
    throw silent;
  }

  /**
   * Asks the player to connect, and waits for it to say that it is ready: resolves with its device's id, or with
   * null when it has said nothing in `wait` ms. One that answers that it can't connect is put away, and the wait
   * ends in that failure; so does the wait for one that is refused, or put away, meanwhile (`putAside`).
   */
  private readied(player: SdkPlayer, wait: number): Promise<string | null> {
    return new Promise<string | null>((resolve, reject) => {
      let timer = 0;
      const waiter = {
        come: (deviceId: string | null) => {
          window.clearTimeout(timer);
          if (this.waiter === waiter) this.waiter = null;
          resolve(deviceId);
        },
        fail: (why: unknown) => {
          window.clearTimeout(timer);
          if (this.waiter === waiter) this.waiter = null;
          reject(why);
        },
      };
      this.waiter = waiter;
      timer = window.setTimeout(() => waiter.come(null), wait);
      // Spotify's script answers yes once the connection is up and authenticated, and only then registers the
      // device: `ready` comes with the registration's answer, about 0.1 s later (seen on Spotify itself on 29 December
      // 2026, at 22:52), or the account is refused there. A disconnect made before that would not stop the
      // registration, and nothing would take the device off again; so the connect is under way until that `ready`
      // or refusal, or for REGISTER_MS when neither comes. Its answer to an asking that is over (it was put away
      // meanwhile, or has been asked again) changes nothing, but that a disconnect held back for it is made once it
      // is through.
      const through = (ok: boolean) => {
        this.connecting -= 1;
        if (!this.connecting && this.heldBack) {
          this.heldBack = false;
          if (this.putAway) {
            if (ok) console.warn("[player] Spotify's player connected after it was put away: it is disconnected now.");
            this.disconnect(player);
          }
        }
      };
      const answered = (ok: boolean) => {
        if (ok) this.afterRegistering(() => through(true));
        else through(false);
        if (!ok && this.waiter === waiter) this.putAside(failure("FAILED", "Spotify's player could not connect."));
      };
      this.connecting += 1;
      player.connect().then(answered, (e: unknown) => {
        console.warn("[player] Spotify's player could not connect:", said(e));
        answered(false);
      });
    });
  }

  /**
   * Calls `go` once the device's registration is over: at the player's next `ready`, or its refusal of the account,
   * which come as it ends; or after REGISTER_MS.
   */
  private afterRegistering(go: () => void) {
    let done = false;
    let timer = 0;
    const once = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      this.registering = this.registering.filter((g) => g !== once);
      go();
    };
    this.registering.push(once);
    timer = window.setTimeout(once, REGISTER_MS);
  }

  /** Whether a player is this tab's and listened to: one that is put away is not, until it is asked to connect again. */
  private hears(player: SdkPlayer): boolean {
    return this.player === player && !this.putAway;
  }

  /**
   * Puts the tab's player away: its device is no more use, whoever waits for it to be ready is told `why`, and it
   * is disconnected (`cut`). The next press, or whoever logs in next, has it connected again (`again`).
   */
  private putAside(why: unknown) {
    this.device = null;
    this.waiter?.fail(why);
    this.cut();
  }

  /**
   * Disconnects the tab's player (`disconnect`), so that the tab isn't left among the visitor's devices, and stops
   * listening to it until it is asked to connect again. The player itself is kept, never replaced: Spotify's script
   * has one frame a page for every player made there, and one made after the first is named, at its `ready`, a
   * device that Spotify's servers don't have (docs/api.md, "Seen on Spotify itself on 29 December").
   */
  private cut() {
    const player = this.player;
    if (!player) return;
    this.putAway = true;
    this.last = null;
    this.deviceId = null;
    this.disconnect(player);
  }

  /**
   * Has Spotify's script disconnect the player: at once, or, while a `connect()` of the page's is under way, once
   * that is through (`readied`). Its script finishes a connection under way whatever comes after it, and registers
   * its device all the same; a disconnect made meanwhile only clears what `connect()` had set, so that no later one
   * does anything: the tab would be one of the visitor's devices while the page held its player put away
   * (docs/api.md, "What Spotify's script does").
   */
  private disconnect(player: SdkPlayer) {
    if (this.connecting) {
      this.heldBack = true;
      return;
    }
    this.cutAt = performance.now();
    player.disconnect();
  }

  private async connect(): Promise<string> {
    const n = this.releases;
    await loadSdk();
    // Put away while the script was on its way: no player is made for a visitor who has logged out.
    if (n !== this.releases) throw failure("SIGNED_OUT", MESSAGES.SIGNED_OUT ?? "");
    // Made meanwhile: it is that one, never a second.
    if (this.player) return this.again(this.player);
    const Player = window.Spotify?.Player;
    if (!Player) throw failure("UNSUPPORTED", MESSAGES.UNSUPPORTED ?? "");
    const player = new Player({
      name: DEVICE_NAME,
      volume: this.volume,
      enableMediaSession: true,
      getOAuthToken: (give) => this.handToken(player, give),
    });
    this.player = player;
    this.last = null;
    this.listen(player);
    const id = await this.readied(player, READY_TIMEOUT_MS);
    if (id) return id;
    console.warn("[player] Spotify's player said nothing when asked to connect: it is disconnected.");
    this.cut();
    throw failure("FAILED", "Spotify's player did not answer.");
  }

  /**
   * Listens to the tab's player: once, when it is made, since it is the same one for as long as the page is open.
   * What it says while it is put away is not heard (`hears`).
   */
  private listen(player: SdkPlayer) {
    const mine = () => this.hears(player);
    // One that is refused is put away, and whoever waits for it is told why.
    const refuse = (code: PlayerErrorCode, e: { message: string }, message = MESSAGES[code] ?? "") => {
      if (!mine()) return;
      console.warn(`[player] Spotify's player was refused (${code}):`, e.message);
      const error = { code, message };
      this.events.onError(error);
      this.putAside(new PlayerFailure(error));
    };
    // Spotify's player could do nothing with the token it was handed. Whether the session is over is the site's
    // to say: it is asked for a new token. If it has one, only the player's connection is lost, and the next press
    // has it connect again with that token; nothing is said of the session unless the site says that nobody is
    // signed in.
    const unauthenticated = (e: { message: string }) => {
      if (!mine()) return;
      sessionToken(true).then(
        () => refuse("FAILED", e, CUT_OFF),
        (why: unknown) => {
          if (isApiError(why) && why.code === "SIGNED_OUT") return refuse("SIGNED_OUT", e);
          console.warn("[player] no new token for Spotify's player just now:", said(why));
          refuse("FAILED", e, CUT_OFF);
        },
      );
    };
    // A registration that a connect() was waited through for is over, with `ready` or with the account refused
    // (which the registration says too), whether or not the player is listened to (`afterRegistering`).
    const registered = () => {
      for (const go of this.registering.splice(0)) go();
    };
    player.addListener("ready", ({ device_id }) => {
      registered();
      if (!mine()) return;
      const first = this.deviceId === null;
      this.deviceId = device_id;
      // Whoever waits for it is told; with nobody waiting (it came back by itself), the next play finds it ready.
      if (this.waiter) this.waiter.come(device_id);
      else this.device ??= Promise.resolve(device_id);
      if (first) this.tryVolume(player);
    });
    player.addListener("not_ready", () => {
      // Offline, or the tab was asleep: the next play waits for it to be back.
      if (mine() && !this.waiter) this.device = null;
    });
    player.addListener("initialization_error", (e) => {
      // Said once a page, as Spotify's script sets up its sound: asked to connect again, it would say nothing.
      this.unsupported = true;
      refuse("UNSUPPORTED", e);
    });
    player.addListener("authentication_error", unauthenticated);
    player.addListener("account_error", (e) => {
      registered();
      refuse(saysOwnerPremium(e.message) ? "OWNER_PREMIUM_REQUIRED" : "PREMIUM_REQUIRED", e);
    });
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
  }

  /**
   * Hands Spotify's player a token when it asks for one: as it connects, and when the one it has runs out. Every
   * asking is answered, late if need be: Spotify's script waits for its token without end, and while it waits it
   * can neither connect the player nor finish disconnecting it (docs/api.md, "What Spotify's script does"). One
   * that can't be had just now (offline, Spotify's account service not answering) is asked for again, later each
   * time; what the player does with its music while it waits is Spotify's to say, and its reference doesn't. Only
   * the site saying that nobody is signed in is passed on as the session's end. What the script asks for then is,
   * as a rule, to take the tab off the visitor's devices, or to finish connecting, which is then undone
   * (`disconnect`): it is handed the session's last token, while that lasts (`partingToken`), and is otherwise left
   * waiting for the token of whoever logs in next (`repay`).
   */
  private handToken(player: SdkPlayer, give: (token: string) => void, tries = 0) {
    sessionToken().then(give, (e: unknown) => {
      if (isApiError(e) && e.code === "SIGNED_OUT") {
        if (this.hears(player)) this.events.onError({ code: "SIGNED_OUT", message: MESSAGES.SIGNED_OUT ?? "" });
        const last = partingToken();
        if (last) give(last);
        else this.owed.push(give);
        return;
      }
      console.warn("[player] no token for Spotify's player just now, asked for again:", said(e));
      window.setTimeout(() => this.handToken(player, give, tries + 1), TOKEN_RETRY_MS[Math.min(tries, TOKEN_RETRY_MS.length - 1)]);
    });
  }

  /**
   * Hands Spotify's script the token it still waits for, from when nobody was signed in (`handToken`), and leaves
   * it a moment for what it was about with it: as a rule, the disconnecting that put the player away.
   */
  private async repay() {
    if (!this.owed.length) return;
    let token = "";
    try {
      token = await sessionToken();
    } catch (e) {
      throw refusal(e, "Spotify's player could not connect.");
    }
    for (const give of this.owed.splice(0)) give(token);
    this.cutAt = performance.now();
  }

  /**
   * Whether the player still holds something to resume. After a while unused, or once playing has moved to another
   * device, it may hold nothing, and a resume would end in "no list was loaded": the record is started again instead.
   * A device that is followed is taken to hold what it paused: its own answer says if it doesn't.
   */
  async holds(): Promise<boolean> {
    if (this.remote) return true;
    const player = this.player;
    if (!player || !this.device || this.lost) return false;
    try {
      const state = await Promise.race([player.getCurrentState(), sleep(STATE_WAIT_MS).then(() => null)]);
      return Boolean(state?.track_window?.current_track);
    } catch (e) {
      console.warn("[player] Spotify's player could not say what it holds:", said(e));
      return false;
    }
  }

  private onState(state: SdkState | null) {
    // Its last words of what it handed to the device now followed: it says that it holds nothing once that is done.
    if (state && this.remote && !this.away) return;
    const before = this.last;
    this.last = state;
    if (!state) {
      // Playing has moved to another of the visitor's devices, or Spotify let go of it: nothing is left here to resume.
      this.lost = true;
      this.away = true;
      if (this.remote) return;
      // It had something: Spotify is asked where that went. It never had: there is only nothing to say.
      if (before) this.moved(!before.paused);
      else this.gone();
      return;
    }
    const track = state.track_window.current_track;
    if (this.away) {
      // It holds something again: the music is back here, and can be gone on with.
      this.away = false;
      this.leave();
      if (track) this.lost = false;
    }
    if (track && !state.paused) this.lost = false;
    const kind = track?.type === "episode" || track?.type === "ad" ? track.type : undefined;
    this.events.onState({
      playing: !state.paused,
      loading: state.loading === true,
      positionMs: state.position,
      at: performance.now(),
      durationMs: state.duration,
      uri: track?.linked_from?.uri ?? track?.uri ?? null,
      ...(typeof state.playback_id === "string" && state.playback_id ? { playId: state.playback_id } : {}),
      meta: track
        ? {
            title: track.name,
            artists: track.artists.map((a) => a.name).join(", "),
            cover: picture(track.album.images[0]?.url) || null,
            album: typeof track.album.name === "string" ? track.album.name : "",
            ...(kind ? { kind } : {}),
          }
        : undefined,
      contextUri: typeof state.context?.uri === "string" && state.context.uri ? state.context.uri : null,
      order: orderFrom(state),
    });
    // Played out, Spotify leaves the last track paused at its start.
    if (before && !before.paused && before.position > 0 && state.paused && state.position === 0) this.events.onEnded();
    this.readVolume();
  }

  /** Nothing plays here any more, and nothing is said of what did. */
  private gone(positionMs = 0, durationMs = 0) {
    this.events.onState({ playing: false, loading: false, positionMs, at: performance.now(), durationMs, uri: null });
  }

  unlock() {
    // iOS only lets a page start sound from a tap; this ties the player to the one that is happening.
    void this.player?.activateElement().catch(() => undefined);
  }

  async play({ release, index, positionMs }: PlayOrder) {
    const track = release.tracks[index];
    if (!track) return;
    // Whatever was being asked of where the music is, this comes after it.
    this.asks++;
    this.tell();
    // By its own address, and nothing with it: what follows it is the queue's first, which the page hands over.
    const what = { uris: [track.uri] };
    let retried = false;
    for (;;) {
      // On the device that is followed, when one is; here otherwise.
      const remote = this.remote;
      const deviceId = remote ? remote.id : await this.prepare();
      try {
        await startPlayback({ deviceId, ...what, positionMs: Math.max(0, Math.round(positionMs)) });
        if (!remote) this.lost = false;
        else if (this.remote?.id === remote.id) {
          this.awaited = { uri: track.uri, until: performance.now() + ASKED_WAIT_MS };
          this.settle();
        }
        return;
      } catch (e) {
        const code = isApiError(e) ? e.code : undefined;
        if (code === "NO_DEVICE" && remote) {
          // Spotify no longer knows the device that was followed: it plays here instead.
          console.warn("[player] the device that was followed is no longer there: this plays here.");
          if (this.remote?.id === remote.id) this.leave();
          continue;
        }
        // A device Spotify has only just met is sometimes not there yet: once more, after a breath.
        if (code === "NO_DEVICE" && !retried) {
          retried = true;
          await sleep(900);
          continue;
        }
        // Still unknown to Spotify (the tab slept too long, say): the player is put away, and the next press has
        // it connect again, which registers its device anew.
        if (code === "NO_DEVICE") this.putAside(failure("NO_DEVICE", MESSAGES.NO_DEVICE ?? ""));
        if (remote) this.settle();
        throw refusal(e, "Spotify couldn't start that. Try again in a moment.");
      }
    }
  }

  /** On to what Spotify has next: its queue's first, or the rest of what it plays that wasn't asked for here. */
  async next() {
    if (this.remote) return this.command((deviceId) => skipToNext({ deviceId }), "Spotify couldn't go on to the next track. Try again in a moment.");
    await this.player?.nextTrack();
  }

  /** Back to the track before, as Spotify has it: for what it plays that wasn't asked for here. */
  async previous() {
    if (this.remote) return this.command((deviceId) => skipToPrevious({ deviceId }), "Spotify couldn't go back a track. Try again in a moment.");
    await this.player?.previousTrack();
  }

  async setShuffle(on: boolean) {
    await this.command((deviceId) => setShuffle({ deviceId, state: on }), "Spotify couldn't change the order. Try again in a moment.");
  }

  async setRepeat(mode: RepeatMode) {
    const state = mode === "one" ? "track" : mode === "all" ? "context" : "off";
    await this.command((deviceId) => setRepeat({ deviceId, state }), "Spotify couldn't change what repeats. Try again in a moment.");
  }

  /** Puts tracks at the end of Spotify's queue, in order; resolves with how many of them it took. */
  async enqueue(uris: string[]): Promise<number> {
    const deviceId = this.remote?.id ?? (await this.prepare());
    try {
      return await addToQueue({ deviceId, uris });
    } catch (e) {
      throw this.refused(e, "Spotify couldn't queue that. Try again in a moment.");
    }
  }

  /** What Spotify will go on to: what was queued (here or anywhere), then the rest of what it plays from. */
  async queue(): Promise<UpNext[]> {
    const list = await fetchQueue();
    return list.map((t, i) => ({ key: `s${i}:${t.uri}`, uri: t.uri, title: t.title, artists: t.artists, cover: t.cover, durationMs: t.durationMs }));
  }

  async pause() {
    if (!this.remote) return void (await this.player?.pause());
    await this.command((deviceId) => pausePlayback({ deviceId }), "Spotify couldn't pause that. Try again in a moment.");
    this.echo({ playing: false });
  }

  async resume() {
    if (!this.remote) return void (await this.player?.resume());
    await this.command((deviceId) => resumePlayback({ deviceId }), "Spotify couldn't go on with that. Try again in a moment.");
    this.echo({ playing: true });
  }

  async seek(positionMs: number) {
    const to = Math.max(0, Math.round(positionMs));
    if (!this.remote) return void (await this.player?.seek(to));
    await this.command((deviceId) => seekPlayback({ deviceId, positionMs: to }), "Spotify couldn't move to that place. Try again in a moment.");
    this.echo({ progressMs: to });
  }

  setVolume(volume: number) {
    const remote = this.remote;
    if (!remote) {
      this.volume = volume;
      this.loudAt = performance.now();
      // Silent for a moment (`hush`): it is as loud as this when the sound comes back.
      if (!this.hushed) void this.player?.setVolume(volume).catch(() => undefined);
      return;
    }
    const percent = Math.round(Math.max(0, Math.min(1, volume)) * 100);
    if (!remote.supportsVolume || percent === remote.volumePercent) return;
    // Shown at once, and believed for a moment over what the device says.
    this.remote = { ...remote, volumePercent: percent };
    this.loudAt = performance.now();
    this.wanted = percent;
    this.sendVolume();
  }

  /** Silent for a moment (a track taken out of the queue is being passed over), and back to the volume set. */
  hush(on: boolean) {
    // Another device's sound is not dropped from here for a moment: what is passed over there may be heard to begin.
    if (on && this.remote) return;
    this.hushed = on;
    if (!on) this.loudAt = performance.now();
    void this.player?.setVolume(on ? 0 : this.volume).catch(() => undefined);
  }

  /** Falls silent, wherever it plays: a device that is followed is paused, and followed no longer. */
  stop() {
    if (this.remote) return this.unfollow();
    // Whatever was being asked of where the music is, is asked no more.
    this.asks++;
    void this.player?.pause().catch(() => undefined);
  }

  /**
   * The player was put away, or another engine plays: a device that is followed is paused and followed no longer,
   * and Spotify is no longer asked where the music is. The page shows for itself that it plays here again.
   */
  unfollow() {
    this.asks++;
    const remote = this.remote;
    if (!remote) return;
    const playing = this.heard?.info.playing !== false;
    this.leave(false);
    if (playing) pausePlayback({ deviceId: remote.id }).catch((e: unknown) => console.warn("[player] the device that was followed could not be paused:", said(e)));
  }

  /**
   * The visitor has logged out, or their session is over: this tab's player is put away (`putAside`), so that the
   * tab isn't left among their Spotify devices. Whoever still waits for the player is told that nobody is logged
   * in. It is connected again for whoever logs in next (`prepare`).
   */
  release() {
    this.releases++;
    this.putAside(failure("SIGNED_OUT", MESSAGES.SIGNED_OUT ?? ""));
  }

  /* ------------------------------------------------------------------ how loud */

  /** Says where the music plays and how loud, for the page to show. */
  private tell() {
    const remote = this.remote;
    this.events.onOutput(
      remote
        ? { device: { ...remote, here: false }, volume: remote.volumePercent === null ? null : remote.volumePercent / 100, canVolume: remote.supportsVolume && !remote.restricted }
        : { device: null, volume: this.volume, canVolume: this.canVolume },
    );
  }

  /**
   * Whether how loud this tab is can be set from the page. An iPhone's can't: there, Spotify's reference says, the
   * player's volume is not a script's to set and always reads 1. So on such a device a new player that reads 1
   * where the page made it quieter is taken to be such a one, and the page's control for it is not offered. Both
   * must say so: nowhere else is a control that works taken away on the word of one reading.
   */
  private tryVolume(player: SdkPlayer) {
    const asked = this.volume;
    // As loud as it goes: nothing to tell by.
    if (asked > 0.95 || !appleTouch()) return;
    player.getVolume().then(
      (v) => {
        if (this.player !== player || this.volume !== asked) return;
        const can = !(typeof v === "number" && v > 0.995);
        if (can === this.canVolume) return;
        this.canVolume = can;
        if (!this.remote) this.tell();
      },
      (e: unknown) => console.warn("[player] Spotify's player could not say how loud it is:", said(e)),
    );
  }

  /**
   * How loud this tab is, read back from its player: another of the visitor's Spotify apps can set it (this tab is
   * one of their devices), and the page then shows what it is.
   */
  private readVolume() {
    const player = this.player;
    if (!player || this.remote || !this.canVolume || this.hushed) return;
    const set = this.loudAt;
    player.getVolume().then(
      (v) => {
        // Set from here meanwhile, or only just: what the page set stands.
        if (this.player !== player || this.remote || this.hushed || this.loudAt !== set || performance.now() - set < VOLUME_SETTLE_MS) return;
        if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v - this.volume) < 0.01) return;
        this.volume = Math.max(0, Math.min(1, v));
        this.tell();
      },
      (e: unknown) => console.warn("[player] Spotify's player could not say how loud it is:", said(e)),
    );
  }

  /** Asks this tab's player how loud it is: the sheet that shows it has opened. */
  sync() {
    this.readVolume();
  }

  /** Sends on how loud the device followed is to be: the last asked for, a request at a time. */
  private sendVolume() {
    const remote = this.remote;
    const percent = this.wanted;
    if (this.sending || percent === null || !remote) return;
    this.wanted = null;
    this.sending = true;
    void setDeviceVolume({ deviceId: remote.id, percent })
      .catch((e: unknown) => {
        // The control shows the device's own word again at the next look.
        console.warn("[player] the volume of the device that is followed could not be set:", said(e));
        if (isApiError(e) && e.code === "NO_DEVICE" && this.remote?.id === remote.id) this.ended();
      })
      .finally(() => {
        window.setTimeout(() => {
          this.sending = false;
          this.sendVolume();
        }, VOLUME_EVERY_MS);
      });
  }

  /* ------------------------------------------------------------------ the visitor's other devices */

  /**
   * The visitor's Spotify devices that are open just now: this tab's own first (listed whether or not Spotify lists
   * it yet), then their apps and speakers.
   */
  async devices(): Promise<PlayerDevice[]> {
    let list: DeviceInfo[];
    try {
      list = await fetchDevices();
    } catch (e) {
      throw refusal(e, "Your devices couldn't be read. Try again in a moment.");
    }
    const mine = this.deviceId;
    const here = mine ? list.find((d) => d.id === mine) : undefined;
    const self: DeviceInfo = here ?? { id: mine ?? "", name: DEVICE_NAME, type: "computer", active: false, restricted: false, volumePercent: null, supportsVolume: this.canVolume };
    return [{ ...self, here: true }, ...list.filter((d) => d !== here).map((d) => ({ ...d, here: false }))];
  }

  /**
   * Moves what is playing to another of the visitor's devices, which is then followed; or, to this tab's own, back
   * here. `playing`: it is to play there; otherwise it stays as it was, paused.
   */
  async transfer(device: PlayerDevice, playing: boolean): Promise<void> {
    const deviceId = device.here ? await this.prepare() : device.id;
    this.asks++;
    try {
      await transferPlayback({ deviceId, ...(playing ? { play: true } : {}) });
    } catch (e) {
      // Whatever device is followed, it still is: it is asked again what it is doing.
      this.settle();
      if (!device.here && isApiError(e) && e.code === "NO_DEVICE") throw failure("NO_DEVICE", `${device.name} is no longer there.`);
      throw refusal(e, `Spotify couldn't move this to ${device.here ? "this browser" : device.name}. Try again in a moment.`);
    }
    if (device.here) return this.comeBack();
    if (!this.remote) {
      // What this tab's player says from now on is of what it handed over, until it says that it holds nothing.
      // Where it has said so already (Spotify's word of the move may come before its answer), or never held
      // anything, what it says next is of the music being back here.
      this.away = this.last === null;
      this.last = null;
      this.lost = true;
    }
    this.follow({ ...device, active: true });
    this.settle();
  }

  /** Another of the visitor's devices is followed: Spotify is asked what it is doing, for as long as the music is there. */
  private follow(device: DeviceInfo) {
    const first = !this.remote;
    this.remote = device;
    if (first) {
      // Seen again after a while unseen, it is asked at once.
      const seen = new AbortController();
      document.addEventListener(
        "visibilitychange",
        () => {
          if (!document.hidden) this.look(0);
        },
        { signal: seen.signal },
      );
      this.seen = seen;
    }
    this.tell();
  }

  /** No device is followed any more: the music is back here, or nowhere. `tell`: the page is told. */
  private leave(tell = true) {
    if (!this.remote) return;
    this.remote = null;
    this.heard = null;
    this.awaited = null;
    this.wanted = null;
    this.twice = false;
    this.asks++;
    window.clearTimeout(this.followTimer);
    this.followTimer = 0;
    this.seen?.abort();
    this.seen = null;
    if (tell) this.tell();
  }

  /** The device followed is asked what it is doing, in `wait` ms. */
  private look(wait: number) {
    window.clearTimeout(this.followTimer);
    this.followTimer = 0;
    if (!this.remote) return;
    this.followTimer = window.setTimeout(() => {
      this.followTimer = 0;
      void this.ask();
    }, wait);
  }

  /** A command has gone to the device followed: what it was heard to say before is out of date, and it is asked again. */
  private settle() {
    if (!this.remote) return;
    this.asks++;
    this.twice = true;
    this.look(SETTLE_MS);
  }

  private async ask() {
    const n = ++this.asks;
    const sent = performance.now();
    let answer: { info: PlaybackInfo | null } | { failed: unknown };
    try {
      answer = { info: await fetchPlayback() };
    } catch (e) {
      answer = { failed: e };
    }
    if (!this.remote) return;
    if (n !== this.asks) {
      // Overtaken by a command: whoever sent that asks again. Failing that, this does.
      if (!this.followTimer) this.look(SETTLE_MS);
      return;
    }
    if ("failed" in answer) return this.unheard(answer.failed);
    this.hear(answer.info, (sent + performance.now()) / 2);
  }

  /** The device followed could not be asked: it is asked again later, and what the page shows runs on meanwhile. */
  private unheard(e: unknown) {
    const code = isApiError(e) ? e.code : undefined;
    if (code === "SIGNED_OUT") {
      // The visitor's session has ended: there is nothing more to ask with.
      this.ended();
      this.events.onError({ code: "SIGNED_OUT", message: MESSAGES.SIGNED_OUT ?? "" });
      return;
    }
    console.warn("[player] the device that is followed could not be asked what it is doing:", said(e));
    this.look(code === "RATE_LIMITED" ? SLOW_MS : FOLLOW_MS * 2);
  }

  /** What Spotify says the account is playing, and where, while another device is followed. `at`: when it was true. */
  private hear(info: PlaybackInfo | null, at: number) {
    const remote = this.remote;
    if (!remote) return;
    const device = info?.device ?? null;
    // Nothing is playing anywhere any more, or on something that can't be named.
    if (!info || !device?.id) return this.ended();
    // It plays here again: this tab's own player says the rest.
    if (device.id === this.deviceId) return this.comeBack();
    const awaited = this.awaited;
    // Not yet the track just asked of it: what it says of the one before is passed by.
    if (awaited && performance.now() < awaited.until && info.item?.uri !== awaited.uri) return this.look(SETTLE_MS);
    this.awaited = null;
    const before = this.heard;
    this.heard = { info, at };
    // How loud it was just set from here is believed for a moment over what the device says. Another device still
    // (the visitor moved it on in one of their apps) is followed in its turn.
    const settling = this.wanted !== null || this.sending || performance.now() - this.loudAt < VOLUME_SETTLE_MS;
    const now: DeviceInfo = settling && device.id === remote.id ? { ...device, volumePercent: remote.volumePercent } : device;
    this.remote = now;
    if (now.id !== remote.id || now.name !== remote.name || now.type !== remote.type || now.volumePercent !== remote.volumePercent || now.supportsVolume !== remote.supportsVolume || now.restricted !== remote.restricted) {
      this.tell();
    }
    this.say(info, at);
    // Played out, Spotify leaves the last track paused at its start.
    if (before?.info.playing && before.info.progressMs > 0 && !info.playing && info.progressMs === 0 && before.info.item?.uri === info.item?.uri) this.events.onEnded();
    this.look(this.pace(info));
  }

  /** How long until the device followed is asked again. */
  private pace(info: PlaybackInfo): number {
    if (this.twice) {
      this.twice = false;
      return SETTLE_AGAIN_MS;
    }
    const every = document.hidden ? FOLLOW_UNSEEN_MS : info.playing ? FOLLOW_MS : FOLLOW_PAUSED_MS;
    // Just after the track's end, to see what came on.
    const left = (info.item?.durationMs ?? 0) - info.progressMs;
    return info.playing && left > 0 ? Math.min(every, left + AFTER_END_MS) : every;
  }

  /** What the device followed is doing, as the page shows it. */
  private say(info: PlaybackInfo, at: number) {
    const item = info.item;
    const no = (name: string) => info.disallows.includes(name);
    // An advertisement comes from the Web API as a kind of thing with nothing to it: it is named here.
    const ad = info.kind === "ad" && !item;
    this.events.onState({
      playing: info.playing,
      loading: false,
      positionMs: info.progressMs,
      at,
      durationMs: item?.durationMs ?? 0,
      uri: item?.uri ?? (ad ? AD_URI : null),
      meta: item
        ? { title: item.title, artists: item.artists, cover: picture(item.cover) || null, album: item.album, ...(info.kind === "episode" || info.kind === "ad" ? { kind: info.kind } : {}) }
        : ad
          ? { title: "Advertisement", artists: "", cover: null, album: "", kind: "ad" }
          : undefined,
      contextUri: info.contextUri,
      // The Web API names no tracks to come: the queue is read for those.
      order: { shuffle: info.shuffle, repeat: info.repeat === "track" ? "one" : info.repeat === "context" ? "all" : "off", canNext: !no("skipping_next"), refuses: refusalsFrom(no), next: [] },
    });
  }

  /** Where the device followed has got to in its track, going by what it last said. */
  private placeOf({ info, at }: { info: PlaybackInfo; at: number }, now: number): number {
    const place = info.playing ? info.progressMs + (now - at) : info.progressMs;
    const length = info.item?.durationMs ?? 0;
    return Math.max(0, length ? Math.min(length, place) : place);
  }

  /** What was just asked of the device followed, shown at once: it says so itself a moment later. */
  private echo(change: { playing?: boolean; progressMs?: number }) {
    const heard = this.heard;
    if (!heard || !this.remote) return;
    const now = performance.now();
    // Whether it can be paused or gone on with was said of how it stood before.
    const disallows = heard.info.disallows.filter((d) => d !== "pausing" && d !== "resuming");
    const info: PlaybackInfo = { ...heard.info, disallows, progressMs: Math.round(this.placeOf(heard, now)), ...change };
    this.heard = { info, at: now };
    this.say(info, now);
  }

  /**
   * A command, for the device that is followed when one is, for this tab's own otherwise: sent with the device's
   * id, and a device that is followed is asked soon after what came of it.
   */
  private async command(send: (deviceId: string) => Promise<unknown>, otherwise: string): Promise<void> {
    const deviceId = this.remote?.id ?? (await this.prepare());
    try {
      await send(deviceId);
    } catch (e) {
      throw this.refused(e, otherwise);
    } finally {
      this.settle();
    }
  }

  /** A refusal of a command. A device that was followed and that Spotify no longer knows is followed no longer. */
  private refused(e: unknown, otherwise: string): PlayerFailure {
    const remote = this.remote;
    if (remote && isApiError(e) && e.code === "NO_DEVICE") {
      this.ended();
      return failure("NO_DEVICE", `${remote.name} is no longer there. Press play to listen here.`);
    }
    return refusal(e, otherwise);
  }

  /** The device followed plays for the account no longer: what it played is shown paused, here, where it had got to. */
  private ended() {
    const heard = this.heard;
    this.leave();
    this.lost = true;
    this.gone(heard ? Math.round(this.placeOf(heard, performance.now())) : 0, heard?.info.item?.durationMs ?? 0);
  }

  /**
   * The music is back here, or was asked back: this tab's player says what it holds (it may have said so while it
   * wasn't listened to). Should it say nothing, Spotify is asked where the music is.
   */
  private comeBack() {
    this.leave();
    // What it says next is of the music being back, whether or not it ever said that it had let go.
    this.away = true;
    const n = ++this.asks;
    const player = this.player;
    player?.getCurrentState().then(
      (state) => {
        if (state && n === this.asks && this.player === player && !this.remote && !this.last) this.onState(state);
      },
      (e: unknown) => console.warn("[player] Spotify's player could not say what it holds:", said(e)),
    );
    window.setTimeout(() => {
      if (n === this.asks && !this.remote && !this.last) this.moved(true);
    }, HERE_WAIT_MS);
  }

  /**
   * This tab's player holds nothing any more: the music has moved to another of the visitor's devices, or Spotify
   * let go of it. Spotify is asked where the account plays now, twice if need be (what it says lags a little):
   * where another device is playing, that device is followed. `wasPlaying`: the page shows it playing, and goes on
   * to until the first answer says where; paused, it is shown as let go at once.
   */
  private moved(wasPlaying: boolean) {
    const n = ++this.asks;
    const over = () => n !== this.asks || this.remote !== null || this.last !== null;
    // Whether the music was found on another device (or looking for it has been overtaken).
    const found = async (wait: number): Promise<boolean> => {
      await sleep(wait);
      if (over()) return true;
      const sent = performance.now();
      let info: PlaybackInfo | null = null;
      try {
        info = await fetchPlayback();
      } catch (e) {
        console.warn("[player] Spotify could not be asked where the music went:", said(e));
      }
      if (over()) return true;
      const device = info?.device;
      if (!info || !device?.id || device.id === this.deviceId || !info.playing) return false;
      this.follow(device);
      this.hear(info, (sent + performance.now()) / 2);
      return true;
    };
    if (!wasPlaying) this.gone();
    void (async () => {
      if (await found(MOVED_MS)) return;
      if (wasPlaying) this.gone();
      await found(MOVED_AGAIN_MS);
    })();
  }
}
