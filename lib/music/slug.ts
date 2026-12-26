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
 * Words as they go into an address: lower case, Latin letters without their accents, and one hyphen for each run
 * of whatever is neither a letter nor a digit. Other scripts are kept as they are written.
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
 * One shelf's releases, each with its name and the address made of it. Two of one title are told apart by
 * their years; where that doesn't do (or there is no title to go by), each goes by its id.
 */
export function withSlugs(releases: readonly Release[]): Release[] {
  const alone = (names: readonly string[]) => {
    const times = new Map<string, number>();
    for (const name of names) times.set(name, (times.get(name) ?? 0) + 1);
    return (name: string) => name !== "" && times.get(name) === 1;
  };
  const titled = releases.map((r) => (STAND_IN.test(r.id) ? r.id.replace(STAND_IN, "") : slugify(r.title)));
  const byTitle = alone(titled);
  const dated = titled.map((name, i) => (byTitle(name) || !name ? name : [name, releases[i].year].filter(Boolean).join("-")));
  const byYear = alone(dated);
  return releases.map((r, i) => {
    const slug = byYear(dated[i]) ? dated[i] : r.id;
    return { ...r, slug, href: hrefOf(r.kind, slug) };
  });
}
