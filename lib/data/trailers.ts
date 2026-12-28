import "server-only";
import { cacheLife } from "next/cache";
import type { Trailer } from "@/lib/api/contracts";
import { YOUTUBE } from "@/lib/api/endpoints";
import { candidates, foundFrom, idsOf, trailerFrom } from "@/lib/youtube/map";

/*
 * A soundtrack's trailer, from YouTube. Spotify has nothing of a film; YouTube's Data API v3 is asked, with the
 * site's own key (`YOUTUBE_API_KEY`: a Google Cloud project's API key, read here and never sent to a browser), by
 * the film's name, and nothing of the visitor goes with the question. One search a film (`search.list`, which a
 * project may make a hundred times a day), then one look at the few videos it chose (`videos.list`, a unit of the
 * day's ten thousand): lib/youtube/map.ts says which. A film's trailer is the same for whoever asks, so what is
 * found is kept like the shelf: a week before it is looked for again, two at most (profile `trailers`); no trailer,
 * three days (`trailersMissing`). YouTube's policies let an API's answers be kept 30 days. A failure is not kept: it
 * is thrown, and the next visit asks again.
 *
 * It is kept where every copy of the server finds it, on a host that has such a place (`use cache: remote`; in the
 * server's own memory otherwise, as the rest of lib/data is): a copy in each instance's memory goes with the
 * instance, and each new one would spend a search on a film already found.
 *
 * Out of quota or asked to slow down (403 `quotaExceeded`, `rateLimitExceeded`; 429), YouTube is left alone for an
 * hour, by every call of the process.
 */

const TIMEOUT_MS = 8000;
const QUIET_MS = 3_600_000;
/** How many videos a search brings back to choose from: YouTube's most. */
const SEARCHED = 50;

let quietUntil = 0;

/** The site has a key for YouTube's Data API: soundtracks' pages look for their films' trailers. */
export const trailersConfigured = () => Boolean(process.env.YOUTUBE_API_KEY?.trim());

/**
 * YouTube did not answer, or not with what was asked for. It is logged here, where it is known (an error thrown out
 * of a cached function reaches its caller without its message in a production build), never with the address, which
 * holds the key.
 */
class TrailerUnavailable extends Error {
  constructor(what: string, options?: { cause?: unknown }) {
    super(`YouTube ${what}`, options);
    this.name = "TrailerUnavailable";
    const cause = options?.cause;
    console.error(`[trailer] ${this.message}${cause instanceof Error ? `: ${cause.name}` : ""}`);
  }
}

/** Why YouTube refused, as its error says (`quotaExceeded`, `keyInvalid`, …): a word, never its message. */
async function reasonOf(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json();
    if (typeof body !== "object" || body === null || !("error" in body)) return "";
    const error = body.error;
    if (typeof error !== "object" || error === null || !("errors" in error) || !Array.isArray(error.errors)) return "";
    const first: unknown = error.errors[0];
    const reason = typeof first === "object" && first !== null && "reason" in first ? first.reason : "";
    return typeof reason === "string" && /^[A-Za-z]{1,40}$/.test(reason) ? reason : "";
  } catch {
    return "";
  }
}

/** One question to YouTube's Data API: its answer's body. Never tried twice. */
async function ask(url: string, query: Record<string, string | number>): Promise<unknown> {
  if (Date.now() < quietUntil) throw new TrailerUnavailable(`is left alone until ${new Date(quietUntil).toISOString()}`);
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key) throw new TrailerUnavailable("has no key here");
  const at = new URL(url);
  for (const [k, v] of Object.entries(query)) at.searchParams.set(k, String(v));
  at.searchParams.set("key", key);
  let res: Response;
  try {
    res = await fetch(at, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch (cause) {
    throw new TrailerUnavailable(`did not answer (GET ${at.pathname})`, { cause });
  }
  if (!res.ok) {
    const reason = await reasonOf(res);
    if (res.status === 429 || /quota|rateLimit/i.test(reason)) quietUntil = Date.now() + QUIET_MS;
    throw new TrailerUnavailable(`answered ${res.status}${reason ? ` ${reason}` : ""} (GET ${at.pathname})`);
  }
  try {
    const body: unknown = await res.json();
    return body;
  } catch (cause) {
    throw new TrailerUnavailable(`answered with what isn't JSON (GET ${at.pathname})`, { cause });
  }
}

/**
 * The trailer of a film, by its name (`film`, and `short`: its part before a colon), the studios its soundtrack
 * names (their keys, the likeliest first: lib/music/soundtrack.ts) and the soundtrack's year (0 when not known); null
 * when no studio's channel has one. Cached; throws when YouTube can't be asked.
 */
export async function getTrailer(film: string, short: string, studios: readonly string[], year: number): Promise<Trailer | null> {
  "use cache: remote";
  const found = foundFrom(await ask(YOUTUBE.search, { part: "snippet", type: "video", videoEmbeddable: "true", maxResults: SEARCHED, q: `${film} trailer` }));
  const best = candidates(found, { film, short, studios, year });
  const trailer = best.length ? trailerFrom(best, await ask(YOUTUBE.videos, { part: "snippet,status,contentDetails", id: idsOf(best) })) : null;
  // One of the two, and only one, each time: found, it is kept for long; not found, looked for again sooner.
  if (trailer) cacheLife("trailers");
  else cacheLife("trailersMissing");
  return trailer;
}
