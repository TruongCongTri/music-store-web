import { Suspense } from "react";
import type { Metadata } from "next";
import { PlainTracks } from "@/components/detail/PlainTracks";
import { findOnShelf, getCatalog } from "@/lib/data/catalog";
import { releaseMetadata } from "@/lib/metadata";
import { jsonLd } from "@/lib/site";
import { releaseJsonLd } from "@/lib/structuredData";

/**
 * `[id]` is what the address calls the album: its name on the shop's shelf (`/album/solid-state-survivor`,
 * lib/music/slug.ts), or an id. An album from a visitor's own library has an id the build never saw, and the
 * experience in the layout reads the address, which leaves such a page no static shell. Allowed here: it renders
 * in full on request instead of failing, and the shop's own albums are still prerendered whole.
 */
export const instant = false;

/** Every album on the shop's own shelf is prerendered; the layout's experience draws the page. */
export async function generateStaticParams() {
  const { albums } = await getCatalog();
  // At least one is asked for; a shelf with no albums prerenders the page that says so.
  return albums.length ? albums.map((a) => ({ id: a.slug })) : [{ id: "none" }];
}

export async function generateMetadata({ params }: PageProps<"/album/[id]">): Promise<Metadata> {
  const { id } = await params;
  return releaseMetadata("album", id);
}

/**
 * The album's page is part of the layout's persistent experience; this adds what search engines read about it,
 * and its tracks as plain text for a browser without scripts (the list in the experience asks for them with one).
 * An id the shop's shelf doesn't hold is not a 404 here: it may be on the visitor's own shelf, which only their
 * browser knows (the experience says so when it is on neither). The id is read inside a Suspense boundary so
 * every album's link shares one prefetched shell.
 */
export default function AlbumPage({ params }: PageProps<"/album/[id]">) {
  return (
    <Suspense fallback={null}>
      <Structured params={params} />
    </Suspense>
  );
}

async function Structured({ params }: { params: PageProps<"/album/[id]">["params"] }) {
  const { id } = await params;
  const album = await findOnShelf("album", id);
  if (!album) return null;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(releaseJsonLd(album)) }} />
      <noscript>
        <PlainTracks album={album} />
      </noscript>
    </>
  );
}
