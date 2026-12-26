import type { ApiItem } from "@/lib/api/contracts";
import { problem } from "@/lib/api/problem";
import { findOnShelf } from "@/lib/data/catalog";
import type { Release } from "@/lib/music/types";

/*
 * GET /api/albums/{id}: an album on the shop's own shelf, with its tracks. A page is sent the shelf without them
 * (lib/data/catalog.ts), so an album's page and the player ask here for the one album they need. The same for
 * every visitor, and read from the shelf's cache: it is kept like a page. An album from a visitor's own library
 * is not answered here; it came with its tracks (GET /api/me/library).
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/albums/[id]">) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return problem(400, "Bad Request", "Not an album id", "BAD_ALBUM_ID");
  try {
    const album = await findOnShelf("album", id);
    if (!album) return problem(404, "Not Found", "No such album on the shelf", "ALBUM_NOT_FOUND");
    return Response.json({ data: album } satisfies ApiItem<Release>, {
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" },
    });
  } catch (e) {
    console.error("[api] an album could not be read from the shelf:", e instanceof Error ? e.message : e);
    return problem(502, "Bad Gateway", "The shelf could not be read", "SHELF_UNAVAILABLE");
  }
}
