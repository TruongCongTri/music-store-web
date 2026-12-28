import { NextResponse } from "next/server";
import { forgetWaits } from "@/lib/api/http";
import { exchangeCode, isSecure, recallSignIn, redirectUriFor, saveTokens } from "@/lib/spotify/session";

/*
 * GET /api/auth/callback?code=&state=: where Spotify sends the visitor back. The state must be the one this
 * browser was given; the code is exchanged for tokens (kept in httpOnly cookies), and the visitor returns to
 * the page they came from. That page reads `?spotify=` to say what happened: `connected`, `denied` or `failed`.
 * A sign-in that went through makes the server forget the waits Spotify asked for before it (lib/api/http.ts):
 * the visitor's library is asked of Spotify at once, as on any other day, and not refused on an old word.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = new URL(redirectUriFor(request)).origin;
  const back = (path: string, outcome: string) => {
    const to = new URL(path, origin);
    to.searchParams.set("spotify", outcome);
    return NextResponse.redirect(to);
  };

  const signIn = await recallSignIn(url.searchParams.get("state") ?? "");
  if (!signIn) return back("/", "failed");
  // The visitor pressed Cancel on Spotify's page.
  if (url.searchParams.get("error")) return back(signIn.returnTo, "denied");
  const code = url.searchParams.get("code");
  if (!code) return back(signIn.returnTo, "failed");

  try {
    await saveTokens(await exchangeCode(code, signIn.verifier, redirectUriFor(request)), isSecure(request));
  } catch (e) {
    console.error("[api] the Spotify sign-in could not be completed:", e instanceof Error ? e.message : e);
    return back(signIn.returnTo, "failed");
  }
  forgetWaits();
  return back(signIn.returnTo, "connected");
}
