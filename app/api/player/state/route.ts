import { connection } from "next/server";
import type { ApiItem, PlaybackInfo, SpotifyPlayback } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiGet } from "@/lib/api/http";
import { problem } from "@/lib/api/problem";
import { refusalOf, unavailable } from "@/lib/spotify/command";
import { playbackFrom } from "@/lib/spotify/map";
import { isSecure, visitorToken } from "@/lib/spotify/session";

const NO_STORE = { headers: { "Cache-Control": "private, no-store" } };

/*
 * GET /api/player/state: what the visitor's account is playing and on which of its devices, or null when nothing
 * is playing anywhere. The page asks while it follows another device than the browser's own player, which says
 * nothing of what plays elsewhere. A podcast's episode is asked for by name: without that Spotify leaves it out.
 * It belongs to one visitor: never cached, by the server or by anything in between.
 */
export async function GET(request: Request) {
  // One visitor's answer, made when they ask: never at build time.
  await connection();
  try {
    const session = await visitorToken(isSecure(request));
    if (!session) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
    const body = await apiGet<SpotifyPlayback>(API.me.player, { token: session.accessToken }, { additional_types: "episode" });
    return Response.json({ data: playbackFrom(body) } satisfies ApiItem<PlaybackInfo | null>, NO_STORE);
  } catch (e) {
    return refusalOf(e) ?? unavailable("the playback state could not be read", e);
  }
}
