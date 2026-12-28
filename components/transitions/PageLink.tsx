"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, type ComponentProps } from "react";
import { useLenis } from "@/components/home/SmoothScroll";
import { reducedMotion } from "@/lib/gsap";
import { isHere, planTransition, runTransition, transitioning } from "@/lib/pageTransition";

type PageLinkProps = Omit<ComponentProps<typeof Link>, "href" | "onNavigate" | "ref"> & { href: string };

/**
 * A link to another of the shop's pages that crosses to it the shop's way (lib/pageTransition.ts): the page on
 * screen leaves first, then the router goes. A link the browser handles itself (a new tab, a modified click)
 * goes as any link does, and so does one pressed where nothing has said how to leave.
 */
export function PageLink({ href, ...rest }: PageLinkProps) {
  const router = useRouter();
  const lenis = useLenis();
  // The link itself: the page that is left may have something of its own to do with what was pressed.
  const linkRef = useRef<HTMLAnchorElement>(null);
  return (
    <Link
      href={href}
      {...rest}
      ref={linkRef}
      onNavigate={(e) => {
        // Already here: back to the top of the page, where its shelf (or its disc) is.
        if (isHere(href)) {
          e.preventDefault();
          if (lenis) lenis.scrollTo(0);
          else window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
          return;
        }
        if (transitioning()) return e.preventDefault();
        if (!planTransition(href)) return;
        e.preventDefault();
        // The experience places the new page itself (its top), so the router is asked not to.
        void runTransition(href, () => router.push(href, { scroll: false }), linkRef.current);
      }}
    />
  );
}
