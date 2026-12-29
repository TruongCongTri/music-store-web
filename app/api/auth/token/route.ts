import type { SessionAnswer } from "@/lib/api/contracts";
import { TOKEN_RENEWED_AHEAD_MS } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { problem, sameSite } from "@/lib/api/problem";
import { type Asked, isSecure, letAgain, visitorSession } from "@/lib/spotify/session";

/*
 * GET /api/auth/token: a short-lived Spotify access token for the Web Playback SDK, which runs in the browser
 * and has to be handed one; and the page's way of knowing that the visitor is signed in (`null` when nobody is:
 * no error, as most visitors aren't). The refresh token itself never leaves the server. Only this site's own
 * pages may ask.
 *
 * This is where a session is kept going. A token with less than `TOKEN_RENEWED_AHEAD_MS` left is renewed before
 * it is handed out, and the page asks again inside that time: so a token is renewed minutes before it would stop
 * working, while the one in use still plays. `?fresh=1` renews it whatever it has left: the page asks that when
 * Spotify's player, or another of this site's routes, has said that a token is no good. And it is the one place
 * where a session ends (lib/spotify/session.ts): when Spotify no longer takes the refresh token. Where the site has
 * the app's secret, the answer that ends a session also gives the page leave to ask for another unseen, once
 * (`again`; GET /api/auth/login?quiet=1).
 */
export async function GET(request: Request) {
  if (!sameSite(request)) return problem(403, "Forbidden", "Cross-site requests are refused", "CROSS_SITE");
  const fresh = new URL(request.url).searchParams.has("fresh");
  let asked: Asked;
  try {
    asked = await visitorSession(isSecure(request), fresh ? Infinity : TOKEN_RENEWED_AHEAD_MS, true);
  } catch (e) {
    console.error("[api] the visitor's token could not be renewed:", e instanceof Error ? e.message : e);
    return problem(502, "Bad Gateway", "Spotify did not answer", "SPOTIFY_UNAVAILABLE", isApiError(e) ? e.waitMs : undefined);
  }
  const again = asked.ended && (await letAgain(isSecure(request)));
  return Response.json({ data: asked.session, ...(again ? { again: true } : {}) } satisfies SessionAnswer, { headers: { "Cache-Control": "no-store" } });
}
