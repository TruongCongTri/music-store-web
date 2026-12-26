import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/data/catalog";
import { absolute } from "@/lib/site";

/**
 * Every page worth finding: the two shelves, and each release on the shop's own shelf (with its cover, so it can
 * show in image results). A visitor's own library is theirs, and is not listed. Rebuilt with the shelf (hourly).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { albums, songs } = await getCatalog();
  const picture = (url: string) => (url.startsWith("/") ? absolute(url) : url);
  return [
    { url: absolute("/"), changeFrequency: "daily", priority: 1 },
    { url: absolute("/songs"), changeFrequency: "daily", priority: 0.9 },
    ...[...albums, ...songs].map((r) => ({
      url: absolute(r.href),
      changeFrequency: "weekly" as const,
      priority: r.kind === "album" ? 0.8 : 0.7,
      images: [picture(r.cover)],
    })),
  ];
}
