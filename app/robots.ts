import type { MetadataRoute } from "next";
import { absolute, SITE_URL } from "@/lib/site";

/**
 * Crawl the shelves and the releases' pages, not the site's own API (what pages fetch after they load, and the
 * sign-in). The sitemap lists the pages.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
    sitemap: absolute("/sitemap.xml"),
    host: SITE_URL,
  };
}
