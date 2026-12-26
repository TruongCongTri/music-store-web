import { Suspense } from "react";
import type { Metadata } from "next";
import { findOnShelf, getCatalog } from "@/lib/data/catalog";
import { releaseMetadata } from "@/lib/metadata";
import { jsonLd } from "@/lib/site";
import { releaseJsonLd } from "@/lib/structuredData";

/**
 * `[id]` is what the address calls the song: its name on the shop's shelf (`/song/forbidden-colours`,
 * lib/music/slug.ts), or an id. A song from a visitor's own library has an id the build never saw, and the
 * experience in the layout reads the address, which leaves such a page no static shell. Allowed here: it renders
 * in full on request instead of failing, and the shop's own songs are still prerendered whole.
 */
export const instant = false;

/** Every song on the shop's own shelf is prerendered; the layout's experience draws the page. */
export async function generateStaticParams() {
  const { songs } = await getCatalog();
  // At least one is asked for; a shelf with no songs prerenders the page that says so.
  return songs.length ? songs.map((s) => ({ id: s.slug })) : [{ id: "none" }];
}

export async function generateMetadata({ params }: PageProps<"/song/[id]">): Promise<Metadata> {
  const { id } = await params;
  return releaseMetadata("song", id);
}

/**
 * The song's page is part of the layout's persistent experience; this adds what search engines read about it.
 * An id the shop's shelf doesn't hold is not a 404 here: it may be on the visitor's own shelf, which only their
 * browser knows (the experience says so when it is on neither). The id is read inside a Suspense boundary so
 * every song's link shares one prefetched shell.
 */
export default function SongPage({ params }: PageProps<"/song/[id]">) {
  return (
    <Suspense fallback={null}>
      <Structured params={params} />
    </Suspense>
  );
}

async function Structured({ params }: { params: PageProps<"/song/[id]">["params"] }) {
  const { id } = await params;
  const song = await findOnShelf("song", id);
  if (!song) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(releaseJsonLd(song)) }} />;
}
