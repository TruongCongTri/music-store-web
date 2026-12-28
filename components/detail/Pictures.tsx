"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useShop } from "@/components/home/store";
import { PageLink } from "@/components/transitions/PageLink";
import { fetchArtist } from "@/lib/api/browser";
import { pad2 } from "@/lib/format";
import { reducedMotion, ScrollTrigger, useGSAP } from "@/lib/gsap";
import type { Artist, Release } from "@/lib/music/types";
import { copyIn } from "@/lib/reveal";

/** What a scan shows, as its frame says it (lib/mock-api, `standInPictures`). */
const SHOWS: Record<string, string> = {
  back: "Back",
  disc: "Disc",
  booklet: "Booklet",
  obi: "Obi strip",
  tray: "Tray",
  liner: "Liner notes",
  poster: "Poster",
  panel: "Sleeve panel",
};
/** No more of a record's artists are asked for than this. */
const ARTISTS_AT_MOST = 4;

interface Frame {
  key: string;
  /** What its frame is labelled. */
  label: string;
  alt: string;
  /** The picture: null while it is asked for, and "" once it is known that there is none. */
  src: string | null;
  width?: number;
  height?: number;
  /** Where the frame leads, if anywhere: a page of this site, or (`external`) one of Spotify's. */
  href?: string;
  external?: boolean;
}

/**
 * What there is to see of a release, a frame each: in a row that is thumbed along on a narrow screen, side by side
 * on a wide one. First its cover, whole and flat (everywhere else on the page it is printed on a disc). Then, for a
 * record of the stand-in, the scans there are of its back, its disc and its booklet, and for a song that is on an
 * album with a sleeve of its own, that sleeve. Spotify has one picture of a record, its cover, and none of a track:
 * what else it has to show of one is each artist it credits, so their pictures follow the cover, each leading to
 * that artist on Spotify. Every frame is there from the first paint, at its size, and nothing is cut to fit one.
 */
export function Pictures({ release }: { release: Release }) {
  const shop = useShop();
  const root = useRef<HTMLElement>(null);
  const real = !release.uri.startsWith("demo:");
  const album = release.album ? shop.find("album", release.album.id) : null;
  // Whoever Spotify credits it to and has a page for (a track Spotify's player names in one line has none).
  const credited = useMemo(() => (real ? release.artists.filter((a) => a.id).slice(0, ARTISTS_AT_MOST) : []), [real, release.artists]);
  // Each of them once read: null for one Spotify doesn't have, or couldn't be asked about.
  const [faces, setFaces] = useState<Record<string, Artist | null>>({});

  useEffect(() => {
    let alive = true;
    for (const { id } of credited) {
      fetchArtist(id)
        .then((artist) => alive && setFaces((have) => ({ ...have, [id]: artist })))
        .catch((e: unknown) => {
          console.error("[artist]", e instanceof Error ? e.message : e);
          if (alive) setFaces((have) => ({ ...have, [id]: null }));
        });
    }
    return () => {
      alive = false;
    };
  }, [credited]);

  useGSAP(
    () => {
      if (!shop.revealed || reducedMotion() || !root.current) return;
      const tl = copyIn(root.current, { stagger: 0.08 }).pause();
      ScrollTrigger.create({ trigger: root.current, start: "top 88%", once: true, onEnter: () => tl.play() });
    },
    { dependencies: [shop.revealed], scope: root },
  );

  if (!release.cover) return null;

  const frames: Frame[] = [
    { key: "cover", label: "Cover", alt: `Cover of ${release.title}`, src: release.cover, href: real ? release.externalUrl : undefined, external: true },
    ...release.pictures.map((p, i) => ({
      key: `scan-${i}`,
      label: SHOWS[p.kind] ?? "Picture",
      alt: `${SHOWS[p.kind] ?? "Picture"} of ${release.title}`,
      src: p.url,
      width: p.width,
      height: p.height,
    })),
    ...(album && album.cover && album.cover !== release.cover ? [{ key: "album", label: "Album", alt: `Cover of ${album.title}`, src: album.cover, href: album.href }] : []),
    ...credited.map((a) => {
      const face = faces[a.id];
      return {
        key: `artist-${a.id}`,
        label: a.name,
        alt: a.name,
        src: face === undefined ? null : (face?.image ?? ""),
        href: face?.externalUrl || undefined,
        external: true,
      };
    }),
  ];
  const scanned = release.pictures.length > 0;

  return (
    <section className="release-pictures" data-theme="grey" ref={root} aria-label="Pictures">
      <p className="release-pictures_bar eyebrow">
        <span className="mask">
          <span data-line>Pictures</span>
        </span>
        <span className="mask">
          <span data-line className="tabular">
            {pad2(frames.length)}
          </span>
        </span>
      </p>
      <div className="strip release-pictures_row">
        {frames.map((frame, i) => (
          <figure className="picture" key={frame.key} data-fade>
            <Framed frame={frame}>
              {frame.src ? (
                <img
                  src={frame.src}
                  alt={frame.alt}
                  width={frame.width}
                  height={frame.height}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  // A sleeve that leads to its record's page: the disc comes out of it (components/home/Experience.tsx).
                  data-sleeve={frame.href && !frame.external ? "" : undefined}
                />
              ) : frame.src === "" ? (
                <span className="picture_none eyebrow">No picture</span>
              ) : null}
            </Framed>
            <figcaption className="picture_caption eyebrow">
              <span className="tabular">{pad2(i + 1)}</span>
              <span className="picture_label">{frame.label}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {real || scanned ? (
        <p className="release-pictures_source eyebrow" data-fade>
          {real ? (
            "Cover and pictures from Spotify"
          ) : (
            <>
              Scans from the{" "}
              <a href="https://coverartarchive.org" target="_blank" rel="noopener noreferrer" data-hover>
                Cover Art Archive
              </a>
            </>
          )}
        </p>
      ) : null}
    </section>
  );
}

/** A frame, and what it leads to when it leads somewhere. */
function Framed({ frame, children }: { frame: Frame; children: ReactNode }) {
  if (!frame.href) return <span className="picture_frame">{children}</span>;
  if (frame.external) {
    return (
      <a className="picture_frame" href={frame.href} target="_blank" rel="noopener noreferrer" aria-label={`${frame.alt} on Spotify`} data-hover>
        {children}
      </a>
    );
  }
  return (
    <PageLink className="picture_frame" href={frame.href} aria-label={frame.alt} data-hover>
      {children}
    </PageLink>
  );
}
