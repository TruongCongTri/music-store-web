import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { TAGS } from "@/lib/api/cache";
import type { SpotifyArtist } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiGetOrNull, appCaller } from "@/lib/api/http";
import type { Artist } from "@/lib/music/types";
import { artistFrom } from "@/lib/spotify/map";

/*
 * A singer's or band's name and picture, for a release's page. The same for every visitor, so it is cached for a
 * day (profile `artists`) when the app can ask for it itself: with its own token (and then kept on disk as long,
 * lib/api/kept.ts), or from the stand-in. Like the shelf, in the cache every instance of the server shares
 * (`use cache: remote`: lib/data/catalog.ts says why).
 */

/** An artist read without a visitor: by the app (`standIn` false) or from the stand-in. Cached. */
export async function getArtist(id: string, standIn: boolean): Promise<Artist | null> {
  "use cache: remote";
  cacheLife("artists");
  cacheTag(TAGS.artist(id));
  const dto = await apiGetOrNull<SpotifyArtist>(API.artists.byId(id), standIn ? { token: null } : await appCaller("artists"));
  return artistFrom(dto);
}

/** An artist read with a visitor's token, when the app has no secret of its own. Not cached on the server. */
export async function readArtist(id: string, token: string): Promise<Artist | null> {
  return artistFrom(await apiGetOrNull<SpotifyArtist>(API.artists.byId(id), { token }));
}
