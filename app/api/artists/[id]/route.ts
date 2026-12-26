import type { ApiItem } from "@/lib/api/contracts";
import { usesStandInShelf } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { problem } from "@/lib/api/problem";
import { getArtist, readArtist } from "@/lib/data/artists";
import { creditedOnShelf } from "@/lib/data/catalog";
import type { Artist } from "@/lib/music/types";
import { isSecure, visitorToken } from "@/lib/spotify/session";

/*
 * GET /api/artists/{id}: a singer's or band's name and picture, for a release's page. The stand-in's artists and,
 * when the shop's shelf is Spotify's, the artists it credits are read without the visitor and cached like a page.
 * Any other (an artist of a visitor's own library) is read with the visitor's token and kept by their browser
 * only: the app's own token, and its quota, go to nothing the shop doesn't show, whatever id is asked for.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/artists/[id]">) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return problem(400, "Bad Request", "Not an artist id", "BAD_ARTIST_ID");
  const standIn = id.startsWith("demo-");
  try {
    let artist: Artist | null;
    let shared = true;
    if (standIn || (!usesStandInShelf() && (await creditedOnShelf(id)))) {
      artist = await getArtist(id, standIn);
    } else {
      const session = await visitorToken(isSecure(request));
      if (!session) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
      artist = await readArtist(id, session.accessToken);
      shared = false;
    }
    if (!artist) return problem(404, "Not Found", "No such artist", "ARTIST_NOT_FOUND");
    return Response.json({ data: artist } satisfies ApiItem<Artist>, {
      headers: { "Cache-Control": shared ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" : "private, max-age=3600" },
    });
  } catch (e) {
    if (isApiError(e) && e.unauthorized) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
    console.error("[api] an artist could not be read:", e instanceof Error ? e.message : e);
    return problem(502, "Bad Gateway", "Spotify did not answer", "SPOTIFY_UNAVAILABLE");
  }
}
