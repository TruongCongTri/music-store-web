import { connection } from "next/server";
import type { ApiItem, Lyrics, SessionToken } from "@/lib/api/contracts";
import { lyricsConfigured } from "@/lib/api/endpoints";
import { problem } from "@/lib/api/problem";
import { getLyrics } from "@/lib/data/lyrics";
import { isSecure, visitorToken } from "@/lib/spotify/session";

/** The longest a title, an artist's name or an album's may be. */
const NAME_AT_MOST = 200;
/** The longest a track may be said to be: a day, as for a place in one (PUT /api/player/seek). */
const LENGTH_AT_MOST_MS = 86_400_000;

/** One of the address's names, as it is asked with: on one line, trimmed. Null when it is too long. */
function nameOf(value: string | null): string | null {
  const name = (value ?? "").replace(/\s+/g, " ").trim();
  return name.length <= NAME_AT_MOST ? name : null;
}

/*
 * GET /api/lyrics?title=&artist=&album=&durationMs=: the words of a track that Spotify plays, timed line by line
 * where somebody has timed them. Spotify gives developers no lyrics, so they come from LRCLIB (lib/data/lyrics.ts),
 * asked from here with the track's names and length and nothing of the visitor. Only a signed-in visitor is
 * answered: nobody else has a track of Spotify's playing, and the site is not to be a way to LRCLIB for anybody.
 * What is found is the same for every visitor and kept by the server; the visitor's browser keeps its answer too.
 */
export async function GET(request: Request) {
  // Made when a visitor asks: never at build time.
  await connection();
  if (!lyricsConfigured()) return problem(404, "Not Found", "Lyrics are turned off on this site", "LYRICS_OFF");
  const query = new URL(request.url).searchParams;
  const title = nameOf(query.get("title"));
  const artist = nameOf(query.get("artist"));
  const album = nameOf(query.get("album"));
  const durationMs = Number(query.get("durationMs") ?? 0);
  if (!title || !artist || album === null || !Number.isFinite(durationMs) || durationMs < 0 || durationMs > LENGTH_AT_MOST_MS) {
    return problem(400, "Bad Request", "Expected a title, an artist and, if at all, an album and a length in ms", "BAD_LYRICS_REQUEST");
  }
  let session: SessionToken | null;
  try {
    session = await visitorToken(isSecure(request));
  } catch (e) {
    // Their token has run out and can't be renewed just now: whether they are signed in can't be said.
    console.error("[lyrics] the visitor's session could not be checked:", e instanceof Error ? e.message : e);
    return problem(502, "Bad Gateway", "Spotify did not answer", "SPOTIFY_UNAVAILABLE");
  }
  if (!session) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
  try {
    const lyrics = await getLyrics(title, artist, album, Math.round(durationMs / 1000));
    if (!lyrics) return problem(404, "Not Found", "No lyrics for this track", "LYRICS_NOT_FOUND");
    return Response.json({ data: lyrics } satisfies ApiItem<Lyrics>, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    // Why is in the line before this one (lib/data/lyrics.ts logs it): this error comes out of a cached function.
    console.error("[lyrics] a track's words could not be read:", e instanceof Error ? e.name : e);
    return problem(502, "Bad Gateway", "The lyrics could not be read", "LYRICS_UNAVAILABLE");
  }
}
