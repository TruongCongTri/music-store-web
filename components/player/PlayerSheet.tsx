"use client";

import { Fragment, memo, useEffect, useRef, useState } from "react";
import { useLenis } from "@/components/home/SmoothScroll";
import { useShop } from "@/components/home/store";
import { PageLink } from "@/components/transitions/PageLink";
import { HoverText } from "@/components/ui/Button";
import { Cd } from "@/components/ui/Cd";
import {
  CloseIcon,
  EjectIcon,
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

/** The timeline: where the track is, drawn per frame, and a handle to drag it somewhere else. */
function Timeline({ live }: { live: boolean }) {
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
        onPointerDown={(e) => {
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
          if (!step) return;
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

/** How loud, on a wide screen: a phone has buttons of its own for that (and on an iPhone a page can't set it). */
function Volume({ level }: { level: number }) {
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
      onPointerDown={(e) => {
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
 * `onRemove` a cross takes it out of the queue. `on`: it is the one that is playing (`"paused"`: and holds still).
 * `numbered`: it stands under its album, so its place on the disc stands for its cover.
 */
function Listed({ item, on, onPlay, onRemove, numbered }: { item: UpNext; on?: boolean | "paused"; onPlay?: () => void; onRemove?: () => void; numbered?: boolean }) {
  const face = (
    <>
      {numbered && item.number !== undefined ? <span className="queue-row_no tabular">{item.number}</span> : <Cd className="queue-row_cd" cover={item.cover} />}
      <span className="queue-row_text">
        <span className="queue-row_title">{item.title}</span>
        <span className="queue-row_artists">{item.artists}</span>
      </span>
      {on ? (
        <span className="eq" data-paused={on === "paused" ? "" : undefined} aria-hidden>
          <i />
          <i />
          <i />
        </span>
      ) : (
        <span className="queue-row_time tabular">{clock(item.durationMs)}</span>
      )}
    </>
  );
  return (
    <li className="queue-row" aria-current={on ? "true" : undefined}>
      {onPlay ? (
        <button type="button" className="queue-row_main" onClick={onPlay} aria-label={`Play ${item.title}, ${item.artists}`}>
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

/** The queue in runs: tracks one press queued, one after another (an album's), stand together. */
function runsOf(queue: readonly UpNext[]): { key: string; group: UpNext["group"]; items: UpNext[] }[] {
  const runs: { key: string; group: UpNext["group"]; items: UpNext[] }[] = [];
  for (const item of queue) {
    const last = runs.at(-1);
    if (last?.group && item.group?.key === last.group.key) last.items.push(item);
    else runs.push({ key: `${item.group?.key ?? "one"}:${item.key}`, group: item.group, items: [item] });
  }
  return runs;
}

/**
 * What is to come: what was queued, which plays first, then the rest of what the player plays from, and whether
 * Spotify then goes on with picks of its own (which are not listed: they were neither queued nor asked for). It is
 * drawn again only when one of those changes, not with every second of the track. Anything queued can be taken out:
 * a track, an album's tracks together under its name, or all of it.
 */
const Upcoming = memo(function Upcoming({ queue, upNext, picks, context, direct, repeat }: Pick<PlayerState, "queue" | "upNext" | "picks" | "context" | "direct" | "repeat">) {
  // Spotify can be asked again for a track of what it plays from, and for nothing else in its list.
  const reachable = (item: UpNext) => direct || (context !== null && context.tracks.some((t) => t.uri === item.uri));
  const row = (item: UpNext, numbered = false) => (
    <Listed key={item.key} item={item} numbered={numbered} onPlay={direct ? () => player.playListed(item.key) : undefined} onRemove={() => player.removeQueued(item.key)} />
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
      {queue.length ? (
        <ol>
          {runsOf(queue).map(({ key, group, items }) =>
            group && items.length > 1 ? (
              <li key={key} className="queue-group">
                <div className="queue-row">
                  <div className="queue-row_main">
                    <Cd className="queue-row_cd" cover={items[0].cover} />
                    <span className="queue-row_text">
                      <span className="queue-row_title">{group.title}</span>
                      <span className="queue-row_artists">
                        {group.artists ? `${group.artists} · ` : ""}
                        {items.length} tracks
                      </span>
                    </span>
                  </div>
                  <button type="button" className="queue-row_remove" onClick={() => player.removeQueued(group.key)} aria-label={`Take ${group.title} out of the queue`}>
                    <CloseIcon />
                  </button>
                </div>
                <ol className="queue-group_tracks" aria-label={group.title}>
                  {items.map((item) => row(item, true))}
                </ol>
              </li>
            ) : (
              <Fragment key={key}>{items.map((item) => row(item))}</Fragment>
            ),
          )}
        </ol>
      ) : (
        <p className="sheet_list-empty">Nothing queued. Add a song or an album from its page, and it plays after this track.</p>
      )}

      {context ? (
        <>
          <h3 className="sheet_list-head eyebrow">Next from {context.title}</h3>
          {upNext.length ? (
            <ol>
              {upNext.map((item) => (
                <Listed key={item.key} item={item} onPlay={reachable(item) ? () => player.playListed(item.key) : undefined} />
              ))}
            </ol>
          ) : null}
          {repeat === "one" && !upNext.length ? (
            <p className="sheet_list-empty">This track repeats.</p>
          ) : repeat !== "one" && picks ? (
            <p className="sheet_list-empty">Then Spotify&rsquo;s own picks.</p>
          ) : !upNext.length ? (
            <p className="sheet_list-empty">Nothing after this.</p>
          ) : null}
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
 * the sound, the release's page, and Eject, which takes the disc out and puts the player away.
 *
 * The queue is the sheet's other pane: what is on, what was queued (it plays first), and the rest of what the
 * player plays from. On a wide screen it stands beside the player; on a narrow one the two change places. What was
 * queued can be taken out, a track or an album at a time, or cleared. A row of the demo shelf's goes straight to
 * its track; of Spotify's, only a track of what it plays from does.
 *
 * It opens from the plate of what is playing (components/player/DockPlayer.tsx); Hide or Escape shuts it.
 */
export function PlayerSheet() {
  const p = usePlayer();
  const shop = useShop();
  const lenis = useLenis();
  const root = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [pane, setPane] = useState<"now" | "queue">("now");
  const open = p.sheet;
  // Opened again, it shows the player.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setPane("now");
  }

  const going = p.status === "playing" || p.status === "loading";
  const release = p.release;
  const context = p.context;
  // Taken out, the track is still named for as long as the sheet takes to shut.
  const shown = p.leaving ?? p;
  const page = release && shop.find(release.kind, release.id) ? release.href : null;
  const queued = p.queue.length;
  const fromQueue = release !== null && context !== null && release !== context;
  // A track this page didn't ask for (queued in another of the visitor's Spotify apps, or Spotify's own choice) is
  // named as itself, with its album.
  const from = p.leaving ? "Disc out" : !context ? "Player" : p.elsewhere ? "Playing from Spotify" : fromQueue ? "Playing from the queue" : `Playing from the ${context.kind}`;
  const through = p.elsewhere ? null : p.engine === "demo" ? "Demo synth" : p.engine === "spotify" ? "Spotify" : null;
  const fromTitle = p.elsewhere && release ? release.album?.title || release.title : fromQueue ? release.title : (context?.title ?? shown.title);

  // Up come the strips, then the frame and the controls; down they go the other way.
  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const strips = el.querySelectorAll(".sheet_strips i");
      const ui = el.querySelectorAll("[data-ui]");
      const disc = el.querySelector(".sheet_stage");
      const m = MOTION.player;
      if (open) {
        el.setAttribute("data-open", "");
        gsap.set(strips, { scaleY: 1 });
        // With less motion it is simply there: the strips cover the page, and what stands on them is as styled.
        if (reducedMotion()) return void gsap.set([ui, disc], { clearProps: "all" });
        const tl = gsap.timeline();
        tl.fromTo(strips, { scaleY: 0, transformOrigin: "50% 100%" }, { scaleY: 1, duration: m.strip, ease: EASE.energy.gsap, stagger: 0.05, overwrite: true }, 0);
        tl.fromTo(disc, { scale: m.stageScaleFrom, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: m.open * 0.8, ease: EASE.energy.gsap, overwrite: true }, m.strip * 0.55);
        tl.fromTo(ui, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: m.uiFade, ease: "power2.out", stagger: 0.04, overwrite: true }, m.uiAt);
      } else if (el.hasAttribute("data-open")) {
        if (reducedMotion()) return void el.removeAttribute("data-open");
        const tl = gsap.timeline({ onComplete: () => el.removeAttribute("data-open") });
        tl.to([ui, disc], { autoAlpha: 0, duration: 0.22, ease: "power1.in", overwrite: true }, 0);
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
      if (e.key === "Escape") player.closeSheet();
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
          <div className="sheet_now" data-deck-veil>
            <div className="sheet_stage">
              {/* The 3D player stands here. */}
              <div className="sheet_frame" data-deck-slot="hero">
                <i className="plus" data-at="tl" />
                <i className="plus" data-at="tr" />
                <i className="plus" data-at="bl" />
                <i className="plus" data-at="br" />
                <Cd className="sheet_cd" cover={shown.cover} spinning={p.status === "playing" ? true : "paused"} />
              </div>
            </div>

            <Notice p={p} signIn={shop.signIn} path={shop.path} />

            <div className="sheet_track" data-ui>
              <h2 className="sheet_title heading-m">{shown.title}</h2>
              <p className="sheet_artist">{shown.artists}</p>
            </div>

            <div data-ui>
              <Timeline live={open && release !== null} />
            </div>

            <div className="sheet_buttons" data-ui>
              <button type="button" className="icon-button" data-toggle onClick={player.toggleShuffle} aria-label="Shuffle" aria-pressed={p.shuffle} disabled={!release}>
                <ShuffleIcon />
              </button>
              <button type="button" className="icon-button" onClick={player.previous} aria-label="Back" disabled={!release}>
                <PreviousIcon />
              </button>
              <button type="button" className="icon-button" data-main onClick={player.toggle} aria-label={going ? "Pause" : "Play"} disabled={!release}>
                {going ? <PauseIcon /> : <PlayIcon />}
              </button>
              <button type="button" className="icon-button" onClick={player.next} aria-label="Next track" disabled={!release || !p.canNext}>
                <NextIcon />
              </button>
              <button type="button" className="icon-button" data-toggle onClick={player.cycleRepeat} aria-label={REPEAT_SAYS[p.repeat]} aria-pressed={p.repeat !== "off"} disabled={!release}>
                {p.repeat === "one" ? <RepeatOneIcon /> : <RepeatIcon />}
              </button>
            </div>
          </div>

          <section className="sheet_queue" aria-label="Queue">
            <div className="sheet_list" data-ui data-lenis-prevent>
              <h3 className="sheet_list-head eyebrow">Now playing</h3>
              {release ? (
                <ol>
                  <Listed item={{ key: "now", uri: "", title: p.title, artists: p.artists, cover: release.coverSmall || p.cover, durationMs: p.durationMs }} on={p.status === "playing" ? true : "paused"} />
                </ol>
              ) : (
                <p className="sheet_list-empty">Nothing.</p>
              )}

              <Upcoming queue={p.queue} upNext={p.upNext} picks={p.picks} context={context} direct={p.direct} repeat={p.repeat} />
            </div>
          </section>
        </div>

        <div className="sheet_foot" data-ui>
          <button type="button" className="sheet_cell" data-for="queue" onClick={() => setPane(pane === "queue" ? "now" : "queue")} aria-pressed={pane === "queue"}>
            <QueueIcon />
            <span className="eyebrow">{queued ? `Queue · ${queued}` : "Queue"}</span>
          </button>
          <div className="sheet_sound">
            <button type="button" className="sheet_cell" onClick={player.toggleMute} aria-label={p.muted ? "Sound on" : "Sound off"} aria-pressed={p.muted}>
              {p.muted ? <MuteIcon /> : <SoundIcon />}
              <span className="eyebrow">{p.muted ? "Muted" : "Sound"}</span>
            </button>
            <Volume level={p.muted ? 0 : p.volume} />
          </div>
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
    </div>
  );
}
