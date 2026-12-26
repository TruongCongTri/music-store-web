"use client";

import "./globals.css";
import { SITE } from "@/lib/site";
import PageError from "./error";

/**
 * A fault in the root layout itself, which app/error.tsx doesn't reach: the same page, in a document of its own.
 * It stands in for the root layout, so it brings the shop's stylesheet itself (the layout's typefaces don't come
 * with it: the system's stand in).
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>{`Error — ${SITE.name}`}</title>
        <PageError error={error} retry={retry} />
      </body>
    </html>
  );
}
