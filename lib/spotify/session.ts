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
 *
 * A session that Spotify has ended can be asked for again without the visitor, where the site is given the app's
 * client secret (`SPOTIFY_CLIENT_SECRET`). From a sign-in made with the secret and without PKCE, Spotify sends a
 * browser that is still signed in to it, and still allows the app, straight back; every PKCE one it stops at its
 * own page for an "Agree" (both seen on 29 December 2026: docs/api.md, "Spotify's rules this is built to"). The
 * token route gives the page leave to try, once (`letAgain`), and the page does so in a frame nobody sees
 * (lib/api/browser.ts). Only that sign-in uses the secret, and the renewals of the session it makes. The one a
 * visitor starts with **Log in** is PKCE whatever is set: Spotify takes a sign-in made with the secret only at a
 * redirect address the app has registered exactly, its port included, and a PKCE one at any port of a loopback
 * address.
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

const COOKIE = { access: "mc_at", refresh: "mc_rt", pkce: "mc_pkce", again: "mc_again" } as const;
/**
 * How long the refresh token's cookie lasts: longer than the six months Spotify takes the token for, so that the
 * end of those is Spotify's to say (`invalid_grant`), and not a cookie's that has gone without a word. A browser
 * keeps no cookie for more than 400 days.
 */
const REFRESH_DAYS = 400;
/** How long the leave to sign in again unseen lasts, in seconds: time enough for the page to start that sign-in. */
const AGAIN_FOR_S = 120;
/** A token is handed out as it is until this long before its end, in ms: with less left, it is renewed first. */
const RENEW_WITHIN_MS = 30_000;
/** How long a renewal's answer is kept for a request that comes after it with the refresh token it spent, in ms. */
const RENEWAL_KEPT_MS = 60_000;

/** The Spotify app's client secret, where the site is given one. Read here and nowhere else: it never leaves the server. */
const CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET?.trim() ?? "";
/** Spotify has turned that secret away (a wrong one, or another app's): no session is asked for again until the server starts again. */
let secretRefused = false;
/** Whether the site has a secret that Spotify takes: a session that Spotify ends can then be asked for again unseen. */
const hasSecret = () => CLIENT_SECRET !== "" && !secretRefused;
/** The app's own credentials, as the account service takes them in an `Authorization: Basic` header. */
const credentials = () => Buffer.from(`${SPOTIFY_CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
/** What a refresh token's cookie begins with when the token was given to the app's secret: renewing it takes the secret too. */
const WITH_SECRET = "secret.";
/** A refresh token out of its cookie, and whether renewing it takes the app's secret. */
const refreshOf = (kept: string) => (kept.startsWith(WITH_SECRET) ? { refresh: kept.slice(WITH_SECRET.length), withSecret: true } : { refresh: kept, withSecret: false });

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

/**
 * Spotify's sign-in address. `challenge`: the PKCE challenge; null for the sign-in started unseen, which is made
 * with the app's secret and none.
 */
export function authorizeUrl(redirectUri: string, challenge: string | null, state: string): string {
  const pkce: Record<string, string> = challenge === null ? {} : { code_challenge_method: "S256", code_challenge: challenge };
  const qs = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: redirectUri,
    ...pkce,
    state,
    scope: SCOPES.join(" "),
  });
  return `${ACCOUNTS.authorize}?${qs}`;
}

/** A path on this site to return to after signing in; anything else (another site's address) becomes "/". */
export const safeReturn = (path: string | null | undefined) => (path && /^\/(?![/\\])/.test(path) ? path : "/");

/** `verifier`: the PKCE verifier; null for a sign-in started unseen, whose code is exchanged with the app's secret. */
export async function rememberSignIn(state: string, verifier: string | null, returnTo: string, secure: boolean) {
  (await cookies()).set(COOKIE.pkce, `${state}.${verifier ?? ""}.${encodeURIComponent(returnTo)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/api/auth",
    maxAge: 600,
  });
}

/**
 * The sign-in this browser started, if `state` is its: the verifier and where to go back to. Used once. No verifier
 * (null): it was started unseen, for a page whose session Spotify had ended (GET /api/auth/login?quiet=1).
 */
export async function recallSignIn(state: string): Promise<{ verifier: string | null; returnTo: string } | null> {
  const jar = await cookies();
  const raw = jar.get(COOKIE.pkce)?.value;
  jar.delete({ name: COOKIE.pkce, path: "/api/auth" });
  if (!raw) return null;
  // The state and the verifier are base64url, with no dot; the path may have some (encodeURIComponent keeps them).
  const [savedState, verifier, ...path] = raw.split(".");
  const returnTo = path.join(".");
  if (!savedState || verifier === undefined || savedState !== state) return null;
  // No verifier: its code is exchanged with the app's secret, which the site must still have.
  if (!verifier && !CLIENT_SECRET) return null;
  let back = "/";
  try {
    back = safeReturn(decodeURIComponent(returnTo));
  } catch {
    /* a mangled cookie goes home */
  }
  return { verifier: verifier || null, returnTo: back };
}

/**
 * Exchanges a sign-in's code for tokens: with its verifier (PKCE), or with the app's secret where it had none (one
 * started unseen). A secret that Spotify turns away gives no more leave to start such a sign-in (`letAgain`).
 */
export async function exchangeCode(code: string, verifier: string | null, redirectUri: string): Promise<SpotifyTokens> {
  const grant = { grant_type: "authorization_code", code, redirect_uri: redirectUri };
  if (verifier !== null) return tokenRequest({ ...grant, client_id: SPOTIFY_CLIENT_ID, code_verifier: verifier });
  try {
    return await tokenRequest(grant, credentials());
  } catch (e) {
    if (e instanceof ApiError && e.code === "invalid_client") {
      secretRefused = true;
      console.error("[api] Spotify turns the app's client secret away (SPOTIFY_CLIENT_SECRET): no session is asked for again unseen until it is put right and the server started again");
    }
    throw e;
  }
}

/** A token as it is handed out: when it stops working by the server's clock, and how long that is from now. */
const sessionOf = (accessToken: string, expiresAt: number): SessionToken => ({ accessToken, expiresAt, lastsMs: Math.max(0, expiresAt - Date.now()) });

/**
 * Keeps a visitor's tokens: the access token until a minute before it expires, the refresh token for as long as a
 * browser keeps a cookie (Spotify takes it for six months). `withSecret`: they were given to the app's secret,
 * which the refresh token's cookie then says, for its renewals. `at`: when Spotify gave them, which for a
 * renewal's answer that is used again is a little while ago.
 */
export async function saveTokens(tokens: SpotifyTokens, secure: boolean, withSecret: boolean, at = Date.now()): Promise<SessionToken> {
  const jar = await cookies();
  const life = Math.max(120, tokens.expires_in ?? 3600) - 60;
  const session = sessionOf(tokens.access_token ?? "", at + life * 1000);
  const maxAge = Math.max(1, Math.round(session.lastsMs / 1000));
  jar.set(COOKIE.access, `${session.expiresAt}.${session.accessToken}`, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge });
  // A refresh answers with a new refresh token only sometimes: the old one stays good otherwise.
  if (tokens.refresh_token) {
    jar.set(COOKIE.refresh, `${withSecret ? WITH_SECRET : ""}${tokens.refresh_token}`, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: REFRESH_DAYS * 86400 });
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

function renewal(refresh: string, withSecret: boolean): Promise<Renewed> {
  let pending = renewals.get(refresh);
  if (!pending) {
    const left = renewalsLeftAlone - Date.now();
    if (left > 0) {
      const detail = `left alone until ${new Date(renewalsLeftAlone).toISOString()}, as Spotify asked`;
      return Promise.reject(new ApiError("POST /api/token", { status: 429, title: "Too Many Requests", detail }, { waitMs: left }));
    }
    const grant = { grant_type: "refresh_token", refresh_token: refresh };
    const made = (withSecret ? tokenRequest(grant, credentials()) : tokenRequest({ ...grant, client_id: SPOTIFY_CLIENT_ID })).then((tokens) => ({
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

/** What asking for the visitor's token came to. */
export interface Asked {
  /** The token; null when nobody is signed in (any more). */
  session: SessionToken | null;
  /** A session that was here is over: Spotify has turned its refresh token away. */
  ended: boolean;
}

/**
 * The visitor's access token. It is renewed first when it has less than `within` ms left to run (`Infinity`:
 * whatever it has left). None when nobody is signed in, and when Spotify no longer takes their refresh token
 * (they removed the app, or its six months are over: `ended`): `ends` then clears the cookies, which only GET
 * /api/auth/token asks for. A renewal that fails in any other way leaves the session alone: the token is handed
 * out as it is while it still works, and the failure is thrown once it doesn't.
 */
export async function visitorSession(secure: boolean, within = RENEW_WITHIN_MS, ends = false): Promise<Asked> {
  const jar = await cookies();
  // When it runs out, then the token, whole: Spotify doesn't say a token has no dot in it.
  const kept = jar.get(COOKIE.access)?.value ?? "";
  const dot = kept.indexOf(".");
  const expires = Number(kept.slice(0, dot));
  const access = dot > 0 ? kept.slice(dot + 1) : "";
  const left = access ? expires - Date.now() : 0;
  if (left > within) return { session: sessionOf(access, expires), ended: false };
  const works = left > RENEW_WITHIN_MS;
  const cookie = jar.get(COOKIE.refresh)?.value;
  // With nothing to renew it with, a token is good for as long as it has.
  if (!cookie || !SPOTIFY_CLIENT_ID) return { session: works ? sessionOf(access, expires) : null, ended: false };
  const { refresh, withSecret } = refreshOf(cookie);
  if (withSecret && !CLIENT_SECRET) {
    // Made with the app's secret, which the site no longer has: nothing can renew it, so it is over.
    console.error(`[api] the visitor's session was made with a client secret, and the site has none now (SPOTIFY_CLIENT_SECRET)${ends ? ": they are signed out" : ""}`);
    if (ends) await clearTokens();
    return { session: null, ended: true };
  }
  try {
    const { tokens, at } = await renewal(refresh, withSecret);
    return { session: await saveTokens(tokens, secure, withSecret, at), ended: false };
  } catch (e) {
    if (e instanceof ApiError && e.sessionEnded) {
      console.error(`[api] Spotify no longer takes the visitor's refresh token${ends ? ", who is signed out" : ""}: ${e.message}`);
      if (ends) await clearTokens();
      return { session: null, ended: true };
    }
    if (!works) throw e;
    console.error("[api] the visitor's token could not be renewed ahead of its end, and is used as it is:", e instanceof Error ? e.message : e);
    return { session: sessionOf(access, expires), ended: false };
  }
}

/** The visitor's access token, as `visitorSession` has it, for what only makes calls with it. */
export const visitorToken = async (secure: boolean, within = RENEW_WITHIN_MS): Promise<SessionToken | null> => (await visitorSession(secure, within)).session;

/**
 * A session has just been ended by Spotify: whether the page may ask for another unseen. It may once, and only
 * where the site has the app's secret (from a PKCE sign-in Spotify sends nobody straight back). The leave is a
 * cookie that lasts two minutes and that GET /api/auth/login?quiet=1 uses up (`mayAgain`): so no page can start
 * such a sign-in for a visitor who has logged out, or who never logged in.
 */
export async function letAgain(secure: boolean): Promise<boolean> {
  if (!hasSecret()) return false;
  (await cookies()).set(COOKIE.again, "1", { httpOnly: true, sameSite: "lax", secure, path: "/api/auth", maxAge: AGAIN_FOR_S });
  return true;
}

/** Whether a sign-in unseen may start: the token route has just given this browser leave. Used once. */
export async function mayAgain(): Promise<boolean> {
  const jar = await cookies();
  const leave = jar.get(COOKIE.again)?.value === "1";
  jar.delete({ name: COOKIE.again, path: "/api/auth" });
  return leave && hasSecret();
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
