import type { UpNext } from "./types";

/*
 * Spotify's list of what comes next, made sense of. Its Web API (GET /me/player/queue) and its player
 * (`track_window.next_tracks`, a couple of tracks) list what is in its queue (put there from here, or in another of
 * the visitor's Spotify apps) and then more of what it plays, with nothing to say where the one ends and the other
 * begins. The Web API gives about twenty at most, and fills out a short list: by starting it over, developers
 * report (Spotify's developer forum, read on 26 December 2026; its reference says neither), and, where it was asked
 * for one track by the track's own address, with that track over and over (ten of it with nothing queued, nine
 * behind what is queued: seen on 27 December 2026). It is also seconds behind its player: a track just added to the
 * queue was named by the player at once, and by this list two to five seconds later.
 */

/** A list that starts over from its head part-way, as Spotify fills out a short one: up to where it starts over. */
export function withoutPadding(list: readonly UpNext[]): UpNext[] {
  for (let k = 1; k < list.length; k++) {
    if (list[k].uri !== list[0].uri) continue;
    let again = true;
    for (let i = 0; k + i < list.length && again; i++) again = list[k + i].uri === list[i].uri;
    if (again) return list.slice(0, k);
  }
  return [...list];
}

/** What is in Spotify's queue, and what it lists after that. */
export interface SplitList {
  queued: UpNext[];
  rest: UpNext[];
}

/**
 * Spotify's list split into its queue and what comes after. `filler`: the track Spotify was last asked for by its
 * own address, where what plays was asked for here. Its list is then its queue and, after it, that track over and
 * over: the queue ends where that track first stands, and anything else from there on is neither (picks of
 * Spotify's own). A list without that track is of another moment (it runs seconds behind its player) and says
 * nothing: null. Where Spotify plays what wasn't asked for here (`filler` null), nothing tells where its queue ends:
 * only what this page put there (`ours`: the track it handed over, those taken out since), at the list's head,
 * counts as queued.
 */
export function splitListed(list: readonly UpNext[], ours: readonly string[], filler: string | null): SplitList | null {
  if (filler !== null) {
    const at = list.findIndex((t) => t.uri === filler);
    return at < 0 ? null : { queued: list.slice(0, at), rest: list.slice(at).filter((t) => t.uri !== filler) };
  }
  const all = withoutPadding(list);
  const mine = [...ours];
  let j = 0;
  for (; j < all.length; j++) {
    const found = mine.indexOf(all[j].uri);
    if (found < 0) break;
    mine.splice(found, 1);
  }
  return { queued: all.slice(0, j), rest: all.slice(j) };
}

/** A list without one of each of these tracks (each the first of its address). */
export function withoutEach(list: readonly UpNext[], uris: readonly string[]): UpNext[] {
  const gone = [...uris];
  return list.filter((t) => {
    const at = gone.indexOf(t.uri);
    if (at >= 0) gone.splice(at, 1);
    return at < 0;
  });
}
