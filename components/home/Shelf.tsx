"use client";

import { useEffect, useRef, useState } from "react";
import { useQueueChoice } from "@/components/player/QueueChoice";
import { PageLink } from "@/components/transitions/PageLink";
import { Button, HoverText } from "@/components/ui/Button";
import { Cd } from "@/components/ui/Cd";
import { AddIcon, CloseIcon } from "@/components/ui/icons";
import { artistNames, clock, pad2, releaseDay, runtime } from "@/lib/format";
import { reducedMotion, useGSAP } from "@/lib/gsap";
import { MOTION } from "@/lib/motion";
import { player, usePlayer } from "@/lib/player/store";
import { copyIn, copyOut } from "@/lib/reveal";
import { SHELF_LABEL } from "@/lib/routes";
import { SITE } from "@/lib/site";
import { useLenis } from "./SmoothScroll";
import { useShop } from "./store";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="shelf_row">
      <span className="divider" data-rule />
      <dt className="shelf_label eyebrow">
        <span className="mask">
          <span data-line>{label}</span>
        </span>
      </dt>
      <dd className="shelf_value paragraph-m">
        <span className="mask">
          <span data-line>{value}</span>
        </span>
      </dd>
    </div>
  );
}

/**
 * A shelf's screen: the row of discs is the 3D stage's (it stands on `data-shelf-anchor`, and is dragged,
 * wheeled and steered from this section); what is written here is the panel about the disc in front. When
 * another disc comes round, the panel writes itself out, then in again for the new one, once the row has settled.
 */
export function Shelf() {
  const shop = useShop();
  const { list, lead, route, revealed, narrowedBy, narrowedTo, draggingRef, viewRef } = shop;
  const p = usePlayer();
  const lenis = useLenis();
  const target = list[lead] ?? null;
  const choice = useQueueChoice();
  const [shown, setShown] = useState(target);
  const info = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const run = useRef(0);
  // On the first load the copy follows the header by a moment (the shelf is fanning out as both come).
  const introRef = useRef(revealed ? 0 : MOTION.preloader.copyAfter - MOTION.preloader.navAfter);

  // The disc in front changed: out with the old copy, then in with the new (below).
  useEffect(() => {
    if (!revealed || !target || target.id === shown?.id) return;
    const id = ++run.current;
    const timer = window.setTimeout(
      async () => {
        if (info.current) await copyOut(info.current);
        if (id === run.current) setShown(target);
      },
      draggingRef.current ? MOTION.panel.dragWaitMs : MOTION.panel.settleMs,
    );
    return () => window.clearTimeout(timer);
  }, [target, shown, revealed, draggingRef]);

  useGSAP(
    () => {
      if (revealed && info.current) copyIn(info.current, { stagger: MOTION.panel.inItemStagger, delay: introRef.current });
    },
    { dependencies: [revealed, shown?.id] },
  );

  useGSAP(
    () => {
      if (!revealed) return;
      if (foot.current) copyIn(foot.current, { delay: 0.25 + introRef.current });
      // Only the first load's copy waits (the panel above was written in just before this, with the same wait).
      introRef.current = 0;
    },
    { dependencies: [revealed] },
  );

  // How this page leaves: everything written on it goes.
  useEffect(() => {
    viewRef.current = {
      async leave() {
        run.current++;
        await Promise.all([info.current ? copyOut(info.current) : null, foot.current ? copyOut(foot.current) : null]);
      },
    };
    return () => {
      viewRef.current = null;
    };
  }, [viewRef]);

  // The wheel turns the shelf for as long as there are discs that way, so what is below has a way of its own.
  const toHighlights = () => {
    const below = document.getElementById("highlights");
    if (!below) return;
    if (lenis) lenis.scrollTo(below);
    else below.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth" });
  };

  const at = shown ? Math.max(0, list.findIndex((r) => r.id === shown.id)) : 0;
  // What the shelf is narrowed to, in a word or two; past that, how many things narrow it.
  const narrowed = narrowedBy > 2 ? `${narrowedBy} filters` : narrowedTo.join(" · ");
  const here = target !== null && p.release?.id === target.id;
  const going = here && (p.status === "playing" || p.status === "loading");

  return (
    <section
      className="shelf"
      data-shelf
      tabIndex={0}
      role="group"
      aria-roledescription="carousel"
      aria-label={`${SHELF_LABEL[route.kind]}: scroll, drag sideways or use the arrow keys to browse, Enter opens the one in front, Space turns it over`}
    >
      <h1 className="sr-only">
        {SITE.name}: {SHELF_LABEL[route.kind].toLowerCase()}
      </h1>
      <div className="shelf_anchor" data-shelf-anchor>
        {/* Where there is no 3D stage (no WebGL, or no script at all), the disc in front is drawn flat. */}
        {target ? (
          <PageLink href={target.href} className="fallback-disc" aria-label={`Open ${target.title}`}>
            <Cd cover={target.coverSmall || target.cover} />
          </PageLink>
        ) : null}
      </div>

      {shown ? (
        <div className="shelf_info" ref={info} key={shown.id} aria-live="polite">
          <p className="shelf_top eyebrow">
            <span className="shelf_where">
              <span className="mask">
                {/* Cut short where the panel is narrow: all of it is said to a pointer that rests there. */}
                <span data-line title={narrowed ? narrowedTo.join(" · ") : undefined}>
                  {SHELF_LABEL[route.kind]}
                  {narrowed ? ` · ${narrowed}` : shop.mine ? " · your library" : " · demo shelf"}
                </span>
              </span>
              {narrowed ? (
                <button type="button" className="shelf_clear" data-fade onClick={shop.clearFilters} aria-label="Show the whole shelf again" title="Show the whole shelf again">
                  <CloseIcon />
                </button>
              ) : null}
            </span>
            <span className="mask">
              <span data-line className="tabular">
                {pad2(at + 1)} / {pad2(list.length)}
              </span>
            </span>
          </p>
          <h2 className="shelf_title heading-s" data-split>
            {shown.title}
          </h2>
          <dl className="shelf_rows">
            <Row label="By" value={artistNames(shown.artists) || "Unknown"} />
            <Row label="Released" value={releaseDay(shown.releaseDate) || "Unknown"} />
            {shown.kind === "album" ? (
              <Row label="Tracks" value={`${shown.trackCount}${shown.durationMs ? ` · ${runtime(shown.durationMs)}` : ""}`} />
            ) : (
              <Row label={shown.album ? "From" : "Length"} value={shown.album ? shown.album.title : clock(shown.durationMs)} />
            )}
          </dl>
        </div>
      ) : (
        <div className="shelf_info">
          <p className="paragraph-m">Nothing on this shelf yet.</p>
        </div>
      )}

      <div className="shelf_foot" ref={foot}>
        <p className="shelf_hint eyebrow">
          <span data-fade>Drag or scroll to browse · tap to open</span>
          <button type="button" className="shelf_more" data-fade onClick={toHighlights}>
            Highlights below <i />
          </button>
        </p>
        {target ? (
          <span className="shelf_actions">
            {/* To play next or at the queue's end, as chosen; with nothing on, it starts the queue. */}
            <span data-pop>
              <button type="button" className="queue-button" {...choice.ask(target)} aria-label={`Add ${target.title} to the queue`} title="Add to queue">
                <AddIcon />
              </button>
            </span>
            {choice.menu}
            <span data-pop>
              <Button onClick={() => (here ? player.toggle() : player.play(target))} aria-label={going ? `Pause ${target.title}` : `Play ${target.title}`}>
                {/* Both words lie in the one place, the one not said unseen: the button is as wide as Pause whichever
                    it says, so that the hint and the queue's button beside it stay where they are. */}
                <span className="shelf_play">
                  <span data-said={going ? undefined : ""}>
                    <HoverText>Play</HoverText>
                  </span>
                  <span data-said={going ? "" : undefined}>
                    <HoverText>Pause</HoverText>
                  </span>
                </span>
              </Button>
            </span>
          </span>
        ) : null}
      </div>
    </section>
  );
}
