"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { useShop } from "@/components/home/store";
import { PageLink } from "@/components/transitions/PageLink";
import { Button, ButtonLink, HoverText } from "@/components/ui/Button";
import { Cd } from "@/components/ui/Cd";
import { artistNames, availability, pad2, releaseDay, releaseType, runtime, trackPlace } from "@/lib/format";
import { gsap, reducedMotion, useGSAP } from "@/lib/gsap";
import { MOTION } from "@/lib/motion";
import type { Release } from "@/lib/music/types";
import { player, usePlayer } from "@/lib/player/store";
import { copyOut, headIn } from "@/lib/reveal";
import { SHELF_LABEL } from "@/lib/routes";
import { shelfOf, SITE } from "@/lib/site";
import { ArtistSection } from "./ArtistSection";
import { dissolve } from "./dissolve";
import { Credit, DetailRow } from "./parts";
import { ScrollNext, type ScrollNextHandle } from "./ScrollNext";
import { Tracklist } from "./Tracklist";

/**
 * A release's page. Its head: the title, its credits under a rule, rows from one edge of the page to the other
 * (parts.tsx), and the place its disc flies to (`data-disc-slot="hero"`); on a wide screen that place is a frame
 * with the buttons in it and the head fills the screen, on a phone the head has two thirds of it and the buttons
 * are on the picture below. Then the singer or the band, the tracklist, and, at the page's end, the next
 * release. The head is a sheet of paper lying on the singer's picture, and its foot gives way to it along a line
 * that is never still (dissolve.ts). Mounted afresh for every release, so each writes itself in.
 */
export function Detail({ release, next }: { release: Release; next: Release | null }) {
  const shop = useShop();
  const { viewRef, revealed, list, lead } = shop;
  const p = usePlayer();
  const root = useRef<HTMLElement>(null);
  const hero = useRef<HTMLElement>(null);
  const end = useRef<ScrollNextHandle>(null);

  useGSAP(
    () => {
      if (revealed && hero.current) headIn(hero.current, 0.12);
    },
    { dependencies: [revealed] },
  );

  // The head's foot is cut along a living line, over the section that follows it. The line finds its shape once
  // the page is on show.
  const onShow = useEffectEvent(() => revealed);
  useLayoutEffect(() => {
    const sheet = hero.current;
    const under = sheet?.nextElementSibling;
    if (!sheet || !(under instanceof HTMLElement) || !under.matches(".release-artist")) return;
    return dissolve(sheet, under, () => onShow());
  }, []);

  // How this page leaves. To the next release: its end plays out (ScrollNext). Otherwise the copy at its head
  // goes, or, read past that, the whole page dims.
  useEffect(() => {
    viewRef.current = {
      async leave(plan) {
        if (plan === "next" && end.current) return end.current.exit();
        const head = hero.current;
        if (!head || reducedMotion()) return;
        if (head.getBoundingClientRect().bottom > 120) await copyOut(head, { duration: MOTION.detail.out });
        else await gsap.to(root.current, { autoAlpha: 0, duration: MOTION.transitions.fade, ease: "power1.in" });
      },
    };
    return () => {
      viewRef.current = null;
    };
  }, [viewRef]);

  // A release from the visitor's own library is one the server never saw: its page gets its name here. (The
  // shop's own releases are named by their pages' metadata, in the same words.)
  const named = `${release.title} — ${artistNames(release.artists) || "Unknown"} — ${SITE.name}`;
  useEffect(() => {
    const before = document.title;
    if (before === named) return;
    document.title = named;
    return () => {
      if (document.title === named) document.title = before;
    };
  }, [named]);

  const here = p.release?.id === release.id;
  const going = here && (p.status === "playing" || p.status === "loading");
  const real = !release.uri.startsWith("demo:");
  const login = shop.signInFor(release);
  const album = release.album ? shop.find("album", release.album.id) : null;
  const place = trackPlace(release);

  return (
    <article className="release" ref={root}>
      {/* `data-solo`: no singer to show under it, so its buttons stay on it at every width. */}
      <header className="release-hero" ref={hero} data-solo={release.artists.length ? undefined : ""}>
        <div className="release-hero_bar eyebrow">
          <PageLink href={shelfOf(release.kind)} className="release-hero_back" data-hover data-fade>
            <i aria-hidden />
            <HoverText>{SHELF_LABEL[release.kind]}</HoverText>
          </PageLink>
          <span className="mask">
            <span data-line className="tabular">
              {pad2(lead + 1)} / {pad2(list.length)}
            </span>
          </span>
        </div>

        <h1 className="release-hero_title heading-l" data-split>
          {release.title}
        </h1>

        <div className="credits">
          <span className="divider" data-rule />
          <Credit label="By" value={artistNames(release.artists) || "Unknown"} />
          {release.label ? <Credit label="Label" value={release.label} /> : null}
          <Credit label="Released" value={releaseDay(release.releaseDate) || "Unknown"} />
        </div>

        <dl className="release-hero_rows">
          <DetailRow label="Year">{release.year || "—"}</DetailRow>
          <DetailRow label="Type">{releaseType(release)}</DetailRow>
          {release.kind === "album" ? <DetailRow label="Tracks">{release.trackCount}</DetailRow> : null}
          {release.discs > 1 ? <DetailRow label="Discs">{release.discs}</DetailRow> : null}
          {release.durationMs ? <DetailRow label="Runtime">{runtime(release.durationMs)}</DetailRow> : null}
          {release.album ? (
            <DetailRow label="Album">{album ? <PageLink href={album.href}>{release.album.title}</PageLink> : release.album.title}</DetailRow>
          ) : null}
          {place ? <DetailRow label="Track">{place}</DetailRow> : null}
          {release.restricted ? <DetailRow label="Availability">{availability(release.restricted)}</DetailRow> : null}
        </dl>

        <div className="release-hero_stage">
          <i className="plus" data-at="tl" data-pop />
          <i className="plus" data-at="tr" data-pop />
          <i className="plus" data-at="bl" data-pop />
          <i className="plus" data-at="br" data-pop />
          {/* The 3D stage stands this release's disc here (components/three/DiscScene.ts); without one, it is drawn flat. */}
          <div className="release-hero_slot" data-disc-slot="hero">
            <span className="fallback-disc">
              <Cd cover={release.cover} />
            </span>
          </div>
          <div className="release-hero_actions">
            <span data-button>
              {login ? (
                <ButtonLink href={login} plain>
                  Log in to listen
                </ButtonLink>
              ) : (
                <Button onClick={() => (here ? player.toggle() : player.play(release))} aria-label={going ? `Pause ${release.title}` : `Play ${release.title}`}>
                  {going ? "Pause" : release.kind === "album" ? "Play album" : "Play song"}
                </Button>
              )}
            </span>
            {real ? (
              <span data-button>
                <ButtonLink href={release.externalUrl} external>
                  Spotify
                </ButtonLink>
              </span>
            ) : null}
          </div>
        </div>
      </header>

      <ArtistSection release={release} />
      <Tracklist release={release} />
      {next ? <ScrollNext next={next} ref={end} /> : null}
    </article>
  );
}
