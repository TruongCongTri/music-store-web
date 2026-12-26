import { NextResponse } from "next/server";
import { signInConfigured } from "@/lib/api/endpoints";
import { originOf } from "@/lib/api/origin";
import { problem } from "@/lib/api/problem";
import { authorizeUrl, isSecure, pkcePair, redirectUriFor, rememberSignIn, safeReturn } from "@/lib/spotify/session";

/*
 * GET /api/auth/login?returnTo=/path: starts the Spotify sign-in (authorization code with PKCE). The verifier
 * and a state stay in an httpOnly cookie for ten minutes; the visitor goes to Spotify, and comes back to
 * /api/auth/callback.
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
  const { verifier, challenge, state } = pkcePair();
  await rememberSignIn(state, verifier, safeReturn(url.searchParams.get("returnTo")), isSecure(request));
  return NextResponse.redirect(authorizeUrl(redirectUriFor(request), challenge, state));
}
