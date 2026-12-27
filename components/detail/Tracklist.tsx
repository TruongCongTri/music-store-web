"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useShop } from "@/components/home/store";
import { useQueueChoice } from "@/components/player/QueueChoice";
import { PageLink } from "@/components/transitions/PageLink";
import { Button } from "@/components/ui/Button";
import { AddIcon } from "@/components/ui/icons";
import { fetchAlbum } from "@/lib/api/browser";
import { artistNames, clock, copyrightLine, lengthOf, pad2, runtime } from "@/lib/format";
import { gsap, reducedMotion, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { EASE } from "@/lib/motion";
import { TRACKS_AT_MOST, tracksPending } from "@/lib/music/tracks";
import type { Release, TrackRow } from "@/lib/music/types";
import { player, usePlayer } from "@/lib/player/store";
import { copyIn } from "@/lib/reveal";
import { Credit, DetailRow } from "./parts";

/**
 * A release's tracks, set the way the page's head is: a heading over its credits, then a row to a track, from one
 * edge of the page to the other. A row plays the release from that track; the one that is playing is marked, and
 * a tap on it pauses. At a row's end its track can be added to the queue (to play next, or at the queue's end, as
 * chosen), and under the heading the whole release can, by one button for each (with nothing on, either starts
 * the queue: its first track plays and the rest wait their turn). A
 * record of several discs names each over
 * its first track, a track with an advisory wears its mark, and one Spotify won't play is there to read and not
 * to press. A song's list is the song itself (and its single's other sides, when it came with them), with the
 * album it comes from when the shelf holds it. At the list's foot, the record's small print: its copyright lines
 * and its codes.
 *
 * An album off the shop's own shelf arrives without its tracks and its copyright lines (lib/data/catalog.ts):
 * they are asked for here, and until they come each track holds its place with an empty row, and each disc's
 * name its room, so the list is as long before as after (a title that runs to a second line aside).
 */
export function Tracklist({ release }: { release: Release }) {
  const shop = useShop();
  const p = usePlayer();
  const choice = useQueueChoice();
  const root = useRef<HTMLElement>(null);
  const pending = tracksPending(release);
  const [read, setRead] = useState<Release | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!pending) return;
    let alive = true;
    fetchAlbum(release.id)
      .then((album) => {
        if (!alive) return;
        if (album?.tracks.length) setRead(album);
        else setFailed(true);
      })
      .catch((e: unknown) => {
        console.error("[api] an album's tracks could not be read:", e instanceof Error ? e.message : e);
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [pending, release.id, attempt]);

  const tracks = pending ? (read?.tracks ?? null) : release.tracks;
  const copyrights = pending ? (read?.copyrights ?? []) : release.copyrights;
  // What the player is handed: the album with the tracks that were read for it.
  const playable = useMemo(() => (pending && read ? { ...release, tracks: read.tracks } : release), [pending, read, release]);
  const rows: (TrackRow | null)[] = tracks ?? Array.from({ length: Math.min(release.trackCount, TRACKS_AT_MOST) }, () => null);
  const here = p.release?.id === release.id;
  const going = p.status === "playing" || p.status === "loading";
  const by = artistNames(release.artists);
  const album = release.album ? shop.find("album", release.album.id) : null;
  const partial = release.kind === "album" && tracks !== null && release.trackCount > tracks.length;
  // A song that came with its single's other sides is listed as the single.
  const sides = release.kind === "song" && rows.length > 1;
  // A disc is named over its first track once the list runs over more than one. While the list is being read
  // only their number is known: the first is named, and the others' room is kept at the list's end.
  const discs = tracks ? new Set(tracks.map((t) => t.disc)).size : release.discs;
  const opens = (i: number): number | null => {
    if (discs < 2) return null;
    if (!tracks) return i === 0 ? 1 : null;
    return i === 0 || tracks[i].disc !== tracks[i - 1].disc ? tracks[i].disc : null;
  };
  // The small print at the list's foot. An album's waits for its tracks, which its copyright lines come with:
  // it is written once, whole.
  const print = (tracks !== null || failed) && (partial || release.album !== null || copyrights.length > 0 || release.barcode !== null || release.isrc !== null);

  useGSAP(
    () => {
      if (!shop.revealed || reducedMotion() || !root.current) return;
      // The heading.
      root.current.querySelectorAll("[data-reveal]:not(dl)").forEach((part) => {
        const tl = copyIn(part).pause();
        ScrollTrigger.create({ trigger: part, start: "top 88%", once: true, onEnter: () => tl.play() });
      });
      // The rows come in as they are reached, a few at a time.
      const rows = gsap.utils.toArray<HTMLElement>("[data-row]", root.current);
      gsap.set(rows, { autoAlpha: 0, y: 18 });
      gsap.set(root.current.querySelectorAll("[data-row-rule]"), { scaleX: 0, transformOrigin: "0% 50%" });
      const rulesOf = (list: Element[]) => list.map((row) => row.querySelector("[data-row-rule]"));
      ScrollTrigger.batch(rows, {
        start: "top 94%",
        once: true,
        onEnter: (batch) => {
          // A jump down a long list (a box has a hundred tracks and more) reaches many rows at once: those it
          // has carried past the screen's top are simply there, and only the ones in sight come in, in turn.
          const passed = batch.filter((row) => row.getBoundingClientRect().bottom <= 0);
          const seen = batch.filter((row) => !passed.includes(row));
          if (passed.length) {
            gsap.set(passed, { autoAlpha: 1, y: 0, clearProps: "transform" });
            gsap.set(rulesOf(passed), { scaleX: 1 });
          }
          if (seen.length) {
            gsap.to(seen, { autoAlpha: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: 0.05, clearProps: "transform" });
            gsap.to(rulesOf(seen), { scaleX: 1, duration: 0.9, ease: EASE.energy.gsap, stagger: 0.05 });
          }
        },
      });
    },
    { dependencies: [shop.revealed], scope: root },
  );

  // The small print comes in the same way once it is there (it may be the last thing on the page: it starts sooner).
  useGSAP(
    () => {
      const foot = root.current?.querySelector("dl[data-reveal]");
      if (!shop.revealed || reducedMotion() || !foot) return;
      const tl = copyIn(foot).pause();
      ScrollTrigger.create({ trigger: foot, start: "top 96%", once: true, onEnter: () => tl.play() });
    },
    { dependencies: [shop.revealed, print], scope: root },
  );

  return (
    <section className="release-tracks" data-theme="grey" ref={root} aria-label="Tracks" data-pending={tracks === null ? "" : undefined}>
      <div className="release-tracks_head" data-reveal>
        <h2 className="release-tracks_title heading-l" data-split>
          {release.kind === "album" ? "Tracklist" : sides ? "The single" : "The song"}
        </h2>
        <div className="credits">
          <span className="divider" data-rule />
          {release.kind === "album" ? <Credit label="Tracks" value={String(release.trackCount)} /> : null}
          {sides ? <Credit label="Tracks" value={String(rows.length)} /> : null}
          {sides ? (
            <Credit label="Runtime" value={runtime(lengthOf(release.tracks))} />
          ) : release.durationMs ? (
            <Credit label="Runtime" value={runtime(release.durationMs)} />
          ) : null}
          <Credit label="By" value={by || "Unknown"} />
        </div>
        {/* Nothing to queue on: what Spotify won't play. */}
        {release.restricted ? null : (
          <div className="release-tracks_actions">
            <span data-pop>
              <Button onClick={() => player.enqueue(playable, { next: true })} aria-label={`Play ${release.title} next`}>
                Play next
              </Button>
            </span>
            <span data-pop>
              <Button onClick={() => player.enqueue(playable)} aria-label={`Add ${release.title} to the end of the queue`}>
                Add to queue
              </Button>
            </span>
          </div>
        )}
      </div>

      <ol aria-busy={tracks === null && !failed ? true : undefined}>
        {rows.map((track, i) => {
          const current = track !== null && here && p.index === i;
          const names = track ? artistNames(track.artists) : "";
          const disc = opens(i);
          const said = track ? `${track.title}${track.explicit ? ", explicit" : ""}` : "";
          // What Spotify won't play is still listed; the one that is playing can always be paused.
          const held = track !== null && !track.playable && !current;
          return (
            // A row is a place in the list, the same one before its track is read and after.
            <li key={i} data-row>
              {disc ? <h3 className="track-disc eyebrow">Disc {disc}</h3> : null}
              {/* A row, and beside it the way to queue its track (a button can't hold another). */}
              <div className="track-row">
                <button
                  type="button"
                  className="track"
                  disabled={!track || held}
                  data-held={held ? "" : undefined}
                  aria-hidden={track ? undefined : true}
                  aria-current={current}
                  onClick={() => (current ? player.toggle() : player.play(playable, i))}
                  aria-label={track ? (held ? `${said}, not available` : current && going ? `Pause ${said}` : `Play ${said}`) : undefined}
                >
                  <span className="divider" data-row-rule />
                  <span className="track_no eyebrow tabular">
                    {current ? (
                      <span className="eq" data-paused={going ? undefined : ""}>
                        <i />
                        <i />
                        <i />
                      </span>
                    ) : (
                      pad2(track?.number ?? i + 1)
                    )}
                  </span>
                  <span>
                    <span className="track_title">
                      {track ? track.title : <i className="track_wait" style={{ width: `${32 + ((i * 37) % 44)}%` }} />}
                      {track?.explicit ? (
                        <abbr className="track_flag" title="Explicit">
                          E
                        </abbr>
                      ) : null}
                    </span>
                    {names && names !== by ? <span className="track_artists">{names}</span> : null}
                    {held ? <span className="track_artists">Not available</span> : null}
                  </span>
                  {/* A row that is waiting keeps the line its time will stand on: the row is then exactly as tall. */}
                  <span className="track_time tabular">{track ? clock(track.durationMs) : "\u00a0"}</span>
                </button>
                <button
                  type="button"
                  className="track_add"
                  disabled={!track?.playable}
                  aria-hidden={track ? undefined : true}
                  {...choice.ask(playable, i)}
                  aria-label={track ? `Add ${said} to the queue` : undefined}
                >
                  <AddIcon />
                </button>
              </div>
            </li>
          );
        })}
        {/* The room of the discs that are not named yet. */}
        {!tracks && discs > 1 ? Array.from({ length: discs - 1 }, (_, n) => <li key={`disc-${n}`} className="track-disc" aria-hidden />) : null}
      </ol>
      {/* Where in the queue a row's track goes: one choice for all the rows. */}
      {choice.menu}

      {failed ? (
        <div className="release-tracks_failed" role="status">
          <p className="paragraph-m">The tracks couldn&rsquo;t be read just now.</p>
          <Button
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : null}

      {print ? (
        <dl className="release-tracks_print" data-reveal>
          {partial ? (
            <DetailRow label="Showing">
              The first {tracks.length} of {release.trackCount} tracks
            </DetailRow>
          ) : null}
          {release.album ? (
            <DetailRow label="From the album">{album ? <PageLink href={album.href}>{release.album.title}</PageLink> : release.album.title}</DetailRow>
          ) : null}
          {copyrights.map((line) => (
            <DetailRow key={`${line.type}:${line.text}`} label={line.type === "P" ? "Recording" : "Copyright"}>
              {copyrightLine(line)}
            </DetailRow>
          ))}
          {release.barcode ? (
            <DetailRow label="Barcode">
              <span className="tabular">{release.barcode}</span>
            </DetailRow>
          ) : null}
          {release.isrc ? (
            <DetailRow label="ISRC">
              <span className="tabular">{release.isrc}</span>
            </DetailRow>
          ) : null}
        </dl>
      ) : null}
    </section>
  );
}
