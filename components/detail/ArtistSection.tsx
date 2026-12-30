"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLenis } from "@/components/home/SmoothScroll";
import { useShop } from "@/components/home/store";
import { PageLink } from "@/components/transitions/PageLink";
import { Button, ButtonLink, HoverText, OneOf } from "@/components/ui/Button";
import { fetchArtist, fetchTrailer } from "@/lib/api/browser";
import type { Trailer } from "@/lib/api/contracts";
import { YOUTUBE } from "@/lib/api/endpoints";
import { artistNames, pad2 } from "@/lib/format";
import { gsap, reducedMotion, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { filmOf } from "@/lib/music/soundtrack";
import type { Artist, Release } from "@/lib/music/types";
import { player, usePlayer } from "@/lib/player/store";
import { copyIn } from "@/lib/reveal";
import { barOf } from "@/lib/youtube/still";
import { lineCount, linesOf, revealButton, revealRules, standOnRules } from "./ruled";

/** The rules (1 to 5, from the top) a name's lines stand on, by how many lines it takes. */
const ON_RULES: Record<number, number[]> = { 1: [3], 2: [3, 4], 3: [2, 3, 4] };
/** A cover whose shorter side is under this many pixels is too small to fill the frame in focus. */
const SHARP_FROM = 360;
/** How long the picture waits for a soundtrack's trailer before it is the artist's, or the cover. */
const TRAILER_WAIT_MS = 3000;
/** Room kept between the trailer and the bars fixed to the screen's top and foot, in px. */
const BAR_ROOM = 16;

/**
 * The band of the screen that the bars fixed to it leave clear, in px from its top: the header (at the top on a wide
 * screen, a dock at the foot on a phone) and the plate of what is playing, when it shows.
 */
function clearBand(): { top: number; bottom: number } {
  const band = { top: 0, bottom: window.innerHeight };
  for (const bar of document.querySelectorAll<HTMLElement>(".nav, .dock-player")) {
    const box = bar.getBoundingClientRect();
    if (!box.height || getComputedStyle(bar).visibility === "hidden") continue;
    if (box.top + box.bottom < window.innerHeight) band.top = Math.max(band.top, box.bottom + BAR_ROOM);
    else band.bottom = Math.min(band.bottom, box.top - BAR_ROOM);
  }
  return band;
}
const COUNTED = ["", "One", "Two", "Three", "Four"];

/**
 * The singer or the band. Their picture, full width and a screen long, drifting a little as the page scrolls
 * past: the foot of the page's head gives way to it, so some of it already shows there. It is ruled across five
 * times; their name stands on the rules, a line to a rule, and the button that plays the record hangs from one
 * (ruled.ts). Under it, a line about the record, where else to hear it, and whatever else of theirs is on the
 * shelves, a row each with its sleeve at its head. The picture comes from Spotify's page for the artist (GET /api/artists/[id]); where there
 * is none, as for every artist of the stand-in, the release's own cover stands in for it, and failing that the
 * name stands on the dark.
 *
 * A soundtrack from Spotify shows its film's trailer instead, where its studio's channel on YouTube has one (GET
 * /api/trailer; a signed-in visitor, on a site with a YouTube key): YouTube's still of it, with a button on the last
 * rule that plays it here, in YouTube's own player, and a line that says whose it is, on YouTube. The picture waits
 * for that answer, so that one picture never gives way to another. The still's black bars, when it has them, are
 * kept outside the frame (lib/youtube/still.ts). The trailer stops the music; music started again puts the trailer
 * away.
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
  const watchRef = useRef<HTMLDivElement>(null);
  const trailerButtonRef = useRef<HTMLSpanElement>(null);
  const lenis = useLenis();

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

  // A soundtrack of the visitor's (the demo shelf has none), and its film's trailer. Only Spotify's records are
  // a signed-in visitor's, whom alone the route answers.
  const film = useMemo(() => (release.kind === "album" && !release.uri.startsWith("demo:") ? filmOf(release.title) : null), [release.kind, release.uri, release.title]);
  const looks = film !== null && shop.trailers;
  const [trailer, setTrailer] = useState<Trailer | null>(null);
  const [looked, setLooked] = useState(false);
  // The picture waits a while for the answer, no longer: a trailer found after that has its button, not its still.
  const [late, setLate] = useState(false);
  // A still that YouTube names and doesn't give: the artist's picture after all, and the button still.
  const [lost, setLost] = useState(false);
  // How much of the still's height each of its black bars is, measured once it has loaded (lib/youtube/still.ts).
  const [bar, setBar] = useState(0);
  const [watching, setWatching] = useState(false);
  const refocusRef = useRef(false);
  useEffect(() => {
    if (!looks) return;
    let alive = true;
    // Within what the route takes: a title and a label of 200 characters, four copyright lines of 300.
    const rights = release.copyrights.slice(0, 4).map((line) => line.text.slice(0, 300));
    fetchTrailer({ title: release.title.slice(0, 200), label: (release.label ?? "").slice(0, 200), rights, year: release.year })
      .then((t) => alive && setTrailer(t))
      .catch((e: unknown) => console.error("[trailer] a soundtrack's trailer could not be looked for:", e instanceof Error ? e.message : e))
      .finally(() => alive && setLooked(true));
    return () => {
      alive = false;
    };
  }, [looks, release.title, release.label, release.copyrights, release.year]);
  useEffect(() => {
    if (!looks || looked) return;
    const timer = window.setTimeout(() => setLate(true), TRAILER_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [looks, looked]);

  // Music started again while the trailer plays (from the dock, the sheet): the trailer is put away. It counts once
  // the music has been seen to stop, which pressing the trailer asked for.
  useEffect(() => {
    if (!watching) return;
    // A track still loading may play a moment before the pause it was sent takes.
    const { status } = player.getState();
    let stopped = status !== "playing" && status !== "loading";
    return player.subscribe(() => {
      const playing = player.getState().status === "playing";
      if (!playing) stopped = true;
      else if (stopped) setWatching(false);
    });
  }, [watching]);

  // Opened, the trailer comes to the middle of the screen and its Close takes the focus; closed with Close, the focus
  // goes back to the button that opened it.
  const bringTrailer = useEffectEvent(() => {
    const box = watchRef.current;
    const video = box?.querySelector("iframe");
    if (!box || !video) return;
    box.querySelector<HTMLButtonElement>(".release-artist_watch-close button")?.focus({ preventScroll: true });
    // The player, its Close and its credit, in the middle of what the header and the player's plate leave clear;
    // the player's top in sight, whatever else doesn't fit.
    const from = video.getBoundingClientRect().top;
    const to = box.lastElementChild?.getBoundingClientRect().bottom ?? video.getBoundingClientRect().bottom;
    const clear = clearBand();
    const top = window.scrollY + from - Math.max(clear.top, clear.top + (clear.bottom - clear.top - (to - from)) / 2);
    if (lenis) lenis.scrollTo(top);
    else window.scrollTo({ top, behavior: reducedMotion() ? "auto" : "smooth" });
  });
  useEffect(() => {
    if (watching) return bringTrailer();
    if (!refocusRef.current) return;
    refocusRef.current = false;
    trailerButtonRef.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [watching]);
  const watch = () => {
    const { status } = player.getState();
    if (status === "playing" || status === "loading") player.toggle();
    setWatching(true);
  };
  const unwatch = () => {
    refocusRef.current = true;
    setWatching(false);
  };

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

  // A soundtrack's trailer found in time: its still. Nothing while it is looked for.
  const waits = looks && !looked && !late;
  const still = trailer && !late && !lost ? trailer.still.url : null;
  const portrait = still ? null : (artist?.image ?? null);
  // Nobody to show: the record's cover instead, once it is known that there is nobody.
  const picture = waits ? null : (still ?? portrait ?? (asked && release.cover ? release.cover : null));
  const name = lead?.name ?? "";
  const lines = useMemo(() => linesOf(name, lineCount(name)), [name]);
  const rules = ON_RULES[lines.length] ?? ON_RULES[3];

  // The name's lines find their places along their rules.
  useLayoutEffect(() => {
    if (ruled.current) return standOnRules(ruled.current, name);
  }, [name]);

  // The picture drifts against the scroll: no farther for a still with bars, which is taller than what it shows.
  const barred = still !== null && bar > 0;
  useGSAP(
    () => {
      const img = frame.current?.querySelector("img");
      if (!img || reducedMotion()) return;
      const far = 7 * (barred ? 1 - 2 * bar : 1);
      gsap.fromTo(img, { yPercent: -far }, { yPercent: far, ease: "none", scrollTrigger: { trigger: frame.current, start: "top bottom", end: "bottom top", scrub: true } });
    },
    { dependencies: [picture, barred, bar], scope: root },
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

  // The trailer's button, which may come after the frame was written in, is written in by itself.
  useGSAP(
    () => {
      if (shop.revealed && trailerButtonRef.current) revealButton(trailerButtonRef.current);
    },
    { dependencies: [shop.revealed, trailer], scope: root },
  );

  if (!lead) return null;
  // The stand-in's artists and releases have no page on Spotify to link to.
  const artistPage = artist !== null && !artist.id.startsWith("demo-") ? artist.externalUrl : null;
  const releasePage = release.uri.startsWith("demo:") ? null : release.externalUrl;
  const here = p.release?.id === release.id;
  const going = here && (p.status === "playing" || p.status === "loading");
  // Whose the trailer is, on YouTube, and YouTube's terms: under its still, or under its player.
  const credit = trailer ? (
    <p className="release-artist_credit eyebrow">
      <a href={`${YOUTUBE.watch}?v=${trailer.videoId}`} target="_blank" rel="noopener noreferrer">
        {`Trailer: ${trailer.channel} on YouTube`}
      </a>
      <a href={YOUTUBE.terms} target="_blank" rel="noopener noreferrer">
        YouTube’s terms
      </a>
    </p>
  ) : null;
  const summary = [
    `${release.kind === "album" ? "An album" : "A song"} by ${lead.name}${others.length ? `, with ${artistNames(others)}` : ""}.`,
    theirs ? `${COUNTED[theirs] ?? theirs} more of theirs ${theirs === 1 ? "is" : "are"} on the shelf.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className="release-artist" ref={root} aria-label={`About ${lead.name}`}>
      <div
        className="release-artist_frame"
        data-theme="dark"
        ref={frame}
        data-empty={asked && !waits && !picture ? "" : undefined}
        data-watching={watching ? "" : undefined}
      >
        {picture ? (
          <img
            key={picture}
            className="release-artist_img"
            src={picture}
            // A still is read for its bars, which its host allows.
            crossOrigin={still ? "anonymous" : undefined}
            alt={still ? `From the trailer of ${film?.name ?? release.title}` : portrait ? lead.name : `Cover of ${release.title}`}
            decoding="async"
            draggable={false}
            data-cover={portrait ? undefined : ""}
            data-soft={!portrait && soft ? "" : undefined}
            data-barred={barred ? "" : undefined}
            data-in={shown ? "" : undefined}
            onLoad={(e) => {
              const img = e.currentTarget;
              const measured = still ? barOf(img) : 0;
              if (still) {
                img.style.setProperty("--bar", measured.toFixed(4));
                setBar(measured);
              }
              // A still's bars are no picture: what lies between them is what has to fill the frame.
              setSoft(Math.min(img.naturalWidth, img.naturalHeight * (1 - 2 * measured)) < SHARP_FROM);
              setShown(true);
            }}
            onError={
              still
                ? () => {
                    console.error("[trailer] a trailer's still did not load");
                    setLost(true);
                  }
                : undefined
            }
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
              {/* As wide as Listen whichever it says: the trailer's button beside it stays where it is. */}
              <OneOf words={["Listen", "Pause"]} said={going ? "Pause" : "Listen"} />
            </Button>
          </span>
          {trailer ? (
            <span className="ruled_button release-artist_trailer" ref={trailerButtonRef}>
              <Button onClick={watch} aria-label={`Play the trailer of ${film?.name ?? release.title}`}>
                Trailer
              </Button>
            </span>
          ) : null}
        </div>
        {watching && trailer ? (
          <div
            className="release-artist_watch"
            ref={watchRef}
            role="group"
            aria-label="Trailer"
            onKeyDown={(e) => {
              if (e.key === "Escape") unwatch();
            }}
          >
            {/* YouTube's own player, in its privacy-enhanced mode; YouTube's name on it is never covered. */}
            <iframe
              className="release-artist_video"
              src={`${YOUTUBE.embed}/${trailer.videoId}?autoplay=1&playsinline=1&rel=0`}
              title={`Trailer: ${trailer.title}`}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
            <span className="release-artist_watch-close">
              <Button onClick={unwatch}>Close</Button>
            </span>
            {credit}
          </div>
        ) : null}
        {still && !watching ? credit : null}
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
                <span className="detail-row_cover" data-fade data-sleeve>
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
