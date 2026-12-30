"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { useShop } from "@/components/home/store";
import { PageLink } from "@/components/transitions/PageLink";
import { Button, ButtonLink, HoverText, OneOf } from "@/components/ui/Button";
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
import { Pictures } from "./Pictures";
import { ScrollNext, type ScrollNextHandle } from "./ScrollNext";
import { Tracklist } from "./Tracklist";

/**
 * A release's page. Its head: the title, its credits under a rule, rows from one edge of the page to the other
 * (parts.tsx), and the place its disc flies to (`data-disc-slot="hero"`); on a wide screen that place is a frame
 * with the buttons in it and the head fills the screen, on a phone the head has two thirds of it and the buttons
 * are on the picture below. Then the singer or the band, what there is to see of the record, the tracklist,
 * and, at the page's end, the next release. The head is a sheet of paper lying on the singer's picture, and its foot gives way to it along a line
 * that is never still (dissolve.ts). Mounted afresh for every release, so each writes itself in.
 */
export function Detail({ release, next }: { release: Release; next: Release | null }) {
  const shop = useShop();
  const { viewRef, revealed, list, lead, mine } = shop;
  const p = usePlayer();
  const root = useRef<HTMLElement>(null);
  const hero = useRef<HTMLElement>(null);
  const end = useRef<ScrollNextHandle>(null);
  const titleRef = useRef<HTMLTitleElement>(null);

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
  // goes, or, read past that, the whole page dims; and round a disc called out of one of its rows it always dims.
  useEffect(() => {
    viewRef.current = {
      async leave(plan) {
        if (plan === "next" && end.current) return end.current.exit();
        const head = hero.current;
        if (!head || reducedMotion()) return;
        if (plan !== "pick" && head.getBoundingClientRect().bottom > 120) await copyOut(head, { duration: MOTION.detail.out });
        else await gsap.to(root.current, { autoAlpha: 0, duration: MOTION.transitions.fade, ease: "power1.in" });
      },
    };
    return () => {
      viewRef.current = null;
    };
  }, [viewRef]);

  // A release from the visitor's own library is one the server never saw, and its page's own title says no more
  // than "Album": it is named here, in the words the shop's own releases are named in by their pages' metadata.
  // A browser reads the first <title> of a page. React puts this one in the head before any other, and takes it
  // out with this release; Next.js puts the page's own there the same way, in its own time and often after this
  // one, so this one is kept the first.
  const named = `${release.title} — ${artistNames(release.artists) || "Unknown"} — ${SITE.name}`;
  useLayoutEffect(() => {
    const title = titleRef.current;
    if (!title) return;
    const first = () => {
      // Taken out of the page, it stays out.
      if (!title.isConnected) return;
      const now = document.head.querySelector("title");
      if (now !== title) document.head.insertBefore(title, now);
    };
    first();
    const watch = new MutationObserver(first);
    watch.observe(document.head, { childList: true });
    return () => watch.disconnect();
  }, [mine]);

  const here = p.release?.id === release.id;
  const going = here && (p.status === "playing" || p.status === "loading");
  const playWords = release.kind === "album" ? "Play album" : "Play song";
  const real = !release.uri.startsWith("demo:");
  const album = release.album ? shop.find("album", release.album.id) : null;
  const place = trackPlace(release);

  return (
    <article className="release" ref={root}>
      {mine ? <title ref={titleRef}>{named}</title> : null}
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
              <Button onClick={() => (here ? player.toggle() : player.play(release))} aria-label={going ? `Pause ${release.title}` : `Play ${release.title}`}>
                {/* As wide as its widest words whichever it says: the Spotify button beside it stays where it is. */}
                <OneOf words={[playWords, "Pause"]} said={going ? "Pause" : playWords} />
              </Button>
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
      <Pictures release={release} />
      <Tracklist release={release} />
      {next ? <ScrollNext next={next} ref={end} /> : null}
    </article>
  );
}
