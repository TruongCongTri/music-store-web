"use client";

import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";

/**
 * A page that broke while it was put together or shown: a fault in the shop, not an address it doesn't have
 * (app/not-found.tsx). It stands in for the shop's own layout, the shelves and every release's page. The visitor
 * may try again, which asks the server afresh, or start over from the shelves, a page loaded anew; what went
 * wrong is for the log, never for the page. (A fault in the root layout itself is app/global-error.tsx's.)
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // From the server only a digest comes: the server's log has the same one beside what happened.
    const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? ` (digest ${error.digest})` : "";
    console.error(`[page] could not be shown${digest}:`, error);
  }, [error]);

  return (
    <main className="missing">
      <p className="eyebrow">Error</p>
      <h1 className="heading-l">The needle skipped</h1>
      <p className="paragraph-m">This page could not be put together. Try it once more, or start again from the shelves.</p>
      <Button onClick={() => retry()}>Try again</Button>
      <ButtonLink href="/" plain>
        Back to the albums
      </ButtonLink>
    </main>
  );
}
