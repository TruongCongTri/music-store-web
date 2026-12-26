import type { ApiItem, SessionToken } from "@/lib/api/contracts";
import { problem, sameSite } from "@/lib/api/problem";
import { isSecure, visitorToken } from "@/lib/spotify/session";

/*
 * GET /api/auth/token: a short-lived Spotify access token for the Web Playback SDK, which runs in the browser
 * and has to be handed one. Refreshed here when it has run out; the refresh token itself never leaves the
 * server. Only this site's own pages may ask.
 */
export async function GET(request: Request) {
  if (!sameSite(request)) return problem(403, "Forbidden", "Cross-site requests are refused", "CROSS_SITE");
  let session: SessionToken | null;
  try {
    session = await visitorToken(isSecure(request));
  } catch (e) {
    console.error("[api] the visitor's token could not be refreshed:", e instanceof Error ? e.message : e);
    return problem(502, "Bad Gateway", "Spotify did not answer", "SPOTIFY_UNAVAILABLE");
  }
  if (!session) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
  return Response.json({ data: session } satisfies ApiItem<SessionToken>, { headers: { "Cache-Control": "no-store" } });
}
