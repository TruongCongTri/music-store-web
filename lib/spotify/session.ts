import "server-only";
import { createHash, randomBytes } from "node:crypto";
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
const REFRESH_DAYS = 60;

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

/** Keeps a visitor's tokens: the access token until a minute before it expires, the refresh token for two months. */
export async function saveTokens(tokens: SpotifyTokens, secure: boolean): Promise<SessionToken> {
  const jar = await cookies();
  const life = Math.max(120, tokens.expires_in ?? 3600) - 60;
  const session: SessionToken = { accessToken: tokens.access_token ?? "", expiresAt: Date.now() + life * 1000 };
  jar.set(COOKIE.access, `${session.expiresAt}.${session.accessToken}`, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: life });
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

/** One refresh per refresh token at a time: two requests arriving together must not both spend it. */
const refreshing = new Map<string, Promise<SpotifyTokens>>();

/**
 * The visitor's access token, refreshed if it has run out. Null when they aren't signed in, or when Spotify no
 * longer accepts their refresh token (they revoked the app): the cookies are then cleared.
 */
export async function visitorToken(secure: boolean): Promise<SessionToken | null> {
  const jar = await cookies();
  // When it runs out, then the token, whole: Spotify doesn't say a token has no dot in it.
  const kept = jar.get(COOKIE.access)?.value ?? "";
  const dot = kept.indexOf(".");
  const expires = Number(kept.slice(0, dot));
  const access = dot > 0 ? kept.slice(dot + 1) : "";
  if (access && expires - 30_000 > Date.now()) return { accessToken: access, expiresAt: expires };
  const refresh = jar.get(COOKIE.refresh)?.value;
  if (!refresh || !SPOTIFY_CLIENT_ID) return null;
  let pending = refreshing.get(refresh);
  if (!pending) {
    pending = tokenRequest({ grant_type: "refresh_token", refresh_token: refresh, client_id: SPOTIFY_CLIENT_ID }).finally(() =>
      refreshing.delete(refresh),
    );
    refreshing.set(refresh, pending);
  }
  try {
    return await saveTokens(await pending, secure);
  } catch (e) {
    // 400 `invalid_grant`: the refresh token is spent or revoked. Anything else (Spotify down) may pass.
    if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
      await clearTokens();
      return null;
    }
    throw e;
  }
}

/** Cookies are marked `Secure` wherever the site is served over https (not on http://127.0.0.1). */
export const isSecure = (request: Request) => redirectUriFor(request).startsWith("https://");
