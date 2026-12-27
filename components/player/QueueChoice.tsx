"use client";

import { useEffect, useId, useRef, type MouseEvent, type ToggleEvent } from "react";
import { AddIcon, PlayNextIcon } from "@/components/ui/icons";
import type { Release } from "@/lib/music/types";
import { player, usePlayer } from "@/lib/player/store";

/** Room kept between the choice and its button, and from the screen's edges, in px. */
const GAP = 6;
const EDGE = 8;

/**
 * Where in the queue a press of a way to queue puts what it is for (a release, or one of its tracks): to play next,
 * straight after the track that is on, or at the queue's end. With nothing on there is nothing to choose: it starts
 * the queue, and its first track plays at once. One choice serves every button that asks for it (a tracklist's rows
 * share one): `ask` gives a button its part, and `menu` is the choice, to be drawn once beside them (not inside what
 * the page's own motion hides). It is the browser's own popover, so it stands over everything and goes with Escape;
 * it opens beside the button pressed (under it or, short of room, over it). It goes as soon as a press begins
 * anywhere else (the browser would wait for a click, which a drag across the shelf never makes), and once the page,
 * or the shelf, moves.
 */
export function useQueueChoice() {
  const p = usePlayer();
  const id = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<{ release: Release; index?: number; button: HTMLElement } | null>(null);
  /** Stops listening for the page moving, once the choice has gone. */
  const goneRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const gone = goneRef;
    return () => gone.current?.abort();
  }, []);

  const shut = () => {
    const menu = menuRef.current;
    if (menu?.matches(":popover-open")) menu.hidePopover();
  };

  /**
   * A button's part: with something on, it opens the choice for what it is for (pressed again, it shuts it); with
   * nothing on, that starts the queue.
   */
  const ask = (release: Release, index?: number) =>
    p.release
      ? {
          popoverTarget: id,
          onClick: (e: MouseEvent<HTMLButtonElement>) => {
            const menu = menuRef.current;
            const from = targetRef.current?.button;
            targetRef.current = { release, index, button: e.currentTarget };
            // Open beside another of its buttons, the browser would shut it after this: it is shut here instead,
            // for the browser to open it again, beside this one.
            if (menu?.matches(":popover-open") && from !== e.currentTarget) {
              delete menu.dataset.placed;
              menu.hidePopover();
            }
          },
        }
      : { onClick: () => player.enqueue(release, { index }) };

  const choose = (next: boolean) => {
    const target = targetRef.current;
    shut();
    if (target) player.enqueue(target.release, { index: target.index, next });
  };

  // Placed as it opens, beside the button pressed, and seen once it is.
  const toggled = (e: ToggleEvent<HTMLDivElement>) => {
    const menu = e.currentTarget;
    goneRef.current?.abort();
    goneRef.current = null;
    if (e.newState !== "open") {
      delete menu.dataset.placed;
      return;
    }
    const button = targetRef.current?.button;
    if (!button?.isConnected) return shut();
    // The button's own box, about its centre: under a pointer it may be growing and tilting as it is pressed.
    const r = button.getBoundingClientRect();
    const x = (r.left + r.right) / 2;
    const y = (r.top + r.bottom) / 2;
    const b = { top: y - button.offsetHeight / 2, bottom: y + button.offsetHeight / 2, right: x + button.offsetWidth / 2 };
    const m = menu.getBoundingClientRect();
    const below = b.bottom + GAP + m.height <= window.innerHeight - EDGE;
    menu.style.top = `${below ? b.bottom + GAP : Math.max(EDGE, b.top - GAP - m.height)}px`;
    menu.style.left = `${Math.max(EDGE, Math.min(b.right - m.width, document.documentElement.clientWidth - m.width - EDGE))}px`;
    menu.dataset.placed = "";
    // Heard on the way down: the shelf keeps the wheel it turns on from going further.
    const gone = new AbortController();
    for (const type of ["scroll", "wheel", "resize"]) window.addEventListener(type, shut, { capture: true, passive: true, signal: gone.signal });
    // A press on its own button is the button's: that shuts it as a click.
    const elsewhere = (e: PointerEvent) => {
      if (!(e.target instanceof Node && (menu.contains(e.target) || button.contains(e.target)))) shut();
    };
    window.addEventListener("pointerdown", elsewhere, { capture: true, passive: true, signal: gone.signal });
    goneRef.current = gone;
  };

  const menu = (
    <div ref={menuRef} id={id} popover="auto" className="queue-menu" onToggle={toggled}>
      <button type="button" data-choice="next" onClick={() => choose(true)}>
        <PlayNextIcon />
        Play next
      </button>
      <button type="button" data-choice="end" onClick={() => choose(false)}>
        <AddIcon />
        Add to queue
      </button>
    </div>
  );

  return { ask, menu };
}
