"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useShop } from "@/components/home/store";
import { useQueueChoice } from "@/components/player/QueueChoice";
import { PageLink } from "@/components/transitions/PageLink";
import { Button } from "@/components/ui/Button";
import { AddIcon } from "@/components/ui/icons";
import { laterOf, NOTHING_LATER, onLater, readLater, readLaterAgain } from "@/lib/api/albumTracks";
import { fetchAlbum } from "@/lib/api/browser";
import { artistNames, clock, copyrightLine, lengthOf, pad2, runtime } from "@/lib/format";
import { gsap, reducedMotion, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { EASE } from "@/lib/motion";
import { TRACKS_AT_MOST, tracksPartial, tracksPending } from "@/lib/music/tracks";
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
 *
 * A long album of the visitor's own arrives with its first fifty tracks, as Spotify sends it: the others hold their
 * places the same way, and are read a page at a time as the list is scrolled near them (lib/api/albumTracks.ts),
 * which spares Spotify a page for each long album that is never opened that far. Played or queued whole, the
 * album is read to its end first (lib/player/store.ts).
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

  // A long album of the visitor's: what has been read of the tracks it didn't come with.
  const more = tracksPartial(release);
  const later = useSyncExternalStore(
    onLater,
    () => (more ? laterOf(release) : NOTHING_LATER),
    () => NOTHING_LATER,
  );
  // What the player is handed: the album with the tracks that were read for it.
  const playable = useMemo(() => {
    if (pending) return read ? { ...release, tracks: read.tracks } : release;
    return later.tracks.length ? { ...release, tracks: [...release.tracks, ...later.tracks] } : release;
  }, [pending, read, release, later]);
  const tracks = pending ? (read?.tracks ?? null) : playable.tracks;
  const copyrights = pending ? (read?.copyrights ?? []) : release.copyrights;
  // The rows of the tracks still to read: each holds its place until its page comes.
  const most = Math.min(release.trackCount, TRACKS_AT_MOST);
  const unread = more && !later.done ? Math.max(0, most - playable.tracks.length) : 0;
  const rows: (TrackRow | null)[] = tracks
    ? unread
      ? [...tracks, ...Array.from({ length: unread }, () => null)]
      : tracks
    : Array.from({ length: most }, () => null);
  // The first of them: when the list is scrolled near it, the next page is read.
  const first = unread ? playable.tracks.length : -1;
  const here = p.release?.id === release.id;
  const going = p.status === "playing" || p.status === "loading";
  const by = artistNames(release.artists);
  const album = release.album ? shop.find("album", release.album.id) : null;
  // The list stops short of the record for good: past the most it ever holds, or with a track that can't be listed.
  const partial = release.kind === "album" && tracks !== null && !unread && release.trackCount > tracks.length;
  // A song that came with its single's other sides is listed as the single.
  const sides = release.kind === "song" && rows.length > 1;
  // A disc is named over its first track once the list runs over more than one. While the list is being read
  // only their number is known: the first is named, and the others' room is kept at the list's end. A long album
  // of the visitor's names its discs from the start, one or several: how many it has is known only at its end,
  // and a name put over its first track then would move the whole list.
  const discs = tracks ? new Set(tracks.map((t) => t.disc)).size : release.discs;
  const named = discs > 1 || more;
  const opens = (i: number): number | null => {
    if (!named) return null;
    if (!tracks) return i === 0 ? 1 : null;
    if (i >= tracks.length) return null;
    return i === 0 || tracks[i].disc !== tracks[i - 1].disc ? tracks[i].disc : null;
  };
  // The small print at the list's foot. An album's waits for its tracks, which its copyright lines come with:
  // it is written once, whole.
  const print = (tracks !== null || failed) && (partial || release.album !== null || copyrights.length > 0 || release.barcode !== null || release.isrc !== null);

  // The next page is read once the first row still to read is two screens off, or nearer: by the time it is
  // reached, its track is there. A page that couldn't be read is asked for again only by a press (`readLaterAgain`).
  const unreadRef = useRef<HTMLLIElement>(null);
  const readOn = useEffectEvent(() => void readLater(release));
  const waiting = first >= 0 && !later.failed;
  useEffect(() => {
    const row = unreadRef.current;
    if (!waiting || !row) return;
    const near = new IntersectionObserver((seen) => {
      if (seen.some((entry) => entry.isIntersecting)) readOn();
    }, { rootMargin: "0px 0px 200% 0px" });
    near.observe(row);
    return () => near.disconnect();
  }, [waiting, first]);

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

      <ol aria-busy={(tracks === null && !failed) || (unread > 0 && later.reading) ? true : undefined}>
        {rows.map((track, i) => {
          const current = track !== null && here && p.index === i;
          const names = track ? artistNames(track.artists) : "";
          const disc = opens(i);
          const said = track ? `${track.title}${track.explicit ? ", explicit" : ""}` : "";
          // What Spotify won't play is still listed; the one that is playing can always be paused.
          const held = track !== null && !track.playable && !current;
          if (i === first && later.failed) {
            return (
              // The page from here couldn't be read: the row asks again, and is no taller than the track it waits for.
              <li key={i} data-row>
                <div className="track-row">
                  <button type="button" className="track" data-again="" onClick={() => void readLaterAgain(release)} aria-label="Read the rest of the tracks again">
                    <span className="divider" data-row-rule />
                    <span className="track_no eyebrow tabular">{"\u00a0"}</span>
                    <span>
                      <span className="track_title">Couldn&rsquo;t be read. Try again</span>
                    </span>
                    <span className="track_time tabular">{"\u00a0"}</span>
                  </button>
                </div>
              </li>
            );
          }
          return (
            // A row is a place in the list, the same one before its track is read and after.
            <li key={i} data-row ref={i === first ? unreadRef : undefined}>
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
                    ) : track || first < 0 ? (
                      pad2(track?.number ?? i + 1)
                    ) : (
                      // A long album's later track: its number on its disc is not known before it is read.
                      "\u00a0"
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
      {/* Said aloud when the rest of a long album couldn't be read. */}
      {more ? (
        <p className="sr-only" role="status">
          {later.failed ? "The rest of the tracks couldn\u2019t be read just now." : ""}
        </p>
      ) : null}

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
