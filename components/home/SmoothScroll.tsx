"use client";

import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Lenis from "lenis";
import { gsap, reducedMotion, ScrollTrigger } from "@/lib/gsap";
import { MOTION } from "@/lib/motion";

/** Holds the Lenis instance, which only exists in the browser after mount. */
function createLenisHolder() {
  let value: Lenis | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: Lenis | null) {
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

type LenisHolder = ReturnType<typeof createLenisHolder>;

const LenisContext = createContext<LenisHolder | null>(null);
const noopSubscribe = () => () => {};

/** The page's smooth scroller; null on the server, before mount, and for visitors who asked for less motion. */
export function useLenis(): Lenis | null {
  const holder = useContext(LenisContext);
  return useSyncExternalStore(
    holder?.subscribe ?? noopSubscribe,
    () => holder?.get() ?? null,
    () => null,
  );
}

/**
 * Lenis smooth scrolling, driven by GSAP's ticker so ScrollTrigger and the 3D stage read the same scroll value on
 * every tick. It smooths the wheel; a finger scrolls the page natively (the stage is built for that: see
 * components/three/DiscScene.ts). The experience places each page itself (its top), so the browser's own scroll
 * restoration is turned off while it is mounted.
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const [holder] = useState(createLenisHolder);

  // Made and taken down in the layout phase, so nothing reads a scroller that is on its way out.
  useLayoutEffect(() => {
    // Said through ScrollTrigger, which otherwise puts the browser's own setting back after every refresh.
    ScrollTrigger.clearScrollMemory("manual");
    if (reducedMotion()) return () => ScrollTrigger.clearScrollMemory("auto");

    const lenis = new Lenis({
      autoRaf: false,
      lerp: MOTION.lenis.lerp,
      wheelMultiplier: MOTION.lenis.wheelMultiplier,
      // A page that is being crossed to another holds still (lib/pageTransition.ts).
      virtualScroll: () => !document.documentElement.hasAttribute("data-crossing"),
    });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    // Prioritised so Lenis updates before anything else reads the scroll position.
    gsap.ticker.add(tick, false, true);
    gsap.ticker.lagSmoothing(0);
    holder.set(lenis);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      holder.set(null);
      ScrollTrigger.clearScrollMemory("auto");
    };
  }, [holder]);

  return <LenisContext value={holder}>{children}</LenisContext>;
}
