import type { ApiProblem } from "./contracts";
import { originOf } from "./origin";

/**
 * An error answer from this site's own API routes (RFC 9457 problem details). `waitMs`: how long to leave it
 * alone before asking again, said as `Retry-After`.
 */
export function problem(status: number, title: string, detail?: string, code?: string, waitMs?: number): Response {
  const body: ApiProblem = { type: "about:blank", title, status, ...(detail ? { detail } : {}), ...(code ? { code } : {}) };
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/problem+json",
      "Cache-Control": "no-store",
      ...(waitMs !== undefined && waitMs > 0 ? { "Retry-After": String(Math.ceil(waitMs / 1000)) } : {}),
    },
  });
}

/**
 * True for a request this site's own pages made. A route that changes state, or hands out a token, refuses any
 * other: browsers send `Sec-Fetch-Site`, and a form or script on another site can't fake it.
 */
export function sameSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  // An old browser, or a non-browser client: the Origin, if any, must be this site's.
  const origin = request.headers.get("origin");
  return !origin || origin === originOf(request);
}
