import { NextResponse } from "next/server";
import { forgetWaits } from "@/lib/api/http";
import { exchangeCode, isSecure, recallSignIn, redirectUriFor, saveTokens } from "@/lib/spotify/session";

/*
 * GET /api/auth/callback?code=&state=: where Spotify sends the visitor back. The state must be the one this
 * browser was given; the code is exchanged for tokens (kept in httpOnly cookies), and the visitor returns to
 * the page they came from. That page reads `?spotify=` to say what happened: `connected`, `denied` or `failed`.
 * A sign-in that went through makes the server forget the waits Spotify asked for before it (lib/api/http.ts):
 * the visitor's library is asked of Spotify at once, as on any other day, and not refused on an old word.
 *
 * A sign-in that was started unseen (GET /api/auth/login?quiet=1) comes back here inside a frame of the page:
 * however it went, nothing is shown there, and the page asks GET /api/auth/token what came of it. Its code is
 * exchanged with the app's secret. It is not the visitor's doing, and leaves the waits as they are.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = new URL(redirectUriFor(request)).origin;
  const signIn = await recallSignIn(url.searchParams.get("state") ?? "");
  // Unseen: the sign-in has no verifier; and where nothing is known of the sign-in, as the browser says of a frame.
  const unseen = signIn ? signIn.verifier === null : request.headers.get("sec-fetch-dest") === "iframe";
  const back = (path: string, outcome: string) => {
    if (unseen) return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
    const to = new URL(path, origin);
    to.searchParams.set("spotify", outcome);
    return NextResponse.redirect(to);
  };

  if (!signIn) return back("/", "failed");
  const error = url.searchParams.get("error");
  if (error) {
    // Unseen, nobody pressed anything: it is Spotify that would not have the sign-in. It says `server_error` of one
    // made with the app's secret at a redirect address whose port the app has not registered.
    if (unseen) console.error(`[api] Spotify would not sign the visitor in again unseen: ${/^[a-z_]{1,40}$/.test(error) ? error : "for a reason it did not name plainly"}`);
    // Seen, the visitor pressed Cancel on Spotify's page.
    return back(signIn.returnTo, "denied");
  }
  const code = url.searchParams.get("code");
  if (!code) return back(signIn.returnTo, "failed");

  try {
    await saveTokens(await exchangeCode(code, signIn.verifier, redirectUriFor(request)), isSecure(request), signIn.verifier === null);
  } catch (e) {
    console.error("[api] the Spotify sign-in could not be completed:", e instanceof Error ? e.message : e);
    return back(signIn.returnTo, "failed");
  }
  if (!unseen) forgetWaits();
  return back(signIn.returnTo, "connected");
}
