import "server-only";
import type { SpotifyPaging, SpotifyTokens } from "./contracts";
import { ACCOUNTS, apiBaseFor, SPOTIFY_CLIENT_ID } from "./endpoints";
import { ApiError, backoff, problemOf, waitAsked, WAIT_AT_MOST } from "./errors";
import { keptOr, type KeepFor } from "./kept";

/*
 * The server's client for Spotify's Web API: every call to it goes through here. Each call has a timeout; GETs
 * that fail with no answer, a timeout, 429 or a 5xx are tried again (twice, backing off with jitter, as
 * `Retry-After` asks: Spotify rate-limits per app). A 429 also leaves its kind of request alone for as long as
 * `Retry-After` says, in every call of the process; one saying the app's quota is spent (a day's, on the Personal
 * tier), or asking for a longer wait than a page can give, is not tried again. A call carries a token: a
 * signed-in visitor's, or the app's own (`appToken`, the client-credentials grant). With no token it goes to the
 * stand-in (lib/mock-api).
 *
 * Callers that read what every visitor shares are `"use cache"` functions (lib/data), which keep what they make
 * in memory. What they read with the app's token (`appCaller`) is also kept on disk, so that a build or a restart
 * doesn't ask Spotify again for what it said a moment ago (lib/api/kept.ts).
 */

const TIMEOUT_MS = Number(process.env.SPOTIFY_API_TIMEOUT_MS) || 10_000;
const RETRIES = 2;
/** The most items a page may hold (`?limit=`). */
export const LIMIT_MAX = 50;

export type Query = Record<string, string | number | boolean | null | undefined>;

/**
 * Who is asking: a token (the visitor's or the app's), or `null` for the stand-in. `keep`: the cache profile whose
 * times the answers are kept on disk for, which only the app's own reads have (`appCaller`).
 */
export type Caller = { token: string | null; keep?: KeepFor };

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
 * `no-store`: while a build prerenders, Next.js otherwise writes each answer to `.next/cache/fetch-cache` under a
 * key that holds the token, which no later build has, and nothing deletes it there. What is kept is kept on
 * purpose, by lib/api/kept.ts.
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
/** A request's kind: its path with Spotify's ids (22 characters of base 62) folded. */
const kindOf = (path: string) => `GET ${path.replace(/\/[A-Za-z0-9]{22}(?=\/|$)/g, "/{id}")}`;

function headersFor(caller: Caller, json = false): HeadersInit {
  const h: Record<string, string> = { Accept: "application/json" };
  if (caller.token) h.Authorization = `Bearer ${caller.token}`;
  if (json) h["Content-Type"] = "application/json";
  return h;
}

/**
 * GET a resource. `null` for an empty answer (204: nothing is playing). Throws an `ApiError` otherwise. With
 * `caller.keep`, an answer kept on disk is used while it is fresh, and stands in while Spotify can't be asked.
 */
export async function apiGet<T>(path: string, caller: Caller, query?: Query): Promise<T | null> {
  const url = urlOf(path, caller, query);
  const asked = () => ask(path, url, caller);
  // The stand-in is the app itself: nothing of it is kept.
  const body = caller.keep && caller.token !== null ? await keptOr(url, caller.keep, asked) : await asked();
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
      const detail = `left alone until ${new Date(quiet.until).toISOString()}, as Spotify asked`;
      throw new ApiError(endpoint, { status: 429, title: "Too Many Requests", code: quiet.code, detail });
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
      failure = new ApiError(endpoint, await problemOf(res));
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
        console.error(`[api] ${failure.message} (attempt ${attempt})${until}`);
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

/** POSTs a form to Spotify's account service: a code or a refresh token for tokens. */
export async function tokenRequest(form: Record<string, string>, basicAuth?: string): Promise<SpotifyTokens> {
  const endpoint = "POST /api/token";
  let res: Response;
  try {
    res = await fetch(ACCOUNTS.token, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        ...(basicAuth ? { Authorization: `Basic ${basicAuth}` } : {}),
      },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (cause) {
    throw new ApiError(endpoint, { status: 0, title: isTimeout(cause) ? "Timed out" : "No response" }, { cause });
  }
  if (!res.ok) throw new ApiError(endpoint, await problemOf(res));
  const tokens = (await res.json()) as SpotifyTokens | null;
  if (!tokens || typeof tokens.access_token !== "string" || !tokens.access_token) {
    throw new ApiError(endpoint, { status: 502, title: "Malformed response", detail: "expected an access token" });
  }
  return tokens;
}

let app: { token: string; expiresAt: number } | null = null;
let appPending: Promise<string> | null = null;

/**
 * The app's own token (the client-credentials grant), for what every visitor sees. Kept in memory until a minute
 * before it expires; concurrent callers share one request.
 */
export async function appToken(): Promise<string> {
  if (app && app.expiresAt > Date.now()) return app.token;
  appPending ??= (async () => {
    try {
      const secret = process.env.SPOTIFY_CLIENT_SECRET ?? "";
      const basic = Buffer.from(`${SPOTIFY_CLIENT_ID}:${secret}`).toString("base64");
      const tokens = await tokenRequest({ grant_type: "client_credentials" }, basic);
      app = { token: tokens.access_token!, expiresAt: Date.now() + ((tokens.expires_in ?? 3600) - 60) * 1000 };
      return app.token;
    } finally {
      appPending = null;
    }
  })();
  return appPending;
}

/** The app itself, reading what every visitor shares: its answers are kept on disk for `keep`'s profile's times. */
export const appCaller = async (keep: KeepFor): Promise<Caller> => ({ token: await appToken(), keep });
