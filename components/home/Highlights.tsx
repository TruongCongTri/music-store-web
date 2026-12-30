"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { PageLink } from "@/components/transitions/PageLink";
import { Button, OneOf } from "@/components/ui/Button";
import { Cd } from "@/components/ui/Cd";
import { PauseIcon, PlayIcon } from "@/components/ui/icons";
import { ago, artistNames, clock } from "@/lib/format";
import { gsap, reducedMotion, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { localListens, localResume } from "@/lib/player/history";
import { player, usePlayer } from "@/lib/player/store";
import { copyIn } from "@/lib/reveal";
import { SHELF_LABEL } from "@/lib/routes";
import { SITE } from "@/lib/site";
import { useNow, useShop } from "./store";

/** One sleeve in a strip: what it shows, where it leads, what it plays. */
interface Item {
  key: string;
  title: string;
  by: string;
  cover: string;
  note: string;
  /** Its release's page, when a shelf holds it. */
  href: string | null;
  play: (() => void) | null;
  /** The release it belongs to, to mark it while it plays. */
  releaseId: string;
}

/** Where the visitor left off: what it is, how far in, and how to go on. */
interface Unfinished {
  title: string;
  by: string;
  cover: string;
  positionMs: number;
  durationMs: number;
  href: string | null;
  resume(): void;
}

function Card({ item, playingId, going }: { item: Item; playingId: string | null; going: boolean }) {
  const here = playingId === item.releaseId;
  const text = (
    <>
      <span className="card_title">{item.title}</span>
      <span className="card_meta">{item.by}</span>
      {item.note ? <span className="card_meta">{item.note}</span> : null}
    </>
  );
  return (
    <article className="card" data-card data-playing={here && going ? "" : undefined}>
      <button
        type="button"
        className="card_art"
        disabled={!item.play}
        onClick={() => (here ? player.toggle() : item.play?.())}
        aria-label={here && going ? `Pause ${item.title}` : `Play ${item.title} by ${item.by}`}
      >
        <Cd className="card_cd" cover={item.cover} />
        <img className="card_sleeve" src={item.cover} alt="" loading="lazy" decoding="async" draggable={false} />
        <span className="card_badge">{here && going ? <PauseIcon /> : <PlayIcon />}</span>
      </button>
      {item.href ? (
        <PageLink className="card_text" href={item.href}>
          {text}
        </PageLink>
      ) : (
        <div className="card_text">{text}</div>
      )}
    </article>
  );
}

/**
 * Below the shelf: where the visitor left off, what they played last, and what was added last. With a Spotify
 * account connected these are the account's (played anywhere); without one, what was played in this browser.
 */
export function Highlights() {
  const shop = useShop();
  const { library, shelves, route, find } = shop;
  const p = usePlayer();
  const now = useNow();
  const listens = useSyncExternalStore(localListens.subscribe, localListens.get, localListens.getServer);
  const stored = useSyncExternalStore(localResume.subscribe, localResume.get, localResume.getServer);
  const root = useRef<HTMLElement>(null);
  const bar = useRef<HTMLElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const connected = library?.connected === true;
  // The demo is on show wherever a signed-in visitor's library has nothing to put in its place.
  const demoOnShow = !(connected && library !== null && library.albums.length > 0 && library.songs.length > 0);
  const when = (iso: string) => (now ? ago(iso, now) : "");

  const recent = useMemo<Item[]>(() => {
    // Spotify's record of the account, read when the page loaded. It is a little behind: what has been played
    // here since is not in it yet, and goes in front from this browser's own notes.
    const theirs = connected && library ? library.recent : [];
    const since = theirs[0]?.playedAt ?? "";
    const items: Item[] = [];
    const tracks = new Set<string>();
    for (const l of listens) {
      if (connected && l.playedAt <= since) continue;
      const release = find(l.kind, l.releaseId);
      if (!release || tracks.has(l.trackId)) continue;
      tracks.add(l.trackId);
      items.push({ key: l.trackId, title: l.title, by: l.artists, cover: release.coverSmall || release.cover, note: l.playedAt, href: release.href, play: () => player.play(release, l.index), releaseId: release.id });
    }
    // Each song once, at its latest play.
    for (const { song, playedAt } of theirs) {
      if (tracks.has(song.id)) continue;
      tracks.add(song.id);
      items.push({
        key: `${song.id}-${playedAt}`,
        title: song.title,
        by: artistNames(song.artists),
        cover: song.coverSmall || song.cover,
        note: playedAt,
        href: (find("song", song.id) ?? (song.album ? find("album", song.album.id) : null))?.href ?? null,
        play: () => player.play(song),
        releaseId: song.id,
      });
    }
    return items;
  }, [connected, library, listens, find]);

  const added = useMemo<{ dated: boolean; items: Item[] }>(() => {
    const shelf = shelves[route.kind];
    const dated = shelf.filter((r) => r.addedAt).sort((a, b) => (b.addedAt ?? "").localeCompare(a.addedAt ?? ""));
    const list = (dated.length ? dated : shelf).slice(0, 12);
    return {
      dated: dated.length > 0,
      items: list.map((r) => ({ key: r.id, title: r.title, by: artistNames(r.artists), cover: r.coverSmall || r.cover, note: r.addedAt ?? "", href: r.href, play: () => player.play(r), releaseId: r.id })),
    };
  }, [shelves, route.kind]);

  // What to go on with: what the player holds; failing that, what Spotify says the account was playing; failing
  // that, where this browser left off.
  const live = p.release !== null;
  const unfinished = useMemo<Unfinished | null>(() => {
    if (connected && library?.resume) {
      const { song, positionMs } = library.resume;
      return {
        title: song.title,
        by: artistNames(song.artists),
        cover: song.coverSmall || song.cover,
        positionMs,
        durationMs: song.durationMs,
        href: find("song", song.id)?.href ?? null,
        resume: () => player.play(song, 0, positionMs),
      };
    }
    if (!stored) return null;
    const release = find(stored.kind, stored.releaseId);
    if (!release) return null;
    return {
      title: stored.title,
      by: stored.artists,
      cover: release.coverSmall || release.cover,
      positionMs: stored.positionMs,
      durationMs: stored.durationMs,
      href: release.href,
      resume: () => player.play(release, stored.index, stored.positionMs),
    };
  }, [connected, library, stored, find]);

  // While something is loaded, the bar and the clock follow it, frame by frame.
  useEffect(() => {
    if (!live) return;
    const draw = () => {
      const total = player.getState().durationMs;
      const at = player.position();
      if (bar.current) bar.current.style.transform = `scaleX(${total ? Math.min(1, at / total) : 0})`;
      if (time.current) time.current.textContent = `${clock(at)} / ${clock(total)}`;
    };
    gsap.ticker.add(draw);
    return () => gsap.ticker.remove(draw);
  }, [live]);

  // Each block writes itself in as it is scrolled to.
  useGSAP(
    () => {
      if (!shop.revealed || reducedMotion()) return;
      for (const block of gsap.utils.toArray<HTMLElement>("[data-reveal]", root.current)) {
        const tl = copyIn(block).pause();
        const cards = block.querySelectorAll("[data-card]");
        if (cards.length) tl.fromTo(cards, { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: 0.06, clearProps: "transform" }, 0.15);
        ScrollTrigger.create({ trigger: block, start: "top 86%", once: true, onEnter: () => tl.play() });
      }
    },
    { dependencies: [shop.revealed], scope: root },
  );

  const going = p.status === "playing" || p.status === "loading";
  const current = live
    ? { title: p.title, by: p.artists, cover: p.cover, href: p.release && find(p.release.kind, p.release.id) ? p.release.href : null }
    : unfinished;
  const ratio = !live && unfinished?.durationMs ? Math.min(1, unfinished.positionMs / unfinished.durationMs) : 0;

  return (
    <section className="highlights" id="highlights" data-theme="dark" ref={root} aria-label="Highlights">
      <header className="highlights_head" data-reveal>
        <p className="eyebrow">
          <span className="mask">
            <span data-line>Highlights</span>
          </span>
          <span className="mask">
            <span data-line>{connected ? "From your Spotify" : "On this device"}</span>
          </span>
        </p>
        <h2 className="heading-l" data-split>
          Back where you were
        </h2>
      </header>

      <div className="highlights_block" data-reveal>
        <span className="divider" data-rule />
        <p className="highlights_label eyebrow">
          <span className="mask">
            <span data-line>Continue listening</span>
          </span>
        </p>
        {/* Keyed apart, the room and the record: one comes in as the other goes, not one box turned into the other. */}
        {current ? (
          <div key="record" className="resume" data-fade>
            <Cd className="resume_cd" cover={current.cover} spinning={live ? (p.status === "playing" ? true : "paused") : false} />
            <div className="resume_body">
              {current.href ? (
                <PageLink href={current.href} className="resume_title heading-s">
                  <span>{current.title}</span>
                </PageLink>
              ) : (
                <p className="resume_title heading-s">
                  <span>{current.title}</span>
                </p>
              )}
              <p className="resume_meta">
                <span>{current.by}</span>
                <span className="tabular" ref={time}>
                  {live ? "" : unfinished ? `${clock(unfinished.positionMs)} / ${clock(unfinished.durationMs)}` : ""}
                </span>
              </p>
              <span className="resume_bar">
                <i ref={bar} style={live ? undefined : { transform: `scaleX(${ratio})` }} />
              </span>
              <Button onClick={() => (live ? player.toggle() : unfinished?.resume())}>
                {/* As wide as Resume whichever it says. */}
                <OneOf words={["Resume", "Play", "Pause"]} said={live ? (going ? "Pause" : "Play") : "Resume"} />
              </Button>
            </div>
          </div>
        ) : (
          <div key="room" className="highlights_room">
            <p className="highlights_empty paragraph-m" data-fade>
              Nothing on the go. Press play on a disc and it will wait for you here.
            </p>
            {/* A record's room, unseen: what is played first takes it, and nothing under it moves. */}
            <div className="resume" data-room aria-hidden inert>
              <Cd className="resume_cd" cover="" />
              <div className="resume_body">
                <p className="resume_title heading-s" />
                <p className="resume_meta">
                  <span>&nbsp;</span>
                </p>
                <span className="resume_bar" />
                <Button>
                  <OneOf words={["Resume", "Play", "Pause"]} said="Resume" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="highlights_block" data-reveal>
        <span className="divider" data-rule />
        <p className="highlights_label eyebrow">
          <span className="mask">
            <span data-line>Recently played</span>
          </span>
          {/* As wide as two digits, whatever it says; and the dash and the count are two things, not one text
              growing leftwards: the count comes in where the dash was, and nothing moves along. */}
          <span className="mask highlights_count">
            <span data-line className="tabular">
              {recent.length ? <span key="count">{String(recent.length).padStart(2, "0")}</span> : <span key="none">—</span>}
            </span>
            <span className="tabular" aria-hidden>
              00
            </span>
          </span>
        </p>
        {recent.length ? (
          <div key="row" className="strip">
            {/* Keyed by place, not by song: a song begun here goes in front by changing what each card shows, where
                keyed by song it would push every card along under the visitor's eyes. */}
            {recent.map((item, place) => (
              <Card key={place} item={{ ...item, note: when(item.note) }} playingId={p.release?.id ?? null} going={going} />
            ))}
          </div>
        ) : (
          <div key="room" className="highlights_room">
            <p className="highlights_empty paragraph-m" data-fade>
              {connected ? "Spotify has no recent listening for this account yet." : "What you play here will line up in this row."}
            </p>
            {/* A row's room, unseen: the first song played here takes it, and nothing under it moves. */}
            <div className="strip" data-room aria-hidden inert>
              <span className="card">
                <span className="card_art" />
                <span className="card_text" />
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="highlights_block" data-reveal>
        <span className="divider" data-rule />
        <p className="highlights_label eyebrow">
          <span className="mask">
            <span data-line>{added.dated ? "Recently added" : "New on the shelf"}</span>
          </span>
          <span className="mask">
            <span data-line>{SHELF_LABEL[route.kind]}</span>
          </span>
        </p>
        <div className="strip">
          {added.items.map((item) => (
            <Card key={item.key} item={{ ...item, note: item.note && now ? `Added ${when(item.note)}` : "" }} playingId={p.release?.id ?? null} going={going} />
          ))}
        </div>
      </div>

      <footer className="footer">
        <p className="footer_mark heading-xl" aria-hidden>
          {SITE.name}
        </p>
        <div className="footer_rows">
          <p>
            {SITE.name} is a record shop you spin with your thumb.{" "}
            {demoOnShow ? "Its shelf is a demo: the records of Ryuichi Sakamoto and Yellow Magic Orchestra, in sleeves from the Cover Art Archive, with a synthesiser in your browser standing in for the recordings." : "Music, covers and artists' pictures come from Spotify."}
          </p>
          <p>Playing through Spotify needs a Premium account; every release also opens in Spotify itself.</p>
        </div>
      </footer>
    </section>
  );
}
