import { Suspense } from "react";
import { Experience } from "@/components/home/Experience";
import { TransitionDriver } from "@/components/transitions/TransitionDriver";
import { lyricsConfigured, signInConfigured } from "@/lib/api/endpoints";
import { getCatalog, shelfForPage } from "@/lib/data/catalog";
import { trailersConfigured } from "@/lib/data/trailers";

/**
 * The shop is one persistent experience: the 3D stage with every disc on it, the header, the player, both shelves
 * and every release's page live in this layout, so moving between `/`, `/songs`, `/album/[id]` and `/song/[id]`
 * is a flight of the same discs and not a reload. The pages under it only provide metadata and structured data.
 *
 * The server sends the shop's own shelf (the same for every visitor, cached), each album without its tracks,
 * which the browser asks for when it needs them; a signed-in visitor's library is fetched by the browser and
 * takes the shelf's place.
 */
export default async function StoreLayout({ children }: LayoutProps<"/">) {
  const catalog = await getCatalog();
  return (
    // The experience reads the address; a release's page whose id wasn't known at build time (one from a
    // visitor's own library) renders this empty fallback until the browser takes over.
    <Suspense fallback={null}>
      <Experience catalog={shelfForPage(catalog)} signIn={signInConfigured()} lyrics={lyricsConfigured()} trailers={trailersConfigured()}>
        {children}
      </Experience>
      {/* After the experience, so its layout effect runs once the experience has placed the new page. */}
      <TransitionDriver />
    </Suspense>
  );
}
