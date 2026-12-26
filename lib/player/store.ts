"use client";

import { useSyncExternalStore } from "react";
import { fetchAlbum } from "@/lib/api/browser";
import { artistNames, availability } from "@/lib/format";
import { reducedMotion } from "@/lib/gsap";
import { MOTION } from "@/lib/motion";
import { tracksPending } from "@/lib/music/tracks";
import type { Release } from "@/lib/music/types";
import { DemoEngine } from "./demoEngine";
import { listenOf, localResume, rememberListen } from "./history";
import { Sequence, type Slot, type Step } from "./sequence";
import { SpotifyEngine } from "./spotifyEngine";
import { PlayerFailure, type Engine, type EngineId, type EngineOrder, type EngineSnapshot, type PlayerError, type RepeatMode, type UpNext } from "./types";

/*
 * The site's player: one for the whole visit, outside React (music doesn't stop because a page was left), read by
 * components through `usePlayer`. It chooses the engine by what is asked for: the stand-in's tracks (`demo:…`) go
 * to the synthesiser, Spotify's to Spotify's player, which needs a connected (Premium) account.
 *
 * It plays the way Spotify does. What is asked for (a release, from one of its tracks) is what it plays from;
 * what is queued plays first, and then it goes on from where it was; it shuffles, repeats all or one, goes on and
 * back (back, past a track's first moments, is to its start), and is put away with `stop`. For Spotify's tracks
 * the order is Spotify's own and is only shown here; for the synthesiser it is kept here (./sequence.ts).
 */

export interface PlayerState {
  /** `idle`: nothing is loaded. */
  status: "idle" | "loading" | "playing" | "paused";
  /** The release whose track is on (its disc is the one in the player), and which of its tracks. */
  release: Release | null;
  index: number;
  /** What was asked for, which the order runs through: the same release, until a queued track is on. */
  context: Release | null;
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
  /** There is something for "next" to go to. */
  canNext: boolean;
  /** The queue can be taken from and emptied: the synthesiser's can, where Spotify's can only be added to. */
  editable: boolean;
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
  canNext: false,
  editable: true,
  notice: null,
  leaving: null,
};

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
/** The most tracks one press may queue on Spotify (app/api/player/queue takes no more). */
const QUEUE_AT_MOST = 30;
/** How many of the tracks queued on Spotify from here are remembered, to know them again when they come on. */
const KNOWN_AT_MOST = 400;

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
    // Whatever was being put away is forgotten: something is in again.
    leaving: null,
  };
}

/** A place in the order as the sheet lists it; null when there is no such track. */
function listedOf(key: string, { release, index }: Step): UpNext | null {
  const track = release.tracks[index];
  if (!track) return null;
  return { key, uri: track.uri, title: track.title, artists: artistNames(track.artists.length ? track.artists : release.artists), cover: release.coverSmall || release.cover, durationMs: track.durationMs };
}

const listOf = (slots: readonly Slot[]) => slots.map((s) => listedOf(s.key, s)).filter((t): t is UpNext => t !== null);

/** Two values of the state are the same: one value, or two lists of the same tracks. */
function sameValue(a: PlayerState[keyof PlayerState], b: PlayerState[keyof PlayerState]): boolean {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((item, i) => item.key === b[i].key);
}

const added = (taken: number, asked: number) =>
  taken < asked ? `Added the first ${taken} of ${asked} to the queue.` : taken === 1 ? "Added to the queue." : `${taken} tracks added to the queue.`;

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
  /** Tracks queued on it from here that have not come on yet, and when each was queued. */
  private pending: UpNext[] = [];
  private readonly queuedAt = new Map<string, number>();
  /** Its whole queue, when it has been read since the track that is on began. */
  private listed: UpNext[] | null = null;
  private queueTimer = 0;
  private lastUri: string | null = null;
  /** The releases its queued tracks belong to, by the track's address: so a track is known when it comes on. */
  private readonly known = new Map<string, Step>();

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
    } else if (this.active?.id === "spotify") {
      this.active.stop();
      this.active = null;
      this.forgetRemote();
      this.set({ ...INITIAL, volume: this.state.volume, muted: this.state.muted, notice: this.state.notice });
    }
  }

  private engine(id: "demo"): DemoEngine;
  private engine(id: "spotify"): SpotifyEngine;
  private engine(id: EngineId): Engine;
  private engine(id: EngineId): Engine {
    const events = { onState: (s: EngineSnapshot) => this.onState(id, s), onEnded: () => this.onEnded(id), onError: (e: PlayerError) => this.onError(id, e) };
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
      // Spotify keeps its own order, and its own queue with it.
      this.sequence.reset();
    }
    this.start({ release, index }, positionMs, release);
  };

  /** Plays one track. `context`: what the player plays from, when that changes with it. */
  private start({ release, index }: Step, positionMs: number, context?: Release) {
    const track = release.tracks[index];
    if (!track) return;
    this.stay();
    const id = engineOf(track.uri);
    const shown = { ...shownOf(release, index), ...(context ? { context } : {}) };
    if (id === "spotify" && !this.connected) {
      this.active?.stop();
      this.active = null;
      this.clock = { positionMs: 0, at: 0, playing: false };
      this.set({ ...shown, ...this.order(null), status: "paused", engine: null, sheet: true, error: { code: "SIGNED_OUT", message: "Log in with Spotify to listen to this here." } });
      return;
    }
    // Signed in, a visitor expects Spotify: the first demo record they play says what plays it instead (the
    // demo is on show where their library has nothing of that kind).
    if (id === "demo" && this.connected && !this.toldDemo) {
      this.toldDemo = true;
      this.say("A demo record, so a synthesiser plays it. What you save in Spotify plays here through Spotify.", true);
    }
    const engine = this.engine(id);
    engine.unlock();
    if (this.active && this.active !== engine) this.active.stop();
    this.active = engine;
    engine.setVolume(this.state.muted ? 0 : this.state.volume);
    const run = ++this.run;
    this.clock = { positionMs, at: performance.now(), playing: false };
    this.set({ ...shown, ...this.order(id), status: "loading", engine: id, error: null });
    engine.play({ release, index, positionMs }).catch((e: unknown) => {
      if (run === this.run) this.fail(e);
    });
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
      context: release,
      status: "paused",
      engine: null,
      sheet: true,
      error: { code: "UNAVAILABLE", message: `${availability(release.restricted ?? "market")}.` },
    });
  }

  /**
   * An album as the shelf lists it comes without its tracks: they are read first, then it plays. What was
   * playing stops at once, and the engine is unlocked now, while this is still the tap that asked.
   */
  private playFromShelf(release: Release, index: number, positionMs: number) {
    const id = engineOf(release.uri);
    const shown = { release, index, context: release, title: release.title, artists: artistNames(release.artists), cover: release.cover, durationMs: 0, leaving: null };
    this.stay();
    this.active?.stop();
    this.active = null;
    this.clock = { positionMs: 0, at: 0, playing: false };
    if (id === "spotify" && !this.connected) {
      this.set({ ...shown, ...this.order(null), status: "paused", engine: null, sheet: true, error: { code: "SIGNED_OUT", message: "Log in with Spotify to listen to this here." } });
      return;
    }
    this.engine(id).unlock();
    const run = ++this.run;
    this.set({ ...shown, status: "loading", engine: id, error: null });
    fetchAlbum(release.id)
      .then((album) => {
        if (run !== this.run) return;
        if (!album?.tracks.length) throw new Error(`the shelf has no tracks for the album ${release.id}`);
        // A place kept from another day may be past the tracks the album comes with: then from its start.
        const kept = index < album.tracks.length;
        this.play({ ...release, tracks: album.tracks }, kept ? index : 0, kept ? positionMs : 0);
      })
      .catch((e: unknown) => {
        if (run === this.run) this.fail(e);
      });
  }

  /** Plays, or pauses, what is loaded. */
  toggle = () => {
    const { status, release, index } = this.state;
    if (!release) return;
    if (!this.active) return this.play(release, index, this.position());
    this.active.unlock();
    if (status === "playing" || status === "loading") {
      this.active.pause().catch((e: unknown) => this.fail(e));
      return;
    }
    if (this.active.id === "spotify") return this.resumeSpotify(release, index);
    this.active.resume().catch((e: unknown) => this.fail(e));
  };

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
        else this.play(release, index, at);
      })
      .catch((e: unknown) => this.fail(e));
  }

  seek = (positionMs: number) => {
    if (!this.active || !this.state.release) return;
    const to = Math.max(0, Math.min(this.state.durationMs || positionMs, positionMs));
    this.clock = { ...this.clock, positionMs: to, at: performance.now() };
    this.active.seek(to).catch((e: unknown) => this.fail(e));
  };

  /** On to what comes next: what was queued first, then the rest of what was asked for. */
  next = () => {
    if (!this.state.release || !this.active) return;
    if (this.active.id === "spotify") {
      this.active.unlock();
      this.engine("spotify")
        .next()
        .catch((e: unknown) => this.fail(e));
      return;
    }
    const step = this.sequence.advance(false);
    if (step) this.start(step, 0);
  };

  /** Back to the start of the track, or, within its first moments, to the track before it. */
  previous = () => {
    if (!this.state.release) return;
    if (!this.active || this.position() > RESTART_AFTER_MS) return this.seek(0);
    if (this.active.id === "spotify") {
      this.active.unlock();
      this.engine("spotify")
        .previous()
        .catch((e: unknown) => this.fail(e));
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
    const { volume, muted, shuffle, repeat, sheet, title, artists, cover, notice } = this.state;
    const seen = !reducedMotion();
    this.set({ ...INITIAL, volume, muted, shuffle, repeat, notice, sheet: seen && sheet, leaving: seen ? { title, artists, cover } : null });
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
  private order(id: EngineId | null): Pick<PlayerState, "shuffle" | "repeat" | "queue" | "upNext" | "canNext" | "editable"> {
    if (id === "spotify") {
      const held = this.hold && performance.now() < this.hold.until ? this.hold : null;
      // Spotify's own list, when it has been read; else what its player says comes next. What was queued from
      // here is shown apart, so it is not listed twice.
      const rest = [...(this.listed ?? this.said?.next ?? [])];
      for (const queued of this.pending) {
        const at = rest.findIndex((t) => t.uri === queued.uri);
        if (at >= 0) rest.splice(at, 1);
      }
      return {
        shuffle: held?.shuffle ?? this.said?.shuffle ?? this.state.shuffle,
        repeat: held?.repeat ?? this.said?.repeat ?? this.state.repeat,
        queue: this.pending,
        upNext: rest,
        canNext: this.pending.length > 0 || (this.said?.canNext ?? true),
        editable: false,
      };
    }
    const { sequence } = this;
    return { shuffle: sequence.shuffle, repeat: sequence.repeat, queue: listOf(sequence.queue), upNext: listOf(sequence.rest), canNext: id === "demo" && sequence.canAdvance, editable: true };
  }

  /** Nothing is known of Spotify's order any more: another engine has taken over, or the player was put away. */
  private forgetRemote() {
    window.clearTimeout(this.queueTimer);
    this.said = null;
    this.hold = null;
    this.pending = [];
    this.queuedAt.clear();
    this.listed = null;
    this.lastUri = null;
  }

  toggleShuffle = () => {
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

  /** Nothing repeats, then all of what was asked for, then the track that is on. */
  cycleRepeat = () => {
    const repeat: RepeatMode = this.state.repeat === "off" ? "all" : this.state.repeat === "all" ? "one" : "off";
    if (this.state.engine === "spotify") {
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
   * Queues a release (all of its tracks that play), or one of its tracks: it plays after the track that is on,
   * behind what is queued already. With nothing on, it plays.
   */
  enqueue = (release: Release, index?: number): void => {
    if (release.restricted) return this.say(`${availability(release.restricted)}.`);
    const loaded = this.state.release;
    if (!loaded || !this.active) return this.play(release, index ?? 0);
    if (tracksPending(release)) {
      // An album as the shelf lists it: its tracks are read first. Put away meanwhile, the player stays put away.
      fetchAlbum(release.id)
        .then((album) => {
          if (!album?.tracks.length) throw new Error(`the shelf has no tracks for the album ${release.id}`);
          if (this.state.release) this.enqueue({ ...release, tracks: album.tracks }, index);
        })
        .catch((e: unknown) => this.regret(e));
      return;
    }
    const indices = (index === undefined ? release.tracks.map((_, i) => i) : [index]).filter((i) => release.tracks[i]?.playable);
    if (!indices.length) return this.say("Nothing here can be played.");
    const id = engineOf(release.tracks[indices[0]].uri);
    // The two players each keep an order of their own.
    if (id !== this.active.id) return this.say(id === "demo" ? "The demo shelf can't join Spotify's queue." : "Spotify's tracks can't join the demo shelf's queue.");

    if (id === "demo") {
      this.sequence.enqueue(release, indices);
      this.set(this.order("demo"));
      this.say(added(indices.length, indices.length));
      return;
    }
    const asked = indices.slice(0, QUEUE_AT_MOST);
    this.engine("spotify")
      .enqueue(asked.map((i) => release.tracks[i].uri))
      .then((taken) => {
        if (this.active?.id !== "spotify") return;
        const now = performance.now();
        for (const i of asked.slice(0, taken)) {
          const listed = listedOf(`p${++this.serial}`, { release, index: i });
          if (!listed) continue;
          this.pending = [...this.pending, listed];
          this.queuedAt.set(listed.key, now);
          this.know(listed.uri, { release, index: i });
        }
        this.set(this.order("spotify"));
        this.say(added(taken, indices.length));
        this.readQueue();
      })
      .catch((e: unknown) => this.regret(e));
  };

  private know(uri: string, step: Step) {
    this.known.delete(uri);
    this.known.set(uri, step);
    // The oldest go first.
    for (const old of this.known.keys()) {
      if (this.known.size <= KNOWN_AT_MOST) break;
      this.known.delete(old);
    }
  }

  /** Takes a track out of the queue (the synthesiser's: Spotify has no way to). */
  removeQueued = (key: string) => {
    if (!this.state.editable) return;
    this.sequence.remove(key);
    this.set(this.order(this.state.engine));
  };

  clearQueue = () => {
    if (!this.state.editable) return;
    this.sequence.clear();
    this.set(this.order(this.state.engine));
  };

  /** Goes straight to a track of the queue, or of what is to come. */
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

  /** Reads Spotify's own queue, once its commands have had time to land: only while the sheet that shows it is open. */
  private readQueue() {
    window.clearTimeout(this.queueTimer);
    if (this.state.engine !== "spotify" || !this.state.sheet) return;
    this.queueTimer = window.setTimeout(() => {
      const run = this.run;
      this.engine("spotify")
        .queue()
        .then((list) => {
          if (run !== this.run || this.state.engine !== "spotify") return;
          this.listed = list;
          // What was queued from here a while ago and is no longer in Spotify's queue has been played, or taken out elsewhere.
          const settled = performance.now() - QUEUE_SETTLE_MS * 4;
          this.pending = this.pending.filter((q) => (this.queuedAt.get(q.key) ?? 0) > settled || list.some((t) => t.uri === q.uri));
          this.set(this.order("spotify"));
        })
        .catch((e: unknown) => console.error("[player] Spotify's queue could not be read:", e instanceof Error ? e.message : e));
    }, QUEUE_SETTLE_MS);
  }

  /* ------------------------------------------------------------------ sound, the sheet, words to the visitor */

  setVolume = (volume: number) => {
    const v = Math.max(0, Math.min(1, volume));
    this.set({ volume: v, muted: v === 0 });
    this.active?.setVolume(v);
  };

  toggleMute = () => {
    const muted = !this.state.muted;
    this.set({ muted });
    this.active?.setVolume(muted ? 0 : this.state.volume || 0.8);
  };

  openSheet = () => {
    this.set({ sheet: true });
    this.readQueue();
  };
  closeSheet = () => this.set({ sheet: false, error: null });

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
    this.clock = { positionMs: s.positionMs, at: s.at, playing: s.playing && !s.loading };
    const patch: Partial<PlayerState> = { status: s.loading ? "loading" : s.playing ? "playing" : "paused" };
    if (s.playing) patch.error = null;
    if (s.uri && this.state.release) {
      // Spotify moves on by itself, to an album's next track or to one that was queued: follow it.
      const found = this.find(s.uri);
      if (found) Object.assign(patch, shownOf(found.release, found.index));
      else if (s.meta) Object.assign(patch, { title: s.meta.title, artists: s.meta.artists, cover: s.meta.cover ?? this.state.release.cover });
    }
    if (s.durationMs) patch.durationMs = s.durationMs;
    if (s.order) {
      this.said = s.order;
      if (s.uri && s.uri !== this.lastUri) {
        this.lastUri = s.uri;
        // A track queued from here has come on: it, and what was queued ahead of it, is queued no longer.
        const at = this.pending.findIndex((t) => t.uri === s.uri);
        if (at >= 0) this.pending = this.pending.slice(at + 1);
        this.listed = null;
        this.readQueue();
      }
      Object.assign(patch, this.order(id));
    }
    this.set(patch);
    this.remember(s);
  }

  private onEnded(id: EngineId) {
    if (this.active?.id !== id) return;
    // The synthesiser plays one track at a time; Spotify runs through its order on its own.
    if (id === "demo") {
      const step = this.sequence.advance(true);
      if (step) return this.start(step, 0);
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

  /** Writes down what is playing (once per track) and, while it plays, where the visitor is in it. */
  private remember(s: EngineSnapshot) {
    const { release, index } = this.state;
    const track = release?.tracks[index];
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
    if (!release || !track) return;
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
