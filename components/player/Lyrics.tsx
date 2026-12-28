"use client";

import { useEffect, useRef, useState } from "react";
import { fetchLyrics } from "@/lib/api/browser";
import type { Lyrics as Words, LyricsQuery } from "@/lib/api/contracts";
import { gsap, reducedMotion } from "@/lib/gsap";
import { EASE, MOTION } from "@/lib/motion";
import { player } from "@/lib/player/store";

/** How long the words are left where the visitor moved them to, before they follow the song again. */
const HELD_MS = 4000;
/** How far down its box the line being sung is kept. */
const AT = 0.38;

/**
 * A song's words, in the place of the CD player, with the line being sung lit and kept in view: they follow the
 * track's own clock, wherever it plays, and a press on a line goes to it. They are asked for when the visitor asks
 * to see them, and not before (GET /api/lyrics). Spotify gives developers no lyrics, so these are LRCLIB's, a
 * catalogue its users keep: some songs have none there, and some only words that nobody timed, which are then shown
 * as they are and don't follow.
 *
 * They scroll in a box of their own (`boxRef`); the line that says they are LRCLIB's stands under it, at the foot of
 * the space they have, and never moves with them, after their last line too.
 *
 * `of`: the track, as it is looked up; null when what is on has no words to look for (the demo's synthesiser, a
 * podcast, an advertisement). `on`: they are being shown. `canSeek`: a press on a line may go to it.
 */
export function Lyrics({ of, on, canSeek }: { of: LyricsQuery | null; on: boolean; canSeek: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const heldRef = useRef(0);
  const [answer, setAnswer] = useState<{ key: string; words: Words | null; failed: boolean } | null>(null);
  const [tries, setTries] = useState(0);
  const title = of?.title ?? "";
  const artist = of?.artist ?? "";
  const album = of?.album ?? "";
  const durationMs = Math.round(of?.durationMs ?? 0);
  const key = of ? JSON.stringify([title, artist, album, durationMs]) : "";

  // Asked for once they are to be seen; the browser keeps a track's answer for the visit (lib/api/browser.ts).
  useEffect(() => {
    if (!on || !key) return;
    let alive = true;
    fetchLyrics({ title, artist, album, durationMs }).then(
      (words) => {
        if (alive) setAnswer({ key, words, failed: false });
      },
      (e: unknown) => {
        console.warn("[player] the lyrics could not be read:", e instanceof Error ? e.message : e);
        if (alive) setAnswer({ key, words: null, failed: true });
      },
    );
    return () => {
      alive = false;
    };
  }, [on, key, title, artist, album, durationMs, tries]);

  const mine = answer?.key === key ? answer : null;
  const words = mine?.words ?? null;
  const lines = words?.kind === "synced" ? words.lines : null;

  // The line being sung is lit, and kept in view, by the track's clock: read each frame, written only as it changes.
  useEffect(() => {
    const box = boxRef.current;
    const list = listRef.current;
    if (!on || !lines || !box || !list) return;
    let lit = -2;
    const draw = () => {
      const now = player.position();
      let low = 0;
      let high = lines.length - 1;
      let at = -1;
      while (low <= high) {
        const mid = (low + high) >> 1;
        if (lines[mid].atMs <= now) {
          at = mid;
          low = mid + 1;
        } else high = mid - 1;
      }
      if (at === lit) return;
      const first = lit === -2;
      lit = at;
      list.querySelector("[aria-current]")?.removeAttribute("aria-current");
      list.toggleAttribute("data-before", at < 0);
      const line = list.children[Math.max(0, at)];
      if (!(line instanceof HTMLElement)) return;
      if (at >= 0) line.setAttribute("aria-current", "true");
      // Moved by the visitor a moment ago, they are left where they were put.
      if (!first && performance.now() < heldRef.current) return;
      const top = Math.max(0, line.offsetTop + line.offsetHeight / 2 - box.clientHeight * AT);
      if (first || reducedMotion()) {
        gsap.killTweensOf(box);
        box.scrollTop = top;
      } else gsap.to(box, { scrollTop: top, duration: MOTION.player.lyric, ease: EASE.ui.gsap, overwrite: true });
    };
    gsap.ticker.add(draw);
    return () => {
      gsap.ticker.remove(draw);
      gsap.killTweensOf(box);
    };
  }, [on, lines]);

  // The visitor's own hand on them holds them still for a moment.
  const hold = () => {
    heldRef.current = performance.now() + HELD_MS;
    if (boxRef.current) gsap.killTweensOf(boxRef.current);
  };
  const go = (atMs: number) => {
    if (!canSeek) return;
    heldRef.current = 0;
    player.seek(atMs);
  };

  const note = !of
    ? "Nothing to sing along to here: only Spotify’s songs have their words looked up."
    : !mine
      ? "Looking for the words…"
      : mine.failed
        ? "The words couldn’t be read just now."
        : !words
          ? "No words were found for this one."
          : words.kind === "instrumental"
            ? "This one is instrumental: it has no words."
            : words.kind === "plain"
              ? "Nobody has timed these words, so they don’t follow the song."
              : null;

  // Whose the words are is said wherever there are words to show.
  const credited = words !== null && words.kind !== "instrumental";

  return (
    <div className="sheet_lyrics" role="region" aria-label="Lyrics" inert={!on} data-lenis-prevent>
      <div className="sheet_lyrics-scroll" ref={boxRef} onWheel={hold} onTouchMove={hold} onPointerDown={hold}>
        {note ? (
          <p className="sheet_lyrics-note" role={mine?.failed ? "alert" : undefined}>
            {note}
            {mine?.failed ? (
              <button
                type="button"
                className="sheet_lyrics-again"
                onClick={() => {
                  setAnswer(null);
                  setTries((n) => n + 1);
                }}
              >
                Try again
              </button>
            ) : null}
          </p>
        ) : null}
        {lines ? (
          <ol className="lyrics" ref={listRef} data-before="">
            {lines.map((line, i) => (
              <li key={`${i}:${line.atMs}`} aria-hidden={line.text ? undefined : true}>
                {line.text ? (
                  <button type="button" className="lyrics_line" aria-disabled={canSeek ? undefined : true} onClick={() => go(line.atMs)}>
                    {line.text}
                  </button>
                ) : (
                  // A stretch without singing.
                  <span className="lyrics_line">♪</span>
                )}
              </li>
            ))}
          </ol>
        ) : words?.kind === "plain" ? (
          <ol className="lyrics lyrics--plain">
            {words.lines.map((line, i) => (
              <li key={i} aria-hidden={line ? undefined : true}>
                {line ? <span className="lyrics_line">{line}</span> : null}
              </li>
            ))}
          </ol>
        ) : null}
      </div>
      {/* Laid out even with nothing to credit (and then unseen), so that the words' box never changes its height. */}
      <p className="sheet_lyrics-source eyebrow" data-shown={credited ? "" : undefined}>
        Words from{" "}
        <a href="https://lrclib.net" target="_blank" rel="noopener noreferrer">
          LRCLIB
        </a>
        , not from Spotify
      </p>
    </div>
  );
}
