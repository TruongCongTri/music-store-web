import type { ApiProblem, SpotifyErrorBody } from "./contracts";

type Problem = Partial<ApiProblem> & { status: number };

/**
 * The code given to Spotify's refusal of every call of an app whose owner has no Premium, which Spotify says only
 * in words (docs/api.md, "Seen on 25 December 2026").
 */
export const OWNER_PREMIUM_REQUIRED = "OWNER_PREMIUM_REQUIRED";

/** Whether Spotify's words are that refusal. */
export const saysOwnerPremium = (words: string | undefined) => !!words && /premium subscription required for the owner of the app/i.test(words);

/** Spotify's reason for a refusal: the one it gives, else the owner's missing Premium when its words say so. */
const reasonOf = (reason: string | undefined, words: string | undefined) => reason ?? (saysOwnerPremium(words) ? OWNER_PREMIUM_REQUIRED : undefined);

/**
 * A failed API call: what Spotify (or one of this site's routes) said, or what went wrong on the way
 * (`status` 0: no answer — offline, timed out, refused).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  /** The method and path that failed (no query string, which may carry personal data). */
  readonly endpoint: string;
  /** How long the answer asks to be left alone before asking again (`Retry-After`), in ms; undefined when it names no wait. */
  readonly waitMs: number | undefined;

  constructor(endpoint: string, problem: Problem, options?: { cause?: unknown; waitMs?: number }) {
    super(
      `${problem.title ?? "API request failed"} (${problem.status || "no response"}) — ${endpoint}${problem.detail ? `: ${problem.detail}` : ""}`,
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "ApiError";
    this.status = problem.status;
    this.code = problem.code;
    this.endpoint = endpoint;
    this.waitMs = options?.waitMs !== undefined && options.waitMs > 0 ? options.waitMs : undefined;
  }

  get notFound() {
    return this.status === 404;
  }

  /** The visitor's token is no longer good: they sign in again. */
  get unauthorized() {
    return this.status === 401;
  }

  /**
   * Spotify's account service no longer takes the visitor's refresh token (`invalid_grant`: it was spent, they
   * removed the app, or its six months are over). Asking again won't help: only signing in again does.
   */
  get sessionEnded() {
    return this.code === "invalid_grant";
  }

  /** Worth trying again: no answer, a timeout, rate limiting or a server error (not a bad request). */
  get retryable() {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }

  /** The app's quota for a while is spent (a Personal-tier app's, counted per item asked for): not to be tried again. */
  get quotaSpent() {
    return this.status === 429 && this.code === "QUOTA_EXCEEDED";
  }

  /**
   * Spotify turns away every call of the app until it sees that the app's owner has Premium (a Personal-tier app
   * needs it). The visitor's account has nothing to do with it. Spotify's own refusal, or a route of this site's
   * passing it on.
   */
  get ownerPremium() {
    return this.status === 403 && this.code === OWNER_PREMIUM_REQUIRED;
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

/** The longest plain-text body kept as a failure's detail: a line of explanation, not a page. */
const TEXT_DETAIL_MAX = 300;

/**
 * Reads an error response: a problem document (this site's routes), Spotify's `{ error: { status, message,
 * reason } }`, the account service's `{ error, error_description }`, or a short line of plain text. Failing
 * those, its status line.
 */
export async function problemOf(res: Response): Promise<Problem> {
  const fallback: Problem = { status: res.status, title: res.statusText || "Error" };
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("json")) {
    // Spotify says some refusals in plain text with no type at all: to every call of an app whose owner has no
    // Premium, "Active premium subscription required for the owner of the app…". Without it the log says "Forbidden".
    if (type && !type.startsWith("text/plain")) return fallback;
    const line = (await res.text().catch(() => "")).replace(/\s+/g, " ").trim();
    if (!line || line.length > TEXT_DETAIL_MAX || line.includes("<")) return fallback;
    return { ...fallback, detail: line, code: reasonOf(undefined, line) };
  }
  try {
    const body = (await res.json()) as SpotifyErrorBody & Partial<ApiProblem>;
    if (typeof body.title === "string") return { ...fallback, title: body.title, detail: body.detail, code: body.code };
    if (body.error && typeof body.error === "object") {
      return { ...fallback, detail: body.error.message, code: reasonOf(body.error.reason, body.error.message) };
    }
    if (typeof body.error === "string") return { ...fallback, detail: body.error_description, code: body.error };
    return fallback;
  } catch {
    return fallback;
  }
}

/** How long a `Retry-After` asks to wait, in ms (it gives seconds, or a date); NaN when there is none. */
export function waitAsked(retryAfter?: string | null): number {
  return retryAfter ? Number(retryAfter) * 1000 || Date.parse(retryAfter) - Date.now() : NaN;
}

/** The longest a call waits as `Retry-After` asks before it tries again. Asked to wait longer, it gives up. */
export const WAIT_AT_MOST = 8000;

/** How long to wait before try `attempt` (1, 2, …): exponential, with full jitter, capped; a `Retry-After` wins. */
export function backoff(attempt: number, retryAfter?: string | null, base = 300, cap = 4000): number {
  const after = waitAsked(retryAfter);
  if (after > 0) return Math.min(after, WAIT_AT_MOST);
  return Math.round(Math.random() * Math.min(cap, base * 2 ** (attempt - 1)));
}
