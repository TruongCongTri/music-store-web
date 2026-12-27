import { connection } from "next/server";
import type { ApiItem } from "@/lib/api/contracts";
import { isApiError, OWNER_PREMIUM_REQUIRED } from "@/lib/api/errors";
import { problem } from "@/lib/api/problem";
import { NO_LIBRARY, readLibrary } from "@/lib/data/library";
import type { Library } from "@/lib/music/types";
import { asVisitor, clearTokens, isSecure } from "@/lib/spotify/session";

const NO_STORE = { headers: { "Cache-Control": "private, no-store" } };
const answer = (data: Library) => Response.json({ data } satisfies ApiItem<Library>, NO_STORE);

/*
 * GET /api/me/library: the signed-in visitor's albums, songs, last listens and where they left off, read from
 * Spotify with their token. `connected: false` (and empty shelves) when they aren't signed in. It belongs to
 * one visitor: never cached, by the server or by anything in between. 403 `SPOTIFY_ACCOUNT_REFUSED` when Spotify
 * won't let their account use the app, and they are signed out; 403 `OWNER_PREMIUM_REQUIRED` when it refuses the
 * app itself, its owner having no Premium, and they stay signed in. They stay signed in, too, when Spotify can't
 * be read just now: 429 `RATE_LIMITED` when it asks to be left alone (`Retry-After` says until when), 502
 * `SPOTIFY_UNAVAILABLE` when it doesn't answer.
 */
export async function GET(request: Request) {
  // One visitor's answer, made when they ask: never at build time.
  await connection();
  try {
    return answer(await asVisitor(isSecure(request), readLibrary));
  } catch (e) {
    // Nobody is signed in, or Spotify no longer takes their refresh token. The cookies are left as they are: the
    // page asks GET /api/auth/token, which ends a session that is over (lib/spotify/session.ts).
    if (isApiError(e) && e.unauthorized) return answer(NO_LIBRARY);
    // Spotify refuses the app itself until it sees its owner's Premium, and says so (docs/api.md): the visitor's
    // account is not at fault, so they stay signed in, and the library is read again on the next page.
    if (isApiError(e) && e.ownerPremium) {
      console.error("[api] Spotify refuses the app until its owner's Premium comes through:", e.message);
      return problem(403, "Forbidden", "Spotify is not yet letting this site in", OWNER_PREMIUM_REQUIRED);
    }
    // Spotify takes the token but not the account: a Personal-tier app lets in its owner and the accounts added in
    // its User Management only (docs/api.md). Signed out here too, or every page would ask again; the page says why.
    if (isApiError(e) && e.status === 403) {
      console.error("[api] Spotify refused the visitor's account, who is signed out:", e.message);
      await clearTokens();
      return problem(403, "Forbidden", "Spotify does not let this account use this site", "SPOTIFY_ACCOUNT_REFUSED");
    }
    console.error("[api] the visitor's library could not be read:", e instanceof Error ? e.message : e);
    // Asked to slow down, or left alone until a quota is back: the page is told until when, and asks no sooner.
    if (isApiError(e) && e.status === 429) return problem(429, "Too Many Requests", "Spotify asks to be left alone for a while", "RATE_LIMITED", e.waitMs);
    return problem(502, "Bad Gateway", "Spotify did not answer", "SPOTIFY_UNAVAILABLE");
  }
}
