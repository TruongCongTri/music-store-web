"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLenis } from "@/components/home/SmoothScroll";
import { useShop } from "@/components/home/store";
import { PageLink } from "@/components/transitions/PageLink";
import { HoverText } from "@/components/ui/Button";
import { Cd } from "@/components/ui/Cd";
import {
  CloseIcon,
  EjectIcon,
  LyricsIcon,
  MuteIcon,
  NextIcon,
  PageIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  QueueIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  SoundIcon,
  SpotifyIcon,
} from "@/components/ui/icons";
import { SITE_API } from "@/lib/api/endpoints";
import { clock } from "@/lib/format";
import { gsap, reducedMotion, useGSAP } from "@/lib/gsap";
import { EASE, MOTION } from "@/lib/motion";
import { player, usePlayer, type PlayerState } from "@/lib/player/store";
import type { UpNext } from "@/lib/player/types";
import { Backdrop } from "./Backdrop";
import { useDeviceChoice } from "./DeviceChoice";
import { Lyrics } from "./Lyrics";

/**
 * The timeline: where the track is, drawn per frame, and a handle to drag it somewhere else. `held`: Spotify won't
 * move about in what is on just now (an advertisement), so there is no handle, and nothing to drag.
 */
function Timeline({ live, held }: { live: boolean; held: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const elapsed = useRef<HTMLSpanElement>(null);
  const total = useRef<HTMLSpanElement>(null);
  const drag = useRef<number | null>(null);

  useEffect(() => {
    if (!live) return;
    const draw = () => {
      const duration = player.getState().durationMs;
      const at = drag.current !== null ? drag.current * duration : player.position();
      track.current?.style.setProperty("--p", String(duration ? Math.min(1, at / duration) : 0));
      if (elapsed.current) elapsed.current.textContent = clock(at);
      if (total.current) total.current.textContent = clock(duration);
    };
    gsap.ticker.add(draw);
    return () => gsap.ticker.remove(draw);
  }, [live]);

  const ratio = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - box.left) / Math.max(1, box.width)));
  };

  return (
    <>
      <div
        className="timeline"
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Position in the track"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        aria-disabled={held || undefined}
        onPointerDown={(e) => {
          if (held) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.setAttribute("data-dragging", "");
          drag.current = ratio(e);
        }}
        onPointerMove={(e) => {
          if (drag.current !== null) drag.current = ratio(e);
        }}
        onPointerUp={(e) => {
          if (drag.current === null) return;
          player.seek(drag.current * player.getState().durationMs);
          drag.current = null;
          e.currentTarget.removeAttribute("data-dragging");
        }}
        onPointerCancel={(e) => {
          drag.current = null;
          e.currentTarget.removeAttribute("data-dragging");
        }}
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" ? 5000 : e.key === "ArrowLeft" ? -5000 : 0;
          if (!step || held) return;
          e.preventDefault();
          player.seek(player.position() + step);
        }}
      >
        <span className="timeline_rule" />
        <span className="timeline_fill" />
        <span className="timeline_handle" />
      </div>
      <div className="sheet_times tabular">
        <span ref={elapsed}>0:00</span>
        <span ref={total}>0:00</span>
      </div>
    </>
  );
}

/**
 * How loud, on a wide screen: a phone has buttons of its own for that (and on an iPhone a page can't set it). It is
 * this browser's, or the device's that the music was moved to. `held`: it can't be set from here.
 */
function Volume({ level, held }: { level: number; held: boolean }) {
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    barRef.current?.style.setProperty("--p", String(level));
  }, [level]);

  const set = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    player.setVolume((e.clientX - box.left) / Math.max(1, box.width));
  };
  const letGo = (e: React.PointerEvent) => e.currentTarget.removeAttribute("data-dragging");

  return (
    <div
      className="timeline timeline--volume"
      ref={barRef}
      role="slider"
      tabIndex={0}
      aria-label="Volume"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level * 100)}
      aria-disabled={held || undefined}
      onPointerDown={(e) => {
        if (held) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.setAttribute("data-dragging", "");
        set(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasAttribute("data-dragging")) set(e);
      }}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 0.05 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -0.05 : 0;
        if (!step) return;
        e.preventDefault();
        player.setVolume(level + step);
      }}
    >
      <span className="timeline_rule" />
      <span className="timeline_fill" />
      <span className="timeline_handle" />
    </div>
  );
}

/** What went wrong, said plainly, with what the visitor can do about it. */
function Notice({ p, signIn, path }: { p: PlayerState; signIn: boolean; path: string }) {
  const { error, release } = p;
  if (!error) return null;
  const external = release && !release.uri.startsWith("demo:") ? release.externalUrl : null;
  return (
    <div className="sheet_notice" role="alert" data-ui>
      <p>{error.message}</p>
      <div className="sheet_notice-actions">
        {error.code === "SIGNED_OUT" && signIn ? (
          <a href={SITE_API.login(path)}>
            <SpotifyIcon />
            Log in to listen
          </a>
        ) : null}
        {error.code === "BLOCKED" || error.code === "NO_DEVICE" || error.code === "FAILED" || error.code === "RATE_LIMITED" ? (
          <button type="button" onClick={player.toggle}>
            Try again
          </button>
        ) : null}
        {external ? (
          <a href={external} target="_blank" rel="noopener noreferrer" data-quiet>
            Open in Spotify
          </a>
        ) : null}
      </div>
    </div>
  );
}

/**
 * A track in the list of what is on and what is to come. With `onPlay` a press goes straight to it; with
 * `onRefuse` it can't be gone to, and a press says why, so that no press goes unanswered; with `onRemove` a cross
 * takes it out of the queue. `on`: it is the one that is playing (`"paused"`: and holds still; `"loading"`: and is
 * on its way). `chosen`: it was just pressed in this list, and is lit for a moment to say so. `numbered`: it stands
 * under its album, so its place on the disc stands for its cover. `from`: that album, and its place among the
 * album's tracks to come, which its name says to a screen reader (the list is one list, so nothing else ties it to
 * the album's line above it).
 */
function Listed({
  item,
  on,
  chosen,
  onPlay,
  onRefuse,
  onRemove,
  numbered,
  from,
}: {
  item: UpNext;
  on?: boolean | "paused" | "loading";
  chosen?: boolean;
  onPlay?: () => void;
  onRefuse?: () => void;
  onRemove?: () => void;
  numbered?: boolean;
  from?: AlbumPlace;
}) {
  const of = from ? `: ${from.place} of ${from.count} from ${from.album}` : "";
  const face = (
    <>
      {/* The number and the time keyed by what they say: one that changes comes in new, rather than centred or
          right-aligned words growing or shrinking in place, which Chrome counts as a move. */}
      {numbered && item.number !== undefined ? (
        <span key={`no:${item.number}`} className="queue-row_no tabular">
          {item.number}
        </span>
      ) : (
        <Cd className="queue-row_cd" cover={item.cover} />
      )}
      <span className="queue-row_text">
        <span className="queue-row_title">{item.title}</span>
        <span className="queue-row_artists">{item.artists}</span>
      </span>
      {on ? (
        <span className="eq" data-paused={on === "paused" ? "" : undefined} data-loading={on === "loading" ? "" : undefined} aria-hidden>
          <i />
          <i />
          <i />
        </span>
      ) : (
        <span key={`time:${clock(item.durationMs)}`} className="queue-row_time tabular">
          {clock(item.durationMs)}
        </span>
      )}
    </>
  );
  return (
    <li className="queue-row" aria-current={on ? "true" : undefined} data-chosen={chosen ? "" : undefined} data-in-album={numbered ? "" : undefined}>
      {onPlay ? (
        <button type="button" className="queue-row_main" onClick={onPlay} aria-label={`Play ${item.title}, ${item.artists}${of}`}>
          {face}
        </button>
      ) : onRefuse ? (
        <button type="button" className="queue-row_main" aria-disabled="true" onClick={onRefuse} aria-label={`${item.title}, ${item.artists}${of}: plays in its turn`}>
          {face}
        </button>
      ) : (
        <div className="queue-row_main">{face}</div>
      )}
      {onRemove ? (
        <button type="button" className="queue-row_remove" onClick={onRemove} aria-label={`Take ${item.title} out of the queue`}>
          <CloseIcon />
        </button>
      ) : null}
    </li>
  );
}

/** A track's place among the tracks of its album that are to come. */
type AlbumPlace = { album: string; place: number; count: number };

/** A line of the queue: an album's name over the tracks of it that are to come, or a track. */
type Line = { album: NonNullable<UpNext["group"]>; cover: string; count: number } | { item: UpNext; from?: AlbumPlace };

/**
 * The queue line by line. Tracks one press queued, one after another (an album's), stand together: a line with the
 * album's name and then a line for each, numbered; any other track is a line of its own. One list of lines, not a
 * list in a list, so that a line keeps its place whatever happens in the album before it.
 */
function linesOf(queue: readonly UpNext[]): Line[] {
  const runs: { group: UpNext["group"]; items: UpNext[] }[] = [];
  for (const item of queue) {
    const last = runs.at(-1);
    if (last?.group && item.group?.key === last.group.key) last.items.push(item);
    else runs.push({ group: item.group, items: [item] });
  }
  return runs.flatMap(({ group, items }): Line[] =>
    group && items.length > 1
      ? [{ album: group, cover: items[0].cover, count: items.length }, ...items.map((item, i) => ({ item, from: { album: group.title, place: i + 1, count: items.length } }))]
      : items.map((item) => ({ item })),
  );
}

/**
 * What is to come: the queue, which is all of it. A press of Play queues the rest of its release, a press to queue
 * adds to it, and what is listed plays in that order. Anything in it can be taken out: a track, an album's tracks
 * together under its name, or all of it. It is drawn again only when it changes, not with every second of the
 * track. `onChoose`: a row was pressed that can be gone to; one that can't (queued in another of the visitor's
 * Spotify apps) says so (`player.explainListed`).
 *
 * After the queue Spotify may go on with picks of its own, which are not listed: they were neither queued nor asked
 * for, and are the visitor's to leave unplayed. Where it will, a heading under the queue says so and has the switch
 * (`player.setGoOn`); a line under it says where that leaves the music. Where Spotify plays what wasn't asked for
 * here (begun in another of the visitor's apps), what it has next is listed as it gives it.
 *
 * As the queue moves on, nothing in it moves: its lines are kept by their place, so a track that begins takes its
 * words out of the list rather than its line, and each line below says what follows it where it stood. The list
 * keeps the tallest room it has had since the sheet opened (`open`), so what stands under it doesn't rise as its
 * last lines go; opened again, it is measured anew before it is seen.
 */
const Upcoming = memo(function Upcoming({
  queue,
  upNext,
  picks,
  asked,
  goOn,
  spotify,
  repeat,
  open,
  onChoose,
}: Pick<PlayerState, "queue" | "upNext" | "picks" | "asked" | "goOn" | "repeat"> & { spotify: boolean; open: boolean; onChoose: (item: UpNext) => void }) {
  const roomRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const room = roomRef.current;
    if (!room || !open) return;
    room.style.minHeight = "";
    // Its floor rises as it grows, and holds as it shrinks.
    const watch = new ResizeObserver(([entry]) => {
      room.style.minHeight = `${entry?.borderBoxSize[0]?.blockSize ?? room.offsetHeight}px`;
    });
    watch.observe(room);
    return () => watch.disconnect();
  }, [open]);
  const row = (item: UpNext, place: number, from?: AlbumPlace) => (
    <Listed
      key={`line:${place}`}
      item={item}
      numbered={from !== undefined}
      from={from}
      onPlay={item.elsewhere ? undefined : () => onChoose(item)}
      onRefuse={item.elsewhere ? player.explainListed : undefined}
      onRemove={() => player.removeQueued(item.key)}
    />
  );
  return (
    <>
      <div className="sheet_list-head">
        <h3 className="eyebrow">Next in queue</h3>
        {queue.length ? (
          <button type="button" className="sheet_list-clear eyebrow" onClick={player.clearQueue}>
            Clear
          </button>
        ) : null}
      </div>
      <div ref={roomRef}>
        {queue.length ? (
          <ol>
            {linesOf(queue).map((line, place) =>
              "album" in line ? (
                <li key={`line:${place}`} className="queue-row" data-album>
                  <div className="queue-row_main">
                    <Cd className="queue-row_cd" cover={line.cover} />
                    <span className="queue-row_text">
                      <span className="queue-row_title">{line.album.title}</span>
                      <span className="queue-row_artists">
                        {line.album.artists ? `${line.album.artists} · ` : ""}
                        {line.count} tracks
                      </span>
                    </span>
                  </div>
                  <button type="button" className="queue-row_remove" onClick={() => player.removeQueued(line.album.key)} aria-label={`Take ${line.album.title} out of the queue`}>
                    <CloseIcon />
                  </button>
                </li>
              ) : (
                row(line.item, place, line.from)
              ),
            )}
          </ol>
        ) : (
          <p className="sheet_list-empty">Nothing queued. Add a song or an album from its page, and it plays after this track.</p>
        )}
      </div>

      {!spotify ? null : asked ? (
        picks ? (
          <>
            <div className="sheet_list-head">
              <h3 className="eyebrow">After the queue</h3>
              {/* Both of its words are as wide (the heading beside it is cut to fit, and would shift with it). */}
              <button
                type="button"
                className="sheet_list-switch eyebrow"
                onClick={() => player.setGoOn(!goOn)}
                aria-label={goOn ? "Don’t play Spotify’s own picks: stop when the queue is over" : "Play Spotify’s own picks after the queue"}
              >
                {goOn ? "Don’t play" : "Play these"}
              </button>
            </div>
            <p className="sheet_list-empty">
              {/* A track set to repeat goes on repeating, whatever is said of what follows. */}
              {repeat === "one"
                ? "This track repeats."
                : goOn
                  ? "Then Spotify’s own picks."
                  : `Not played: the music stops ${queue.length ? "when the queue is over" : "after this track"}.`}
            </p>
          </>
        ) : null
      ) : upNext.length ? (
        // Spotify plays what wasn't asked for here: what it has next is its own list, as it gives it.
        <>
          <h3 className="sheet_list-head eyebrow">Next from Spotify</h3>
          <ol>
            {upNext.map((item, place) => (
              <Listed key={`line:${place}`} item={item} onRefuse={player.explainListed} />
            ))}
          </ol>
        </>
      ) : null}
    </>
  );
});

const REPEAT_SAYS = { off: "Repeat: off", all: "Repeat: everything", one: "Repeat: this track" } as const;

/**
 * The player, full screen: five strips rise to cover the page and the CD player stands in the middle of them, in
 * 3D (components/player/Deck.tsx; where that can't be had, a disc drawn flat). Under it the track and where it
 * has got to, then what a player has on its face: shuffle, back, play, on, repeat. At the sheet's foot, the queue,
 * the sound, the device it plays on (components/player/DeviceChoice.tsx), the release's page, and Eject, which
 * takes the disc out and puts the player away. What Spotify says it won't do just now is not offered: no going
 * back from an advertisement or about in it, no shuffling what it won't shuffle; and the sound is not the page's
 * to set where it isn't (an iPhone, some speakers).
 *
 * The queue is the sheet's other pane: what is on, and all that is to come (the rest of the release that was
 * played, then what was queued). On a wide screen it stands beside the player; on a narrow one the two change
 * places. What is queued can be taken out, a track or an album at a time, or cleared, and a row goes straight to its
 * track; only one that was queued in another of the visitor's Spotify apps can't be gone to, and says so when
 * pressed. A row that was pressed is shown to have been: the list goes back to its head, where that track now
 * stands, lit for a moment.
 *
 * Behind the player, the cover's colours drift for as long as the music plays (components/player/Backdrop.tsx).
 * A song's words can take the CD player's place (components/player/Lyrics.tsx), following the track; the title,
 * the timeline and the controls stay under them.
 *
 * It opens from the plate of what is playing (components/player/DockPlayer.tsx); Hide or Escape shuts it.
 */
export function PlayerSheet() {
  const p = usePlayer();
  const shop = useShop();
  const lenis = useLenis();
  const root = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [pane, setPane] = useState<"now" | "queue" | "lyrics">("now");
  // The track of the list that was last pressed, and which press it was: its row, at the list's head, says so.
  const [chosen, setChosen] = useState<{ uri: string; press: number } | null>(null);
  const open = p.sheet;
  // Opened again, it shows the player.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setPane("now");
  }

  const going = p.status === "playing" || p.status === "loading";
  const release = p.release;
  // Taken out, the track is still named for as long as the sheet takes to shut.
  const shown = p.leaving ?? p;
  const page = release && shop.find(release.kind, release.id) ? release.href : null;
  const queued = p.queue.length;
  // What this page didn't ask for (queued, or begun, in another of the visitor's Spotify apps, or Spotify's own
  // choice) is named as itself, with its album; Spotify may also have a podcast on, or an advertisement. Anything
  // else is a track of the release it was played or queued from.
  const theirs = release !== null && (p.elsewhere || !p.asked);
  const what = p.item === "ad" ? "An advertisement" : p.item === "episode" ? "Playing a podcast" : theirs || !release ? "Playing from Spotify" : `Playing from the ${release.kind}`;
  // Moved to another of the visitor's devices, it says where: the line under it still names what it plays from.
  const from = p.leaving ? "Disc out" : !release ? "Player" : p.device ? `On ${p.device.name}` : what;
  const through = p.device || theirs ? null : p.engine === "demo" ? "Demo synth" : p.engine === "spotify" ? "Spotify" : null;
  const fromTitle = theirs ? release.album?.title || release.title : (release?.title ?? shown.title);
  const devices = useDeviceChoice(p, open);
  const track = release?.tracks[p.index];
  // A song's words are looked up for Spotify's tracks alone: the synthesiser plays no song, and a podcast or an
  // advertisement has none. By the track's own names: Spotify's player gives a track's artists as one line.
  const sung = shop.lyrics && p.engine === "spotify" && p.item === "track" && release !== null && !p.leaving;
  const by = track?.artists[0]?.name ?? p.artists;
  const words = sung
    ? { title: p.title, artist: p.elsewhere ? by.split(", ")[0] : by, album: release.kind === "album" ? release.title : (release.album?.title ?? ""), durationMs: track?.durationMs || p.durationMs }
    : null;

  // A row of the list was pressed: it is played, and the list goes to its head, where that track now stands.
  const choose = useCallback((item: UpNext) => {
    setChosen((was) => ({ uri: item.uri, press: (was?.press ?? 0) + 1 }));
    player.playListed(item.key);
    const list = listRef.current;
    if (!list) return;
    if (reducedMotion()) list.scrollTop = 0;
    else gsap.to(list, { scrollTop: 0, duration: MOTION.duration.ui, ease: EASE.ui.gsap, overwrite: true });
  }, []);
  const lit = chosen !== null && track?.uri === chosen.uri;

  // Up come the strips, then the frame and the controls; down they go the other way.
  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const strips = el.querySelectorAll(".sheet_strips i");
      const ui = el.querySelectorAll("[data-ui]");
      const disc = el.querySelector(".sheet_stage");
      const light = el.querySelector(".sheet_backdrop");
      const m = MOTION.player;
      if (open) {
        el.setAttribute("data-open", "");
        gsap.set(strips, { scaleY: 1 });
        // With less motion it is simply there: the strips cover the page, and what stands on them is as styled.
        if (reducedMotion()) return void gsap.set([ui, disc, light], { clearProps: "all" });
        const tl = gsap.timeline();
        tl.fromTo(strips, { scaleY: 0, transformOrigin: "50% 100%" }, { scaleY: 1, duration: m.strip, ease: EASE.energy.gsap, stagger: 0.05, overwrite: true }, 0);
        tl.fromTo(disc, { scale: m.stageScaleFrom, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: m.open * 0.8, ease: EASE.energy.gsap, overwrite: true }, m.strip * 0.55);
        tl.fromTo(ui, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: m.uiFade, ease: "power2.out", stagger: 0.04, overwrite: true }, m.uiAt);
        // The light behind it comes up once the strips are there to carry it.
        tl.fromTo(light, { autoAlpha: 0 }, { autoAlpha: 1, duration: m.uiFade, ease: "none", overwrite: true }, m.uiAt);
      } else if (el.hasAttribute("data-open")) {
        if (reducedMotion()) return void el.removeAttribute("data-open");
        const tl = gsap.timeline({ onComplete: () => el.removeAttribute("data-open") });
        tl.to([ui, disc, light], { autoAlpha: 0, duration: 0.22, ease: "power1.in", overwrite: true }, 0);
        tl.to(strips, { scaleY: 0, transformOrigin: "50% 0%", duration: m.strip, ease: EASE.ui.gsap, stagger: 0.04, overwrite: true }, 0.12);
      }
    },
    { dependencies: [open], scope: root },
  );

  // Open, the page behind holds still, Escape closes, and the keyboard starts at Hide.
  useEffect(() => {
    if (!open) return;
    lenis?.stop();
    document.documentElement.setAttribute("data-lock", "");
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // A choice that stands open over the sheet (where it plays) is what Escape shuts first: the browser sees to that.
      if (e.key === "Escape" && !root.current?.querySelector(":popover-open")) player.closeSheet();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      lenis?.start();
      document.documentElement.removeAttribute("data-lock");
      window.removeEventListener("keydown", onKey);
    };
  }, [open, lenis]);

  return (
    <div className="sheet" ref={root} role="dialog" aria-modal="true" aria-label="Player" inert={!open} data-pane={pane}>
      <div className="sheet_strips" aria-hidden>
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <Backdrop cover={release?.coverSmall || shown.cover} seed={track?.uri ?? ""} shown={open} moving={p.status === "playing"} />
      <div className="sheet_inner">
        <div className="sheet_top" data-ui>
          <p className="sheet_meta">
            <span className="eyebrow">
              {from}
              {through ? ` · ${through}` : ""}
            </span>
            <span>{fromTitle}</span>
          </p>
          <button type="button" className="sheet_close" ref={close} onClick={player.closeSheet} data-hover>
            <HoverText>Hide</HoverText>
          </button>
        </div>

        <div className="sheet_body">
          {/* As this pane fades for the other (a narrow screen), the 3D player fades with it. */}
          <div className="sheet_now">
            <div className="sheet_stage">
              {/* The 3D player stands here, and is as faint as this frame is: it fades for the queue, and for a song's words. */}
              <div className="sheet_frame" data-deck-slot="hero" data-deck-veil>
                <i className="plus" data-at="tl" />
                <i className="plus" data-at="tr" />
                <i className="plus" data-at="bl" />
                <i className="plus" data-at="br" />
                <Cd className="sheet_cd" cover={shown.cover} spinning={p.status === "playing" ? true : "paused"} />
              </div>
              {shop.lyrics ? <Lyrics of={words} on={open && pane === "lyrics"} canSeek={p.canSeek} /> : null}
            </div>

            <Notice p={p} signIn={shop.signIn} path={shop.path} />

            <div className="sheet_track" data-ui>
              {/* Keyed by what they say: a song's title and artist come in new, where one text changed in place would
                  move its start as it changed width (centred, on a wide screen). */}
              <h2 className="sheet_title heading-m">
                <span key={shown.title}>{shown.title}</span>
              </h2>
              <p className="sheet_artist">
                <span key={shown.artists}>{shown.artists}</span>
              </p>
            </div>

            <div data-ui>
              <Timeline live={open && release !== null} held={!p.canSeek} />
            </div>

            <div className="sheet_buttons" data-ui>
              <button type="button" className="icon-button" data-toggle onClick={player.toggleShuffle} aria-label="Shuffle" aria-pressed={p.shuffle} disabled={!release || !p.canShuffle}>
                <ShuffleIcon />
              </button>
              <button type="button" className="icon-button" onClick={player.previous} aria-label="Back" disabled={!release || !p.canBack}>
                <PreviousIcon />
              </button>
              <button type="button" className="icon-button" data-main onClick={player.toggle} aria-label={going ? "Pause" : "Play"} disabled={!release}>
                {going ? <PauseIcon /> : <PlayIcon />}
              </button>
              <button type="button" className="icon-button" onClick={player.next} aria-label="Next track" disabled={!release || !p.canNext}>
                <NextIcon />
              </button>
              <button type="button" className="icon-button" data-toggle onClick={player.cycleRepeat} aria-label={REPEAT_SAYS[p.repeat]} aria-pressed={p.repeat !== "off"} disabled={!release || !p.canRepeat}>
                {p.repeat === "one" ? <RepeatOneIcon /> : <RepeatIcon />}
              </button>
            </div>
          </div>

          <section className="sheet_queue" aria-label="Queue">
            <div className="sheet_list" ref={listRef} data-ui data-lenis-prevent>
              <h3 className="sheet_list-head eyebrow">Now playing</h3>
              {release ? (
                <ol>
                  {/* Made anew for each press, so that it is lit anew. */}
                  <Listed
                    key={lit ? `now:${chosen.press}` : "now"}
                    item={{ key: "now", uri: "", title: p.title, artists: p.artists, cover: release.coverSmall || p.cover, durationMs: p.durationMs }}
                    on={p.status === "playing" ? true : p.status === "loading" ? "loading" : "paused"}
                    chosen={lit}
                  />
                </ol>
              ) : (
                <p className="sheet_list-empty">Nothing.</p>
              )}

              <Upcoming
                queue={p.queue}
                upNext={p.upNext}
                picks={p.picks}
                asked={p.asked}
                goOn={p.goOn}
                spotify={p.engine === "spotify"}
                repeat={p.repeat}
                open={open}
                onChoose={choose}
              />
            </div>
          </section>
        </div>

        <div className="sheet_foot" data-ui>
          <button type="button" className="sheet_cell" data-for="queue" onClick={() => setPane(pane === "queue" ? "now" : "queue")} aria-pressed={pane === "queue"}>
            <QueueIcon />
            <span className="eyebrow">{queued ? `Queue · ${queued}` : "Queue"}</span>
          </button>
          <div className="sheet_sound">
            <button type="button" className="sheet_cell" onClick={player.toggleMute} aria-label={p.muted ? "Sound on" : "Sound off"} aria-pressed={p.muted} disabled={!p.canVolume}>
              {p.muted ? <MuteIcon /> : <SoundIcon />}
              <span className="eyebrow">{p.muted ? "Muted" : "Sound"}</span>
            </button>
            <Volume level={p.muted ? 0 : p.volume} held={!p.canVolume} />
          </div>
          {devices.cell}
          {shop.lyrics ? (
            <button type="button" className="sheet_cell" data-for="lyrics" onClick={() => setPane(pane === "lyrics" ? "now" : "lyrics")} aria-label={pane === "lyrics" ? "Lyrics: hide them" : "Lyrics: show them"} aria-pressed={pane === "lyrics"} disabled={!sung && pane !== "lyrics"}>
              <LyricsIcon />
              <span className="eyebrow">Lyrics</span>
            </button>
          ) : null}
          {page ? (
            <PageLink href={page} className="sheet_cell" aria-label={`Page: open ${release?.title ?? "the release"}`} onClick={player.closeSheet}>
              <PageIcon />
              <span className="eyebrow">Page</span>
            </PageLink>
          ) : (
            <span className="sheet_cell" aria-hidden />
          )}
          <button type="button" className="sheet_cell" onClick={player.stop} aria-label="Eject: take the disc out and close the player" disabled={!release}>
            <EjectIcon />
            <span className="eyebrow">Eject</span>
          </button>
        </div>
      </div>
      {devices.menu}
    </div>
  );
}
