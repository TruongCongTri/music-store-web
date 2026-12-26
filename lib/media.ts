"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Up to this width the page is laid out for a phone or a tablet, and the header is a dock at the screen's foot. */
export const DOCK_LAYOUT = "(max-width: 991px)";
/** A pointer that can rest on a thing without pressing it. */
export const CAN_HOVER = "(hover: hover) and (pointer: fine)";

/** Whether a media query holds, kept up to date. False on the server and on the browser's first pass. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
