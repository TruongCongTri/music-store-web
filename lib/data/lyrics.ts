import "server-only";
import { cacheLife } from "next/cache";
import type { Lyrics } from "@/lib/api/contracts";
import { LYRICS } from "@/lib/api/endpoints";
import { lyricsFrom, nearestRecord, plainTitle } from "@/lib/lyrics/map";
import { SITE, SITE_URL } from "@/lib/site";

/*
 * A song's words. Spotify gives developers none (docs/api.md, "A song's words"), so they are asked of LRCLIB, a free
 * catalogue of lyrics kept by its users, by the track's title, its artist, its album and its length: nothing of
 * the visitor goes with the question. A track's words are the same for whoever asks, so they are cached like the
 * shelf: for a day when found (profile `lyrics`), for a quarter of an hour when not (`lyricsMissing`: LRCLIB may
 * find them meanwhile). A failure is not kept: it is thrown, and the next press asks again.
 *
 * LRCLIB asks its callers to say who they are (`User-Agent`: a name and an address), to go one request at a time,
 * and to wait as long as a 429's `Retry-After` says: it is then left alone for that long, by every call of the
 * process.
 */

const TIMEOUT_MS = 8000;
/** How long LRCLIB is left alone after a 429 that doesn't say: and the longest it is left alone whatever it says. */
const QUIET_MS = 60_000;
const QUIET_AT_MOST_MS = 600_000;
/** LRCLIB takes a track's length only between a second and an hour. */
const SECONDS_AT_MOST = 3600;

const version = process.env.npm_package_version;
const AGENT = `${SITE.name.replace(/\s+/g, "-")}${version ? `/${version}` : ""} (${SITE_URL})`;

let quietUntil = 0;

/**
 * LRCLIB did not answer, or not with what was asked for. It is logged here, where it is known: an error thrown out
 * of a cached function reaches its caller without its message in a production build.
 */
class LyricsUnavailable extends Error {
  constructor(what: string, options?: { cause?: unknown }) {
    super(`LRCLIB ${what}`, options);
    this.name = "LyricsUnavailable";
    const cause = options?.cause;
    console.error(`[lyrics] ${this.message}${cause instanceof Error ? `: ${cause.name}` : ""}`);
  }
}

/** One question to LRCLIB: its answer's body, or null for a 404 (it has no such track). Never tried twice. */
async function ask(url: string, query: Record<string, string | number>): Promise<unknown> {
  if (Date.now() < quietUntil) throw new LyricsUnavailable(`is left alone until ${new Date(quietUntil).toISOString()}, as it asked`);
  const at = new URL(url);
  for (const [k, v] of Object.entries(query)) at.searchParams.set(k, String(v));
  let res: Response;
  try {
    res = await fetch(at, { headers: { Accept: "application/json", "User-Agent": AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch (cause) {
    throw new LyricsUnavailable(`did not answer (GET ${at.pathname})`, { cause });
  }
  if (res.status === 404) return null;
  if (res.status === 429) {
    const asked = Number(res.headers.get("retry-after")) * 1000;
    quietUntil = Date.now() + Math.min(QUIET_AT_MOST_MS, asked > 0 ? asked : QUIET_MS);
  }
  if (!res.ok) throw new LyricsUnavailable(`answered ${res.status} (GET ${at.pathname})`);
  try {
    const body: unknown = await res.json();
    return body;
  } catch (cause) {
    throw new LyricsUnavailable(`answered with what isn't JSON (GET ${at.pathname})`, { cause });
  }
}

/**
 * A track's words, by how Spotify names it and how long it is (in seconds, 0 when unknown); null when LRCLIB has
 * none. Asked first for that very recording; failing that, for the song under its plain title, of which the record
 * nearest in length is taken, if one is within three seconds. Cached; throws when LRCLIB can't be asked.
 */
export async function getLyrics(title: string, artist: string, album: string, seconds: number): Promise<Lyrics | null> {
  "use cache";
  const timed = seconds >= 1 && seconds <= SECONDS_AT_MOST;
  const exact = await ask(LYRICS.get, { track_name: title, artist_name: artist, ...(album ? { album_name: album } : {}), ...(timed ? { duration: seconds } : {}) });
  // LRCLIB's shape is described in lib/api/contracts.ts: lib/lyrics/map.ts checks what it uses of an answer.
  let lyrics = lyricsFrom(exact);
  if (!lyrics) lyrics = lyricsFrom(nearestRecord(await ask(LYRICS.search, { track_name: plainTitle(title), artist_name: artist }), timed ? seconds : 0));
  // One of the two, and only one, each time: found, they are kept for long; not found, asked for again soon.
  if (lyrics) cacheLife("lyrics");
  else cacheLife("lyricsMissing");
  return lyrics;
}
