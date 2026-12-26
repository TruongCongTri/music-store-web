import type { Release } from "@/lib/music/types";
import type { RepeatMode } from "./types";

/*
 * The order of play, kept here for the engine that plays one track at a time (the synthesiser); Spotify keeps its
 * own. It goes by Spotify's rules. What was asked for, a release from one of its tracks, is the context: its
 * tracks play in their order, or shuffled. What the visitor queues plays first, a track at a time, and the
 * context then takes up where it was left. At the context's end "next" has nowhere to go, unless all of it
 * repeats; one track repeats only when it has played to its own end, never when it is skipped.
 */

/** A place in the order: a release, and which of its tracks (from 0). */
export interface Step {
  release: Release;
  index: number;
}

/** A queued track: `key` is its own, since a track may be queued twice. */
export interface Slot extends Step {
  key: string;
}

/** As many of a list as the player's sheet is given to draw. */
const LISTED = 60;

let serial = 0;

function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The tracks of a release that play, by their place in it; `keep` is one of them whatever is said of it. */
const playable = (release: Release, keep: number) => release.tracks.map((_, i) => i).filter((i) => i === keep || release.tracks[i].playable);

export class Sequence {
  shuffle = false;
  repeat: RepeatMode = "off";
  /** What was asked for, its tracks in the order they come, and which of them the context is at. */
  private context: Release | null = null;
  private order: number[] = [];
  private at = 0;
  private queued: Slot[] = [];
  /** The queued track that is on, while one is: the context waits where it was. */
  private aside: Slot | null = null;

  /** What was asked for; null when nothing is loaded. */
  get from(): Release | null {
    return this.context;
  }

  /** The track that is on. */
  get current(): Step | null {
    if (this.aside) return this.aside;
    return this.context && this.order.length ? { release: this.context, index: this.order[this.at] } : null;
  }

  /** A new context: this release, from this track. What was queued stays queued. */
  load(release: Release, index: number) {
    const natural = playable(release, index);
    this.context = release;
    this.aside = null;
    this.order = this.shuffle ? [index, ...shuffled(natural.filter((i) => i !== index))] : natural;
    this.at = Math.max(0, this.order.indexOf(index));
  }

  /** Nothing is loaded and nothing queued; shuffle and repeat stay as they were set. */
  reset() {
    this.context = null;
    this.order = [];
    this.at = 0;
    this.queued = [];
    this.aside = null;
  }

  /** True when "next" has somewhere to go. */
  get canAdvance(): boolean {
    if (this.queued.length) return true;
    return this.context !== null && (this.at + 1 < this.order.length || (this.repeat === "all" && this.order.length > 0));
  }

  /**
   * Moves on, and says to what; null at the end. `ended`: the track played to its end by itself (a track that
   * repeats plays again), where a press of "next" always moves on.
   */
  advance(ended: boolean): Step | null {
    if (ended && this.repeat === "one") return this.current;
    const next = this.queued.shift();
    if (next) {
      this.aside = next;
      return next;
    }
    if (!this.context || !this.order.length) return null;
    if (this.at + 1 < this.order.length) this.at += 1;
    else if (this.repeat === "all") this.at = 0;
    else return null;
    this.aside = null;
    return this.current;
  }

  /** Moves back, and says to what; null when there is nothing before (the track then starts again). */
  back(): Step | null {
    // From a queued track: to the track the context was left at.
    if (this.aside) {
      this.aside = null;
      return this.current;
    }
    if (!this.context || !this.order.length) return null;
    if (this.at > 0) this.at -= 1;
    else if (this.repeat === "all") this.at = this.order.length - 1;
    else return null;
    return this.current;
  }

  /** Shuffles what is left of the context round the track it is at, or puts it back in its own order. */
  setShuffle(on: boolean) {
    this.shuffle = on;
    if (!this.context || !this.order.length) return;
    const now = this.order[this.at];
    const natural = playable(this.context, now);
    this.order = on ? [now, ...shuffled(natural.filter((i) => i !== now))] : natural;
    this.at = Math.max(0, this.order.indexOf(now));
  }

  /** Adds tracks of a release to the end of the queue. */
  enqueue(release: Release, indices: readonly number[]) {
    for (const index of indices) this.queued.push({ key: `q${++serial}`, release, index });
  }

  remove(key: string) {
    this.queued = this.queued.filter((s) => s.key !== key);
  }

  clear() {
    this.queued = [];
  }

  /** Goes straight to a queued track: what was queued ahead of it is passed over, as Spotify passes over it. */
  take(key: string): Step | null {
    const at = this.queued.findIndex((s) => s.key === key);
    if (at < 0) return null;
    const slot = this.queued[at];
    this.queued = this.queued.slice(at + 1);
    this.aside = slot;
    return slot;
  }

  /** Goes straight to one of the context's tracks that is still to come. The queue stays. */
  jump(index: number): Step | null {
    const at = this.order.indexOf(index);
    if (!this.context || at < 0) return null;
    this.at = at;
    this.aside = null;
    return this.current;
  }

  /** What the visitor queued, in order. */
  get queue(): readonly Slot[] {
    return this.queued;
  }

  /** The rest of the context, in the order it will play (keyed by each track's place in its release). */
  get rest(): Slot[] {
    const context = this.context;
    if (!context) return [];
    return this.order.slice(this.at + 1, this.at + 1 + LISTED).map((index) => ({ key: `c${index}`, release: context, index }));
  }
}
