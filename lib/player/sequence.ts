import type { Release } from "@/lib/music/types";
import type { RepeatMode } from "./types";

/*
 * The order of play, kept here for both engines: one queue. A press of Play puts a track on and queues the tracks
 * that follow it on its release, to play next; a press to queue adds to the queue (at its end, or to play next);
 * whatever was queued before stays, behind. So what is listed as to come is all that will play, in that order, and
 * any of it can be taken out. Each track is asked of its engine by itself (lib/player/store.ts): the synthesiser
 * is given the next when one ends, and Spotify is handed it a little ahead.
 *
 * Shuffle puts an album's tracks in a random order where they stand in the queue: what one press queued stays
 * together, and a track queued by itself stays where it was put. With everything set to repeat, what has played
 * since a press of Play comes round again when the queue runs out; one track repeats only when it has played to its
 * own end, never when it is skipped. Back is to what was on before.
 */

/** A place in the order: a release, and which of its tracks (from 0). */
export interface Step {
  release: Release;
  index: number;
}

/**
 * A track in the order: `key` is its own, since a track may be queued twice, and `group` the press that queued it
 * (an album's tracks, queued together, are one group: they are listed together and can be taken out together).
 */
export interface Slot extends Step {
  key: string;
  group: string;
  /** Its turn among what its press queued: the order they go back to when shuffle is switched off. */
  no: number;
  /** A press of Play brought it, with the rest of its release: the same release, played again, takes its place. */
  rest?: true;
  /** Queued again, everything being set to repeat, for a round that hasn't begun: gone if that is switched off first. */
  again?: true;
}

/** How many of the tracks that were on are kept to go back to. */
const PAST_AT_MOST = 50;
/** How many tracks a round may come to, to be brought round again. */
const ROUND_AT_MOST = 500;

let serial = 0;

function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Each run of tracks that one press queued, changed by `change`; the runs stay where they stand. */
function byRuns(slots: readonly Slot[], change: (run: Slot[]) => Slot[]): Slot[] {
  const out: Slot[] = [];
  for (let from = 0; from < slots.length; ) {
    let to = from + 1;
    while (to < slots.length && slots[to].group === slots[from].group) to++;
    out.push(...change(slots.slice(from, to)));
    from = to;
  }
  return out;
}

/** Two places in the order are the same track. */
const same = (a: Step, b: Step) => a.release.tracks[a.index]?.uri === b.release.tracks[b.index]?.uri;

export class Sequence {
  shuffle = false;
  repeat: RepeatMode = "off";
  /** The track that is on. */
  private now: Slot | null = null;
  /** What is to come, in the order it will play. */
  private slots: Slot[] = [];
  /** What was on before, the oldest first: where Back goes. */
  private past: Slot[] = [];
  /** What has come on since a press of Play (or since the queue was started from nothing): what comes round again. */
  private round: Slot[] = [];

  /** The track that is on; null when nothing is loaded. */
  get current(): Slot | null {
    return this.now;
  }

  /** What is to come, in the order it will play. */
  get queue(): readonly Slot[] {
    return this.slots;
  }

  /** Something was on before the track that is. */
  get canBack(): boolean {
    return this.past.length > 0;
  }

  /** Nothing is loaded and nothing queued; shuffle and repeat stay as they were set. */
  reset() {
    this.now = null;
    this.slots = [];
    this.past = [];
    this.round = [];
  }

  /** One press's tracks, in the order given. */
  private make(release: Release, indices: readonly number[], rest = false): Slot[] {
    const group = `g${++serial}`;
    return indices.map((index) => ({ key: `q${++serial}`, group, no: ++serial, release, index, ...(rest ? { rest: true as const } : {}) }));
  }

  /**
   * A press of Play: this track comes on, and the tracks that follow it on its release are queued to play next,
   * ahead of whatever was queued. With shuffle on, all its other tracks are, in a random order; with everything set
   * to repeat, those before it follow those after. What an earlier press of Play queued of the same release goes:
   * it is asked for anew. Says what comes on, and what was queued behind it.
   */
  play(release: Release, index: number): { first: Slot; queued: Slot[] } {
    const others = release.tracks.map((_, i) => i).filter((i) => i !== index && release.tracks[i].playable);
    const after = others.filter((i) => i > index);
    const wanted = this.shuffle ? others : this.repeat === "all" ? [...after, ...others.filter((i) => i < index)] : after;
    const [first, ...made] = this.make(release, [index, ...wanted], true);
    const queued = this.shuffle ? shuffled(made) : made;
    this.slots = [...queued, ...this.slots.filter((s) => !(s.rest && s.release.id === release.id))];
    this.round = [];
    this.turnTo(first);
    return { first, queued };
  }

  /**
   * The queue started from nothing (a press to queue, with nothing on): the first of these tracks comes on, and the
   * others are queued behind it, ahead of whatever was still queued. Says what comes on, and what was queued.
   */
  begin(release: Release, indices: readonly number[]): { first: Slot; queued: Slot[] } | null {
    const [first, ...queued] = this.add(release, indices, true);
    if (!first) return null;
    this.slots = this.slots.filter((s) => s !== first);
    this.round = [];
    this.turnTo(first);
    return { first, queued };
  }

  /** Adds tracks of a release as one press's: at the queue's end, or (`next`) first, to play next. Says what was added. */
  add(release: Release, indices: readonly number[], next = false): Slot[] {
    const made = this.make(release, indices);
    const added = this.shuffle ? shuffled(made) : made;
    this.slots = next ? [...added, ...this.slots] : [...this.slots, ...added];
    return added;
  }

  /**
   * On to the queue's first, which leaves the queue: says what comes on, or null when nothing is queued. `ended`:
   * the track played to its own end, where one that is set to repeat plays again.
   */
  advance(ended = false): Slot | null {
    if (ended && this.repeat === "one" && this.now) return this.now;
    const [next, ...rest] = this.slots;
    if (!next) return null;
    this.slots = rest;
    this.turnTo(next);
    return next;
  }

  /** Back to what was on before: the track that is on goes back to the queue's head. Null when nothing was before it. */
  back(): Slot | null {
    const before = this.past.at(-1);
    if (!before) return null;
    this.past = this.past.slice(0, -1);
    if (this.now) this.slots = [this.now, ...this.slots];
    this.now = before;
    return before;
  }

  /** Goes straight to a queued track: it, and what was queued ahead of it, leave the queue. */
  take(key: string): Slot | null {
    const at = this.slots.findIndex((s) => s.key === key);
    if (at < 0) return null;
    const slot = this.slots[at];
    this.slots = this.slots.slice(at + 1);
    this.turnTo(slot);
    return slot;
  }

  /**
   * Takes a track out of the queue, or all of a press's tracks (`key` is then the press's); says what was taken
   * out. What is taken out does not come round again either.
   */
  remove(key: string): Slot[] {
    const gone = this.slots.filter((s) => s.key === key || s.group === key);
    if (!gone.length) return gone;
    this.slots = this.slots.filter((s) => !gone.includes(s));
    this.round = this.round.filter((r) => (this.now !== null && same(r, this.now)) || !gone.some((g) => same(g, r)));
    return gone;
  }

  /**
   * What presses of Play brought with them (the rest of their releases) goes from the queue: something else has
   * taken their place. What was queued by itself stays.
   */
  dropRest() {
    this.slots = this.slots.filter((s) => !s.rest);
    this.round = this.now ? [this.now] : [];
  }

  /** Takes everything out of the queue; says what was. What had played is not brought round again: the round starts over. */
  clear(): Slot[] {
    const gone = this.slots;
    this.slots = [];
    this.round = this.now ? [this.now] : [];
    return gone;
  }

  /**
   * Shuffle on: each album in the queue has its tracks in a random order; off: back in their own. `held`: how many
   * at the queue's head stay where they are (Spotify may have the first already).
   */
  setShuffle(on: boolean, held = 0) {
    this.shuffle = on;
    const rest = byRuns(this.slots.slice(held), (run) => (on ? shuffled(run) : [...run].sort((a, b) => a.no - b.no)));
    this.slots = [...this.slots.slice(0, held), ...rest];
  }

  /** What repeats. With everything, a queue that has run out is filled again now; without, what was queued for a round to come goes. */
  setRepeat(mode: RepeatMode) {
    this.repeat = mode;
    if (mode === "all") this.refill();
    else this.slots = this.slots.filter((s) => !s.again);
  }

  /** A track comes on: what was on is behind it, and it is one of the round. */
  private turnTo(slot: Slot) {
    if (this.now) this.past = [...this.past, this.now].slice(-PAST_AT_MOST);
    this.now = slot;
    // The round it was queued again for has begun: its tracks are simply queued now.
    if (slot.again) for (const s of [slot, ...this.slots]) delete s.again;
    if (!this.round.some((r) => same(r, slot))) this.round = [...this.round, slot].slice(-ROUND_AT_MOST);
    this.refill();
  }

  /**
   * With everything set to repeat, the queue never runs out: when its last track comes on, what has played this
   * round is queued again, in the order it played (each album anew at random, with shuffle on), as presses of its own.
   */
  private refill() {
    if (this.repeat !== "all" || this.slots.length || !this.now) return;
    const groups = new Map<string, string>();
    const again = this.round.map((s): Slot => {
      const group = groups.get(s.group) ?? `g${++serial}`;
      groups.set(s.group, group);
      return { ...s, key: `q${++serial}`, group, again: true };
    });
    this.slots = this.shuffle ? byRuns(again, shuffled) : again;
  }
}
