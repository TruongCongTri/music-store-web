import { NextResponse } from "next/server";
import { signInConfigured } from "@/lib/api/endpoints";
import { originOf } from "@/lib/api/origin";
import { problem, sameSite } from "@/lib/api/problem";
import { authorizeUrl, isSecure, mayAgain, pkcePair, redirectUriFor, rememberSignIn, safeReturn } from "@/lib/spotify/session";

/*
 * GET /api/auth/login?returnTo=/path: starts the Spotify sign-in (authorization code with PKCE). The verifier
 * and a state stay in an httpOnly cookie for ten minutes; the visitor goes to Spotify, and comes back to
 * /api/auth/callback.
 *
 * GET /api/auth/login?quiet=1: a sign-in started unseen, in a frame of a page whose session Spotify has just ended
 * (lib/api/browser.ts). It is made with the app's secret and without PKCE: from such a one Spotify sends a visitor
 * who is still signed in to it, and still allows the app, straight back. Only this site's own page may start one,
 * and only with the leave GET /api/auth/token gave as it ended that session, which it gives only where the site
 * has the secret. 403 `NOT_AGAIN` otherwise.
 */
export async function GET(request: Request) {
  if (!signInConfigured()) {
    return problem(503, "Service Unavailable", "No Spotify app is configured (SPOTIFY_CLIENT_ID)", "SPOTIFY_NOT_CONFIGURED");
  }
  const url = new URL(request.url);
  // Spotify refuses `localhost` as a redirect address and takes the loopback IP: carry on from there, so the
  // cookies set now are the ones the way back finds.
  const here = new URL(originOf(request));
  if (here.hostname === "localhost" && !process.env.NEXT_PUBLIC_SITE_URL) {
    here.hostname = "127.0.0.1";
    return NextResponse.redirect(new URL(`${url.pathname}${url.search}`, here));
  }
  const quiet = url.searchParams.has("quiet");
  if (quiet && !(sameSite(request) && (await mayAgain()))) return problem(403, "Forbidden", "No session has just ended here", "NOT_AGAIN");
  const { verifier, challenge, state } = pkcePair();
  await rememberSignIn(state, quiet ? null : verifier, safeReturn(url.searchParams.get("returnTo")), isSecure(request));
  return NextResponse.redirect(authorizeUrl(redirectUriFor(request), quiet ? null : challenge, state));
}
