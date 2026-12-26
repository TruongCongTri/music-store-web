import type { Metadata } from "next";
import { getCatalog } from "@/lib/data/catalog";
import { shelfMetadata } from "@/lib/metadata";
import { jsonLd } from "@/lib/site";
import { shelfJsonLd } from "@/lib/structuredData";

/** Shared as a link, the shelf shows its newest song's cover. */
export const generateMetadata = (): Promise<Metadata> => shelfMetadata("song");

/**
 * The songs' shelf: singles and loose songs, one disc each. Drawn by the shared layout's experience; the page
 * adds the structured data search engines read.
 */
export default async function SongsPage() {
  const { songs } = await getCatalog();
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(shelfJsonLd("song", songs)) }} />;
}
