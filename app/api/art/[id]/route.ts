import { problem } from "@/lib/api/problem";
import { standInArt } from "@/lib/mock-api";

/*
 * GET /api/art/{id}: the cover drawn, as SVG, for a stand-in release whose own sleeve wasn't to be had (the
 * others' are files under /covers). Made from the id alone, so it never changes: browsers keep it for good.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/art/[id]">) {
  const { id } = await params;
  const svg = /^demo-[a-z0-9-]{1,60}$/.test(id) ? standInArt(id) : null;
  if (!svg) return problem(404, "Not Found", "No such picture", "ART_NOT_FOUND");
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
