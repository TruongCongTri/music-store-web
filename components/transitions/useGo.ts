"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { isHere, planTransition, runTransition, transitioning } from "@/lib/pageTransition";

/**
 * Going to another of the shop's pages from something that isn't a link (a tap on the disc in front, a push
 * past a page's end), with the same crossing a `PageLink` makes.
 */
export function useGo(): (href: string) => void {
  const router = useRouter();
  return useCallback(
    (href: string) => {
      if (isHere(href) || transitioning()) return;
      if (planTransition(href)) void runTransition(href, () => router.push(href, { scroll: false }));
      else router.push(href);
    },
    [router],
  );
}
