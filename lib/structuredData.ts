import type { Kind, Release } from "@/lib/music/types";
import { releaseType } from "@/lib/format";
import { SHELF_LABEL } from "@/lib/routes";
import { absolute, SITE, SITE_URL } from "@/lib/site";

/*
 * What search engines read about a page (schema.org, as JSON-LD): the shop and what is on a shelf, and a
 * release as a MusicAlbum or a MusicRecording. Only the shop's own shelf is described: a visitor's library is
 * theirs.
 */

/** `PT3M7S`. */
const duration = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `PT${Math.floor(s / 60)}M${s % 60}S`;
};

const image = (url: string) => (url.startsWith("/") ? absolute(url) : url);
const byArtist = (r: Release) => r.artists.map((a) => ({ "@type": "MusicGroup", name: a.name }));
/** The stand-in's records have no page on Spotify. */
const onSpotify = (r: Release) => (r.uri.startsWith("demo:") ? {} : { sameAs: r.externalUrl });

export function shelfJsonLd(kind: Kind, releases: readonly Release[]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${SITE_URL}/#site`, url: SITE_URL, name: SITE.name, description: SITE.description },
      {
        "@type": "ItemList",
        name: `${SITE.name}: ${SHELF_LABEL[kind].toLowerCase()}`,
        numberOfItems: releases.length,
        itemListElement: releases.map((r, i) => ({ "@type": "ListItem", position: i + 1, url: absolute(r.href), name: r.title })),
      },
    ],
  };
}

export function releaseJsonLd(r: Release) {
  const shared = {
    "@context": "https://schema.org",
    name: r.title,
    url: absolute(r.href),
    image: image(r.cover),
    byArtist: byArtist(r),
    ...(r.releaseDate ? { datePublished: r.releaseDate } : {}),
    ...onSpotify(r),
  };
  if (r.kind === "song") {
    return {
      ...shared,
      "@type": "MusicRecording",
      ...(r.durationMs ? { duration: duration(r.durationMs) } : {}),
      ...(r.album ? { inAlbum: { "@type": "MusicAlbum", name: r.album.title } } : {}),
      ...(r.isrc ? { isrcCode: r.isrc } : {}),
    };
  }
  return {
    ...shared,
    "@type": "MusicAlbum",
    albumReleaseType: `https://schema.org/${releaseType(r) === "Album" || releaseType(r) === "Compilation" ? "AlbumRelease" : releaseType(r) === "EP" ? "EPRelease" : "SingleRelease"}`,
    numTracks: r.trackCount,
    ...(r.label ? { recordLabel: { "@type": "Organization", name: r.label } } : {}),
    // By their place in the whole list: a track's own number starts again on each disc.
    track: r.tracks.map((t, i) => ({ "@type": "MusicRecording", name: t.title, position: i + 1, ...(t.durationMs ? { duration: duration(t.durationMs) } : {}) })),
  };
}
