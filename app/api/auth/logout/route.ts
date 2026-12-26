import { problem, sameSite } from "@/lib/api/problem";
import { clearTokens } from "@/lib/spotify/session";

/** POST /api/auth/logout: forgets the visitor's Spotify tokens (this site's cookies; the app stays allowed on Spotify). */
export async function POST(request: Request) {
  if (!sameSite(request)) return problem(403, "Forbidden", "Cross-site requests are refused", "CROSS_SITE");
  await clearTokens();
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
