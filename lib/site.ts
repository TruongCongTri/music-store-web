/**
 * The site's own name and address, for titles, canonical links, Open Graph and the Spotify sign-in's way back.
 * Set `NEXT_PUBLIC_SITE_URL` where the site is deployed; on Vercel its production domain is used if that's not
 * set, and locally http://127.0.0.1:3000 (Spotify refuses `localhost` as a redirect address: docs/api.md).
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
  "http://127.0.0.1:3000"
).replace(/\/+$/, "");

export const SITE = {
  name: "my collection",
  title: "my collection — Albums",
  description:
    "A record shop you spin with your thumb. Browse albums and songs as discs, sort them by date, by what you added last or by singer, and play them here through your Spotify account.",
} as const;

/** What every page's Open Graph tags share (a page's own `openGraph` replaces the layout's, so each spreads this in). */
export const OG_BASE = { siteName: SITE.name, locale: "en_US" } as const;

/** An absolute URL on the site. */
export const absolute = (path: string) => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;

/** Structured data as a `<script type="application/ld+json">` body, safe to inline (no `<` to close the tag). */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

/** A release's page, by the name its address gives it (its slug, or its id): `/album/<name>` or `/song/<name>`. */
export const hrefOf = (kind: "album" | "song", id: string) => `/${kind}/${encodeURIComponent(id)}`;

/** The shelf a kind of release stands on. */
export const shelfOf = (kind: "album" | "song") => (kind === "album" ? "/" : "/songs");
