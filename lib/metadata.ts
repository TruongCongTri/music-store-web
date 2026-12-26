import "server-only";
import type { Metadata } from "next";
import { findOnShelf, getCatalog } from "@/lib/data/catalog";
import { artistNames, releaseType, runtime } from "@/lib/format";
import { NEWEST_FIRST, sortReleases } from "@/lib/music/sort";
import type { Kind } from "@/lib/music/types";
import { OG_BASE, shelfOf, SITE } from "@/lib/site";

/*
 * Each page's metadata: its title, description, canonical address and what it looks like shared as a link (the
 * cover of the release, or of the newest one on the shelf). The pages themselves are drawn by the experience in
 * the store's layout; this, and their structured data (lib/structuredData.ts), is what they add.
 */

const SONGS_TITLE = `${SITE.name} — Songs`;
const SONGS_DESCRIPTION = "Singles and loose songs, one disc each. Sort them by date, by what you added last or by singer, and play them here through your Spotify account.";

/** A shelf: `/` (albums) or `/songs`. */
export async function shelfMetadata(kind: Kind): Promise<Metadata> {
  const { albums, songs } = await getCatalog();
  const newest = sortReleases(kind === "album" ? albums : songs, NEWEST_FIRST)[0];
  const title = kind === "album" ? SITE.title : SONGS_TITLE;
  const description = kind === "album" ? SITE.description : SONGS_DESCRIPTION;
  const path = shelfOf(kind);
  const images = newest ? [{ url: newest.cover, alt: `Cover of ${newest.title} by ${artistNames(newest.artists)}` }] : [];
  return {
    // The layout's template would add the shop's name to a name that already carries it.
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { ...OG_BASE, type: "website", url: path, title, description, images },
    twitter: { card: "summary_large_image", title, description, images: images.map((i) => i.url) },
  };
}

/** A release's page, by what its address calls it (its name, or its id): `/album/<name>` or `/song/<name>`. */
export async function releaseMetadata(kind: Kind, id: string): Promise<Metadata> {
  const r = await findOnShelf(kind, id);
  // Not on the shop's own shelf: it is a visitor's (the browser names the page once their library has answered),
  // or nothing at all. Neither is for search engines.
  if (!r) return { title: kind === "album" ? "Album" : "Song", robots: { index: false, follow: true } };
  const by = artistNames(r.artists) || "Unknown";
  const title = `${r.title} — ${by}`;
  const year = r.year ? ` (${r.year})` : "";
  const description =
    kind === "album"
      ? `${r.title}, ${releaseType(r) === "EP" ? "an EP" : releaseType(r) === "Album" ? "an album" : `a ${releaseType(r).toLowerCase()}`} by ${by}${year}: ${r.trackCount} ${r.trackCount === 1 ? "track" : "tracks"}${r.durationMs ? `, ${runtime(r.durationMs)}` : ""}. Play it on ${SITE.name} through Spotify.`
      : `${r.title}, a song by ${by}${year}${r.album ? `, from ${r.album.title}` : ""}. Play it on ${SITE.name} through Spotify.`;
  const image = { url: r.cover, alt: `Cover of ${r.title} by ${by}` };
  const shared = { ...OG_BASE, url: r.href, title, description, images: [image] };
  return {
    title,
    description,
    alternates: { canonical: r.href },
    openGraph:
      kind === "album"
        ? { ...shared, type: "music.album", ...(r.releaseDate ? { releaseDate: r.releaseDate } : {}) }
        : { ...shared, type: "music.song", ...(r.durationMs ? { duration: Math.round(r.durationMs / 1000) } : {}) },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}
