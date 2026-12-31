"use client";

import { useSyncExternalStore } from "react";
import { laterOf, laterToRead, readWhole, withLater } from "@/lib/api/albumTracks";
import { fetchAlbum } from "@/lib/api/browser";
import { artistNames, availability } from "@/lib/format";
import { reducedMotion } from "@/lib/gsap";
import { MOTION } from "@/lib/motion";
import { tracksPending } from "@/lib/music/tracks";
import type { Release } from "@/lib/music/types";
import { stored } from "@/lib/storage";
import { DemoEngine } from "./demoEngine";
import { foreignOf } from "./foreign";
import { listenOf, localResume, rememberListen } from "./history";
import { Sequence, type Slot, type Step } from "./sequence";
import { SpotifyEngine } from "./spotifyEngine";
import { splitListed, withoutEach, type SplitList } from "./spotifyQueue";
import {
  PlayerFailure,
  type Engine,
  type EngineId,
  type EngineOrder,
  type EngineOutput,
  type EngineSnapshot,
  type PlayerDevice,
  type PlayerError,
  type Refusal,
  type RepeatMode,
  type UpNext,
} from "./types";

/*
 * The site's player: one for the whole visit, outside React (music doesn't stop because a page was left), read by
 * components through `usePlayer`. It chooses the engine by what is asked for: the stand-in's tracks (`demo:…`) go
 * to the synthesiser, Spotify's to Spotify's player, which needs a connected (Premium) account.
 *
 * What is to come is one list, the queue, kept here for both engines (./sequence.ts). A press of Play puts a track
 * on and queues the tracks that follow it on its release, to play next; a press to queue adds to the queue; what
 * was queued before stays, behind. It shuffles (each album among itself), repeats everything or one track, goes on
 * and back (back, past a track's first moments, is to its start), and is put away with `stop`.
 *
 * Each track is asked of its engine by itself. The synthesiser is given the next when one ends. Spotify plays a
 * track by its own address and then whatever is in its own queue, which can be added to but never taken from: so it
 * is handed the queue's first a little before the track that is on ends (`handSoon`), and what it was handed that is
 * wanted next no longer is passed over, unheard, when it comes on. Should it stop with tracks still queued here (a
 * hand-over that failed, or came too late), the next is asked of it outright (`onEnded`).
 *
 * Spotify's tracks need not play in this tab: they can be moved to another of the visitor's Spotify devices and
 * back (`playOn`), and the page then follows that device and sends it what is pressed (./spotifyEngine.ts). What
 * Spotify plays that wasn't asked for here (begun in another of the visitor's apps) is followed too, and what is to
 * come is then Spotify's to say.
 *
 * After the queue Spotify may go on with picks of its own (its autoplay). Whether those are played is the visitor's
 * to say (`setGoOn`); Spotify can't be told to stop after a track, so the page stops its player when it goes on by
 * itself (`halt`).
 */

export interface PlayerState {
  /** `idle`: nothing is loaded. */
  status: "idle" | "loading" | "playing" | "paused";
  /** The release whose track is on (its disc is the one in the player), and which of its tracks. */
  release: Release | null;
  index: number;
  /**
   * What plays was asked for here, and what is queued here is all there is to come. False where Spotify plays what
   * was begun in another of the visitor's apps: the page follows it, and what comes next is Spotify's to say.
   */
  asked: boolean;
  /** What is shown as playing. */
  title: string;
  artists: string;
  cover: string;
  durationMs: number;
  volume: number;
  muted: boolean;
  /** Something the visitor should know: shown in the player's sheet. */
  error: PlayerError | null;
  /** The full-screen player is open. */
  sheet: boolean;
  engine: EngineId | null;
  shuffle: boolean;
  repeat: RepeatMode;
  /**
   * What is to come, in the order it will play: what a press of Play brought with it, and what the visitor queued.
   * Ahead of it stands whatever Spotify's own queue holds that wasn't put there from here.
   */
  queue: UpNext[];
  /** Where Spotify plays what wasn't asked for here: what it has next, as it gives it. */
  upNext: UpNext[];
  /**
   * After the queue Spotify goes on with picks of its own (its autoplay): the sheet says so, and lists none of them,
   * since they were neither queued nor asked for.
   */
  picks: boolean;
  /**
   * Those picks are played. False: the visitor has said that they are not to be, and the music stops with the queue.
   * Kept in this browser.
   */
  goOn: boolean;
  /** There is something for "next" to go to. */
  canNext: boolean;
  /**
   * What Spotify will do just now, as it says itself (an advertisement can't be gone back from or moved about in;
   * not everything it plays from can be shuffled or repeated). Back, where it won't go to the track before, is to
   * the start of the one that is on: it is not offered only where that can't be done either.
   */
  canBack: boolean;
  canSeek: boolean;
  canShuffle: boolean;
  canRepeat: boolean;
  /** How loud it is can be set from here: not on an iPhone, nor on every device the music may play on. */
  canVolume: boolean;
  /** Another of the visitor's Spotify devices that the music plays on, which the page follows; null when it plays here. */
  device: PlayerDevice | null;
  /** The visitor's Spotify devices as last read, for the sheet to offer; null until they have been. */
  devices: PlayerDevice[] | null;
  /** They could not be read. */
  devicesFailed: boolean;
  /**
   * The track that is on wasn't asked for here: queued or begun in another of the visitor's Spotify apps, or
   * Spotify's own choice once the queue is over. `release` is then that track, as Spotify's player names it.
   */
  elsewhere: boolean;
  /** What is on: a track or, of what Spotify plays that wasn't asked for here, a podcast's episode or an advertisement. */
  item: "track" | "episode" | "ad";
  /** A word that needs no answer ("Added to the queue"), shown for a moment. */
  /** A word to the visitor; `long`, one that takes longer to read and stands at the screen's head. */
  notice: { id: number; text: string; long?: boolean } | null;
  /** What was just taken out, for as long as the player takes to be put away: it is still shown, going. */
  leaving: { title: string; artists: string; cover: string } | null;
}

const INITIAL: PlayerState = {
  status: "idle",
  release: null,
  index: 0,
  asked: false,
  title: "",
  artists: "",
  cover: "",
  durationMs: 0,
  volume: 0.8,
  muted: false,
  error: null,
  sheet: false,
  engine: null,
  shuffle: false,
  repeat: "off",
  queue: [],
  upNext: [],
  picks: false,
  goOn: true,
  canNext: false,
  canBack: true,
  canSeek: true,
  canShuffle: true,
  canRepeat: true,
  canVolume: true,
  device: null,
  devices: null,
  devicesFailed: false,
  elsewhere: false,
  item: "track",
  notice: null,
  leaving: null,
};

/** With nothing said against it, everything can be asked for. */
const ALLOWED = { canBack: true, canSeek: true, canShuffle: true, canRepeat: true };

/** How often where the visitor is in a track is written down while it plays. */
const RESUME_EVERY_MS = 5000;
/** Past this much of a track, "back" is to its start; before it, to the track before. */
const RESTART_AFTER_MS = 3000;
/** How long a word to the visitor stays up. */
const NOTICE_MS = 2600;
/** And a longer one's. */
const LONG_NOTICE_MS = 6000;
/** Spotify does not promise the order its commands take effect in: its queue is read this long after one. */
const QUEUE_SETTLE_MS = 700;
/**
 * How long before a track's end Spotify is handed the queue's first: late enough that a change of mind about what
 * comes next costs nothing (its queue can't be taken from), early enough for its player to have the track ready.
 */
const HAND_AHEAD_MS = 30_000;
/**
 * How far behind its player Spotify's list of what comes next may be (two to five seconds, on 27 December 2026):
 * what was put in its queue is not looked for in that list any sooner.
 */
const LIST_LAG_MS = 10_000;
/** How long a track that Spotify would not take into its queue is kept from being offered to it again. */
const HAND_AGAIN_MS = 5000;
/** How long after a read that found Spotify's list behind its player the list is read again; and how many times in a row. */
const LIST_AGAIN_MS = 2500;
const LIST_TRIES = 3;
/** How long what was just asked of Spotify (shuffle, repeat) is shown, whatever its player says meanwhile. */
const HOLD_MS = 1500;
/** How many of the tracks queued on Spotify from here are remembered, to know them again when they come on. */
const KNOWN_AT_MOST = 400;
/** How long passing over a track taken out of Spotify's queue may take: the sound then comes back regardless. */
const HUSH_MS = 1500;
/** How long before a track's end the sound goes, when what Spotify has next was taken out of the queue. */
const HUSH_AHEAD_MS = 250;
/** How long "next" waits for the queue's first track to reach Spotify, so as to go to it. */
const HANDING_WAIT_MS = 2000;
/** "Back" that comes, this soon, to a track just passed over goes back past it too. */
const BACK_MS = 3000;
/** How long after the music was moved to another device the list of devices is read again, to show where it is. */
const DEVICES_SETTLE_MS = 1200;
/** How near its end a track must have been for the one after it to have come on by itself, and not by a press somewhere. */
const ENDED_WITHIN_MS = 3000;
/** How long a track just asked of Spotify is waited for, before what its player says of another is shown instead. */
const ASKED_WAIT_MS = 3000;
/** How long Spotify's player may go on saying that it plays, once it has been told to stop at the queue's end. */
const HALT_MS = 2000;
/** How far back a track must be from where it was, for it to have begun again by itself. */
const AGAIN_MS = 1000;
/**
 * A pause is told to Spotify's player again this often until it says it is paused, and this many times at most:
 * told as a track comes on, it goes on playing without a word (seen on 31 December 2026).
 */
const PAUSE_AGAIN_MS = 400;
const PAUSE_TRIES = 8;
/** How long before the end of a track the music may stop at, Spotify's list is read once more: what was queued meanwhile plays first. */
const LOOK_AHEAD_MS = 5000;
/** What the visitor is told when the music stops where it would have gone on, had they not said that it is not to. */
const STOPPED = "Stopped here: what comes after the queue is switched off.";
/** What Spotify names as played from, where that can be told from what was asked for here: not its own stations. */
const CONTEXT = /^spotify:(album|playlist|artist|show):[A-Za-z0-9]+$/;

/**
 * Whether, the queue over, Spotify's own picks are played: the visitor's choice, kept in this browser (it is asked
 * for only once something plays, so never on the server).
 */
const goesOn = stored<boolean>("my-collection:go-on", true, (v): v is boolean => typeof v === "boolean");

const engineOf = (uri: string): EngineId => (uri.startsWith("demo:") ? "demo" : "spotify");

/** A release's track as the player shows it. */
function shownOf(release: Release, index: number) {
  const track = release.tracks[index];
  return {
    release,
    index,
    title: track?.title ?? release.title,
    artists: artistNames(track?.artists.length ? track.artists : release.artists),
    cover: release.cover,
    durationMs: track?.durationMs ?? 0,
    elsewhere: false,
    item: "track" as const,
    // Whatever was being put away is forgotten: something is in again.
    leaving: null,
  };
}

/** A queued track as the sheet lists it, with the press that queued it; null when there is no such track. */
function listedOf({ key, group, release, index }: Slot): UpNext | null {
  const track = release.tracks[index];
  if (!track) return null;
  return {
    key,
    uri: track.uri,
    title: track.title,
    artists: artistNames(track.artists.length ? track.artists : release.artists),
    cover: release.coverSmall || release.cover,
    durationMs: track.durationMs,
    group: { key: group, title: release.title, artists: artistNames(release.artists) },
    number: track.number,
  };
}

const listOf = (slots: readonly Slot[]) => slots.map(listedOf).filter((t): t is UpNext => t !== null);

/** A place's track's address. */
const uriOf = ({ release, index }: Step) => release.tracks[index]?.uri ?? "";

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Two values of the state are the same: one value, or two lists of the same tracks (a list of devices is new each time it is read). */
function sameValue(a: PlayerState[keyof PlayerState], b: PlayerState[keyof PlayerState]): boolean {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((item, i) => {
    const other = b[i];
    return "key" in item && "key" in other && item.key === other.key;
  });
}

/** What a press that queued `count` tracks is answered with: at the queue's end, or (`next`) to play next. */
const added = (count: number, next = false) =>
  next ? (count === 1 ? "Plays next." : `${count} tracks play next.`) : count === 1 ? "Added to the queue." : `${count} tracks added to the queue.`;

/** And one that, with nothing on, started the queue with several: the first plays, the others wait their turn. */
const begun = (count: number) => `The first of ${count} tracks plays now; the rest are queued.`;

class PlayerController {
  private state = INITIAL;
  private readonly listeners = new Set<() => void>();
  private readonly engines: { demo?: DemoEngine; spotify?: SpotifyEngine } = {};
  private active: Engine | null = null;
  private clock = { positionMs: 0, at: 0, playing: false };
  private connected = false;
  /** Whether a signed-in visitor has been told that the synthesiser, not Spotify, plays the demo shelf. */
  private toldDemo = false;
  /** How the album whose tracks are being read was asked for, when by a press to queue: made again if it has to be. */
  private asking: { index?: number } | null = null;
  private run = 0;
  private logged: string | null = null;
  private saver: number | null = null;
  private noticeTimer = 0;
  /** A number of its own for each word said and each track queued. */
  private serial = 0;
  /** While the player is put away: when its sheet shuts, and when its plate goes. */
  private leaveTimers: number[] = [];

  /** The order of play: the track that is on, the queue, and what was on before. One for both engines. */
  private readonly sequence = new Sequence();

  // Spotify's player, as far as it is known here.
  /** What it last said of the order: how it is set, and what it will go on to by itself. */
  private said: EngineOrder | null = null;
  /** What was asked of it a moment ago (shuffle, repeat), which stands until its player has caught up. */
  private hold: { shuffle?: boolean; repeat?: RepeatMode; until: number } | null = null;
  /** Its whole list of what comes next, when it has been read since the track that is on began. */
  private listed: UpNext[] | null = null;
  private queueTimer = 0;
  /** How many reads in a row have found that list behind its player. */
  private behind = 0;
  /** A read of its list is owed to check what it holds of the queue, whether or not the sheet is open. */
  private checkOwed = false;
  /** A read found what was taken out of the queue gone from its list: the next read must find the same before that is believed. */
  private doubted = false;
  private lastUri: string | null = null;
  /** Its own name for the playing of the track that is on, where it gives one: another when the same track begins anew. */
  private lastPlay: string | null = null;
  /** When it last spoke, the track that was on had played to its end, or as good as. */
  private wasEnding = false;
  /** The track it was just asked to play, until it comes on: not the queue's first coming on in its turn. And how long it is waited for. */
  private askedUri: string | null = null;
  private askedUntil = 0;
  /** The track it was last asked to play by that track's own address: its list of what comes next is filled out with it. */
  private playedUri: string | null = null;
  /** The releases of tracks queued from here, by the track's address: so a track is known when it comes on. */
  private readonly known = new Map<string, Step>();
  /** The last track it played that wasn't asked for here, kept so as to be the same release while it is on. */
  private foreign: Release | null = null;

  // Spotify adds to its queue but has no way to take from it, so the queue is kept here and Spotify is handed its
  // first only, and that late: whatever else is taken out or moved meanwhile costs nothing. What Spotify was handed
  // and is wanted next no longer is passed over, unheard, when it comes on.
  /** The queue's first, once Spotify has it. */
  private handed: Slot | null = null;
  /** The queue's first on its way to Spotify, and which it is: "next" waits for it. */
  private handing: Promise<void> | null = null;
  private handingSlot: Slot | null = null;
  /** What came on while it was still on its way to Spotify: when the answer comes, it is not one too many. */
  private cameEarly: Slot | null = null;
  /** What Spotify would not take, and until when it is not offered again. */
  private handFailed: { slot: Slot; until: number } | null = null;
  private handTimer = 0;
  /** Counts each time the queue is dropped, so that a track handed over meanwhile is known to be one too many. */
  private queueEpoch = 0;
  /** Tracks in Spotify's queue that were taken out here, each to be passed over when it comes on; when the last was. */
  private withdrawn: string[] = [];
  private withdrawnAt = 0;
  /**
   * Tracks just passed over; and the one being passed over now, which isn't shown while its player names it. `go`:
   * Spotify's player is still to be told to go on past it, or back past it.
   */
  private passed: string[] = [];
  private passing: { uri: string; until: number; go?: "on" | "back" } | null = null;
  /** When "back" was last pressed. */
  private backAt = 0;
  private hushTimer = 0;
  private hushAhead = 0;
  private lookAhead = 0;
  /**
   * The track its player went on to by itself, at which it was stopped because nothing more was to play (`halt`):
   * nothing of it is shown, for as long as it stays there. `until`: until when it may still say that it plays.
   */
  private halted: { uri: string; until: number } | null = null;
  /**
   * Pause, pressed while Spotify's player plays in this tab or is on its way to a track (the `run` it was pressed
   * in): the track is shown paused at once, and its player is told until it says it is paused (`tellPause`). On its
   * way, its player refuses a pause with nothing loaded yet ("no list was loaded") and then plays all the same; told
   * as the track comes on, it plays on without a word (both seen on 31 December 2026). So a pause pressed on the way
   * is told once the track has come on, and one pressed as it comes on is told again.
   */
  private pausing: number | null = null;
  private pauseTries = 0;
  private pauseTimer = 0;

  // Spotify's tracks on another of the visitor's devices.
  /** How loud the page was set, kept while a device that has a volume of its own is followed. */
  private own: { volume: number; muted: boolean } | null = null;
  /** Counts the reads of the visitor's devices: only the last one's answer is shown. */
  private deviceReads = 0;
  private devicesTimer = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getState = () => this.state;
  getServerState = () => INITIAL;

  private set(patch: Partial<PlayerState>) {
    const next = { ...this.state };
    let changed = false;
    for (const key of Object.keys(patch) as (keyof PlayerState)[]) {
      const value = patch[key];
      if (value === undefined || sameValue(this.state[key], value)) continue;
      Object.assign(next, { [key]: value });
      changed = true;
    }
    if (!changed) return;
    this.state = next;
    this.listeners.forEach((l) => l());
  }

  /** Where the track is now, in ms (read every frame by whatever draws progress). */
  position(): number {
    const { positionMs, at, playing } = this.clock;
    const now = playing ? positionMs + (performance.now() - at) : positionMs;
    return Math.max(0, this.state.durationMs ? Math.min(this.state.durationMs, now) : now);
  }

  /**
   * Whether a Spotify account is connected. Connected, the tab is made a Spotify device ahead of the first tap; no
   * longer connected (the visitor logged out, or their session is over), it stops being one.
   */
  setConnected(connected: boolean) {
    if (connected === this.connected) return;
    this.connected = connected;
    if (connected) {
      // Quietly: if it can't be done (no Premium, an old browser), pressing play says so. The console says why now.
      this.engine("spotify")
        .prepare()
        .catch((e: unknown) => console.warn("[player] Spotify's player could not be readied ahead of a tap:", e instanceof Error ? e.message : e));
    } else {
      // What was on, or queued, of Spotify's can no longer be played.
      if (this.holds() === "spotify") this.sequence.reset();
      if (this.active?.id === "spotify") {
        this.active.stop();
        this.active = null;
        this.forgetRemote();
        this.set({ ...INITIAL, ...this.here(), shuffle: this.sequence.shuffle, repeat: this.sequence.repeat, goOn: this.state.goOn, notice: this.state.notice });
      } else this.set(this.order(this.state.engine));
      // Its player is disconnected, whether or not it played: left connected, the tab stayed among the visitor's
      // devices until it was closed.
      this.engines.spotify?.release();
      window.clearTimeout(this.devicesTimer);
      this.deviceReads++;
      this.set({ devices: null, devicesFailed: false });
      // Logged out, the account's queue is nothing to this page any more.
      this.withdrawn = [];
      this.passed = [];
      this.known.clear();
    }
  }

  private engine(id: "demo"): DemoEngine;
  private engine(id: "spotify"): SpotifyEngine;
  private engine(id: EngineId): Engine;
  private engine(id: EngineId): Engine {
    const events = {
      onState: (s: EngineSnapshot) => this.onState(id, s),
      onEnded: () => this.onEnded(id),
      onError: (e: PlayerError) => this.onError(id, e),
      onOutput: (o: EngineOutput) => this.onOutput(id, o),
    };
    if (id === "demo") return (this.engines.demo ??= new DemoEngine(events));
    return (this.engines.spotify ??= new SpotifyEngine(events));
  }

  /* ------------------------------------------------------------------ playing */

  /**
   * Plays a track of a release (its first, unless another is named), optionally from a place in it; the tracks that
   * follow it on the release are queued to play next, ahead of whatever was queued. Call it from a tap.
   */
  play = (release: Release, index = 0, positionMs = 0): void => {
    if (release.restricted) return this.withheld(release, index);
    if (tracksPending(release)) return this.playFromShelf(release, index, positionMs);
    // A long album of the visitor's: with the tracks read for it since it came, and those still to read are read first.
    const known = withLater(release);
    if (laterToRead(known)) return this.playFromShelf(known, index, positionMs);
    this.playRead(known, index, positionMs);
  };

  /** `play`, for a release with all the tracks it is to have. */
  private playRead(release: Release, index: number, positionMs: number): void {
    const track = release.tracks[index];
    if (!track) return;
    if (!track.playable) {
      // Not this one: the first after it that plays, and with none the sheet says so.
      const next = release.tracks.findIndex((t, i) => i > index && t.playable);
      return next < 0 ? this.withheld(release, index) : this.playRead(release, next, 0);
    }
    const id = engineOf(track.uri);
    // Not logged in: nothing is queued, and the sheet says what to do.
    if (id === "spotify" && !this.connected) return this.unsigned(shownOf(release, index));
    this.claim(id);
    const { first, queued } = this.sequence.play(release, index);
    if (id === "spotify") for (const slot of [first, ...queued]) this.know(uriOf(slot), slot);
    this.start(first, positionMs);
  }

  /** Whose tracks the order holds (the two engines' can't follow one another); null when it holds nothing. */
  private holds(): EngineId | null {
    const held = this.sequence.current ?? this.sequence.queue[0];
    return held ? engineOf(uriOf(held)) : null;
  }

  /** The order is this engine's from here on: what was on, or queued, for the other can't follow it, and is dropped. */
  private claim(id: EngineId) {
    const held = this.holds();
    if (held && held !== id) this.sequence.reset();
    if (id === "demo") this.forgetRemote();
    else this.takeUp();
  }

  /**
   * Spotify plays what wasn't asked for here, and something now is: shuffle and repeat were Spotify's own meanwhile,
   * and are taken up as the controls showed them.
   */
  private takeUp() {
    if (this.state.engine !== "spotify" || this.state.asked || !this.said) return;
    const { shuffle, repeat } = this.modes();
    if (shuffle !== this.sequence.shuffle) this.sequence.setShuffle(shuffle);
    if (repeat !== this.sequence.repeat) this.sequence.setRepeat(repeat);
  }

  /** A Spotify track was asked for with nobody logged in: what was playing stops, and the sheet says what to do. */
  private unsigned(shown: ReturnType<typeof shownOf>) {
    this.stay();
    this.active?.stop();
    this.active = null;
    this.sequence.reset();
    this.clock = { positionMs: 0, at: 0, playing: false };
    this.set({ ...shown, asked: true });
    this.set({ ...this.order(null), ...this.here(), status: "paused", engine: null, sheet: true, error: { code: "SIGNED_OUT", message: "Log in with Spotify to listen to this here." } });
  }

  /** Plays one track, by itself: what comes after it is the queue's to say. */
  private start({ release, index }: Step, positionMs: number) {
    const track = release.tracks[index];
    if (!track) return;
    this.stay();
    const id = engineOf(track.uri);
    // Signed in, a visitor expects Spotify: the first demo record they play says what plays it instead (the
    // demo is on show where their library has nothing of that kind).
    if (id === "demo" && this.connected && !this.toldDemo) {
      this.toldDemo = true;
      this.say("A demo record, so a synthesiser plays it. What you save in Spotify plays here through Spotify.", true);
    }
    if (id === "spotify") {
      // The track asked for is not the queue's first coming on in its turn, and Spotify's list will be another;
      // whatever was being passed over, or doubted of that list, is forgotten.
      this.takeUp();
      this.askedUri = track.uri;
      this.askedUntil = performance.now() + ASKED_WAIT_MS;
      this.playedUri = track.uri;
      this.listed = null;
      this.behind = 0;
      this.doubted = false;
      // The sound, where it has gone for a moment (`hush`), stays gone until the track comes on (`arrive`): what is
      // on meanwhile may be the very track that is passed over.
      this.passing = null;
      this.halted = null;
      this.unhand();
    }
    const engine = this.engine(id);
    engine.unlock();
    if (this.active && this.active !== engine) this.active.stop();
    this.active = engine;
    // The synthesiser plays here, whatever device Spotify's player was followed to, and as loud as the page was set.
    if (id === "demo") this.set(this.here());
    // A device that is followed keeps the volume it has: the page's own is for what plays here.
    if (!this.state.device) engine.setVolume(this.state.muted ? 0 : this.state.volume);
    const run = ++this.run;
    this.clock = { positionMs, at: performance.now(), playing: false };
    // That it was asked for here is told first: what is to come is reckoned from that. A track of Spotify's own
    // choosing, started again, is still shown as Spotify's player named it.
    this.set({ ...shownOf(release, index), elsewhere: release === this.foreign, asked: true });
    this.set({ ...this.order(id), status: "loading", engine: id, error: null });
    engine.play({ release, index, positionMs }).then(
      () => {
        // What was taken out of the queue after Spotify had it: whether it still has it is read back.
        if (id === "spotify" && run === this.run && this.withdrawn.length) this.readQueue(true);
      },
      (e: unknown) => {
        if (run !== this.run) return;
        if (id === "spotify") this.askedUri = null;
        this.fail(e);
      },
    );
  }

  /** What Spotify has said it won't play is not asked of it: what was playing stops, and the sheet says why. */
  private withheld(release: Release, index: number) {
    this.stay();
    this.active?.stop();
    this.active = null;
    this.sequence.reset();
    this.clock = { positionMs: 0, at: 0, playing: false };
    this.set({ ...shownOf(release, index), asked: true });
    this.set({
      ...this.order(null),
      ...this.here(),
      status: "paused",
      engine: null,
      sheet: true,
      error: { code: "UNAVAILABLE", message: `${availability(release.restricted ?? "market")}.` },
    });
  }

  /** No other device is followed (any more): what plays, plays here, as loud as the page itself was set. */
  private here(): Pick<PlayerState, "device" | "canVolume" | "volume" | "muted"> {
    const own = this.own ?? { volume: this.state.volume, muted: this.state.muted };
    this.own = null;
    return { device: null, canVolume: true, ...own };
  }

  /**
   * An album as the shelf lists it comes without its tracks, and a long one of the visitor's with its first fifty
   * (lib/api/albumTracks.ts): they are read first, then it plays. What was playing stops at once, and the engine is
   * unlocked now, while this is still the tap that asked. `queued`: it was a press to queue, with nothing on, that
   * asked (for all of it, or for one of its tracks): read, it starts the queue (`begin`).
   */
  private playFromShelf(release: Release, index: number, positionMs: number, queued?: { index?: number }) {
    const id = engineOf(release.uri);
    // The track, where it is there already.
    const shown = release.tracks[index]
      ? shownOf(release, index)
      : {
          release,
          index,
          title: release.title,
          artists: artistNames(release.artists),
          cover: release.cover,
          durationMs: 0,
          elsewhere: false,
          item: "track" as const,
          leaving: null,
        };
    this.asking = queued ?? null;
    if (id === "spotify" && !this.connected) return this.unsigned(shown);
    this.stay();
    const active = this.active;
    const following = id === "spotify" && active?.id === "spotify" && this.state.device !== null;
    // A device that is followed, and that this is to play on too, is only paused: stopped, it would be followed no longer.
    if (active && following) active.pause().catch((e: unknown) => console.warn("[player] the device that is followed could not be paused:", e instanceof Error ? e.message : e));
    else active?.stop();
    this.active = null;
    this.clock = { positionMs: 0, at: 0, playing: false };
    if (!following) this.set(this.here());
    this.engine(id).unlock();
    const run = ++this.run;
    this.set({ ...shown, asked: true, status: "loading", engine: id, error: null });
    const reading: Promise<Release> = tracksPending(release)
      ? fetchAlbum(release.id).then((album) => {
          if (!album?.tracks.length) throw new Error(`the shelf has no tracks for the album ${release.id}`);
          return { ...release, tracks: album.tracks };
        })
      : // Never fails: a page that can't be read leaves the album with the tracks there are.
        readWhole(release);
    reading
      .then((read) => {
        if (run !== this.run) return;
        // Nothing is on (the engine was let go above): the press starts the queue with it.
        if (queued) this.enqueue(read, { ...queued, whole: true });
        else {
          // A place kept from another day may be past the tracks the album comes with: then from its start.
          const kept = index < read.tracks.length;
          this.playRead(read, kept ? index : 0, kept ? positionMs : 0);
        }
        this.readShort(read);
      })
      .catch((e: unknown) => {
        if (run === this.run) this.fail(e);
      });
  }

  /** A long album played or queued with only some of its tracks: the others could not be read (lib/api/albumTracks.ts). */
  private readShort(album: Release) {
    if (laterOf(album).failed) this.say(`Only ${album.tracks.length} of the album's ${album.trackCount} tracks could be read just now.`, true);
  }

  /** Plays, or pauses, what is loaded. */
  toggle = () => {
    const { status, release, index } = this.state;
    if (!release) return;
    if (!this.active) {
      // Its tracks are still being read (`playFromShelf`): nothing is asked of a player yet, and nothing will be.
      if (status === "loading") {
        this.run += 1;
        return this.set({ status: "paused" });
      }
      return this.restart(release, index, this.position());
    }
    this.active.unlock();
    if (this.pausing === this.run) {
      const told = this.pauseTries > 0;
      this.letPauseGo();
      // Played again before the track paused on its way had come on: it is on its way still. Told already to pause,
      // its player may have: it is told to go on.
      if (!told) return this.set({ status: "loading" });
    } else if (this.active.id === "spotify" && !this.state.device && (status === "playing" || status === "loading")) {
      this.pausing = this.run;
      this.clock = { ...this.clock, positionMs: this.position(), playing: false };
      this.set({ status: "paused" });
      // On its way, its player is told once the track has come on (`onState`).
      if (status === "playing") this.tellPause(this.run);
      return;
    }
    if (status === "playing" || status === "loading") {
      this.active.pause().catch((e: unknown) => this.refused(e));
      return;
    }
    // Over, by the page's own doing (`halt`): Spotify's player is at another track by now. This one starts again.
    if (this.halted) return this.restart(release, index, this.position());
    if (this.active.id === "spotify") return this.resumeSpotify(release, index);
    this.active.resume().catch((e: unknown) => this.refused(e));
  };

  /**
   * What is loaded starts again, from a place in it: the queue is still what follows it. Where it never came to
   * play (its tracks could not be read, nobody was logged in, it is not to be played), the press that asked for it
   * is made again.
   */
  private restart(release: Release, index: number, positionMs: number) {
    if (tracksPending(release)) return this.asking ? this.enqueue(release, this.asking) : this.play(release, index, positionMs);
    if (!this.active || release.restricted || !release.tracks[index]?.playable) return this.play(release, index, positionMs);
    this.start({ release, index }, positionMs);
  }

  /**
   * Spotify's player may have let go of what it played (after a while unused, or once playing has moved to another
   * device): with nothing there to resume, the track starts again from where it was.
   */
  private resumeSpotify(release: Release, index: number) {
    const spotify = this.engine("spotify");
    const run = this.run;
    const at = this.position();
    spotify
      .holds()
      .then(async (held) => {
        if (run !== this.run) return;
        if (held) await spotify.resume();
        else this.restart(release, index, at);
      })
      .catch((e: unknown) => this.refused(e));
  }

  seek = (positionMs: number) => {
    // Where Spotify won't move about in what is on (an advertisement), nothing is asked of it.
    if (!this.active || !this.state.release || !this.state.canSeek) return;
    const to = Math.max(0, Math.min(this.state.durationMs || positionMs, positionMs));
    this.clock = { ...this.clock, positionMs: to, at: performance.now() };
    // Over, by the page's own doing (`halt`): Spotify's player is at another track, which is left where it is. Play
    // starts this one from the place chosen.
    if (this.halted) return;
    this.active.seek(to).catch((e: unknown) => this.refused(e));
  };

  /** On to the queue's first. */
  next = () => {
    if (!this.state.release || !this.active) return;
    if (this.active.id === "spotify") {
      this.active.unlock();
      this.backAt = 0;
      if (this.ahead()) return this.skip();
    }
    // Asked for outright: Spotify has nothing of the queue yet.
    const step = this.sequence.advance();
    if (step) this.start(step, 0);
  };

  /**
   * Whether Spotify has something to go on to by itself: the queue's first, handed to it; a track queued in another
   * of the visitor's apps; picks of its own, with the queue over; or the rest of what it plays that wasn't asked for
   * here.
   */
  private ahead(): boolean {
    if (!this.state.asked || this.handed || this.handing || this.state.queue.some((t) => t.elsewhere)) return true;
    return !this.sequence.queue.length && this.state.picks && goesOn.get();
  }

  /**
   * On to what Spotify has next: to the queue's first, once it has that (it is handed over now, if it wasn't yet);
   * and silently, where what it has next was taken out of the queue.
   */
  private skip() {
    const spotify = this.engine("spotify");
    if (!this.handed) this.handOn();
    const handing = this.handing ? Promise.race([this.handing, sleep(HANDING_WAIT_MS)]) : Promise.resolve();
    handing
      .then(() => {
        const coming = this.said?.next[0]?.uri;
        if (coming && this.withdrawn.includes(coming)) this.hush();
        return spotify.next();
      })
      .catch((e: unknown) => this.refused(e));
  }

  /**
   * Back to the start of the track, or, within its first moments, to what was on before it (the track that is on
   * then follows it again, at the queue's head). With nothing before it, it is to the start as well.
   */
  previous = () => {
    if (!this.state.release) return;
    if (!this.active || this.position() > RESTART_AFTER_MS) return this.seek(0);
    if (this.active.id === "spotify" && !this.state.asked) {
      // What wasn't asked for here is Spotify's to go back in.
      if (this.said?.refuses.includes("back")) return this.seek(0);
      this.active.unlock();
      this.backAt = performance.now();
      this.engine("spotify")
        .previous()
        .catch((e: unknown) => this.refused(e));
      return;
    }
    // From a track that isn't one of the queue's (queued in another of the visitor's apps), back is to the last that was.
    const step = this.state.elsewhere ? this.sequence.current : this.sequence.back();
    if (step) this.start(step, 0);
    else this.seek(0);
  };

  /**
   * Takes the disc out: the music stops, what was queued is dropped, and the player is put away. That is seen to
   * happen (components/three/DeckScene.ts): the sheet, if it is open, stays for as long as the disc takes to
   * leave, and the plate of what was playing for as long as the player takes to go. With less motion both go at once.
   */
  stop = () => {
    if (!this.state.release) return;
    this.saveResume();
    this.run++;
    this.active?.stop();
    this.active = null;
    this.sequence.reset();
    this.forgetRemote();
    this.clock = { positionMs: 0, at: 0, playing: false };
    this.logged = null;
    if (this.saver !== null) window.clearInterval(this.saver);
    this.saver = null;
    this.stay();
    const { shuffle, repeat, goOn, sheet, title, artists, cover, notice, devices } = this.state;
    const seen = !reducedMotion();
    this.set({ ...INITIAL, ...this.here(), shuffle, repeat, goOn, notice, devices, sheet: seen && sheet, leaving: seen ? { title, artists, cover } : null });
    if (!seen) return;
    this.leaveTimers = [
      window.setTimeout(() => this.set({ sheet: false, error: null }), MOTION.deck.eject * 1000),
      window.setTimeout(() => this.set({ leaving: null }), MOTION.deck.away * 1000),
    ];
  };

  /** Nothing is being put away any more: something is in again, or about to be. */
  private stay() {
    for (const timer of this.leaveTimers) window.clearTimeout(timer);
    this.leaveTimers = [];
  }

  /* ------------------------------------------------------------------ the order of play */

  /** The order as the sheet shows it: the queue kept here and, of Spotify, what its own queue and its player add to that. */
  private order(
    id: EngineId | null,
  ): Pick<PlayerState, "shuffle" | "repeat" | "queue" | "upNext" | "picks" | "goOn" | "canNext" | "canBack" | "canSeek" | "canShuffle" | "canRepeat"> {
    const goOn = goesOn.get();
    const { sequence } = this;
    if (id === "spotify") {
      const { queue, rest, picks } = this.spotifyOrder();
      const asked = this.state.asked;
      // Shuffle and repeat are kept here for what was asked for here; of anything else they are Spotify's own.
      const modes = asked ? { shuffle: sequence.shuffle, repeat: sequence.repeat } : this.modes();
      // Going on to the queue's first is done here, by asking for that track: whether Spotify's player says it would
      // go on by itself is nothing to that (playing the one track it was asked for, it may say that it has nowhere
      // to go). The queue over, "next" has only Spotify's own picks to go to, where those are to be played; and of
      // what wasn't asked for here, going on is Spotify's alone to do.
      const willGo = this.said?.canNext ?? true;
      const canNext = asked ? queue.length > 0 || (picks && goOn && willGo) : willGo;
      return { ...modes, queue, upNext: rest, picks, goOn, canNext, ...this.allowed() };
    }
    return {
      shuffle: sequence.shuffle,
      repeat: sequence.repeat,
      queue: listOf(sequence.queue),
      upNext: [],
      picks: false,
      goOn,
      canNext: id === "demo" && sequence.queue.length > 0,
      ...ALLOWED,
    };
  }

  /**
   * Whether the music is to stop when the queue is over: what plays was asked for here, and the visitor has said that
   * Spotify's own picks are not to be played after it.
   */
  private ends(): boolean {
    return this.state.asked && !goesOn.get();
  }

  /**
   * The track that is on is the last: what plays was asked for here, and nothing is queued, here or (as far as
   * Spotify's list has shown) in another of the visitor's apps.
   */
  private last(): boolean {
    return this.state.asked && !this.handed && !this.handing && !this.sequence.queue.length && !this.state.queue.length;
  }

  /**
   * Whether a track that Spotify goes on to by itself after the last is to be stopped (`halt`): a pick of its own,
   * where the visitor has said that those are not to be played; and, whatever was said, the track it was last asked
   * for coming round again, as it does where one of the visitor's apps has set Spotify to repeat (all it knows of
   * what plays is that one track).
   */
  private unwanted(uri: string): boolean {
    return this.last() && (!goesOn.get() || this.again(uri));
  }

  /** The track Spotify was last asked for, come round by itself: not a copy of it queued in another of the visitor's apps. */
  private again(uri: string): boolean {
    return uri === this.playedUri && !this.state.queue.some((t) => t.elsewhere && t.uri === uri);
  }

  /** Whether Spotify's player last said it won't do this just now. */
  private refuses(what: Refusal): boolean {
    return this.said?.refuses.includes(what) === true;
  }

  /** What can be done just now, as the controls show it: all but what Spotify says it won't do, where it is Spotify's to do. */
  private allowed(): typeof ALLOWED {
    const own = this.state.asked;
    return {
      // Back is to the start of the track where it isn't to the one before: only where neither can be done is it not
      // offered. For what was asked for here, going back to what was on before is done here.
      canBack: own ? !this.refuses("seek") || this.sequence.canBack : !(this.refuses("back") && this.refuses("seek")),
      canSeek: !this.refuses("seek"),
      // The queue is shuffled here, and everything brought round again here: neither is Spotify's to refuse.
      canShuffle: own || !this.refuses("shuffle"),
      canRepeat: own || !(this.refuses("repeat-all") && this.refuses("repeat-one")),
    };
  }

  /**
   * Spotify's own shuffle and repeat, for what it plays that wasn't asked for here: what was just asked of it, until
   * its player has caught up, else what that last said.
   */
  private modes(): { shuffle: boolean; repeat: RepeatMode } {
    const held = this.hold && performance.now() < this.hold.until ? this.hold : null;
    return { shuffle: held?.shuffle ?? this.said?.shuffle ?? this.state.shuffle, repeat: held?.repeat ?? this.said?.repeat ?? this.state.repeat };
  }

  /**
   * What is to come on Spotify, as the sheet lists it. What was asked for here is the queue kept here; ahead of it
   * stands whatever Spotify's own queue holds that wasn't put there from here (queued in another of the visitor's
   * apps), as Spotify plays it, less what was taken out. Spotify's list (read, or the couple its player names) is
   * its queue and then more of the track it was last asked for, with which it fills the list out; anything else
   * after that is picks of its own (its autoplay), which are said to come (`picks`), not listed as if they were
   * queued. Where Spotify plays what wasn't asked for here, the rest is its own list, as it gives it.
   */
  private spotifyOrder(): { queue: UpNext[]; rest: UpNext[]; picks: boolean } {
    const asked = this.state.asked;
    const handedUri = this.handed ? uriOf(this.handed) : null;
    const ours = handedUri ? [handedUri, ...this.withdrawn] : this.withdrawn;
    const split = asked ? this.heldBySpotify().split : (splitListed(this.listedBySpotify().list, ours, null) ?? { queued: [], rest: [] });
    const queue: UpNext[] = [];
    let placed = false;
    for (const t of withoutEach(split.queued, this.withdrawn)) {
      const mine = this.handed && !placed && t.uri === handedUri ? listedOf(this.handed) : null;
      if (mine) placed = true;
      queue.push(mine ?? { ...t, key: `e:${t.key}`, elsewhere: true });
    }
    for (const slot of this.sequence.queue) {
      const mine = slot === this.handed && placed ? null : listedOf(slot);
      if (mine) queue.push(mine);
    }
    if (!asked) return { queue, rest: split.rest, picks: false };
    // With everything set to repeat the queue never runs out, and Spotify's picks never come.
    return { queue, rest: [], picks: split.rest.length > 0 && this.sequence.repeat !== "all" };
  }

  /**
   * What Spotify's own queue holds and what it lists after it, where what plays was asked for here; and whether its
   * list was found behind its player (`behind`), which a later read may mend. Where it plays here, its player names
   * what stands first in its queue, and that is of this moment: its list, seconds behind, is believed only where it
   * begins the same. Where another device is followed there is only the list, which may still hold, at its head, the
   * track that has since come on.
   */
  private heldBySpotify(): { split: SplitList; behind: boolean } {
    const filler = this.playedUri;
    const next = this.said?.next ?? [];
    const end = next.findIndex((t) => t.uri === filler);
    const named = { queued: end < 0 ? next : next.slice(0, end), rest: [] };
    if (!this.listed || filler === null) return { split: named, behind: false };
    const listed = splitListed(this.listed, [], filler);
    if (!listed) return { split: named, behind: true };
    if (this.state.device) {
      const [head, ...others] = listed.queued;
      const stale = head !== undefined && head.uri === this.lastUri && !(this.handed && uriOf(this.handed) === head.uri);
      return { split: stale ? { queued: others, rest: listed.rest } : listed, behind: stale };
    }
    const first = named.queued[0];
    if ((listed.queued[0]?.uri ?? null) === (first?.uri ?? null)) return { split: listed, behind: false };
    // What its player names first stands, in its list, after the track that list is filled out with: a pick of its
    // own, to come when the queue is over, and nothing that was queued.
    if (first && !listed.queued.length && listed.rest.some((t) => t.uri === first.uri)) return { split: listed, behind: false };
    return { split: named, behind: true };
  }

  /**
   * Spotify's own list of what comes next, where it plays what wasn't asked for here; and whether that list was found
   * behind its player (`behind`). Where it plays here, its player names what comes next at once: a list that begins
   * otherwise is of another moment (of what played before another of the visitor's apps took over, as likely as
   * not), and the couple of tracks its player names are shown until a later read begins the same.
   */
  private listedBySpotify(): { list: readonly UpNext[]; behind: boolean } {
    const next = this.said?.next ?? [];
    if (!this.listed) return { list: next, behind: false };
    const behind = next.length > 0 && this.listed[0]?.uri !== next[0].uri;
    return { list: behind ? next : this.listed, behind };
  }

  /**
   * Spotify's player is forgotten: another engine has taken over, or the player was put away. What it was handed is
   * passed over, should it come on later.
   */
  private forgetRemote() {
    window.clearTimeout(this.queueTimer);
    window.clearTimeout(this.hushAhead);
    window.clearTimeout(this.lookAhead);
    window.clearTimeout(this.handTimer);
    this.unhush();
    this.said = null;
    this.hold = null;
    this.listed = null;
    this.behind = 0;
    this.checkOwed = false;
    this.doubted = false;
    this.lastUri = null;
    this.lastPlay = null;
    this.wasEnding = false;
    this.askedUri = null;
    this.playedUri = null;
    this.handFailed = null;
    this.foreign = null;
    this.passing = null;
    this.halted = null;
    if (this.handed) this.withdraw(uriOf(this.handed));
    this.handed = null;
    this.queueEpoch++;
    // A device its player was followed to is paused, and followed no longer.
    this.engines.spotify?.unfollow();
  }

  /** A track in Spotify's queue that is not wanted there: it is passed over when it comes on. */
  private withdraw(uri: string) {
    this.withdrawn.push(uri);
    this.withdrawnAt = performance.now();
  }

  /**
   * What Spotify was handed is the queue's first no longer (another was put ahead of it, it was taken out, or it was
   * asked for outright): it is passed over when it comes on, and handed again in its turn.
   */
  private unhand() {
    if (!this.handed || this.handed === this.sequence.queue[0]) return;
    this.withdraw(uriOf(this.handed));
    this.handed = null;
  }

  /** The queue has changed: what Spotify was handed may be its first no longer, and the new first's time may have come. */
  private requeued() {
    const id = this.state.engine;
    if (id === "spotify") {
      this.unhand();
      this.handSoon();
    }
    this.set(this.order(id));
  }

  toggleShuffle = () => {
    if (!this.state.canShuffle) return;
    const on = !this.state.shuffle;
    if (this.state.engine !== "spotify") {
      this.sequence.setShuffle(on);
      return this.set(this.order(this.state.engine));
    }
    const spotify = this.engine("spotify");
    this.hold = { ...this.hold, shuffle: on, until: performance.now() + HOLD_MS };
    if (this.state.asked) {
      // What was asked for here is put in order here. Spotify is told as well, so that the visitor's other apps
      // show it: whether it took that in changes nothing here.
      this.mix(on);
      this.set(this.order("spotify"));
      spotify.setShuffle(on).catch((e: unknown) => console.warn("[player] Spotify could not be told how the queue is shuffled:", e instanceof Error ? e.message : e));
      return;
    }
    // What it plays that wasn't asked for here is Spotify's own to shuffle.
    this.listed = null;
    this.set(this.order("spotify"));
    spotify
      .setShuffle(on)
      .then(() => this.readQueue())
      .catch((e: unknown) => {
        this.hold = null;
        this.set(this.order("spotify"));
        this.regret(e);
      });
  };

  /** The queue's albums shuffled, or put back in their order: all but the queue's first, where Spotify has that already. */
  private mix(on: boolean) {
    this.sequence.setShuffle(on, this.handed || this.handing ? 1 : 0);
  }

  /**
   * Nothing repeats, then everything, then the track that is on. Everything is brought round again here
   * (./sequence.ts); one track of Spotify's is Spotify's to repeat, and where it says it won't just now, that is
   * passed by. Of what Spotify plays that wasn't asked for here, all of it is Spotify's own to repeat.
   */
  cycleRepeat = () => {
    const spotify = this.state.engine === "spotify";
    const own = !spotify || this.state.asked;
    const offered = (mode: RepeatMode) => mode === "off" || !spotify || (own && mode === "all") || !this.refuses(mode === "all" ? "repeat-all" : "repeat-one");
    const after: Record<RepeatMode, RepeatMode[]> = { off: ["all", "one"], all: ["one", "off"], one: ["off"] };
    const repeat = after[this.state.repeat].find(offered);
    if (!repeat) return;
    if (!own) {
      this.hold = { ...this.hold, repeat, until: performance.now() + HOLD_MS };
      this.set(this.order("spotify"));
      this.engine("spotify")
        .setRepeat(repeat)
        .catch((e: unknown) => {
          this.hold = null;
          this.set(this.order("spotify"));
          this.regret(e);
        });
      return;
    }
    const was = this.sequence.repeat;
    this.sequence.setRepeat(repeat);
    if (!spotify) return this.set(this.order(this.state.engine));
    this.requeued();
    // Spotify is told what is its own to do: to repeat this one track, or nothing.
    const its: RepeatMode = repeat === "one" ? "one" : "off";
    if ((this.said?.repeat ?? "off") === its) return;
    this.hold = { ...this.hold, repeat, until: performance.now() + HOLD_MS };
    this.engine("spotify")
      .setRepeat(its)
      .catch((e: unknown) => {
        this.hold = null;
        this.sequence.setRepeat(was);
        this.requeued();
        this.regret(e);
      });
  };

  /**
   * For what was asked for here, shuffle and repeat are kept here, and Spotify is told of them. They are the
   * account's all the same: what its player says of them when it first speaks is taken up, and so is a change made
   * in another of the visitor's apps. Of repeat it knows two things that mean something here: one track (which it
   * repeats itself), and nothing. "Everything", set in another app, is taken up as everything here; set here,
   * Spotify is left at nothing, since all it could repeat is the one track it was last asked for.
   */
  private adopt(order: EngineOrder, before: EngineOrder | null) {
    const held = this.hold && performance.now() < this.hold.until ? this.hold : null;
    const { sequence } = this;
    let changed = false;
    if (held?.shuffle === undefined && order.shuffle !== sequence.shuffle && order.shuffle !== before?.shuffle) {
      this.mix(order.shuffle);
      changed = true;
    }
    if (held?.repeat === undefined && order.repeat !== before?.repeat) {
      // Spotify at nothing: one track repeats no longer; nor does everything, if it was Spotify that had it so.
      const repeat = order.repeat !== "off" ? order.repeat : sequence.repeat === "one" || before?.repeat === "all" ? "off" : sequence.repeat;
      if (repeat !== sequence.repeat) {
        sequence.setRepeat(repeat);
        changed = true;
      }
    }
    if (changed) this.unhand();
  }

  /**
   * Queues a release (all of its tracks that play), or one of its tracks (`index`): at the end of the queue, or
   * (`next`) before the rest of it, to play as soon as the track that is on is over. With nothing on, the queue is
   * started with them (`begin`): the first comes on, and the others are queued behind it.
   */
  enqueue = (release: Release, { index, next = false, whole = false }: { index?: number; next?: boolean; whole?: boolean } = {}): void => {
    if (release.restricted) return this.say(`${availability(release.restricted)}.`);
    // Something is on: loaded, and an engine holding it.
    const active = this.state.release ? this.active : null;
    if (tracksPending(release)) {
      // An album as the shelf lists it: its tracks are read first. With nothing on, it is shown meanwhile as what
      // is about to play; put away meanwhile, the player stays put away.
      if (!active) return this.playFromShelf(release, index ?? 0, 0, { index });
      fetchAlbum(release.id)
        .then((album) => {
          if (!album?.tracks.length) throw new Error(`the shelf has no tracks for the album ${release.id}`);
          if (this.state.release) this.enqueue({ ...release, tracks: album.tracks }, { index, next });
        })
        .catch((e: unknown) => this.regret(e));
      return;
    }
    if (index === undefined && !whole) {
      // All of a long album of the visitor's: with the tracks read for it since it came, and those still to read
      // are read first (`whole`: they have been). With nothing on, it is shown meanwhile, as above.
      const known = withLater(release);
      if (!laterToRead(known)) return this.enqueue(known, { next, whole: true });
      if (!active) return this.playFromShelf(known, 0, 0, { index });
      readWhole(known)
        .then((read) => {
          if (!this.state.release) return;
          this.enqueue(read, { next, whole: true });
          this.readShort(read);
        })
        .catch((e: unknown) => this.regret(e));
      return;
    }
    const indices = (index === undefined ? release.tracks.map((_, i) => i) : [index]).filter((i) => release.tracks[i]?.playable);
    if (!indices.length) return this.say("Nothing here can be played.");
    if (!active) return this.begin(release, indices);
    const id = engineOf(release.tracks[indices[0]].uri);
    // The two players can't follow one another.
    if (id !== active.id) return this.say(id === "demo" ? "The demo shelf can't join Spotify's queue." : "Spotify's tracks can't join the demo shelf's queue.");

    const first = !this.handed && !this.handing && !this.sequence.queue.length;
    const slots = this.sequence.add(release, indices, next);
    if (id === "demo") {
      this.set(this.order("demo"));
      this.say(added(slots.length, next));
      return;
    }
    for (const slot of slots) this.know(uriOf(slot), slot);
    // To play next: what Spotify has now comes after these. It is passed over when it comes on, and handed again in its turn.
    this.unhand();
    this.set(this.order("spotify"));
    // Into an empty queue, where Spotify is to have the first at once: its answer is waited for, and a refusal takes
    // back what this press queued and says why.
    const wait = this.untilHand();
    if (first && wait !== null && wait <= 0 && !this.held()) return this.handOn({ group: slots[0].group, count: slots.length, next });
    this.say(added(slots.length, next));
    this.handSoon();
  };

  /**
   * Starts the queue from nothing: with nothing on, the press's first track comes on, and its others are queued
   * behind it, ahead of whatever was still queued.
   */
  private begin(release: Release, indices: readonly number[]) {
    const id = engineOf(release.tracks[indices[0]].uri);
    // Not logged in: the sheet says so, as it does for a press of play.
    if (id === "spotify" && !this.connected) return this.play(release, indices[0]);
    this.claim(id);
    const made = this.sequence.begin(release, indices);
    if (!made) return;
    if (id === "spotify") for (const slot of [made.first, ...made.queued]) this.know(uriOf(slot), slot);
    // Said first: a word that the playing itself has for the visitor (the demo shelf's) stands over this one.
    if (indices.length > 1) this.say(begun(indices.length));
    this.start(made.first, 0);
  }

  /**
   * Whether, the queue over, Spotify's own picks are played, or the music stops there. The visitor's to say, and kept
   * in this browser.
   */
  setGoOn = (on: boolean) => {
    goesOn.set(on);
    this.set(this.order(this.state.engine));
  };

  /**
   * How long until Spotify is to be handed the queue's first: a little before the track that is on ends, so that
   * whatever is changed in the queue until then costs nothing. Nothing, for what was begun in another of the
   * visitor's apps, which goes on by itself; and for a device that is followed while the page isn't seen: a browser
   * holds back the timers of a page that is neither seen nor heard, and the track's end could be missed (`onSeen`).
   * Null while nothing plays: the player's next word says when. And while the track that is on is set to repeat: it
   * has no end to hand anything over before.
   */
  private untilHand(): number | null {
    if (this.state.asked && this.sequence.repeat === "one") return null;
    if (!this.state.asked || (this.state.device && document.hidden)) return 0;
    if (!this.clock.playing || !this.state.durationMs) return null;
    return this.state.durationMs - this.position() - HAND_AHEAD_MS;
  }

  /**
   * Whether handing over is to wait: Spotify's queue still holds what was taken out of this one, which comes on
   * first, and is passed over by asking for the queue's first outright (`passOver`). Handed over meanwhile, that
   * would be in Spotify's queue as well, and come on a second time.
   */
  private held(): boolean {
    return this.state.asked && this.withdrawn.length > 0;
  }

  /** The page is seen no more: a device that is followed is handed the queue's first now, not by a timer (`untilHand`). */
  private onSeen = () => {
    if (document.hidden && this.state.device) this.handSoon();
  };

  /** Hands Spotify the queue's first when its time has come (`untilHand`). */
  private handSoon() {
    window.clearTimeout(this.handTimer);
    const head = this.sequence.queue[0];
    if (this.state.engine !== "spotify" || this.handed || this.handing || !head || this.held()) return;
    // What Spotify would not take a moment ago is not offered again yet: it is, once that moment is over.
    const refused = this.handFailed?.slot === head ? this.handFailed.until - performance.now() : 0;
    if (refused > 0) {
      this.handTimer = window.setTimeout(() => this.handSoon(), refused);
      return;
    }
    const wait = this.untilHand();
    if (wait === null) return;
    if (wait <= 0) return this.handOn();
    this.handTimer = window.setTimeout(() => this.handOn(), wait);
  }

  /**
   * Hands Spotify the queue's first, if it has none of the queue: when that comes on, it leaves the queue (`arrive`).
   * `press`: what the visitor's press queued, which a refusal takes back, saying why; handed over, the press is answered.
   */
  private handOn(press?: { group: string; count: number; next: boolean }) {
    window.clearTimeout(this.handTimer);
    if (this.state.engine !== "spotify" || this.handed || this.handing || this.held()) return;
    const head = this.sequence.queue[0];
    const uri = head ? uriOf(head) : "";
    if (!head || !uri) return;
    const epoch = this.queueEpoch;
    this.handingSlot = head;
    this.handing = this.engine("spotify")
      .enqueue([uri])
      .then(
        () => {
          // It came on while this was on its way back: Spotify had it, and has played it.
          if (this.cameEarly === head) return;
          // Dropped, taken out, or put behind what was queued to play next meanwhile: Spotify has it all the same, so
          // it is passed over when it comes on (and, still queued, handed again in its turn).
          if (epoch !== this.queueEpoch || this.sequence.queue[0] !== head) return this.withdraw(uri);
          this.handed = head;
          if (press) this.say(added(press.count, press.next));
        },
        (e: unknown) => {
          if (press && epoch === this.queueEpoch) {
            this.sequence.remove(press.group);
            this.regret(e);
            return;
          }
          // Offered again in a while; should the track that is on end first, Spotify stops, and the queue's first is
          // asked for outright (`onEnded`).
          console.error("[player] the queue's next track could not be handed to Spotify:", e instanceof Error ? e.message : e);
          this.handFailed = { slot: head, until: performance.now() + HAND_AGAIN_MS };
        },
      )
      .finally(() => {
        this.handing = null;
        this.handingSlot = null;
        this.cameEarly = null;
        if (this.state.engine !== "spotify") return;
        this.set(this.order("spotify"));
        this.readQueue();
        // The first changed meanwhile, and the new one's time may have come; or Spotify would not take this one, and
        // it is offered again in a while.
        if (!this.handed) this.handSoon();
      });
  }

  private know(uri: string, step: Step) {
    this.known.delete(uri);
    this.known.set(uri, step);
    // The oldest go first.
    for (const old of this.known.keys()) {
      if (this.known.size <= KNOWN_AT_MOST) break;
      this.known.delete(old);
    }
  }

  /** Takes a track out of the queue, or all of what one press queued (an album: `key` is then the press's). */
  removeQueued = (key: string) => {
    // Queued in Spotify but not from here (in another of the visitor's apps): passed over when it comes on.
    const theirs = this.state.queue.find((t) => t.key === key && t.elsewhere);
    if (theirs) this.withdraw(theirs.uri);
    else this.sequence.remove(key);
    this.requeued();
  };

  /** Empties the queue. */
  clearQueue = () => {
    for (const t of this.state.queue) if (t.elsewhere) this.withdraw(t.uri);
    this.sequence.clear();
    this.requeued();
  };

  /** A listed track that can't be gone to was pressed: the press is answered with why. */
  explainListed = () => this.say("Spotify plays this in its turn: it can’t be sent straight to a track in its queue.");

  /** Goes straight to a track of the queue: what was queued ahead of it is passed by. */
  playListed = (key: string) => {
    // The first that is listed is where "next" goes: Spotify may have it already.
    if (this.state.queue[0]?.key === key) return this.next();
    const step = this.sequence.take(key);
    if (step) this.start(step, 0);
  };

  /**
   * Reads Spotify's own list of what comes next, once its commands have had time to land (`wait`): while the sheet
   * that shows it is open; or (`check`) whether or not it is, to see what Spotify holds: of what was taken out of
   * the queue after it had it, and of what another of the visitor's apps may have queued.
   */
  private readQueue(check = false, wait = QUEUE_SETTLE_MS) {
    window.clearTimeout(this.queueTimer);
    this.queueTimer = 0;
    this.checkOwed ||= check;
    if (this.state.engine !== "spotify" || (!this.state.sheet && !this.checkOwed)) return;
    this.queueTimer = window.setTimeout(() => {
      this.queueTimer = 0;
      const run = this.run;
      const asked = performance.now();
      this.checkOwed = false;
      this.engine("spotify")
        .queue()
        .then((list) => {
          if (run !== this.run || this.state.engine !== "spotify") return;
          this.listed = list;
          this.reconcile(list, asked);
          this.set(this.order("spotify"));
          // Behind its player: it is read again in a while, a few times at most.
          this.behind = (this.state.asked ? this.heldBySpotify() : this.listedBySpotify()).behind ? this.behind + 1 : 0;
          if (this.behind > 0 && this.behind <= LIST_TRIES && !this.queueTimer) this.readQueue(false, LIST_AGAIN_MS);
        })
        .catch((e: unknown) => console.error("[player] Spotify's queue could not be read:", e instanceof Error ? e.message : e));
    }, wait);
  }

  /**
   * What a read of Spotify's list says of the tracks taken out of the queue after Spotify had them: one that is no
   * longer listed has played, or gone with Spotify's queue, and is no longer to be passed over. Only what Spotify has
   * had time to list counts (its list is seconds behind its player), and two reads in a row must miss it.
   *
   * What Spotify was handed is never handed again on this list's word: until 27 December 2026 it was, and Spotify,
   * whose list was merely behind, then had the track twice and played it twice. Should Spotify really have lost it,
   * it stops at the track's end (or goes back to the track it was last asked for), and the queue's first is asked
   * for outright (`onEnded`, `halt`).
   */
  private reconcile(list: readonly UpNext[], asked: number) {
    const holds = list.map((t) => t.uri);
    // Each of Spotify's copies of a track answers for one of this page's.
    const held = (uri: string) => {
      const at = holds.indexOf(uri);
      if (at >= 0) holds.splice(at, 1);
      return at >= 0;
    };
    if (this.handed) held(uriOf(this.handed));
    const gone = this.withdrawn.filter((uri) => !held(uri));
    if (!gone.length) {
      this.doubted = false;
      return;
    }
    // Too soon to say: it is read again once Spotify's list would show what it was given.
    const wait = this.withdrawnAt + LIST_LAG_MS - asked;
    if (wait > 0) {
      this.doubted = false;
      return this.readQueue(true, wait + QUEUE_SETTLE_MS);
    }
    if (!this.doubted) {
      this.doubted = true;
      return this.readQueue(true);
    }
    this.doubted = false;
    for (const uri of gone) this.withdrawn.splice(this.withdrawn.indexOf(uri), 1);
  }

  /* ------------------------------------------------------------------ sound, the sheet, words to the visitor */

  /** How loud it is: here, or on the device that is followed, where that can be set. */
  setVolume = (volume: number) => {
    if (!this.state.canVolume) return;
    const v = Math.max(0, Math.min(1, volume));
    this.set({ volume: v, muted: v === 0 });
    this.active?.setVolume(v);
  };

  toggleMute = () => {
    if (!this.state.canVolume) return;
    const muted = !this.state.muted;
    this.set({ muted });
    this.active?.setVolume(muted ? 0 : this.state.volume || 0.8);
  };

  openSheet = () => {
    this.set({ sheet: true });
    this.readQueue();
    if (this.state.engine !== "spotify") return;
    // What the sheet shows of Spotify's is asked afresh: where the music can play, and how loud this tab is.
    this.readDevices();
    this.engines.spotify?.sync();
  };
  closeSheet = () => this.set({ sheet: false, error: null });

  /* ------------------------------------------------------------------ the visitor's Spotify devices */

  /** Reads the visitor's Spotify devices that are open just now, for the sheet to offer. */
  readDevices = () => {
    window.clearTimeout(this.devicesTimer);
    if (!this.connected) return;
    const read = ++this.deviceReads;
    this.engine("spotify")
      .devices()
      .then(
        (devices) => {
          if (read === this.deviceReads) this.set({ devices, devicesFailed: false });
        },
        (e: unknown) => {
          if (read !== this.deviceReads) return;
          console.error("[player] the visitor's devices could not be read:", e instanceof Error ? e.message : e);
          this.set({ devicesFailed: true });
        },
      );
  };

  /**
   * Moves what is playing to another of the visitor's Spotify devices, which the page then follows; or, with this
   * tab's own, back here. It goes on there as it was, playing or paused. Call it from a tap.
   */
  playOn = (device: PlayerDevice) => {
    if (this.active?.id !== "spotify" || !this.state.release) return;
    const at = this.state.device;
    if (device.here ? at === null : at?.id === device.id) return;
    const spotify = this.engine("spotify");
    // Back here the sound starts in this tab, which a browser lets happen only from a tap.
    spotify.unlock();
    const playing = this.state.status === "playing" || this.state.status === "loading";
    spotify.transfer(device, playing).then(
      // Where it is now is said by the engine (`onOutput`); the list is read again to show it there.
      () => this.devicesSoon(),
      (e: unknown) => {
        this.regret(e);
        this.readDevices();
      },
    );
  };

  /** The visitor's devices are read again once Spotify has had time to say where the music is. */
  private devicesSoon() {
    window.clearTimeout(this.devicesTimer);
    this.devicesTimer = window.setTimeout(this.readDevices, DEVICES_SETTLE_MS);
  }

  /** A word to the visitor that needs no answer. */
  private say(text: string, long = false) {
    window.clearTimeout(this.noticeTimer);
    this.set({ notice: { id: ++this.serial, text, long } });
    this.noticeTimer = window.setTimeout(() => this.set({ notice: null }), long ? LONG_NOTICE_MS : NOTICE_MS);
  }

  /**
   * Spotify's engine says that nobody is logged in, which it does only once the site has said so (lib/api/browser.ts):
   * what was Spotify's is put away at once, as when the visitor logs out. The page says why (the session has ended).
   */
  private lapsed(error: PlayerError | null): boolean {
    if (error?.code !== "SIGNED_OUT") return false;
    this.setConnected(false);
    return true;
  }

  /** Something asked of the order failed: the music goes on, and a word says so. */
  private regret(e: unknown) {
    if (e instanceof PlayerFailure && this.lapsed(e.error)) return;
    if (!(e instanceof PlayerFailure)) console.error("[player]", e);
    this.say(e instanceof PlayerFailure ? e.error.message : "That couldn't be done. Try again in a moment.");
  }

  private fail(e: unknown) {
    if (e instanceof PlayerFailure && this.lapsed(e.error)) return;
    const error: PlayerError = e instanceof PlayerFailure ? e.error : { code: "FAILED", message: "That couldn't be played. Try again in a moment." };
    if (!(e instanceof PlayerFailure)) console.error("[player]", e);
    this.letPauseGo();
    this.clock = { ...this.clock, positionMs: this.position(), playing: false };
    this.set({ status: this.state.release ? "paused" : "idle", error, sheet: true });
  }

  /**
   * A press on what is playing (pause, go on, skip, seek) came to nothing. What Spotify won't do just now leaves
   * the music as it was, and a word says so; anything else is a failure the sheet explains.
   */
  private refused(e: unknown) {
    if (e instanceof PlayerFailure && e.error.code === "NOT_ALLOWED") return this.say(e.error.message);
    this.fail(e);
  }

  /* ------------------------------------------------------------------ what the engines say */

  /** The release a track belongs to: the one that is on, or one played or queued from here. */
  private find(uri: string): Step | null {
    const now = this.sequence.current;
    if (now && uriOf(now) === uri) return now;
    // The release that is shown, unless that is itself a track as Spotify's player named it.
    const release = this.state.elsewhere ? null : this.state.release;
    const index = release ? release.tracks.findIndex((t) => t.uri === uri) : -1;
    if (release && index >= 0) return { release, index };
    return this.known.get(uri) ?? null;
  }

  private onState(id: EngineId, s: EngineSnapshot) {
    if (this.active?.id !== id) return;
    const spotify = id === "spotify";
    const uri = s.uri;
    // Asked before this word sets the clock: whether the track that was on had played to its end, or as good as.
    this.wasEnding = spotify && this.clock.playing && this.state.durationMs > 0 && this.state.durationMs - this.position() <= ENDED_WITHIN_MS;
    const came = spotify && this.came(s);
    // What its player names as next is of this moment, whatever else becomes of this word.
    if (spotify && this.said && s.order) this.said = { ...this.said, next: s.order.next };
    // A track taken out of the queue after Spotify was handed it is passed over: nothing of it is shown. Nor of one
    // that Spotify went on to by itself when it had nothing of the queue left (`halt`).
    if (spotify && (this.passOver(s, came) || this.halt(s, came))) return;
    if (spotify && this.askedUri !== null && uri !== this.askedUri) {
      // A track just asked for is on its way: what Spotify's player still says of another is not shown in its place.
      if (performance.now() < this.askedUntil) return;
      // It has not come: what plays is shown as it is.
      this.askedUri = null;
    }
    this.clock = { positionMs: s.positionMs, at: s.at, playing: s.playing && !s.loading };
    const patch: Partial<PlayerState> = { status: s.loading ? "loading" : s.playing ? "playing" : "paused" };
    // Paused: so it stays while its player is being told (on its way, it is told below, once the track has come on).
    const pausing = this.pausing === this.run;
    // Told to pause, it says it is: what it says is shown from now on.
    if (pausing && this.pauseTries > 0 && !s.playing && !s.loading) this.letPauseGo();
    else if (pausing) {
      this.clock = { ...this.clock, playing: false };
      patch.status = "paused";
    }
    if (s.playing) patch.error = null;
    if (spotify && uri) {
      // Spotify names an album or a list as what it plays from: begun in another of the visitor's apps (on this
      // device, or on the one that is followed), since what is asked for here is asked for track by track. Told by a
      // track that is none of those played or queued here; or by one of those that came on by itself without being
      // the queue's first, handed over (the other app started a record that is on the shelf here). What comes next
      // is then Spotify's to say. Not while a track just asked for is still on its way: the one before it is still
      // spoken of.
      const head = this.handed ?? this.handingSlot;
      const unbidden = came && !(head && uriOf(head) === uri);
      if (this.state.asked && this.askedUri === null && s.contextUri && CONTEXT.test(s.contextUri) && (unbidden || !this.find(uri))) {
        // The rest of a release that a press of Play here had brought along is not to follow this: it goes, as it
        // would in Spotify's own apps. What was queued by itself stays, and plays first.
        this.sequence.dropRest();
        this.unhand();
        this.set({ asked: false });
      }
      if (came) {
        this.lastUri = uri;
        this.lastPlay = s.playId ?? null;
        this.arrive(uri);
      } else {
        // Asked for again while it was on, with nothing to tell its new playing by: it is on.
        if (uri === this.askedUri && !(s.playId && this.lastPlay)) this.askedUri = null;
        // Its first name; or another, for a playing that is no track's turn (the one track that repeats).
        if (s.playId && (s.playing || !this.lastPlay)) this.lastPlay = s.playId;
      }
    }
    if (uri && this.state.release) {
      // A track is shown as the release it was played or queued from; one that this page never asked for, as itself.
      const found = this.find(uri);
      if (found) Object.assign(patch, shownOf(found.release, found.index));
      else if (s.meta) Object.assign(patch, shownOf(this.foreignFor(uri, s.meta, s.durationMs), 0), { elsewhere: true, item: s.meta.kind ?? "track" });
    }
    if (s.durationMs) patch.durationMs = s.durationMs;
    if (s.order) {
      const before = this.said;
      this.said = s.order;
      if (this.state.asked) this.adopt(s.order, before);
      if (came) {
        this.listed = null;
        this.behind = 0;
        this.readQueue();
      }
      Object.assign(patch, this.order(id));
    }
    // Asked here, after the track's coming on (`arrive`) has been reckoned: that is when `askedUri` lets go.
    if (this.pausing === this.run && !this.pauseTimer && s.playing && !s.loading && uri === this.playedUri && this.askedUri === null) this.tellPause(this.run);
    this.set(patch);
    this.remember(s);
    if (spotify) this.armHush(s);
  }

  /** A pause pressed (`pausing`), told to Spotify's player until it says it is paused. */
  private tellPause(run: number) {
    const engine = this.active;
    if (this.pausing !== run) return;
    // Something else has been played since, or nothing plays: that is no longer what to pause.
    if (run !== this.run || !engine) return this.letPauseGo();
    // It would not: what its player says is shown from now on.
    if (this.pauseTries >= PAUSE_TRIES) {
      console.warn("[player] Spotify's player went on playing, though told to pause", PAUSE_TRIES, "times");
      this.letPauseGo();
      return this.engines.spotify?.sync();
    }
    this.pauseTries += 1;
    engine.pause().catch((e: unknown) => this.refused(e));
    this.pauseTimer = window.setTimeout(() => {
      this.pauseTimer = 0;
      this.tellPause(run);
    }, PAUSE_AGAIN_MS);
  }

  private letPauseGo() {
    window.clearTimeout(this.pauseTimer);
    this.pauseTimer = 0;
    this.pauseTries = 0;
    this.pausing = null;
  }

  /**
   * Whether a track has come on in Spotify's player: another than was on, or the same one begun anew. Where it plays
   * here, its player names each playing of a track; without that (another device is followed), the same track has
   * begun anew when it had as good as ended and is at its start again. One that is set to repeat is the same track
   * still, and so is one that has stopped at its end.
   */
  private came(s: EngineSnapshot): boolean {
    if (!s.uri) return false;
    if (s.uri !== this.lastUri) return true;
    if (!s.playing || s.order?.repeat === "one") return false;
    if (s.playId && this.lastPlay) return s.playId !== this.lastPlay;
    return this.wasEnding && s.positionMs < this.position() - AGAIN_MS;
  }

  /** A track has come on in Spotify's player: what that means for the queue. */
  private arrive(uri: string) {
    this.unhush();
    // Not the queue's turn: the track Spotify was just asked for, or one "back" went to.
    const asked = this.askedUri === uri || performance.now() - this.backAt < BACK_MS;
    if (this.askedUri === uri) this.askedUri = null;
    // What Spotify was handed, or is being handed (it may come on before the answer does).
    const head = this.handed ?? this.handingSlot;
    if (!asked && head && head === this.sequence.queue[0] && uriOf(head) === uri) {
      // The queue's first has come on: it is queued no longer. The next is handed over in its time (`handSoon`).
      if (!this.handed) this.cameEarly = head;
      this.handed = null;
      this.sequence.advance();
    } else if (this.withdrawn.length) {
      // Anything else that comes on: whether Spotify still holds what was taken out of the queue is read back.
      this.readQueue(true);
    }
  }

  /**
   * A track taken out of the queue after Spotify was handed it has come on (Spotify's queue can't be taken from): it
   * is passed over, unheard. Where what plays was asked for here, the queue's first is asked for outright in its
   * place, and with nothing queued the music stops there: Spotify's player is not told to go on, since told the
   * moment a track comes on it stays where it is (seen on 27 December 2026). Where Spotify plays what wasn't asked
   * for here, only it knows what comes next: it is told to go on once the track has loaded; and "back" that comes to
   * a track just passed over goes back past it the same way. Says whether this word of Spotify's player is to go
   * unshown.
   */
  private passOver(s: EngineSnapshot, came: boolean): boolean {
    const now = performance.now();
    const uri = s.uri;
    const passing = this.passing;
    if (passing) {
      if (uri === passing.uri && now < passing.until) {
        this.goPast(passing, s.loading);
        return true;
      }
      // Past it; or Spotify wouldn't go past, and it plays after all.
      this.passing = null;
      this.unhush();
    }
    // Only a track that has come on: the one that is on plays whatever else is said of it.
    if (!uri || !came) return false;
    const at = this.withdrawn.indexOf(uri);
    if (this.askedUri !== null) {
      // A track just asked for is on its way, and nothing is put in its way. What comes on before it has left
      // Spotify's queue all the same.
      if (at >= 0 && uri !== this.askedUri) this.withdrawn.splice(at, 1);
      return false;
    }
    // "Back" to a track just passed over goes back past it; to any other, it plays.
    const back = now - this.backAt < BACK_MS;
    if (back ? !this.passed.includes(uri) : at < 0) return false;
    if (!back) {
      this.withdrawn.splice(at, 1);
      this.passed = [...this.passed.slice(-4), uri];
    }
    if (this.state.asked) {
      const step = this.sequence.advance();
      if (!step) {
        this.haltAt(uri);
        return true;
      }
      this.start(step, 0);
      // Nothing of it is shown, or heard, while the queue's first is on its way.
      this.passing = { uri, until: now + HUSH_MS };
      this.hush();
      return true;
    }
    this.passing = { uri, until: now + HUSH_MS, go: back ? "back" : "on" };
    this.hush();
    this.goPast(this.passing, s.loading);
    return true;
  }

  /** Spotify's player is told to go on past the track that is being passed over (or back past it), once that has loaded. */
  private goPast(passing: { until: number; go?: "on" | "back" }, loading: boolean) {
    const go = passing.go;
    if (!go || loading) return;
    passing.go = undefined;
    passing.until = performance.now() + HUSH_MS;
    this.hush();
    const spotify = this.engine("spotify");
    (go === "back" ? spotify.previous() : spotify.next()).catch((e: unknown) =>
      console.error("[player] a track taken out of the queue could not be passed over:", e instanceof Error ? e.message : e),
    );
  }

  /** The sound goes for a moment, while a track taken out of the queue is passed over; it comes back by itself. */
  private hush(ms = HUSH_MS) {
    window.clearTimeout(this.hushTimer);
    this.engines.spotify?.hush(true);
    this.hushTimer = window.setTimeout(() => this.unhush(), ms);
  }

  private unhush() {
    if (!this.hushTimer) return;
    window.clearTimeout(this.hushTimer);
    this.hushTimer = 0;
    this.engines.spotify?.hush(false);
  }

  /**
   * Said of the track that is on, each time Spotify's player speaks: the queue's first is handed over when its end
   * is near (`handSoon`), and the sound goes just before that end where what Spotify names as next is not to be heard
   * (it was taken out of the queue, or nothing more is to play: `halt`). Which, is asked when the time comes: the
   * queue, and what the visitor has said of what follows it, may change while the track plays.
   */
  private armHush(s: EngineSnapshot) {
    window.clearTimeout(this.hushAhead);
    window.clearTimeout(this.lookAhead);
    this.handSoon();
    if (!s.playing || s.loading || !s.durationMs || s.order?.repeat === "one") return;
    const left = s.durationMs - s.positionMs;
    const coming = s.order?.next[0]?.uri;
    if (coming) {
      this.hushAhead = window.setTimeout(
        () => {
          if (this.withdrawn.includes(coming) || this.unwanted(coming)) this.hush(HUSH_MS + HUSH_AHEAD_MS);
        },
        Math.max(0, left - HUSH_AHEAD_MS),
      );
    }
    // Where the music may stop at this track's end, Spotify's list is read once more before it: a track queued in
    // another of the visitor's apps since the last read is to play first.
    if (left > LOOK_AHEAD_MS) {
      this.lookAhead = window.setTimeout(() => {
        if (this.ends()) this.readQueue(true, 0);
      }, left - LOOK_AHEAD_MS);
    }
  }

  /**
   * Spotify's player has gone on by itself, at the end of the track that was on, to something that is not the queue's
   * first: it had nothing of the queue left. Back at the track it was last asked for (all it knows to go on to, once
   * its own queue is empty) with tracks still queued here, the queue's first is asked for outright (`pickUp`). Where
   * nothing more was to play (`unwanted`), it can't be told to stop after a track: it is stopped where it has got to,
   * unheard, and the track that was on stays the one that is shown, over; "play" starts that one again. Says whether
   * this word of Spotify's player is to go unshown.
   */
  private halt(s: EngineSnapshot, came: boolean): boolean {
    const now = performance.now();
    const uri = s.uri;
    const halted = this.halted;
    if (halted) {
      // Still where it was stopped: nothing of that is shown. For a moment it may still say that it plays.
      if (uri === halted.uri && (!s.playing || now < halted.until)) return true;
      // Something else is on; or it plays after all, started again in another of the visitor's apps.
      this.halted = null;
    }
    // Only what was asked for here has an end. And only a track that came on by itself counts: not the one asked for,
    // nor one "back" went to, nor (with nothing on before it) the first.
    if (!came || !uri || !this.state.asked || this.lastUri === null || this.askedUri !== null || now - this.backAt < BACK_MS) return false;
    // The queue's first, which Spotify was handed, is what was to come on.
    const head = this.handed ?? this.handingSlot;
    if (head && uriOf(head) === uri) return false;
    // By itself: the track that was on had played to its end, or as good as. Anything else was a press somewhere.
    if (!this.wasEnding) return false;
    if (this.again(uri) && this.sequence.queue.length) {
      if (!this.pickUp()) return false;
      // Nothing of the track it went back to is shown, or heard, while the queue's first is on its way.
      this.passing = { uri, until: now + HUSH_MS };
      this.hush();
      return true;
    }
    if (!this.unwanted(uri)) return false;
    this.haltAt(uri, s.playing);
    // Only where the visitor's own word stopped picks of Spotify's that were playing on: that is worth a word in return.
    if (s.playing && !goesOn.get() && !this.again(uri)) this.say(STOPPED);
    return true;
  }

  /**
   * Spotify's player is stopped at the track it has got to, unheard; the track that was on stays the one that is
   * shown, over. `playing`: it plays there. One that has stopped by itself is told nothing (a device that is
   * followed refuses a pause it has no use for).
   */
  private haltAt(uri: string, playing = true) {
    const now = performance.now();
    this.halted = { uri, until: now + HALT_MS };
    window.clearTimeout(this.hushAhead);
    window.clearTimeout(this.lookAhead);
    // Where it plays in this tab the sound has gone already (`armHush`); another device may be heard to begin.
    this.hush();
    if (playing) {
      this.engine("spotify")
        .pause()
        .catch((e: unknown) => {
          // It plays on, then, and is shown as it does.
          console.error("[player] Spotify's player could not be stopped at the queue's end:", e instanceof Error ? e.message : e);
          this.halted = null;
          this.unhush();
        });
    }
    this.clock = { positionMs: 0, at: now, playing: false };
    if (this.saver !== null) window.clearInterval(this.saver);
    this.saver = null;
    localResume.set(null);
    this.set({ status: "paused" });
  }

  /**
   * Spotify has nothing left to play, with tracks still queued here: it was not handed the queue's first in time, or
   * no longer has it. The queue's first is asked for outright. Says whether there was one.
   */
  private pickUp(): boolean {
    const step = this.sequence.advance(true);
    if (!step) return false;
    this.start(step, 0);
    return true;
  }

  /** A track this page didn't ask for, as a release: the same one for as long as it is on. */
  private foreignFor(uri: string, meta: NonNullable<EngineSnapshot["meta"]>, durationMs: number): Release {
    if (this.foreign?.uri !== uri) this.foreign = foreignOf(uri, meta, durationMs);
    return this.foreign;
  }

  private onEnded(id: EngineId) {
    if (this.active?.id !== id) return;
    if (id === "demo") {
      // The synthesiser plays one track, and says when that is over: on to the queue's first.
      if (this.pickUp()) return;
    } else {
      // A track has just been asked for (the queue's first, picked up in `halt`, or one the visitor pressed as the
      // last ended): this is said of the one before it, and nothing more follows from it.
      if (this.askedUri !== null) return;
      // Played out: the sound, if it went ahead of the track's end (`armHush`), is back for what plays next.
      this.unhush();
      // Spotify stops at a track's end when its own queue is empty (seen on 27 December 2026). With tracks still
      // queued here, it was not handed the next in time, or no longer has it: that is asked for outright.
      if (this.state.asked && this.wasEnding && !this.halted && this.pickUp()) return;
    }
    this.clock = { positionMs: 0, at: performance.now(), playing: false };
    this.set({ status: "paused" });
    localResume.set(null);
  }

  private onError(id: EngineId, error: PlayerError) {
    if (id === "spotify" && (!this.connected || this.lapsed(error))) return;
    // A refusal before anything was asked for (the device being made ahead of time) waits for a tap to matter.
    if (this.active?.id !== id) return;
    this.letPauseGo();
    this.clock = { ...this.clock, positionMs: this.position(), playing: false };
    this.set({ status: this.state.release ? "paused" : "idle", error, sheet: true });
  }

  /**
   * Where Spotify's player plays has changed, or how loud it is there. Another device has a volume of its own,
   * which the page then shows and sets; the page's own is kept for when the music is back here.
   */
  private onOutput(id: EngineId, o: EngineOutput) {
    if (this.active?.id !== id) return;
    const was = this.state.device;
    const device = o.device && was && o.device.id === was.id && o.device.name === was.name && o.device.type === was.type ? was : o.device;
    const patch: Partial<PlayerState> = {};
    if (device && !was) {
      this.own = { volume: this.state.volume, muted: this.state.muted };
      document.addEventListener("visibilitychange", this.onSeen);
    }
    if (!device && was) Object.assign(patch, this.here());
    patch.device = device;
    // Whether it can be set is the engine's to say: this tab's player knows that an iPhone's can't.
    patch.canVolume = o.canVolume;
    const muted = patch.muted ?? this.state.muted;
    const shown = muted ? 0 : (patch.volume ?? this.state.volume);
    if (o.volume !== null && Math.abs(o.volume - shown) > 0.005) Object.assign(patch, o.volume > 0 ? { volume: o.volume, muted: false } : { muted: true });
    this.set(patch);
    if ((was?.id ?? null) !== (device?.id ?? null)) {
      this.say(device ? `Now on ${device.name}.` : "Now on this browser.");
      // The list, if it is being shown, says where it is as well.
      if (this.state.sheet && this.state.devices) this.devicesSoon();
    }
  }

  /** Writes down what is playing (once per track) and, while it plays, where the visitor is in it. Not an advertisement, nor a podcast. */
  private remember(s: EngineSnapshot) {
    const { release, index } = this.state;
    const track = this.state.item === "track" ? release?.tracks[index] : undefined;
    if (release && track && s.playing && this.logged !== track.id) {
      this.logged = track.id;
      rememberListen(listenOf(release, index, track, new Date().toISOString()));
    }
    if (s.playing && this.saver === null) {
      this.saver = window.setInterval(this.saveResume, RESUME_EVERY_MS);
      window.addEventListener("pagehide", this.saveResume);
    } else if (!s.playing && this.saver !== null) {
      window.clearInterval(this.saver);
      this.saver = null;
      this.saveResume();
    }
  }

  private saveResume = () => {
    const { release, index } = this.state;
    const track = release?.tracks[index];
    if (!release || !track || this.state.item !== "track") return;
    const positionMs = Math.round(this.position());
    // Barely begun, or all but over: nothing to come back to.
    if (positionMs < 3000 || positionMs > track.durationMs - 5000) return;
    localResume.set({ ...listenOf(release, index, track, new Date().toISOString()), positionMs });
  };
}

export const player = new PlayerController();

/** The player's state, for a component to draw. Progress is not in it: read `player.position()` per frame. */
export function usePlayer(): PlayerState {
  return useSyncExternalStore(player.subscribe, player.getState, player.getServerState);
}
