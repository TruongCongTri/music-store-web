import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

/** Sent with every answer: no guessing a file's type, no full address to other sites, and no page in a frame. */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Spotify's sign-in only comes back to a loopback address written as an IP (http://127.0.0.1:3000, never
  // http://localhost:3000: docs/api.md), so that is where the site is opened in development. `next dev` serves
  // its own scripts to `localhost` only unless told otherwise, and a page opened at the IP would never come alive.
  allowedDevOrigins: ["127.0.0.1"],
  // How long the server keeps the shop's own shelf and its artists, the stand-in's, the words of songs, LRCLIB's
  // (lib/api/cache.ts), and soundtracks' trailers, YouTube's: the same for every visitor. A visitor's library is
  // read from Spotify on every request and never kept.
  cacheLife: {
    /** The shop's shelf (albums and songs): refreshed hourly, served stale for up to a day. */
    catalog: { stale: 300, revalidate: 3600, expire: 86400 },
    /** Artists' names and pictures: refreshed daily, kept a week. */
    artists: { stale: 3600, revalidate: 86400, expire: 604800 },
    /** A song's words, from LRCLIB (lib/data/lyrics.ts): refreshed daily, kept a week. */
    lyrics: { stale: 3600, revalidate: 86400, expire: 604800 },
    /** Words LRCLIB didn't have: asked for again after a quarter of an hour, since it may find them meanwhile. */
    lyricsMissing: { stale: 300, revalidate: 900, expire: 3600 },
    /**
     * A soundtrack's trailer, from YouTube (lib/data/trailers.ts): looked for again after a week, and never kept past
     * two, well inside the 30 days YouTube's policies allow its answers to be kept.
     */
    trailers: { stale: 3600, revalidate: 604800, expire: 1209600 },
    /** No trailer found: looked for again after three days (one may come out), kept a week at most. */
    trailersMissing: { stale: 3600, revalidate: 259200, expire: 604800 },
  },
  // The stand-in's sleeves (public/covers). A file under `public` is served to be asked for again every time; a
  // sleeve goes by its record's name and is seldom replaced, so a browser keeps one for a day.
  headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/covers/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

/*
 * A build writes the site's own address into its pages (canonical links, Open Graph, the sitemap: lib/site.ts).
 * Given none (`NEXT_PUBLIC_SITE_URL`, or on Vercel its production domain), it writes http://127.0.0.1:3000: right
 * for trying a build on this computer and wrong anywhere else, so the build says so.
 */
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD && !process.env.NEXT_PUBLIC_SITE_URL && !process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    console.warn("⚠ NEXT_PUBLIC_SITE_URL is not set: the pages' links to themselves and the sitemap say http://127.0.0.1:3000");
  }
  return nextConfig;
}
