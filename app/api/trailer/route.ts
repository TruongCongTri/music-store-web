import { connection } from "next/server";
import type { ApiItem, SessionToken, Trailer } from "@/lib/api/contracts";
import { problem } from "@/lib/api/problem";
import { getTrailer, trailersConfigured } from "@/lib/data/trailers";
import { filmOf, studiosOf } from "@/lib/music/soundtrack";
import { isSecure, visitorToken } from "@/lib/spotify/session";

/** The longest a title or a label may be, and a copyright line; and how many lines a record has at most. */
const NAME_AT_MOST = 200;
const LINE_AT_MOST = 300;
const LINES_AT_MOST = 4;

/** One of the address's texts, as it is asked with: on one line, trimmed. Null when it is too long. */
function textOf(value: string | null, most: number): string | null {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  return text.length <= most ? text : null;
}

const KEPT = { headers: { "Cache-Control": "private, max-age=3600" } };

/*
 * GET /api/trailer?title=&label=&rights=&year=: the trailer of the film a soundtrack is of, from the film's studio's
 * own channel on YouTube (lib/data/trailers.ts), or null when there is none. Asked from here with the film's name
 * and nothing of the visitor. Only a signed-in visitor is answered: a soundtrack's page is theirs (the demo shelf has
 * no film's), and the site is not to be a way to YouTube's search, of which the site's key has a hundred a day, for
 * anybody. What is found is the same for every visitor and kept by the server; the visitor's browser keeps its
 * answer too.
 */
export async function GET(request: Request) {
  // Made when a visitor asks: never at build time.
  await connection();
  if (!trailersConfigured()) return problem(404, "Not Found", "Trailers are not set up on this site", "TRAILERS_OFF");
  const query = new URL(request.url).searchParams;
  const title = textOf(query.get("title"), NAME_AT_MOST);
  const label = textOf(query.get("label"), NAME_AT_MOST);
  const asked = query.getAll("rights");
  const rights = asked.map((line) => textOf(line, LINE_AT_MOST));
  const year = query.get("year") ?? "";
  if (!title || label === null || asked.length > LINES_AT_MOST || rights.some((line) => line === null) || !/^(?:\d{4})?$/.test(year)) {
    return problem(400, "Bad Request", "Expected a title and, if at all, a label, up to four copyright lines and a year", "BAD_TRAILER_REQUEST");
  }
  let session: SessionToken | null;
  try {
    session = await visitorToken(isSecure(request));
  } catch (e) {
    // Their token has run out and can't be renewed just now: whether they are signed in can't be said.
    console.error("[trailer] the visitor's session could not be checked:", e instanceof Error ? e.message : e);
    return problem(502, "Bad Gateway", "Spotify did not answer", "SPOTIFY_UNAVAILABLE");
  }
  if (!session) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
  // Not a soundtrack's title: nothing to look for, and YouTube is not asked.
  const film = filmOf(title);
  if (!film) return Response.json({ data: null } satisfies ApiItem<Trailer | null>, KEPT);
  try {
    const lines = rights.filter((line): line is string => line !== null);
    const trailer = await getTrailer(film.name, film.short, studiosOf(label, lines), Number(year) || 0);
    return Response.json({ data: trailer } satisfies ApiItem<Trailer | null>, KEPT);
  } catch (e) {
    // Why is in the line before this one (lib/data/trailers.ts logs it): this error comes out of a cached function.
    console.error("[trailer] a soundtrack's trailer could not be looked for:", e instanceof Error ? e.name : e);
    return problem(502, "Bad Gateway", "YouTube could not be asked", "TRAILER_UNAVAILABLE");
  }
}
