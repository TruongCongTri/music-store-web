import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { TAGS } from "@/lib/api/cache";
import type { SpotifyArtist } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiGetOrNull } from "@/lib/api/http";
import type { Artist } from "@/lib/music/types";
import { artistFrom } from "@/lib/spotify/map";

/*
 * A singer's or band's name and picture, for a release's page. The stand-in's are the same for every visitor, so
 * they are cached for a day (profile `artists`). Any other is an artist of a signed-in visitor's own library, read
 * from Spotify with their token.
 */

/** One of the stand-in's artists. Cached. */
export async function getArtist(id: string): Promise<Artist | null> {
  "use cache";
  cacheLife("artists");
  cacheTag(TAGS.artist(id));
  return artistFrom(await apiGetOrNull<SpotifyArtist>(API.artists.byId(id), { token: null }));
}

/** An artist read with a visitor's token. Not cached on the server. */
export async function readArtist(id: string, token: string): Promise<Artist | null> {
  return artistFrom(await apiGetOrNull<SpotifyArtist>(API.artists.byId(id), { token }));
}
