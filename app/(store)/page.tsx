import type { Metadata } from "next";
import { getCatalog } from "@/lib/data/catalog";
import { shelfMetadata } from "@/lib/metadata";
import { jsonLd } from "@/lib/site";
import { shelfJsonLd } from "@/lib/structuredData";

/** Shared as a link, the shelf shows its newest album's cover. */
export const generateMetadata = (): Promise<Metadata> => shelfMetadata("album");

/**
 * The albums' shelf. Everything on it is drawn by the shared layout's experience; the page adds the structured
 * data search engines read (the shop, and the albums on its shelf).
 */
export default async function AlbumsPage() {
  const { albums } = await getCatalog();
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(shelfJsonLd("album", albums)) }} />;
}
