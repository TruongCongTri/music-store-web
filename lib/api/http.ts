import "server-only";
import type { SpotifyPaging, SpotifyTokens } from "./contracts";
import { ACCOUNTS, apiBaseFor } from "./endpoints";
import { ApiError, backoff, problemOf, waitAsked, WAIT_AT_MOST } from "./errors";

/*
 * The server's client for Spotify's Web API: every call to it goes through here. Each call has a timeout; GETs
 * that fail with no answer, a timeout, 429 or a 5xx are tried again (twice, backing off with jitter, as
 * `Retry-After` asks: Spotify rate-limits per app). A 429 also leaves its kind of request alone for as long as
 * `Retry-After` says, in every call of the process, until somebody signs in; one saying the app's quota is spent
 * (a day's, on the Personal tier), or asking for a longer wait than a page can give, is not tried again. A call
 * to Spotify carries a signed-in visitor's token; one with no token goes to the stand-in (lib/mock-api), which is
 * the shop's own shelf.
 *
 * Callers that read what every visitor shares (the stand-in's shelf and artists) are `"use cache"` functions
 * (lib/data), which keep what they make in memory. Nothing read with a visitor's token is kept.
 */

const TIMEOUT_MS = Number(process.env.SPOTIFY_API_TIMEOUT_MS) || 10_000;
const RETRIES = 2;
/** The most items a page may hold (`?limit=`). */
export const LIMIT_MAX = 50;

export type Query = Record<string, string | number | boolean | null | undefined>;

/** Who is asking: a signed-in visitor's token, or `null` for the stand-in. */
export type Caller = { token: string | null };

function urlOf(path: string, caller: Caller, query?: Query): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null || v === "") continue;
    qs.set(k, String(v));
  }
  const s = qs.toString();
  return `${apiBaseFor(caller.token === null)}${path}${s ? `?${s}` : ""}`;
}

/**
 * A call without a token goes to the stand-in backend in this app; any other is the network. The signal is
 * handed to `fetch` beside the address, never inside a `Request`: only so does Next.js leave the call out of its
 * sharing of one answer between equal GETs of a render, which would hand a second try the failure it is retrying.
 * `no-store`: what a visitor's token reads is theirs alone, and no cache of Next.js's is to keep it.
 */
async function send(url: string, init: RequestInit, caller: Caller): Promise<Response> {
  if (caller.token !== null) return fetch(url, { ...init, cache: "no-store" });
  const { mockFetch } = await import("@/lib/mock-api");
  return mockFetch(new Request(url, init));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isTimeout = (e: unknown) => e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError");

/**
 * The kinds of request Spotify has asked to be left alone (a 429's `Retry-After`): until when, in ms since the
 * epoch, and the refusal's code. An id in the path stands for any (`GET /albums/{id}`): a quota counts a kind of
 * request, not one item. Each process keeps its own, as it keeps its own cache.
 */
const leftAlone = new Map<string, { until: number; code: string | undefined }>();

/**
 * Forgets every wait Spotify has asked for: somebody has just signed in, and what is asked for them next goes to
 * Spotify as on any other day. A wait that still holds is answered again, with the same end as Spotify has been
 * seen to give each time it is asked (docs/api.md), and is kept again.
 */
export function forgetWaits() {
  leftAlone.clear();
}

/** A request's kind: its path with Spotify's ids (22 characters of base 62) folded. */
const kindOf = (path: string) => `GET ${path.replace(/\/[A-Za-z0-9]{22}(?=\/|$)/g, "/{id}")}`;

/**
 * Spotify's reason for a refusal, as the log says it: `[QUOTA_EXCEEDED]` is the developer account's quota spent,
 * a 429 without a reason a rate limit (docs/api.md). Only a code's own characters are printed.
 */
const reasonSaid = (code: string | undefined) => (code && /^[\w.-]{1,64}$/.test(code) ? ` [${code}]` : "");

function headersFor(caller: Caller, json = false): HeadersInit {
  const h: Record<string, string> = { Accept: "application/json" };
  if (caller.token) h.Authorization = `Bearer ${caller.token}`;
  if (json) h["Content-Type"] = "application/json";
  return h;
}

/** GET a resource. `null` for an empty answer (204: nothing is playing). Throws an `ApiError` otherwise. */
export async function apiGet<T>(path: string, caller: Caller, query?: Query): Promise<T | null> {
  const body = await ask(path, urlOf(path, caller, query), caller);
  // Spotify's shape as lib/api/contracts.ts describes it: lib/spotify/map.ts checks what it uses.
  return body as T | null;
}

/** Asks Spotify (or the stand-in), trying again as the header comment says. */
async function ask(path: string, url: string, caller: Caller): Promise<object | null> {
  const endpoint = `GET ${path}`;
  const kind = kindOf(path);
  for (let attempt = 1; ; attempt++) {
    // Left alone for longer than a page can wait, it isn't asked at all; a short wait is waited out.
    const quiet = leftAlone.get(kind);
    const left = quiet ? quiet.until - Date.now() : 0;
    if (quiet && left > WAIT_AT_MOST) {
      const detail = `left alone until ${new Date(quiet.until).toISOString()}, as Spotify asked${reasonSaid(quiet.code)}`;
      throw new ApiError(endpoint, { status: 429, title: "Too Many Requests", code: quiet.code, detail }, { waitMs: left });
    }
    if (left > 0) await sleep(left);
    let failure: ApiError;
    let retryAfter: string | null = null;
    try {
      const res = await send(url, { headers: headersFor(caller), signal: AbortSignal.timeout(TIMEOUT_MS) }, caller);
      if (res.status === 204) return null;
      if (res.ok) {
        const body: unknown = await res.json();
        if (!body || typeof body !== "object") {
          throw new ApiError(endpoint, { status: 502, title: "Malformed response", detail: "expected a JSON object" });
        }
        return body;
      }
      retryAfter = res.headers.get("retry-after");
      failure = new ApiError(endpoint, await problemOf(res), { waitMs: waitAsked(retryAfter) });
    } catch (cause) {
      if (cause instanceof ApiError) throw cause;
      failure = new ApiError(endpoint, { status: 0, title: isTimeout(cause) ? "Timed out" : "No response" }, { cause });
    }
    const wait = failure.status === 429 ? waitAsked(retryAfter) : NaN;
    if (wait > 0) {
      const until = Math.max(leftAlone.get(kind)?.until ?? 0, Date.now() + wait);
      leftAlone.set(kind, { until, code: failure.code });
    }
    // A spent quota is not tried again (Spotify asks that, and says when in `Retry-After`); nor is a longer wait.
    if (!failure.retryable || attempt > RETRIES || failure.quotaSpent || wait > WAIT_AT_MOST) {
      // A missing item and a signed-out visitor are ordinary; anything else is worth a line in the log.
      if (!failure.notFound && !failure.unauthorized) {
        const until = wait > WAIT_AT_MOST ? `; ${kind} is left alone until ${new Date(Date.now() + wait).toISOString()}` : "";
        console.error(`[api] ${failure.message}${reasonSaid(failure.code)} (attempt ${attempt})${until}`);
      }
      throw failure;
    }
    await sleep(backoff(attempt, retryAfter));
  }
}

/** A resource, or null when there is none (404). */
export async function apiGetOrNull<T>(path: string, caller: Caller, query?: Query): Promise<T | null> {
  try {
    return await apiGet<T>(path, caller, query);
  } catch (e) {
    if (e instanceof ApiError && e.notFound) return null;
    throw e;
  }
}

/**
 * A list, page after page (`limit` and `offset`), the largest pages Spotify gives: `LIMIT_MAX`, or the list's
 * own smaller most (`limit`). At most `maxPages`: past that the rest is left out (a library of thousands is not
 * a shelf).
 */
export async function apiAll<T>(path: string, caller: Caller, maxPages = 4, query: Query = {}, limit = LIMIT_MAX): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const body = await apiGet<SpotifyPaging<T>>(path, caller, { ...query, limit, offset: page * limit });
    const items = Array.isArray(body?.items) ? body.items : [];
    all.push(...items);
    if (!body?.next || items.length < limit) break;
  }
  return all;
}

/** A command (the player's), with or without a body. Not retried: a second "play" would restart the song. */
async function command(method: "PUT" | "POST", path: string, caller: Caller, query: Query, body?: unknown): Promise<void> {
  const endpoint = `${method} ${path}`;
  let res: Response;
  try {
    res = await send(
      urlOf(path, caller, query),
      {
        method,
        headers: headersFor(caller, body !== undefined),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      caller,
    );
  } catch (cause) {
    throw new ApiError(endpoint, { status: 0, title: isTimeout(cause) ? "Timed out" : "No response" }, { cause });
  }
  if (!res.ok) throw new ApiError(endpoint, await problemOf(res));
}

/** PUT a command: start playing, shuffle, repeat. What Spotify reads from the address alone goes without a body. */
export const apiPut = (path: string, caller: Caller, query: Query, body?: unknown) => command("PUT", path, caller, query, body);

/** POST a command: a track for the queue, named in the address. */
export const apiPost = (path: string, caller: Caller, query: Query, body?: unknown) => command("POST", path, caller, query, body);

/**
 * POSTs a form to Spotify's account service: a code or a refresh token for tokens. `basic`: the app's own
 * credentials for the `Authorization` header, for a sign-in made with the app's secret (one started unseen) and
 * the renewals of its session; a PKCE sign-in sends none, and names the app in the form.
 */
export async function tokenRequest(form: Record<string, string>, basic?: string): Promise<SpotifyTokens> {
  const endpoint = "POST /api/token";
  let res: Response;
  try {
    res = await fetch(ACCOUNTS.token, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", ...(basic ? { Authorization: `Basic ${basic}` } : {}) },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (cause) {
    throw new ApiError(endpoint, { status: 0, title: isTimeout(cause) ? "Timed out" : "No response" }, { cause });
  }
  if (!res.ok) throw new ApiError(endpoint, await problemOf(res), { waitMs: waitAsked(res.headers.get("retry-after")) });
  const tokens = (await res.json()) as SpotifyTokens | null;
  if (!tokens || typeof tokens.access_token !== "string" || !tokens.access_token) {
    throw new ApiError(endpoint, { status: 502, title: "Malformed response", detail: "expected an access token" });
  }
  return tokens;
}
