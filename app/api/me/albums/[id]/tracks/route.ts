import { connection } from "next/server";
import type { ApiItem, TracksPage } from "@/lib/api/contracts";
import { isApiError } from "@/lib/api/errors";
import { problem } from "@/lib/api/problem";
import { readAlbumTracks } from "@/lib/data/library";
import { TRACKS_AT_MOST } from "@/lib/music/tracks";
import { asVisitor, isSecure } from "@/lib/spotify/session";

const NO_STORE = { headers: { "Cache-Control": "private, no-store" } };

/*
 * GET /api/me/albums/{id}/tracks?offset=: a page of an album's tracks (fifty at most) from `offset`, for a signed-in
 * visitor: the ones a long album of their library didn't come with (GET /api/me/library sends a saved album with its
 * first fifty, as Spotify does). Read from Spotify with their token, never cached; their browser asks for a page as
 * the album's list is scrolled near it, or for them all when the album is played, and keeps them for the page
 * (lib/api/albumTracks.ts).
 */
export async function GET(request: Request, { params }: RouteContext<"/api/me/albums/[id]/tracks">) {
  // Made when a visitor asks: never at build time.
  await connection();
  const { id } = await params;
  if (!/^[A-Za-z0-9]{1,64}$/.test(id)) return problem(400, "Bad Request", "Not an album id", "BAD_ALBUM_ID");
  const asked = new URL(request.url).searchParams.get("offset") ?? "0";
  const offset = /^\d{1,4}$/.test(asked) ? Number(asked) : -1;
  if (offset < 0 || offset >= TRACKS_AT_MOST) return problem(400, "Bad Request", `Expected an offset from 0 to ${TRACKS_AT_MOST - 1}`, "BAD_OFFSET");
  try {
    const page = await asVisitor(isSecure(request), (token) => readAlbumTracks(id, offset, token));
    if (!page) return problem(404, "Not Found", "No such album", "ALBUM_NOT_FOUND");
    return Response.json({ data: page } satisfies ApiItem<TracksPage>, NO_STORE);
  } catch (e) {
    // Nobody is signed in, or Spotify no longer takes their refresh token. The cookies are left as they are: the
    // page asks GET /api/auth/token, which ends a session that is over (lib/spotify/session.ts).
    if (isApiError(e) && e.unauthorized) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
    console.error("[api] an album's tracks could not be read:", e instanceof Error ? e.message : e);
    // Asked to slow down, or left alone until a quota is back: the page is told until when.
    if (isApiError(e) && e.status === 429) return problem(429, "Too Many Requests", "Spotify asks to be left alone for a while", "RATE_LIMITED", e.waitMs);
    return problem(502, "Bad Gateway", "Spotify did not answer", "SPOTIFY_UNAVAILABLE");
  }
}
