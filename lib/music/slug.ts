import { hrefOf } from "@/lib/site";
import type { Release } from "./types";

/*
 * The name a release goes by in its page's address (`/album/solid-state-survivor`), so that an address says
 * where it leads. Only the shop's own shelf is named (lib/data/catalog.ts): a release from a visitor's library
 * goes by its Spotify id, which is all the server ever knows of it. An address made of the id still finds its
 * release (the shop's old addresses, and what a browser remembers of them, go on working).
 */

/** A stand-in record's id is its name already, behind a prefix that says what it is. */
const STAND_IN = /^demo-(?:al|so)-/;
const LONGEST = 64;

/**
 * Words as they go into an address (a shelf's filters write its artists so: lib/music/filter.ts): lower case,
 * Latin letters without their accents, and one hyphen for each run of whatever is neither a letter nor a digit.
 * Other scripts are kept as they are written.
 */
export function slugify(text: string): string {
  const plain = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  // Cut by characters, not by halves of one.
  return Array.from(plain).slice(0, LONGEST).join("").replace(/-+$/, "");
}

/**
 * Releases, each with its name and the address made of it: a stand-in record's id without its prefix
 * (`demo-al-solid-state-survivor` is `solid-state-survivor`), and anything else its id.
 */
export function withSlugs(releases: readonly Release[]): Release[] {
  return releases.map((r) => {
    const slug = r.id.replace(STAND_IN, "") || r.id;
    return { ...r, slug, href: hrefOf(r.kind, slug) };
  });
}
