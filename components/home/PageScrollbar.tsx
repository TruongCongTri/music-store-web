"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { useLenis } from "./SmoothScroll";

/** How long the thumb stays once the page stops, where it is shown only while the page moves (a phone). */
const SHOWN_FOR_MS = 900;

/**
 * The page's scrollbar, drawn as the Index's is (components/home/NavIndex.tsx): the browser's own takes no room
 * and is not shown (app/globals.css), and a thumb on a track at the right says how far down the page is. It can
 * be dragged, and a press on the track brings it there. A screen without a pointer that hovers (a phone's) shows
 * it only while the page moves, as its own would.
 */
export function PageScrollbar() {
  const barRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const lenis = useLenis();

  // Through Lenis where it smooths the page, so that it does not ease back to where it was.
  const scrollTo = useEffectEvent((top: number) => {
    if (lenis) lenis.scrollTo(top, { immediate: true });
    else window.scrollTo({ top, behavior: "instant" });
  });

  useEffect(() => {
    const bar = barRef.current;
    const thumb = thumbRef.current;
    if (!bar || !thumb) return;
    const unit = (v: number) => Math.min(1, Math.max(0, v));
    // The page's height, the window's and the track's: read again only when one of them changes.
    let whole = 0;
    let view = 0;
    let track = 0;

    const draw = () => {
      const max = whole - view;
      if (max <= 1) {
        bar.setAttribute("data-page-scrollbar", "disabled");
        return;
      }
      bar.removeAttribute("data-page-scrollbar");
      const share = Math.min(1, Math.max(0.2, view / whole));
      thumb.style.height = `${(share * 100).toFixed(2)}%`;
      thumb.style.transform = `translateY(${(unit(window.scrollY / max) * track * (1 - share)).toFixed(2)}px)`;
    };
    const measure = () => {
      whole = document.documentElement.scrollHeight;
      view = window.innerHeight;
      track = bar.clientHeight;
      draw();
    };

    let still = 0;
    let lastY = Number.NaN;
    const onScroll = () => {
      // Told of a scroll that left the page where it was (it happens as the page settles), it does not show.
      if (window.scrollY === lastY) return;
      lastY = window.scrollY;
      draw();
      bar.setAttribute("data-moving", "");
      window.clearTimeout(still);
      still = window.setTimeout(() => bar.removeAttribute("data-moving"), SHOWN_FOR_MS);
    };

    let grab: { id: number; y: number; top: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const room = track - thumb.offsetHeight;
      // A press on the track brings the thumb's middle to it; the thumb is then held, wherever it was pressed.
      if (e.target !== thumb && room > 0) {
        scrollTo(unit((e.clientY - bar.getBoundingClientRect().top - thumb.offsetHeight / 2) / room) * (whole - view));
      }
      grab = { id: e.pointerId, y: e.clientY, top: window.scrollY };
      bar.setPointerCapture(e.pointerId);
      bar.setAttribute("data-dragging", "");
    };
    const onMove = (e: PointerEvent) => {
      if (!grab || e.pointerId !== grab.id) return;
      const room = track - thumb.offsetHeight;
      if (room > 0) scrollTo(grab.top + ((e.clientY - grab.y) / room) * (whole - view));
    };
    const onUp = (e: PointerEvent) => {
      if (!grab || e.pointerId !== grab.id) return;
      grab = null;
      if (bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
      bar.removeAttribute("data-dragging");
    };

    // The page grows as what it shows is read, and changes with the address: its body says so.
    const watch = new ResizeObserver(measure);
    watch.observe(document.body);
    watch.observe(bar);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", onScroll, { passive: true });
    bar.addEventListener("pointerdown", onDown);
    bar.addEventListener("pointermove", onMove);
    bar.addEventListener("pointerup", onUp);
    bar.addEventListener("pointercancel", onUp);
    measure();
    return () => {
      watch.disconnect();
      window.clearTimeout(still);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", onScroll);
      bar.removeEventListener("pointerdown", onDown);
      bar.removeEventListener("pointermove", onMove);
      bar.removeEventListener("pointerup", onUp);
      bar.removeEventListener("pointercancel", onUp);
    };
  }, []);

  return (
    <div className="page-scrollbar" ref={barRef} aria-hidden>
      <div className="page-scrollbar_thumb" ref={thumbRef} />
    </div>
  );
}
