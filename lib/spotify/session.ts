import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { setTimeout as later } from "node:timers";
import { cookies } from "next/headers";
import type { SessionToken, SpotifyTokens } from "@/lib/api/contracts";
import { ACCOUNTS, SITE_API, SPOTIFY_CLIENT_ID } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { tokenRequest } from "@/lib/api/http";
import { originOf } from "@/lib/api/origin";

/*
 * A visitor's Spotify session, kept by the server. The sign-in is the authorization-code flow with PKCE (no
 * client secret). The refresh token lives in an httpOnly cookie and never reaches a script; the access token
 * (an hour's life) is in one too, and is handed to the browser only through GET /api/auth/token, for the Web
 * Playback SDK. Only route handlers call this: it sets cookies.
 *
 * A session lasts for as long as Spotify takes its refresh token: six months from the sign-in (docs/api.md,
 * "Signing in"). Short of the visitor logging out, and of Spotify turning their account itself away (GET
 * /api/me/library), nothing else ends it. An access token that is running out is renewed with the refresh token; a
 * renewal that can't be made just now (no answer, a rate limit, the app itself turned away) leaves the cookies as
 * they are, to be tried again. Only Spotify saying that the refresh token is no good (`invalid_grant`) ends a
 * session for want of a token, and only in GET /api/auth/token, which a page asks one request at a time: any other
 * route may be carrying cookies that a renewal has replaced since, and must not wipe the new ones because the old
 * ones failed.
 */

/** What the site asks a visitor to allow. The first three are what the Web Playback SDK needs to play at all. */
export const SCOPES = [
  "streaming",
  "user-read-email",
  "user-read-private",
  "user-library-read",
  "user-read-recently-played",
  "user-read-playback-state",
  "user-modify-playback-state",
] as const;

const COOKIE = { access: "mc_at", refresh: "mc_rt", pkce: "mc_pkce" } as const;
/** How long the refresh token's cookie lasts: as long as Spotify takes the token, six months from the sign-in. */
const REFRESH_DAYS = 180;
/** A token is handed out as it is until this long before its end, in ms: with less left, it is renewed first. */
const RENEW_WITHIN_MS = 30_000;
/** How long a renewal's answer is kept for a request that comes after it with the refresh token it spent, in ms. */
const RENEWAL_KEPT_MS = 60_000;

const b64url = (b: Buffer) => b.toString("base64url");

/** A fresh verifier, its S256 challenge, and a state to tie the answer to this browser. */
export function pkcePair() {
  const verifier = b64url(randomBytes(48));
  return { verifier, challenge: b64url(createHash("sha256").update(verifier).digest()), state: b64url(randomBytes(16)) };
}

/**
 * Where Spotify sends the visitor back. It must be registered in the Spotify app, exactly. `NEXT_PUBLIC_SITE_URL`
 * when set, else the address the visitor's browser used (lib/api/origin.ts).
 */
export function redirectUriFor(request: Request): string {
  const origin = (process.env.NEXT_PUBLIC_SITE_URL || originOf(request)).replace(/\/+$/, "");
  return `${origin}${SITE_API.callback}`;
}

export function authorizeUrl(redirectUri: string, challenge: string, state: string): string {
  const qs = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: redirectUri,
    code_challenge_method: "S256",
    code_challenge: challenge,
    state,
    scope: SCOPES.join(" "),
  });
  return `${ACCOUNTS.authorize}?${qs}`;
}

/** A path on this site to return to after signing in; anything else (another site's address) becomes "/". */
export const safeReturn = (path: string | null | undefined) => (path && /^\/(?![/\\])/.test(path) ? path : "/");

export async function rememberSignIn(state: string, verifier: string, returnTo: string, secure: boolean) {
  (await cookies()).set(COOKIE.pkce, `${state}.${verifier}.${encodeURIComponent(returnTo)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/api/auth",
    maxAge: 600,
  });
}

/** The sign-in this browser started, if `state` is its: the verifier and where to go back to. Used once. */
export async function recallSignIn(state: string): Promise<{ verifier: string; returnTo: string } | null> {
  const jar = await cookies();
  const raw = jar.get(COOKIE.pkce)?.value;
  jar.delete({ name: COOKIE.pkce, path: "/api/auth" });
  if (!raw) return null;
  // The state and the verifier are base64url, with no dot; the path may have some (encodeURIComponent keeps them).
  const [savedState, verifier, ...path] = raw.split(".");
  const returnTo = path.join(".");
  if (!savedState || !verifier || savedState !== state) return null;
  let back = "/";
  try {
    back = safeReturn(decodeURIComponent(returnTo));
  } catch {
    /* a mangled cookie goes home */
  }
  return { verifier, returnTo: back };
}

export const exchangeCode = (code: string, verifier: string, redirectUri: string) =>
  tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: SPOTIFY_CLIENT_ID, code_verifier: verifier });

/** A token as it is handed out: when it stops working by the server's clock, and how long that is from now. */
const sessionOf = (accessToken: string, expiresAt: number): SessionToken => ({ accessToken, expiresAt, lastsMs: Math.max(0, expiresAt - Date.now()) });

/**
 * Keeps a visitor's tokens: the access token until a minute before it expires, the refresh token for six months.
 * `at`: when Spotify gave them, which for a renewal's answer that is used again is a little while ago.
 */
export async function saveTokens(tokens: SpotifyTokens, secure: boolean, at = Date.now()): Promise<SessionToken> {
  const jar = await cookies();
  const life = Math.max(120, tokens.expires_in ?? 3600) - 60;
  const session = sessionOf(tokens.access_token ?? "", at + life * 1000);
  const maxAge = Math.max(1, Math.round(session.lastsMs / 1000));
  jar.set(COOKIE.access, `${session.expiresAt}.${session.accessToken}`, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge });
  // A refresh answers with a new refresh token only sometimes: the old one stays good otherwise.
  if (tokens.refresh_token) {
    jar.set(COOKIE.refresh, tokens.refresh_token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: REFRESH_DAYS * 86400 });
  }
  return session;
}

export async function clearTokens() {
  const jar = await cookies();
  jar.delete(COOKIE.access);
  jar.delete(COOKIE.refresh);
}

/** What a renewal brought, and when. */
interface Renewed {
  tokens: SpotifyTokens;
  at: number;
}

/**
 * The renewals under way and just made, by the refresh token each spends. Spotify may replace a refresh token as
 * it is used, and the old one then stops working: so two requests arriving together share one renewal, and one
 * that comes a little after, still carrying the old token (it left the browser before the answer set the new
 * cookies), is given the same answer. Kept for a minute, in this process's memory only; a renewal that failed is
 * forgotten at once, to be tried again.
 */
const renewals = new Map<string, Promise<Renewed>>();

/**
 * Until when Spotify's account service has asked not to be sent renewals (a 429's `Retry-After`), in ms since the
 * epoch. It limits the app, not one visitor: nobody's renewal is sent before then. Each process keeps its own, as
 * lib/api/http.ts does for the Web API.
 */
let renewalsLeftAlone = 0;

function renewal(refresh: string): Promise<Renewed> {
  let pending = renewals.get(refresh);
  if (!pending) {
    const left = renewalsLeftAlone - Date.now();
    if (left > 0) {
      const detail = `left alone until ${new Date(renewalsLeftAlone).toISOString()}, as Spotify asked`;
      return Promise.reject(new ApiError("POST /api/token", { status: 429, title: "Too Many Requests", detail }, { waitMs: left }));
    }
    const made = tokenRequest({ grant_type: "refresh_token", refresh_token: refresh, client_id: SPOTIFY_CLIENT_ID }).then((tokens) => ({
      tokens,
      at: Date.now(),
    }));
    const forget = () => {
      if (renewals.get(refresh) === made) renewals.delete(refresh);
    };
    // The timer keeps nothing running that would otherwise stop.
    made.then(
      () => later(forget, RENEWAL_KEPT_MS).unref(),
      (e: unknown) => {
        forget();
        if (e instanceof ApiError && e.status === 429 && e.waitMs) renewalsLeftAlone = Math.max(renewalsLeftAlone, Date.now() + e.waitMs);
      },
    );
    renewals.set(refresh, made);
    pending = made;
  }
  return pending;
}

/**
 * The visitor's access token. It is renewed first when it has less than `within` ms left to run (`Infinity`:
 * whatever it has left). Null when nobody is signed in, and when Spotify no longer takes their refresh token
 * (they removed the app, or its six months are over): `ends` then clears the cookies, which only GET
 * /api/auth/token asks for. A renewal that fails in any other way leaves the session alone: the token is handed
 * out as it is while it still works, and the failure is thrown once it doesn't.
 */
export async function visitorToken(secure: boolean, within = RENEW_WITHIN_MS, ends = false): Promise<SessionToken | null> {
  const jar = await cookies();
  // When it runs out, then the token, whole: Spotify doesn't say a token has no dot in it.
  const kept = jar.get(COOKIE.access)?.value ?? "";
  const dot = kept.indexOf(".");
  const expires = Number(kept.slice(0, dot));
  const access = dot > 0 ? kept.slice(dot + 1) : "";
  const left = access ? expires - Date.now() : 0;
  if (left > within) return sessionOf(access, expires);
  const works = left > RENEW_WITHIN_MS;
  const refresh = jar.get(COOKIE.refresh)?.value;
  // With nothing to renew it with, a token is good for as long as it has.
  if (!refresh || !SPOTIFY_CLIENT_ID) return works ? sessionOf(access, expires) : null;
  try {
    const { tokens, at } = await renewal(refresh);
    return await saveTokens(tokens, secure, at);
  } catch (e) {
    if (e instanceof ApiError && e.sessionEnded) {
      console.error(`[api] Spotify no longer takes the visitor's refresh token${ends ? ", who is signed out" : ""}: ${e.message}`);
      if (ends) await clearTokens();
      return null;
    }
    if (!works) throw e;
    console.error("[api] the visitor's token could not be renewed ahead of its end, and is used as it is:", e instanceof Error ? e.message : e);
    return sessionOf(access, expires);
  }
}

/** What a call is refused with when nobody is signed in: lib/spotify/command.ts says it as 401 `SIGNED_OUT`. */
const signedOut = () => new ApiError("the visitor's session", { status: 401, title: "Unauthorized", detail: "Not signed in with Spotify", code: "SIGNED_OUT" });

/**
 * Makes a call to Spotify with the visitor's token. A token that Spotify refuses (401) though it should still work
 * is renewed and the call made once more, as Spotify's guide to refreshing tokens asks. Refused again, with a
 * token it has only just given, it is Spotify that is out of order and not the session: that is thrown as a
 * failure to answer, not as a sign-out. Throws a 401 when nobody is signed in.
 */
export async function asVisitor<T>(secure: boolean, call: (token: string) => Promise<T>): Promise<T> {
  const session = await visitorToken(secure);
  if (!session) throw signedOut();
  try {
    return await call(session.accessToken);
  } catch (e) {
    if (!(e instanceof ApiError) || !e.unauthorized) throw e;
    const renewed = await visitorToken(secure, Infinity);
    if (!renewed) throw signedOut();
    const refused = (detail: string, cause: ApiError) => new ApiError(cause.endpoint, { status: 502, title: "Bad Gateway", detail }, { cause });
    // The renewal could not be made just now, and the token that came back is the one refused.
    if (renewed.accessToken === session.accessToken) throw refused("Spotify refuses the visitor's token, and gave no other", e);
    try {
      return await call(renewed.accessToken);
    } catch (again) {
      if (!(again instanceof ApiError) || !again.unauthorized) throw again;
      throw refused("Spotify refuses a token it has only just given", again);
    }
  }
}

/** Cookies are marked `Secure` wherever the site is served over https (not on http://127.0.0.1). */
export const isSecure = (request: Request) => redirectUriFor(request).startsWith("https://");
