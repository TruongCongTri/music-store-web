import type { UpNext } from "./types";

/*
 * Spotify's list of what comes next, made sense of. Its Web API (GET /me/player/queue) and its player
 * (`track_window.next_tracks`, a couple of tracks) list what was queued (here, or in another of the visitor's
 * Spotify apps) and then the rest of what it plays from, with nothing to say where the one ends and the other
 * begins. Developers report that the Web API gives about twenty at most, and that it may fill out a short list by
 * starting it over (Spotify's developer forum, read on 26 December 2026; its reference says neither).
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

/** What was queued, the rest of what is played from, and whether the line between them was found for sure. */
export interface SplitList {
  queued: UpNext[];
  rest: UpNext[];
  sure: boolean;
}

/** How many tracks in a row must be the tracks to come of what is played from, for the rest to start there. */
const IN_A_ROW = 4;

/** The list, from `from`, goes as `expected` does, as far as either goes (and no further than IN_A_ROW). */
function goesOn(list: readonly UpNext[], from: number, expected: readonly string[]): boolean {
  for (let i = 0; i < IN_A_ROW && from + i < list.length && i < expected.length; i++) if (list[from + i].uri !== expected[i]) return false;
  return true;
}

/**
 * Spotify's list split into what was queued and the rest of what it plays from. `expected`: the rest of what it
 * plays from, in order, when that is known here (null while Spotify shuffles it); `context`: every track it plays
 * from; `ours`: tracks this page knows to be in Spotify's queue (the one it handed over, those taken out since).
 * Spotify plays its queue first, so what was queued leads the list; once what it plays from is over, it goes on
 * with picks of its own (its autoplay). With none of what it plays from in the list (a song, an album's last
 * track), nothing tells those picks from what was queued elsewhere: only what this page put there counts as queued.
 */
export function splitListed(list: readonly UpNext[], expected: readonly string[] | null, context: ReadonlySet<string>, ours: readonly string[]): SplitList {
  const all = withoutPadding(list);
  const mine = [...ours];
  const isMine = (uri: string) => {
    const at = mine.indexOf(uri);
    if (at >= 0) mine.splice(at, 1);
    return at >= 0;
  };
  // What this page put there leads, as far as it knows.
  let j = 0;
  while (j < all.length && isMine(all[j].uri)) j++;
  if (expected) {
    // In order: the rest starts where the tracks to come of what is played from do. That is looked for from the
    // list's head: what this page put there may be gone (Spotify may empty its queue when asked to play), and a
    // track taken out of the queue may be the very one to come next anyway.
    for (let k = 0; expected.length && k < all.length; k++) {
      if (goesOn(all, k, expected)) return { queued: all.slice(0, k), rest: all.slice(k), sure: true };
    }
    return { queued: all.slice(0, j), rest: all.slice(j), sure: false };
  }
  // Shuffled: what leads the list and is none of what is played from was queued, if some of that comes after it.
  let k = j;
  for (; k < all.length; k++) {
    if (isMine(all[k].uri)) continue;
    if (context.has(all[k].uri)) break;
  }
  if (k < all.length) return { queued: all.slice(0, k), rest: all.slice(k), sure: true };
  return { queued: all.slice(0, j), rest: all.slice(j), sure: false };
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
