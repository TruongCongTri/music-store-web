"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useShop } from "@/components/home/store";
import { PageLink } from "@/components/transitions/PageLink";
import { Button, ButtonLink, HoverText } from "@/components/ui/Button";
import { fetchArtist } from "@/lib/api/browser";
import { artistNames, pad2 } from "@/lib/format";
import { gsap, reducedMotion, ScrollTrigger, useGSAP } from "@/lib/gsap";
import type { Artist, Release } from "@/lib/music/types";
import { player, usePlayer } from "@/lib/player/store";
import { copyIn } from "@/lib/reveal";
import { lineCount, linesOf, revealRules, standOnRules } from "./ruled";

/** The rules (1 to 5, from the top) a name's lines stand on, by how many lines it takes. */
const ON_RULES: Record<number, number[]> = { 1: [3], 2: [3, 4], 3: [2, 3, 4] };
/** A cover whose shorter side is under this many pixels is too small to fill the frame in focus. */
const SHARP_FROM = 360;
const COUNTED = ["", "One", "Two", "Three", "Four"];

/**
 * The singer or the band. Their picture, full width and a screen long, drifting a little as the page scrolls
 * past: the foot of the page's head gives way to it, so some of it already shows there. It is ruled across five
 * times; their name stands on the rules, a line to a rule, and the button that plays the record hangs from one
 * (ruled.ts). Under it, a line about the record, where else to hear it, and whatever else of theirs is on the
 * shelves, a row each with its sleeve at its head. The picture comes from Spotify's page for the artist (GET /api/artists/[id]); where there
 * is none, as for every artist of the stand-in, the release's own cover stands in for it, and failing that the
 * name stands on the dark.
 */
export function ArtistSection({ release }: { release: Release }) {
  const shop = useShop();
  const p = usePlayer();
  const lead = release.artists[0];
  const others = release.artists.slice(1);
  const [artist, setArtist] = useState<Artist | null>(null);
  const [asked, setAsked] = useState(false);
  const [shown, setShown] = useState(false);
  const [soft, setSoft] = useState(false);
  const root = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const ruled = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!lead?.id) return;
    let alive = true;
    fetchArtist(lead.id)
      .then((a) => alive && setArtist(a))
      .catch((e: unknown) => console.error("[artist]", e instanceof Error ? e.message : e))
      .finally(() => alive && setAsked(true));
    return () => {
      alive = false;
    };
  }, [lead?.id]);

  // What else of theirs the shelves hold, and four of them to show: the nearest to this one in time, so that a
  // shelf of one artist's whole work doesn't show the same four on every page.
  const { also, theirs } = useMemo(() => {
    if (!lead) return { also: [], theirs: 0 };
    const all = [...shop.shelves.album, ...shop.shelves.song].filter((r) => r.id !== release.id && r.artists.some((a) => (lead.id ? a.id === lead.id : a.name === lead.name)));
    const when = (date: string) => Date.parse(date) || 0;
    const here = when(release.releaseDate);
    const near = [...all].sort((a, b) => Math.abs(when(a.releaseDate) - here) - Math.abs(when(b.releaseDate) - here)).slice(0, 4);
    return { also: near.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)), theirs: all.length };
  }, [shop.shelves, release.id, release.releaseDate, lead]);

  const portrait = artist?.image ?? null;
  // Nobody to show: the record's cover instead, once it is known that there is nobody.
  const picture = portrait ?? (asked && release.cover ? release.cover : null);
  const name = lead?.name ?? "";
  const lines = useMemo(() => linesOf(name, lineCount(name)), [name]);
  const rules = ON_RULES[lines.length] ?? ON_RULES[3];

  // The name's lines find their places along their rules.
  useLayoutEffect(() => {
    if (ruled.current) return standOnRules(ruled.current, name);
  }, [name]);

  // The picture drifts against the scroll.
  useGSAP(
    () => {
      const img = frame.current?.querySelector("img");
      if (!img || reducedMotion()) return;
      gsap.fromTo(img, { yPercent: -7 }, { yPercent: 7, ease: "none", scrollTrigger: { trigger: frame.current, start: "top bottom", end: "bottom top", scrub: true } });
    },
    { dependencies: [picture], scope: root },
  );

  // The frame is written in a rule at a time as each comes onto the screen; what stands under it, as it is reached.
  useGSAP(
    () => {
      if (!shop.revealed || reducedMotion()) return;
      if (ruled.current) revealRules(ruled.current);
      if (body.current) {
        const tl = copyIn(body.current, { stagger: 0.08 }).pause();
        ScrollTrigger.create({ trigger: body.current, start: "top 88%", once: true, onEnter: () => tl.play() });
      }
    },
    { dependencies: [shop.revealed], scope: root },
  );

  if (!lead) return null;
  // The stand-in's artists and releases have no page on Spotify to link to.
  const artistPage = artist !== null && !artist.id.startsWith("demo-") ? artist.externalUrl : null;
  const releasePage = release.uri.startsWith("demo:") ? null : release.externalUrl;
  const here = p.release?.id === release.id;
  const going = here && (p.status === "playing" || p.status === "loading");
  const summary = [
    `${release.kind === "album" ? "An album" : "A song"} by ${lead.name}${others.length ? `, with ${artistNames(others)}` : ""}.`,
    theirs ? `${COUNTED[theirs] ?? theirs} more of theirs ${theirs === 1 ? "is" : "are"} on the shelf.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className="release-artist" ref={root} aria-label={`About ${lead.name}`}>
      <div className="release-artist_frame" data-theme="dark" ref={frame} data-empty={asked && !picture ? "" : undefined}>
        {picture ? (
          <img
            className="release-artist_img"
            src={picture}
            alt={portrait ? lead.name : `Cover of ${release.title}`}
            decoding="async"
            draggable={false}
            data-cover={portrait ? undefined : ""}
            data-soft={!portrait && soft ? "" : undefined}
            data-in={shown ? "" : undefined}
            onLoad={(e) => {
              setSoft(Math.min(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight) < SHARP_FROM);
              setShown(true);
            }}
          />
        ) : null}
        <div className="ruled" ref={ruled}>
          {[1, 2, 3, 4, 5].map((n) => (
            <span className="ruled_row" key={n} aria-hidden>
              <span className="divider" data-ruled-rule />
            </span>
          ))}
          <h2 className="ruled_text heading-l">
            <span className="sr-only">{lead.name}</span>
            {lines.map((line, i) => (
              <span className="ruled_line" data-ruled-line data-on={rules[i]} aria-hidden key={`${i}-${line}`}>
                {line}
              </span>
            ))}
          </h2>
          <span className="ruled_button release-artist_listen" data-ruled-button>
            <Button onClick={() => (here ? player.toggle() : player.play(release))} aria-label={going ? `Pause ${release.title}` : `Listen to ${release.title}`}>
              {going ? "Pause" : "Listen"}
            </Button>
          </span>
        </div>
      </div>

      <div className="release-artist_body" data-theme="grey" ref={body}>
        <div className="release-artist_about">
          <p className="release-artist_summary paragraph-xl" data-split>
            {summary}
          </p>
          {artistPage || releasePage ? (
            <div className="release-artist_links">
              {artistPage ? (
                <span data-pop>
                  <ButtonLink href={artistPage} external>
                    Artist
                  </ButtonLink>
                </span>
              ) : null}
              {releasePage ? (
                <span className="release-artist_release" data-pop>
                  <ButtonLink href={releasePage} external>
                    Spotify
                  </ButtonLink>
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {also.length ? (
          <div className="release-artist_also">
            <p className="release-artist_bar eyebrow">
              <span className="mask">
                <span data-line>Also on the shelf</span>
              </span>
              <span className="mask">
                <span data-line className="tabular">
                  {pad2(theirs)}
                </span>
              </span>
            </p>
            {also.map((r) => (
              <PageLink key={`${r.kind}-${r.id}`} href={r.href} className="detail-row detail-row--pictured" data-hover>
                <span className="divider" data-rule />
                <span className="detail-row_cover" data-fade>
                  {r.coverSmall ? <img src={r.coverSmall} alt="" loading="lazy" decoding="async" draggable={false} /> : null}
                </span>
                <span className="eyebrow">
                  <span className="mask">
                    <span data-line>
                      {r.kind === "album" ? "Album" : "Song"}
                      {r.year ? ` · ${r.year}` : ""}
                    </span>
                  </span>
                </span>
                <span className="detail-row_value">
                  <span className="mask">
                    <span data-line>
                      <HoverText>{r.title}</HoverText>
                    </span>
                  </span>
                </span>
              </PageLink>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
