"use client";

import { useEffect, useRef } from "react";
import { Cd } from "@/components/ui/Cd";
import { CloseIcon, NextIcon, PauseIcon, PlayIcon, PreviousIcon } from "@/components/ui/icons";
import { clock } from "@/lib/format";
import { gsap } from "@/lib/gsap";
import { player, usePlayer } from "@/lib/player/store";

/**
 * What is playing: a plate of its own that comes up once something has been played, on the header's dock where
 * the screen is narrow and alone at the screen's foot where it is wide. On it lies the CD player, seen from
 * above, small: the disc that is in it turns under its lid, and a press on it plays or pauses. Beside it the
 * track, in the shop's own type (a tap there opens the full player), then on to the next track, and a cross that
 * takes the disc out and puts the player away. A wide screen has room for the time and for back as well.
 *
 * The small player is a likeness drawn in CSS. When a disc is changed the 3D one comes up out of its place
 * (components/player/Deck.tsx, which reads `data-deck-slot`), and the likeness is out of sight for as long.
 */
export function DockPlayer() {
  const p = usePlayer();
  const barRef = useRef<HTMLElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const loaded = p.release !== null;
  // Taken out, it is still shown for as long as the player takes to be put away.
  const on = loaded || p.leaving !== null;
  const shown = p.leaving ?? p;
  const going = p.status === "playing" || p.status === "loading";

  // Progress is drawn per frame, straight to the elements: it is not React's to re-render sixty times a second.
  useEffect(() => {
    if (!loaded) return;
    const bar = barRef.current;
    const time = clockRef.current;
    let shownTime = "";
    const draw = () => {
      const total = player.getState().durationMs;
      const at = player.position();
      if (bar) bar.style.transform = `scaleX(${total ? Math.min(1, at / total) : 0})`;
      const text = clock(at);
      if (text === shownTime || !time) return;
      shownTime = text;
      time.textContent = text;
    };
    gsap.ticker.add(draw);
    return () => {
      gsap.ticker.remove(draw);
      if (bar) bar.style.transform = "";
    };
  }, [loaded]);

  return (
    <div className="dock-player" data-on={on ? "" : undefined} data-going={going ? "" : undefined} inert={!on}>
      <span className="dock-player_progress" aria-hidden>
        <i ref={barRef} />
      </span>
      <div className="dock-player_row">
        <button type="button" className="dock-player_play" onClick={player.toggle} aria-label={going ? "Pause" : "Play"} disabled={!loaded}>
          <span className="dock-player_deck" data-deck-slot="mini" data-empty={loaded ? undefined : ""}>
            <Cd className="dock-player_cd" cover={shown.cover} spinning={p.status === "playing" ? true : "paused"} />
            <span className="dock-player_glyph">{going ? <PauseIcon /> : <PlayIcon />}</span>
          </span>
        </button>
        <button type="button" className="dock-player_open" onClick={player.openSheet} aria-label={`Open the player: ${shown.title}, ${shown.artists}`} disabled={!loaded}>
          <span className="dock-player_text">
            <span className="dock-player_label eyebrow">
              {/* Moved to another of the visitor's Spotify devices, it says where. */}
              {loaded ? (p.device ? `On ${p.device.name}` : going ? "Playing" : "Paused") : "Taken out"}
              {shown.artists ? ` · ${shown.artists}` : ""}
            </span>
            <span className="dock-player_title heading-xs">{shown.title}</span>
          </span>
          <span className="dock-player_clock eyebrow tabular" ref={clockRef}>
            0:00
          </span>
        </button>
        <button type="button" className="dock-player_key" data-wide onClick={player.previous} aria-label="Back" disabled={!loaded || !p.canBack}>
          <PreviousIcon />
        </button>
        <button type="button" className="dock-player_key" onClick={player.next} aria-label="Next track" disabled={!loaded || !p.canNext}>
          <NextIcon />
        </button>
        <button type="button" className="dock-player_key" data-close onClick={player.stop} aria-label="Close the player" disabled={!loaded}>
          <CloseIcon />
        </button>
      </div>
    </div>
  );
}
