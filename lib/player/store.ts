"use client";

import { useSyncExternalStore } from "react";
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
import { LISTED, Queued, Sequence, type Slot, type Step } from "./sequence";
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
 * It plays the way Spotify does. What is asked for (a release, from one of its tracks) is what it plays from;
 * what is queued plays first, and then it goes on from where it was; it shuffles, repeats all or one, goes on and
 * back (back, past a track's first moments, is to its start), and is put away with `stop`. For Spotify's tracks
 * the order is Spotify's own and is only shown here; for the synthesiser it is kept here (./sequence.ts). The
 * queue is kept here for both: Spotify's can be added to but not taken from, so it is given one track at a time.
 *
 * Spotify's tracks need not play in this tab: they can be moved to another of the visitor's Spotify devices and
 * back (`playOn`), and the page then follows that device and sends it what is pressed (./spotifyEngine.ts).
 *
 * Two things are the visitor's to say of what comes after the queue. A press to queue with nothing on asks for
 * nothing to play from: it starts the queue by itself (`begin`), and the queue is then all there is. And the rest of
 * what was asked for can be left unplayed (`setGoOn`): the music then stops with the queue. Spotify can't be told to
 * stop after a track, so the page stops its player when it goes on by itself (`halt`).
 */

export interface PlayerState {
  /** `idle`: nothing is loaded. */
  status: "idle" | "loading" | "playing" | "paused";
  /** The release whose track is on (its disc is the one in the player), and which of its tracks. */
  release: Release | null;
  index: number;
  /** What was asked for, which the order runs through: the same release, until a queued track is on. */
  context: Release | null;
  /**
   * Nothing was asked for to play from: the queue was started by itself (a press to queue, with nothing on), and
   * what is queued is all there is to come. `context` is then null, as it is where Spotify plays from something
   * that wasn't asked for here.
   */
  alone: boolean;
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
  /** What the visitor queued: it plays before the rest of what was asked for. */
  queue: UpNext[];
  /** The rest of what was asked for, in the order it will play. */
  upNext: UpNext[];
  /**
   * After what was asked for, Spotify goes on with picks of its own (its autoplay): the sheet says so, and lists none
   * of them, since they were neither queued nor asked for.
   */
  picks: boolean;
  /**
   * The queue over, the player goes on with the rest of what was asked for (and Spotify, after that, with picks of
   * its own). False: the visitor has said that it is not to, and the music stops with the queue. Kept in this browser.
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
  /** Any listed track can be gone straight to: the synthesiser's; Spotify can only be asked for one it plays from. */
  direct: boolean;
  /** Another of the visitor's Spotify devices that the music plays on, which the page follows; null when it plays here. */
  device: PlayerDevice | null;
  /** The visitor's Spotify devices as last read, for the sheet to offer; null until they have been. */
  devices: PlayerDevice[] | null;
  /** They could not be read. */
  devicesFailed: boolean;
  /**
   * The track that is on wasn't asked for here: queued in another of the visitor's Spotify apps, or Spotify's own
   * choice once what was asked for is over. `release` is then that track, as Spotify's player names it.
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
  context: null,
  alone: false,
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
  direct: true,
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
/** How long Spotify's player may go on saying that it plays, once it has been told to stop at the queue's end. */
const HALT_MS = 2000;
/** How far back a track must be from where it was, for it to have begun again by itself. */
const AGAIN_MS = 1000;
/** How long before the end of a track the music may stop at, Spotify's list is read once more: what was queued meanwhile plays first. */
const LOOK_AHEAD_MS = 5000;
/** What the visitor is told when the music stops where it would have gone on, had they not said that it is not to. */
const STOPPED = "Stopped here: what comes after the queue is switched off.";
/** What Spotify names as played from, where that can be told from what was asked for here: not its own stations. */
const CONTEXT = /^spotify:(album|playlist|artist|show):[A-Za-z0-9]+$/;

/**
 * Whether, the queue over, the player goes on with the rest of what was asked for: the visitor's choice, kept in
 * this browser (it is asked for only once something plays, so never on the server).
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

/** A place in the order as the sheet lists it; null when there is no such track. A queued one says what queued it. */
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
    ...(group ? { group: { key: group, title: release.title, artists: artistNames(release.artists) }, number: track.number } : {}),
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
  private run = 0;
  private logged: string | null = null;
  private saver: number | null = null;
  private noticeTimer = 0;
  /** A number of its own for each word said and each track queued. */
  private serial = 0;
  /** While the player is put away: when its sheet shuts, and when its plate goes. */
  private leaveTimers: number[] = [];

  /** The synthesiser's order of play. */
  private readonly sequence = new Sequence();

  // Spotify's order of play, as far as it is known here.
  /** What its player last said of it. */
  private said: EngineOrder | null = null;
  /** What was asked of it a moment ago, shown until its player has caught up. */
  private hold: { shuffle?: boolean; repeat?: RepeatMode; until: number } | null = null;
  /** Its whole list of what comes next, when it has been read since the track that is on began. */
  private listed: UpNext[] | null = null;
  private queueTimer = 0;
  /** A read of its list is owed to check what it holds of the queue, whether or not the sheet is open. */
  private checkOwed = false;
  /** A read found what this page gave it gone: the next read, owed at once, must find the same before that is acted on. */
  private doubted = false;
  /** What was last given to it again, and after which play (`run`): never twice, so never in a loop. */
  private rehanded: { run: number; slot: Slot } | null = null;
  private lastUri: string | null = null;
  /** The track it was just asked to play, until it comes on: it comes from what is played from, never the queue. */
  private askedUri: string | null = null;
  /** Which of the tracks it plays from it is at (a queued track on, it waits there). */
  private contextAt = 0;
  /** The releases of tracks queued from here, by the track's address: so a track is known when it comes on. */
  private readonly known = new Map<string, Step>();
  /** The last track it played that wasn't asked for here, kept so as to be the same release while it is on. */
  private foreign: Release | null = null;

  // The queue of Spotify's tracks. Spotify adds to its queue but has no way to take from it, so the visitor's queue
  // is kept here and given to Spotify a track at a time: only its first is ever in Spotify's queue, and whatever
  // else is taken out is simply gone. What Spotify already has is passed over, unheard, when it comes on.
  /** What the visitor queued, in order. */
  private readonly upcoming = new Queued();
  /** Its first, once Spotify has it, and when it got it. */
  private handed: Slot | null = null;
  private handedAt = 0;
  /** Its first on its way to Spotify: "next" waits for it. */
  private handing: Promise<void> | null = null;
  /** Counts each time the queue is dropped, so that a track handed over meanwhile is known to be one too many. */
  private queueEpoch = 0;
  /** Tracks in Spotify's queue that were taken out here, each to be passed over when it comes on; when the last was. */
  private withdrawn: string[] = [];
  private withdrawnAt = 0;
  /** Tracks just passed over; and the one being passed over now, which isn't shown while its player names it. */
  private passed: string[] = [];
  private passing: { uri: string; until: number } | null = null;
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

  /** Whether a Spotify account is connected. Connected, the tab is made a Spotify device ahead of the first tap. */
  setConnected(connected: boolean) {
    if (connected === this.connected) return;
    this.connected = connected;
    if (connected) {
      // Quietly: if it can't be done (no Premium, an old browser), pressing play says so. The console says why now.
      this.engine("spotify")
        .prepare()
        .catch((e: unknown) => console.warn("[player] Spotify's player could not be readied ahead of a tap:", e instanceof Error ? e.message : e));
    } else {
      if (this.active?.id === "spotify") {
        this.active.stop();
        this.active = null;
        this.forgetRemote();
        this.set({ ...INITIAL, ...this.here(), goOn: this.state.goOn, notice: this.state.notice });
      }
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
   * Plays a release from one of its tracks (from 0), optionally from a place in it: it becomes what the player
   * plays from. What was queued stays queued. Call it from a tap.
   */
  play = (release: Release, index = 0, positionMs = 0): void => {
    if (release.restricted) return this.withheld(release, index);
    if (tracksPending(release)) return this.playFromShelf(release, index, positionMs);
    const track = release.tracks[index];
    if (!track) return;
    if (!track.playable) {
      // Not this one: the first after it that plays, and with none the sheet says so.
      const next = release.tracks.findIndex((t, i) => i > index && t.playable);
      return next < 0 ? this.withheld(release, index) : this.play(release, next);
    }
    if (engineOf(track.uri) === "demo") {
      this.sequence.load(release, index);
      this.forgetRemote();
    } else {
      // Spotify keeps its own order; its queue, kept here, stays as it is.
      this.sequence.reset();
    }
    this.start({ release, index }, positionMs, release);
  };

  /**
   * Plays one track. `from`: what the player plays from, when that changes with it: a release or, where the queue
   * was started by itself and this is its first, nothing (null: the track then plays alone).
   */
  private start({ release, index }: Step, positionMs: number, from?: Release | null) {
    const track = release.tracks[index];
    if (!track) return;
    this.stay();
    const id = engineOf(track.uri);
    const alone = from === undefined ? this.state.alone : from === null;
    const shown = { ...shownOf(release, index), ...(from === undefined ? {} : { context: from, alone }) };
    if (id === "spotify" && !this.connected) {
      this.active?.stop();
      this.active = null;
      this.clock = { positionMs: 0, at: 0, playing: false };
      this.set({ ...shown, ...this.order(null), ...this.here(), status: "paused", engine: null, sheet: true, error: { code: "SIGNED_OUT", message: "Log in with Spotify to listen to this here." } });
      return;
    }
    // Signed in, a visitor expects Spotify: the first demo record they play says what plays it instead (the
    // demo is on show where their library has nothing of that kind).
    if (id === "demo" && this.connected && !this.toldDemo) {
      this.toldDemo = true;
      this.say("A demo record, so a synthesiser plays it. What you save in Spotify plays here through Spotify.", true);
    }
    if (id === "spotify") {
      // The track asked for comes from what is played from, and Spotify's list will be another; whatever was being
      // passed over, or doubted of that list, is forgotten.
      this.askedUri = track.uri;
      if (from !== undefined) this.contextAt = from ? index : 0;
      this.listed = null;
      this.doubted = false;
      this.passing = null;
      this.halted = null;
      this.unhush();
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
    // What it plays from is told first: what is to come is reckoned from that.
    this.set(shown);
    this.set({ ...this.order(id), status: "loading", engine: id, error: null });
    engine.play({ release, index, positionMs, alone }).then(
      () => {
        // A new play may empty Spotify's queue: whether it still holds what it was given is read back.
        if (id === "spotify" && run === this.run && (this.handed || this.withdrawn.length)) this.readQueue(true);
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
    this.set({
      ...shownOf(release, index),
      ...this.order(null),
      ...this.here(),
      context: release,
      alone: false,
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
   * An album as the shelf lists it comes without its tracks: they are read first, then it plays. What was
   * playing stops at once, and the engine is unlocked now, while this is still the tap that asked. `queued`: it was
   * a press to queue, with nothing on, that asked (for all of it, or for one of its tracks): read, it starts the
   * queue (`begin`).
   */
  private playFromShelf(release: Release, index: number, positionMs: number, queued?: { index?: number }) {
    const id = engineOf(release.uri);
    const shown = {
      release,
      index,
      context: queued ? null : release,
      alone: queued !== undefined,
      title: release.title,
      artists: artistNames(release.artists),
      cover: release.cover,
      durationMs: 0,
      elsewhere: false,
      item: "track" as const,
      leaving: null,
    };
    this.stay();
    const active = this.active;
    const following = id === "spotify" && this.connected && active?.id === "spotify" && this.state.device !== null;
    // A device that is followed, and that this is to play on too, is only paused: stopped, it would be followed no longer.
    if (active && following) active.pause().catch((e: unknown) => console.warn("[player] the device that is followed could not be paused:", e instanceof Error ? e.message : e));
    else active?.stop();
    this.active = null;
    this.clock = { positionMs: 0, at: 0, playing: false };
    if (id === "spotify" && !this.connected) {
      this.set({ ...shown, ...this.order(null), ...this.here(), status: "paused", engine: null, sheet: true, error: { code: "SIGNED_OUT", message: "Log in with Spotify to listen to this here." } });
      return;
    }
    if (!following) this.set(this.here());
    this.engine(id).unlock();
    const run = ++this.run;
    this.set({ ...shown, status: "loading", engine: id, error: null });
    fetchAlbum(release.id)
      .then((album) => {
        if (run !== this.run) return;
        if (!album?.tracks.length) throw new Error(`the shelf has no tracks for the album ${release.id}`);
        const read = { ...release, tracks: album.tracks };
        // Nothing is on (the engine was let go above): the press starts the queue with it.
        if (queued) return this.enqueue(read, queued);
        // A place kept from another day may be past the tracks the album comes with: then from its start.
        const kept = index < album.tracks.length;
        this.play(read, kept ? index : 0, kept ? positionMs : 0);
      })
      .catch((e: unknown) => {
        if (run === this.run) this.fail(e);
      });
  }

  /** Plays, or pauses, what is loaded. */
  toggle = () => {
    const { status, release, index } = this.state;
    if (!release) return;
    if (!this.active) return this.restart(release, index, this.position());
    this.active.unlock();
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
   * What is loaded starts again, from a place in it, as it was asked for: from its release or, where the queue was
   * started by itself, alone (the queue is still what follows it).
   */
  private restart(release: Release, index: number, positionMs: number) {
    if (!this.state.alone) return this.play(release, index, positionMs);
    // Still as the shelf lists it (reading its tracks failed): the press that asked for it is made again.
    if (tracksPending(release)) return this.enqueue(release);
    if (release.restricted || !release.tracks[index]?.playable) return this.play(release, index, positionMs);
    this.start({ release, index }, positionMs, null);
  }

  /**
   * Spotify's player may have let go of what it played (after a while unused, or once playing has moved to another
   * device): with nothing there to resume, the record starts again from where it was.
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

  /** On to what comes next: what was queued first, then the rest of what was asked for. */
  next = () => {
    if (!this.state.release || !this.active) return;
    if (this.active.id === "spotify") {
      this.active.unlock();
      this.backAt = 0;
      const spotify = this.engine("spotify");
      // To the queue's first, once Spotify has it; and silently, when what Spotify has next was taken out.
      if (!this.handed) this.handOn();
      const handing = this.handing ? Promise.race([this.handing, sleep(HANDING_WAIT_MS)]) : Promise.resolve();
      handing
        .then(() => {
          const coming = this.said?.next[0]?.uri;
          if (coming && this.withdrawn.includes(coming)) this.hush();
          return spotify.next();
        })
        .catch((e: unknown) => this.refused(e));
      return;
    }
    const step = this.sequence.advance(false, goesOn.get());
    if (step) this.start(step, 0);
  };

  /**
   * Back to the start of the track, or, within its first moments, to the track before it. Where Spotify says it
   * won't go to the track before (there is none), it is to the start as well.
   */
  previous = () => {
    if (!this.state.release) return;
    if (!this.active || this.position() > RESTART_AFTER_MS) return this.seek(0);
    if (this.active.id === "spotify") {
      if (this.said?.refuses.includes("back")) return this.seek(0);
      this.active.unlock();
      this.backAt = performance.now();
      this.engine("spotify")
        .previous()
        .catch((e: unknown) => this.refused(e));
      return;
    }
    const step = this.sequence.back();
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

  /** The order as the sheet shows it: the synthesiser's, kept here, or Spotify's as far as it is known. */
  private order(
    id: EngineId | null,
  ): Pick<PlayerState, "shuffle" | "repeat" | "queue" | "upNext" | "picks" | "goOn" | "canNext" | "canBack" | "canSeek" | "canShuffle" | "canRepeat" | "direct"> {
    const goOn = goesOn.get();
    if (id === "spotify") {
      const modes = this.modes();
      const { queue, rest, picks } = this.spotifyOrder(this.comingIndices(modes));
      // Where the rest of what was asked for here is not to be played, "next" has only the queue to go to.
      const onward = (goOn || !this.asked()) && (this.said?.canNext ?? true);
      return { ...modes, queue, upNext: rest, picks, goOn, canNext: queue.length > 0 || onward, ...this.allowed(), direct: false };
    }
    const { sequence } = this;
    return {
      shuffle: sequence.shuffle,
      repeat: sequence.repeat,
      queue: listOf(sequence.queue),
      upNext: listOf(sequence.rest),
      picks: false,
      goOn,
      canNext: id === "demo" && sequence.canAdvance(goOn),
      ...ALLOWED,
      direct: true,
    };
  }

  /**
   * Whether what plays was asked for here (a release to play from, or the queue started by itself), and so is this
   * page's to end: not what Spotify plays from that the visitor began in another of their apps.
   */
  private asked(): boolean {
    return this.state.context !== null || this.state.alone;
  }

  /**
   * Whether the music is to stop when the queue is over. The visitor has said that the rest of what was asked for is
   * not to be played; or there is no rest: the queue was started by itself, and all that Spotify's "repeat" would go
   * back to is the track it began with.
   */
  private ends(): boolean {
    return this.asked() && (!goesOn.get() || (this.state.alone && this.state.repeat === "all"));
  }

  /**
   * The track that is on is the last: the music is to stop when the queue is over (`ends`), and nothing is queued,
   * here or (as far as Spotify's list has shown) in another of the visitor's apps.
   */
  private stopsHere(): boolean {
    return this.ends() && !this.handed && !this.handing && !this.upcoming.list.length && !this.state.queue.length;
  }

  /** Whether Spotify's player last said it won't do this just now. */
  private refuses(what: Refusal): boolean {
    return this.said?.refuses.includes(what) === true;
  }

  /** What Spotify will do just now, as the controls show it. */
  private allowed(): typeof ALLOWED {
    return {
      // Back is to the start of the track where it isn't to the one before: only where neither can be done is it not offered.
      canBack: !(this.refuses("back") && this.refuses("seek")),
      canSeek: !this.refuses("seek"),
      canShuffle: !this.refuses("shuffle"),
      canRepeat: !(this.refuses("repeat-all") && this.refuses("repeat-one")),
    };
  }

  /** Spotify's shuffle and repeat: what was just asked of it, until its player has caught up, else what that last said. */
  private modes(): { shuffle: boolean; repeat: RepeatMode } {
    const held = this.hold && performance.now() < this.hold.until ? this.hold : null;
    return { shuffle: held?.shuffle ?? this.said?.shuffle ?? this.state.shuffle, repeat: held?.repeat ?? this.said?.repeat ?? this.state.repeat };
  }

  /**
   * What is to come on Spotify. Its own list (read, or the couple its player names) is split into what was queued
   * and the rest of what it plays from. What was queued there (here, or in another of the visitor's apps) stands
   * first, as Spotify plays it, less what was taken out here; then the rest of this page's queue, which Spotify
   * hasn't been given yet. Until Spotify's list is read, the rest of an album that isn't shuffled is known here.
   * Of the rest only what is played from is listed: what Spotify picks to go on with once that is over (its
   * autoplay) is said to come (`picks`), not listed as if it were queued or played from. Where Spotify plays from
   * something that wasn't asked for here (`context` is then null), the rest is its own list, as it gives it.
   */
  private spotifyOrder(coming: readonly number[] | null): { queue: UpNext[]; rest: UpNext[]; picks: boolean } {
    const split = this.splitOf(this.listed ?? this.said?.next ?? [], coming);
    const handedUri = this.handed ? uriOf(this.handed) : null;
    const queue: UpNext[] = [];
    let placed = false;
    for (const t of withoutEach(split.queued, this.withdrawn)) {
      const mine = this.handed && !placed && t.uri === handedUri ? listedOf(this.handed) : null;
      if (mine) placed = true;
      queue.push(mine ?? { ...t, key: `e:${t.key}` });
    }
    for (const slot of this.upcoming.list) {
      const mine = slot === this.handed && placed ? null : listedOf(slot);
      if (mine) queue.push(mine);
    }
    const context = this.state.context;
    const ours = new Set([...(handedUri ? [handedUri] : []), ...this.withdrawn]);
    if (!context) {
      // Spotify plays from something that wasn't asked for here: the rest is its own list, as it gives it.
      if (!this.state.alone) return { queue, rest: split.rest, picks: false };
      // The queue was started by itself: whatever else Spotify lists (but the track that is on, with which it may
      // fill out a short list) is picks of its own.
      const on = this.state.release?.tracks[this.state.index]?.uri;
      return { queue, rest: [], picks: split.rest.some((t) => t.uri !== on && !ours.has(t.uri)) };
    }
    const played = new Set(context.tracks.map((t) => t.uri));
    const picks = split.rest.some((t) => !played.has(t.uri) && !ours.has(t.uri));
    if (this.listed || !coming) return { queue, rest: split.rest.filter((t) => played.has(t.uri)), picks };
    return { queue, rest: listOf(coming.slice(0, LISTED).map((index) => ({ key: `c${index}`, release: context, index }))), picks };
  }

  /** Spotify's list split into what was queued and the rest of what it plays from (./spotifyQueue.ts). */
  private splitOf(list: readonly UpNext[], coming: readonly number[] | null): SplitList {
    const context = this.state.context;
    const ours = this.handed ? [uriOf(this.handed), ...this.withdrawn] : this.withdrawn;
    const expected = coming && context ? coming.map((i) => context.tracks[i].uri) : null;
    return splitListed(list, expected, new Set(context?.tracks.map((t) => t.uri) ?? []), ours);
  }

  /**
   * The tracks of what Spotify plays from that come after the one it is at, in their order (by their place in it);
   * null when that isn't known here: it shuffles them.
   */
  private comingIndices({ shuffle, repeat }: { shuffle: boolean; repeat: RepeatMode }): number[] | null {
    const context = this.state.context;
    if (shuffle || !context) return null;
    const after: number[] = [];
    const plays = (i: number) => context.tracks[i]?.playable === true;
    for (let i = this.contextAt + 1; i < context.tracks.length; i++) if (plays(i)) after.push(i);
    if (repeat === "all") for (let i = 0; i <= this.contextAt; i++) if (plays(i)) after.push(i);
    return after;
  }

  /**
   * Nothing is known of Spotify's order any more: another engine has taken over, or the player was put away. What
   * was queued here goes with it; what Spotify was already given is passed over when it comes on.
   */
  private forgetRemote() {
    window.clearTimeout(this.queueTimer);
    window.clearTimeout(this.hushAhead);
    window.clearTimeout(this.lookAhead);
    this.unhush();
    this.said = null;
    this.hold = null;
    this.listed = null;
    this.checkOwed = false;
    this.doubted = false;
    this.lastUri = null;
    this.askedUri = null;
    this.contextAt = 0;
    this.foreign = null;
    this.passing = null;
    this.halted = null;
    if (this.handed) this.withdraw(uriOf(this.handed));
    this.handed = null;
    this.upcoming.clear();
    this.queueEpoch++;
    // A device its player was followed to is paused, and followed no longer.
    this.engines.spotify?.unfollow();
  }

  /** A track in Spotify's queue, taken out here: it is passed over when it comes on. */
  private withdraw(uri: string) {
    this.withdrawn.push(uri);
    this.withdrawnAt = performance.now();
  }

  toggleShuffle = () => {
    if (!this.state.canShuffle) return;
    const on = !this.state.shuffle;
    if (this.state.engine === "spotify") {
      this.hold = { ...this.hold, shuffle: on, until: performance.now() + HOLD_MS };
      this.listed = null;
      this.set(this.order("spotify"));
      this.engine("spotify")
        .setShuffle(on)
        .then(() => this.readQueue())
        .catch((e: unknown) => {
          this.hold = null;
          this.set(this.order("spotify"));
          this.regret(e);
        });
      return;
    }
    this.sequence.setShuffle(on);
    this.set(this.order(this.state.engine));
  };

  /**
   * Nothing repeats, then all of what was asked for, then the track that is on: past whichever of those Spotify
   * says it won't repeat just now.
   */
  cycleRepeat = () => {
    const spotify = this.state.engine === "spotify";
    const offered = (mode: RepeatMode) => mode === "off" || !spotify || !this.refuses(mode === "all" ? "repeat-all" : "repeat-one");
    const after: Record<RepeatMode, RepeatMode[]> = { off: ["all", "one"], all: ["one", "off"], one: ["off"] };
    const repeat = after[this.state.repeat].find(offered);
    if (!repeat) return;
    if (spotify) {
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
    this.sequence.repeat = repeat;
    this.set(this.order(this.state.engine));
  };

  /**
   * Queues a release (all of its tracks that play), or one of its tracks (`index`): at the end of the queue, or
   * (`next`) before the rest of it, to play as soon as the track that is on is over. With nothing on, the queue is
   * started with them (`begin`): the first comes on, and the others are queued behind it.
   */
  enqueue = (release: Release, { index, next = false }: { index?: number; next?: boolean } = {}): void => {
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
    const indices = (index === undefined ? release.tracks.map((_, i) => i) : [index]).filter((i) => release.tracks[i]?.playable);
    if (!indices.length) return this.say("Nothing here can be played.");
    if (!active) return this.begin(release, indices);
    const id = engineOf(release.tracks[indices[0]].uri);
    // The two players each keep an order of their own.
    if (id !== active.id) return this.say(id === "demo" ? "The demo shelf can't join Spotify's queue." : "Spotify's tracks can't join the demo shelf's queue.");

    if (id === "demo") {
      this.sequence.enqueue(release, indices, next);
      this.set(this.order("demo"));
      this.say(added(indices.length, next));
      return;
    }
    // Kept here. Into an empty queue, Spotify is given the press's first now: its answer is waited for, and a
    // refusal takes back what this press queued and says why.
    const first = !this.handed && !this.handing && !this.upcoming.list.length;
    const slots = this.upcoming.add(release, indices, next);
    for (const slot of slots) this.know(uriOf(slot), slot);
    if (next && this.handed) {
      // Spotify has what was first, which now comes after these: it is passed over when it comes on, and given
      // again in its turn.
      this.withdraw(uriOf(this.handed));
      this.handed = null;
    }
    this.set(this.order("spotify"));
    if (first) return this.handOn({ group: slots[0].group ?? "", count: slots.length, next });
    this.say(added(slots.length, next));
    // To play next, the press's first is given now; and since a refusal, Spotify has none of the queue: it is tried again.
    this.handOn();
  };

  /**
   * Starts the queue by itself: nothing was on, so nothing is asked for to play from. The press's first track comes
   * on, and its others are queued behind it, ahead of whatever was still queued. Spotify is given the next of them
   * once the first is on (`arrive`).
   */
  private begin(release: Release, indices: readonly number[]) {
    const id = engineOf(release.tracks[indices[0]].uri);
    // Not logged in: the sheet says so, as it does for a press of play.
    if (id === "spotify" && !this.connected) return this.play(release, indices[0]);
    let first: Step | null | undefined;
    if (id === "demo") {
      this.sequence.unload();
      this.forgetRemote();
      this.sequence.enqueue(release, indices, true);
      first = this.sequence.advance(false);
    } else {
      // Spotify keeps its own order; its queue, kept here, has these first.
      this.sequence.reset();
      for (const slot of this.upcoming.add(release, indices, true)) this.know(uriOf(slot), slot);
      if (this.handed) {
        // Spotify still has what was first, which now comes after these: it is passed over when it comes on, and
        // given again in its turn.
        this.withdraw(uriOf(this.handed));
        this.handed = null;
      }
      first = this.upcoming.shift();
    }
    if (!first) return;
    // Said first: a word that the playing itself has for the visitor (the demo shelf's) stands over this one.
    if (indices.length > 1) this.say(begun(indices.length));
    this.start(first, 0, null);
  }

  /**
   * Whether, the queue over, the player goes on with the rest of what was asked for (and Spotify, after that, with
   * picks of its own), or stops there. The visitor's to say, and kept in this browser.
   */
  setGoOn = (on: boolean) => {
    goesOn.set(on);
    this.set(this.order(this.state.engine));
  };

  /**
   * Gives Spotify the queue's first, if it has none of the queue: when that comes on, the next is given (`arrive`).
   * `press`: what the visitor's press queued, which a refusal takes back, saying why; given, the press is answered.
   */
  private handOn(press?: { group: string; count: number; next: boolean }) {
    if (this.state.engine !== "spotify" || this.handed || this.handing) return;
    const head = this.upcoming.list[0];
    const uri = head ? uriOf(head) : "";
    if (!head || !uri) return;
    const epoch = this.queueEpoch;
    this.handing = this.engine("spotify")
      .enqueue([uri])
      .then(
        () => {
          // Dropped, taken out, or put behind what was queued to play next meanwhile: Spotify has it all the same, so
          // it is passed over when it comes on (and, still queued, given again in its turn).
          if (epoch !== this.queueEpoch || this.upcoming.list[0] !== head) return this.withdraw(uri);
          this.handed = head;
          this.handedAt = performance.now();
          if (press) this.say(added(press.count, press.next));
        },
        (e: unknown) => {
          if (press && epoch === this.queueEpoch) {
            this.upcoming.remove(press.group);
            this.regret(e);
          } else console.error("[player] the queue's next track could not be given to Spotify:", e instanceof Error ? e.message : e);
        },
      )
      .finally(() => {
        this.handing = null;
        if (this.state.engine !== "spotify") return;
        this.set(this.order("spotify"));
        this.readQueue();
        // The first changed meanwhile: the new one goes now. A refusal is tried again when another track comes on.
        if (!this.handed && this.upcoming.list[0] !== head) this.handOn();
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
    if (this.state.engine !== "spotify") {
      this.sequence.remove(key);
      return this.set(this.order(this.state.engine));
    }
    // Queued in Spotify but not from here (in another of the visitor's apps): passed over when it comes on.
    const theirs = key.startsWith("e:") ? this.state.queue.find((t) => t.key === key) : undefined;
    if (theirs) this.withdraw(theirs.uri);
    else this.dropped(this.upcoming.remove(key));
    this.set(this.order("spotify"));
  };

  /** Empties the queue. */
  clearQueue = () => {
    if (this.state.engine !== "spotify") {
      this.sequence.clear();
      return this.set(this.order(this.state.engine));
    }
    for (const t of this.state.queue) if (t.key.startsWith("e:")) this.withdraw(t.uri);
    this.dropped(this.upcoming.clear());
    this.set(this.order("spotify"));
  };

  /** Tracks taken out of the queue kept here: the one Spotify was given is passed over, and the new first given. */
  private dropped(gone: readonly Slot[]) {
    if (this.handed && gone.includes(this.handed)) {
      this.withdraw(uriOf(this.handed));
      this.handed = null;
    }
    this.handOn();
  }

  /** Goes straight to a track of the queue, or of what is to come. */
  /** A listed track that can't be gone to was pressed: the press is answered with why. */
  explainListed = () => this.say("Spotify plays this in its turn: it can’t be sent straight to a track in its queue.");

  playListed = (key: string) => {
    if (this.state.engine === "spotify") {
      // Spotify can't be sent to a place in its queue; one of the tracks it plays from can be asked for again.
      const context = this.state.context;
      const uri = this.state.upNext.find((t) => t.key === key)?.uri;
      const index = context && uri ? context.tracks.findIndex((t) => t.uri === uri) : -1;
      if (context && index >= 0) this.play(context, index);
      return;
    }
    const step = key.startsWith("c") ? this.sequence.jump(Number(key.slice(1))) : this.sequence.take(key);
    if (step) this.start(step, 0);
  };

  /**
   * Reads Spotify's own list of what comes next, once its commands have had time to land (`wait`): while the sheet
   * that shows it is open; or (`check`) to see whether Spotify still holds what this page gave it; or where the
   * music is to stop when the queue is over (`ends`), which what another of the visitor's apps queued is part of.
   */
  private readQueue(check = false, wait = QUEUE_SETTLE_MS) {
    window.clearTimeout(this.queueTimer);
    this.checkOwed ||= check;
    if (this.state.engine !== "spotify" || (!this.state.sheet && !this.checkOwed && !this.ends())) return;
    this.queueTimer = window.setTimeout(() => {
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
        })
        .catch((e: unknown) => console.error("[player] Spotify's queue could not be read:", e instanceof Error ? e.message : e));
    }, wait);
  }

  /**
   * What a read of Spotify's list says of what this page gave it, and of what was taken out once Spotify had it.
   * Spotify plays its queue first, so what it holds of the queue stands before the rest of what it plays from; where
   * that line isn't found (a song, an album's last track, Spotify's own picks after it), it may be anywhere in the
   * list. What isn't there has gone: a new play may empty Spotify's queue, and what was queued may have played in
   * another of the visitor's apps. Only what Spotify has had time to show counts, and two reads in a row must miss
   * it. Then what was taken out is no longer passed over, and what was given is given again (once after a play).
   */
  private reconcile(list: readonly UpNext[], asked: number) {
    const split = this.splitOf(list, this.comingIndices(this.modes()));
    const holds = (split.sure ? split.queued : [...split.queued, ...split.rest]).map((t) => t.uri);
    // Each of Spotify's copies of a track answers for one of this page's.
    const held = (uri: string) => {
      const at = holds.indexOf(uri);
      if (at >= 0) holds.splice(at, 1);
      return at >= 0;
    };
    const handedGone = this.handed !== null && !held(uriOf(this.handed));
    const withdrawnGone = this.withdrawn.filter((uri) => !held(uri));
    if (!handedGone && !withdrawnGone.length) {
      this.doubted = false;
      return;
    }
    // Too soon to say: Spotify's list may not show yet what it was just given. It is read again once it would.
    const since = Math.max(handedGone ? this.handedAt : 0, withdrawnGone.length ? this.withdrawnAt : 0);
    const wait = since + QUEUE_SETTLE_MS * 2 - asked;
    if (wait > 0) {
      this.doubted = false;
      return this.readQueue(true, wait + QUEUE_SETTLE_MS);
    }
    if (!this.doubted) {
      this.doubted = true;
      return this.readQueue(true);
    }
    this.doubted = false;
    for (const uri of withdrawnGone) this.withdrawn.splice(this.withdrawn.indexOf(uri), 1);
    const slot = this.handed;
    if (!handedGone || !slot) return;
    if (this.rehanded?.run === this.run && this.rehanded.slot === slot) {
      // Given again since this play, and missed again: Spotify's list may not show it at all. It is left as it is.
      console.warn("[player] Spotify's queue still doesn't list the track it was given again: it is not given a third time.");
      return;
    }
    console.warn("[player] Spotify's queue no longer holds the track it was given: it is given again.");
    this.rehanded = { run: this.run, slot };
    this.handed = null;
    this.handOn();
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

  /** Something asked of the order failed: the music goes on, and a word says so. */
  private regret(e: unknown) {
    if (!(e instanceof PlayerFailure)) console.error("[player]", e);
    this.say(e instanceof PlayerFailure ? e.error.message : "That couldn't be done. Try again in a moment.");
  }

  private fail(e: unknown) {
    const error: PlayerError = e instanceof PlayerFailure ? e.error : { code: "FAILED", message: "That couldn't be played. Try again in a moment." };
    if (!(e instanceof PlayerFailure)) console.error("[player]", e);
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

  /** The release a track belongs to: the one that is on, what is played from, or one queued from here. */
  private find(uri: string): Step | null {
    for (const release of [this.state.release, this.state.context]) {
      const index = release ? release.tracks.findIndex((t) => t.uri === uri) : -1;
      if (release && index >= 0) return { release, index };
    }
    return this.known.get(uri) ?? null;
  }

  private onState(id: EngineId, s: EngineSnapshot) {
    if (this.active?.id !== id) return;
    // A track taken out of the queue after Spotify was given it is passed over: nothing of it is shown. Nor of one
    // that Spotify went on to by itself when nothing more was to play: it is stopped there.
    if (id === "spotify" && (this.passOver(s.uri) || this.halt(s))) return;
    this.clock = { positionMs: s.positionMs, at: s.at, playing: s.playing && !s.loading };
    const patch: Partial<PlayerState> = { status: s.loading ? "loading" : s.playing ? "playing" : "paused" };
    if (s.playing) patch.error = null;
    // Spotify names what it plays from. Another album or list than was asked for here, and a track that is none of
    // that (begun in another of the visitor's apps, on this device or on the one that is followed): what was asked
    // for here no longer says what is to come. Not while a track just asked for is still on its way: the one before
    // it is still spoken of.
    const from = this.state.context;
    const uri = s.uri;
    const named = id === "spotify" && uri && this.askedUri === null && s.contextUri && CONTEXT.test(s.contextUri) ? s.contextUri : null;
    if (named && from && named !== from.uri && !from.tracks.some((t) => t.uri === uri)) {
      this.contextAt = 0;
      this.set({ context: null });
    } else if (named && uri && this.state.alone && !this.find(uri)) {
      // The same, where the queue was started by itself: an album or a list, and a track that was never queued here.
      this.set({ alone: false });
    }
    const arrived = id === "spotify" && s.uri !== null && s.uri !== this.lastUri ? s.uri : null;
    if (arrived) {
      this.lastUri = arrived;
      this.arrive(arrived);
    } else if (s.uri !== null && s.uri === this.askedUri) {
      // Asked for again while it was on: it is on.
      this.askedUri = null;
    }
    if (s.uri && this.state.release) {
      // Spotify moves on by itself, to an album's next track or to one that was queued: follow it. A track this
      // page didn't ask for is shown as itself.
      const found = this.find(s.uri);
      if (found) Object.assign(patch, shownOf(found.release, found.index));
      else if (s.meta) Object.assign(patch, shownOf(this.foreignFor(s.uri, s.meta, s.durationMs), 0), { elsewhere: true, item: s.meta.kind ?? "track" });
    }
    if (s.durationMs) patch.durationMs = s.durationMs;
    if (s.order) {
      this.said = s.order;
      if (arrived) {
        this.listed = null;
        this.readQueue();
      }
      Object.assign(patch, this.order(id));
    }
    this.set(patch);
    this.remember(s);
    if (id === "spotify") this.armHush(s);
  }

  /** A track has come on in Spotify's player: what that means for the queue. */
  private arrive(uri: string) {
    this.unhush();
    // Not the queue's turn: the track Spotify was just asked for, or one "back" went to.
    const asked = this.askedUri === uri || performance.now() - this.backAt < BACK_MS;
    if (this.askedUri === uri) this.askedUri = null;
    if (!asked && this.handed && uriOf(this.handed) === uri) {
      // The queue's first, which Spotify was given, has come on: it is queued no longer, and the next is given.
      this.upcoming.remove(this.handed.key);
      this.handed = null;
    } else {
      const at = this.state.context?.tracks.findIndex((t) => t.uri === uri) ?? -1;
      if (at >= 0) this.contextAt = at;
      // Anything else that comes on may mean Spotify no longer holds what it was given: a new play may empty its
      // queue, and something else coming on by itself says the queue's first wasn't there. Its list is read to see.
      if (this.handed || this.withdrawn.length) this.readQueue(true);
    }
    this.handOn();
  }

  /**
   * A track taken out of the queue after Spotify was given it has come on: it is passed over, unheard. So is one
   * just passed over that "back" comes to. Says whether this word of Spotify's player is to go unshown.
   */
  private passOver(uri: string | null): boolean {
    const now = performance.now();
    const passing = this.passing;
    if (passing) {
      if (uri === passing.uri && now < passing.until) return true;
      // Past it; or Spotify wouldn't go past, and it plays after all.
      this.passing = null;
      this.unhush();
    }
    // The track that is on, or the one just asked for, plays whatever else is said of it.
    if (!uri || uri === this.lastUri || uri === this.askedUri) return false;
    // "Back" to a track just passed over goes back past it; to any other, it plays.
    const back = now - this.backAt < BACK_MS;
    if (back && !this.passed.includes(uri)) return false;
    if (!back) {
      const at = this.withdrawn.indexOf(uri);
      if (at < 0) return false;
      this.withdrawn.splice(at, 1);
      this.passed = [...this.passed.slice(-4), uri];
    }
    this.passing = { uri, until: now + HUSH_MS };
    this.hush();
    const spotify = this.engine("spotify");
    (back ? spotify.previous() : spotify.next()).catch((e: unknown) =>
      console.error("[player] a track taken out of the queue could not be passed over:", e instanceof Error ? e.message : e),
    );
    return true;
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
   * The sound goes just before this track ends, where nothing of what Spotify has next is to be heard: that was taken
   * out of the queue, or nothing more is to play (`halt`). Which, is asked when the time comes: the queue, and what
   * the visitor has said of the rest, may change while the track plays.
   */
  private armHush(s: EngineSnapshot) {
    window.clearTimeout(this.hushAhead);
    window.clearTimeout(this.lookAhead);
    if (!s.playing || s.loading || !s.durationMs || s.order?.repeat === "one") return;
    const left = s.durationMs - s.positionMs;
    const coming = s.order?.next[0]?.uri;
    this.hushAhead = window.setTimeout(
      () => {
        if ((coming && this.withdrawn.includes(coming)) || this.stopsHere()) this.hush(HUSH_MS + HUSH_AHEAD_MS);
      },
      Math.max(0, left - HUSH_AHEAD_MS),
    );
    // Where the music may stop at this track's end, Spotify's list is read once more before it: a track queued in
    // another of the visitor's apps since the last read is to play first.
    if (left > LOOK_AHEAD_MS) {
      this.lookAhead = window.setTimeout(() => {
        if (this.ends()) this.readQueue(false, 0);
      }, left - LOOK_AHEAD_MS);
    }
  }

  /**
   * Nothing more was to play (`stopsHere`), and Spotify's player has gone on by itself all the same: to the rest of
   * what it plays from, to picks of its own, or back to the start of the one track it repeats. It can't be told to
   * stop after a track, so it is stopped where it has got to, unheard, and the track that was on stays the one that
   * is shown, over; "play" starts that one again. Says whether this word of Spotify's player is to go unshown.
   */
  private halt(s: EngineSnapshot): boolean {
    const now = performance.now();
    const uri = s.uri;
    const halted = this.halted;
    if (halted) {
      // Still where it was stopped: nothing of that is shown. For a moment it may still say that it plays.
      if (uri === halted.uri && (!s.playing || now < halted.until)) return true;
      // Something else is on; or it plays after all, started again in another of the visitor's apps.
      this.halted = null;
    }
    // Not the track that was asked for, nor one "back" went to; and with nothing on before it, it is the first.
    if (!uri || this.lastUri === null || this.askedUri !== null || now - this.backAt < BACK_MS || !this.stopsHere()) return false;
    // The same track counts only where it has begun again by itself, and isn't set to: all of what Spotify plays
    // from repeats, and that is this one track.
    if (uri === this.lastUri && (!s.playing || this.state.repeat === "one" || s.positionMs > this.position() - AGAIN_MS)) return false;
    // By itself: the track that was on had played to its end, or as good as. Anything else was a press somewhere.
    const { durationMs } = this.state;
    if (!this.clock.playing || !durationMs || durationMs - this.position() > ENDED_WITHIN_MS) return false;
    this.halted = { uri, until: now + HALT_MS };
    window.clearTimeout(this.hushAhead);
    window.clearTimeout(this.lookAhead);
    // Where it plays in this tab the sound has gone already (`armHush`); another device may be heard to begin.
    this.hush();
    this.engine("spotify")
      .pause()
      .catch((e: unknown) => {
        // It plays on, then, and is shown as it does.
        console.error("[player] Spotify's player could not be stopped at the queue's end:", e instanceof Error ? e.message : e);
        this.halted = null;
        this.unhush();
      });
    this.clock = { positionMs: 0, at: now, playing: false };
    if (this.saver !== null) window.clearInterval(this.saver);
    this.saver = null;
    localResume.set(null);
    this.set({ status: "paused" });
    // Only where the visitor's own word stopped something that was playing on: that is worth a word in return.
    if (s.playing && !goesOn.get()) this.say(STOPPED);
    return true;
  }

  /** A track this page didn't ask for, as a release: the same one for as long as it is on. */
  private foreignFor(uri: string, meta: NonNullable<EngineSnapshot["meta"]>, durationMs: number): Release {
    if (this.foreign?.uri !== uri) this.foreign = foreignOf(uri, meta, durationMs);
    return this.foreign;
  }

  private onEnded(id: EngineId) {
    if (this.active?.id !== id) return;
    // The synthesiser plays one track at a time; Spotify runs through its order on its own.
    if (id === "demo") {
      const on = goesOn.get();
      const step = this.sequence.advance(true, on);
      if (step) return this.start(step, 0);
      // The rest of what was asked for was there to go on with, and the visitor has said that it is not to be played.
      if (!on && this.sequence.canAdvance(true)) this.say(STOPPED);
    } else {
      // Played out: the sound, if it went ahead of the track's end (`armHush`), is back for what plays next.
      this.unhush();
    }
    this.clock = { positionMs: 0, at: performance.now(), playing: false };
    this.set({ status: "paused" });
    localResume.set(null);
  }

  private onError(id: EngineId, error: PlayerError) {
    if (id === "spotify" && !this.connected) return;
    // A refusal before anything was asked for (the device being made ahead of time) waits for a tap to matter.
    if (this.active?.id !== id) return;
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
    if (device && !was) this.own = { volume: this.state.volume, muted: this.state.muted };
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
