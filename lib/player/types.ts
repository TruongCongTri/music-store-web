import type { DeviceInfo } from "@/lib/api/contracts";
import type { Release } from "@/lib/music/types";

/**
 * What plays the music. `spotify`: Spotify's Web Playback SDK, which makes this browser tab one of the
 * visitor's Spotify devices (a Premium account's). `demo`: a small synthesiser, for the stand-in catalogue the
 * site ships with, so that everything can be tried with no account at all.
 */
export type EngineId = "demo" | "spotify";

/** One of the visitor's Spotify devices, as the player's sheet offers it. */
export interface PlayerDevice extends DeviceInfo {
  /** This tab's own player. */
  here: boolean;
}

/**
 * What Spotify says it won't do just now (its `disallows`: an advertisement is on, there is no track before, what
 * it plays from can't be shuffled): the control for each is then not offered, or does the next best thing.
 */
export type Refusal = "back" | "seek" | "shuffle" | "repeat-all" | "repeat-one";

/** What repeats: nothing; everything (`all`: what has played comes round again when the queue runs out); or the track that is on (`one`). */
export type RepeatMode = "off" | "all" | "one";

/** A track that is to come, as the player lists it. */
export interface UpNext {
  /** Its own in the list: a track may be queued twice. */
  key: string;
  uri: string;
  title: string;
  artists: string;
  /** A small picture of its cover; empty when there is none. */
  cover: string;
  durationMs: number;
  /** Queued by one press with others of its release (an album's tracks): that press, and what was queued. */
  group?: { key: string; title: string; artists: string };
  /** Its place on its disc, where the release it was queued from is known. */
  number?: number;
  /** Queued in another of the visitor's Spotify apps, not here: it plays in its turn, and can't be gone straight to. */
  elsewhere?: true;
}

/** What Spotify's player says of the order of play: how it is set, and what it will go on to by itself. */
export interface EngineOrder {
  shuffle: boolean;
  repeat: RepeatMode;
  /** There is something for "next" to go to. */
  canNext: boolean;
  /** What else it says it won't do just now. */
  refuses: readonly Refusal[];
  /** The tracks its player says come next: a couple at most, where the whole queue has to be asked for. */
  next: UpNext[];
}

/** Where an engine plays and how loud, when that is not simply here: Spotify's may play on another device. */
export interface EngineOutput {
  /** The device the music plays on; null when it plays here. */
  device: PlayerDevice | null;
  /** How loud it is there, 0 to 1; null when the device doesn't say. */
  volume: number | null;
  /** Whether that can be set from here: not on an iPhone, nor on every speaker. */
  canVolume: boolean;
}

/** What an engine says about itself, whenever it changes. */
export interface EngineSnapshot {
  playing: boolean;
  /** Waiting on the network or the device before there is sound. */
  loading: boolean;
  positionMs: number;
  /** `performance.now()` when `positionMs` was true: the clock runs on from there while playing. */
  at: number;
  durationMs: number;
  /** The track that is playing, as the engine names it. */
  uri: string | null;
  /**
   * Spotify's own name for this playing of the track, where its player gives one: another when the same track begins
   * anew. Left out by an engine that has none (the synthesiser, and another device that is followed).
   */
  playId?: string;
  /**
   * What the engine itself knows of the track (Spotify's player may go on to tracks the shelf doesn't carry).
   * `kind`: it is no track but a podcast's episode, or an advertisement.
   */
  meta?: { title: string; artists: string; cover: string | null; album: string; kind?: "episode" | "ad" };
  /**
   * What the engine says it plays from (`spotify:album:…`, a playlist's…), where it says: null when it names
   * nothing (tracks asked for on their own), and left out by an engine that plays only what it is given.
   */
  contextUri?: string | null;
  /** Said by Spotify's player, which has a queue and settings of its own; the order of play is kept here (./sequence.ts). */
  order?: EngineOrder;
}

export type PlayerErrorCode =
  /** No Spotify session: the visitor has to connect first. */
  | "SIGNED_OUT"
  /** Spotify only plays in a browser for Premium accounts. */
  | "PREMIUM_REQUIRED"
  /** Spotify refuses the app itself until it sees that the app's owner has Premium: nothing the visitor can do. */
  | "OWNER_PREMIUM_REQUIRED"
  /** This browser can't run Spotify's player (no encrypted media, or the script was blocked). */
  | "UNSUPPORTED"
  | "NO_DEVICE"
  | "RATE_LIMITED"
  /** The browser refused to start sound without another tap (iOS after a transfer). */
  | "BLOCKED"
  /** Spotify has said it won't play this (`Release.restricted`, a track's `playable`): nothing was asked of it. */
  | "UNAVAILABLE"
  /** Spotify won't do what was asked just now (an advertisement is on, the device takes no commands): the music goes on. */
  | "NOT_ALLOWED"
  | "FAILED";

export interface PlayerError {
  code: PlayerErrorCode;
  message: string;
}

/** An engine's failure, carrying what to tell the visitor. */
export class PlayerFailure extends Error {
  constructor(readonly error: PlayerError) {
    super(error.message);
    this.name = "PlayerFailure";
  }
}

export interface EngineEvents {
  onState(snapshot: EngineSnapshot): void;
  /** What it was given has played to its end. */
  onEnded(): void;
  onError(error: PlayerError): void;
  /** Where it plays, or how loud, has changed. */
  onOutput(output: EngineOutput): void;
}

/** What to play: one track of a release (from 0), by itself, and from where in it. What follows it is the queue's to say. */
export interface PlayOrder {
  release: Release;
  index: number;
  positionMs: number;
}

export interface Engine {
  readonly id: EngineId;
  /** Called inside the tap that asks for sound: browsers let audio start only from a gesture. */
  unlock(): void;
  play(order: PlayOrder): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(positionMs: number): Promise<void>;
  /** 0 to 1. */
  setVolume(volume: number): void;
  /** Falls silent: another engine is taking over. */
  stop(): void;
}
