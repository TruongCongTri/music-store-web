"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { transitionArrived } from "@/lib/pageTransition";

/**
 * Tells a page transition the router has arrived (lib/pageTransition.ts). After the experience in the store's
 * layout, so its layout effect runs after the experience has placed the new page.
 */
export function TransitionDriver() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    transitionArrived();
  }, [pathname]);
  return null;
}
