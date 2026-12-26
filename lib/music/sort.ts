import { clock, runtime } from "@/lib/format";
import { creditOf, creditsOf, type Credit, type Credits } from "./credits";
import type { Release, Sort, SortDir, SortMode } from "./types";

/**
 * The ways a shelf is ordered, in the order the Index offers them: what each is called, the way round it starts,
 * and what it does each way round.
 */
export const SORTS: readonly { mode: SortMode; label: string; dir: SortDir; hint: Record<SortDir, string> }[] = [
  { mode: "date", label: "Date", dir: "desc", hint: { desc: "Newest release first", asc: "Oldest release first" } },
  { mode: "recent", label: "Recent", dir: "desc", hint: { desc: "Last added first", asc: "First added first" } },
  { mode: "artist", label: "Singers", dir: "asc", hint: { asc: "By singer, A to Z", desc: "By singer, Z to A" } },
  { mode: "title", label: "Title", dir: "asc", hint: { asc: "By title, A to Z", desc: "By title, Z to A" } },
  { mode: "length", label: "Length", dir: "desc", hint: { desc: "Longest first", asc: "Shortest first" } },
];

/** Newest release first: the shop's own order, and what a shelf falls back on. */
export const NEWEST_FIRST: Sort = { mode: "date", dir: "desc" };

/**
 * An order as it is kept between visits (components/home/store.ts): `title`, or `title:desc` when it runs the
 * other way round from the way it starts. Null for anything else: nothing chosen yet, or not this shop's writing.
 */
export function readSort(kept: string): Sort | null {
  const [mode, dir, more] = kept.split(":");
  const found = SORTS.find((s) => s.mode === mode);
  if (!found || more !== undefined) return null;
  if (dir === undefined) return { mode: found.mode, dir: found.dir };
  return dir === "asc" || dir === "desc" ? { mode: found.mode, dir } : null;
}

export function keepSort(sort: Sort): string {
  return SORTS.some((s) => s.mode === sort.mode && s.dir === sort.dir) ? sort.mode : `${sort.mode}:${sort.dir}`;
}

/** The orders a shelf can be put in: last added needs its records to say when they were, length how long they run. */
export function sortsFor(list: readonly Release[]): SortMode[] {
  const added = list.some((r) => r.addedAt !== null);
  const timed = list.some((r) => r.durationMs > 0);
  return SORTS.filter((s) => (s.mode !== "recent" || added) && (s.mode !== "length" || timed)).map((s) => s.mode);
}

/**
 * The order a shelf stands in: the visitor's choice, where the shelf can be put in it. Failing that, last added
 * first for a library of their own (what they saved last is what they came back for), and newest release first
 * for the shop's.
 */
export function sortFor(chosen: Sort | null, offered: readonly SortMode[], mine: boolean): Sort {
  if (chosen && offered.includes(chosen.mode)) return chosen;
  return mine && offered.includes("recent") ? { mode: "recent", dir: "desc" } : NEWEST_FIRST;
}

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** A name as it is filed: without a leading "The". */
const filed = (name: string) => name.replace(/^the\s+/i, "");

/** A title as it is filed: without what stands before its first letter or figure, and without a leading article. */
export function filedTitle(title: string): string {
  const bare = title.replace(/^[^\p{L}\p{N}]+/u, "").replace(/^(?:the|an?)\s+(?=\S)/i, "");
  return bare || title;
}

const LETTERS = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
const FIGURES = "0\u20139";
const OTHER = "Other";

/**
 * The heading a title stands under: the letter it is filed with (its own without its accent; for a Latin letter
 * that is none of the twenty-six, Ø or Æ, the one the collator files it with or after), `0–9` for a figure, and
 * `Other` for another script or for no letter at all.
 */
function letterOf(title: string): string {
  const first = Array.from(filedTitle(title).normalize("NFKD"))[0] ?? "";
  if (/\p{N}/u.test(first)) return FIGURES;
  const letter = first.toUpperCase();
  if (/^[A-Z]$/.test(letter)) return letter;
  if (!/\p{Script=Latin}/u.test(first)) return OTHER;
  return LETTERS.filter((l) => collator.compare(l, first) <= 0).pop() ?? "A";
}

/** Where a title's heading stands among the others: the figures, the letters, then the rest. */
function placeOf(title: string): number {
  const letter = letterOf(title);
  return letter === FIGURES ? 0 : letter === OTHER ? LETTERS.length + 1 : LETTERS.indexOf(letter) + 1;
}

/** Who a record was made with, as its singer's records are filed: nobody comes first. */
const company = (c: Credit) => c.others.map((a) => filed(a.name)).join(", ");

/** Whether two records are filed together by singer: under one singer, made with the same people. */
const sameBilling = (a: Credit, b: Credit) => collator.compare(filed(a.lead.name), filed(b.lead.name)) === 0 && collator.compare(company(a), company(b)) === 0;

const newestFirst = (a: Release, b: Release) => b.releaseDate.localeCompare(a.releaseDate);
// Under its heading first: a title that is all signs ("÷") would otherwise stand before the figures, away from the rest of `Other`.
const byTitle = (a: Release, b: Release) => placeOf(a.title) - placeOf(b.title) || collator.compare(filedTitle(a.title), filedTitle(b.title)) || collator.compare(a.title, b.title);

/**
 * A shelf in an order, either way round.
 *  - `date`: by release date, and by title within a day.
 *  - `recent`: by when it was added; what has no such date keeps the order it came in (the shop's own shelf,
 *    which is listed newest addition first).
 *  - `artist`: by singer (`credits`): a singer's own records, then those made with others, one partner after
 *    another, and each of those newest first whichever way round the singers run.
 *  - `title`: by title as it is filed (`filedTitle`).
 *  - `length`: by running time; what has none known comes last either way.
 */
export function sortReleases(list: readonly Release[], sort: Sort, credits: Credits = creditsOf(list)): Release[] {
  const out = [...list];
  const way = sort.dir === "asc" ? 1 : -1;
  switch (sort.mode) {
    case "date":
      return out.sort((a, b) => way * a.releaseDate.localeCompare(b.releaseDate) || collator.compare(a.title, b.title));
    case "recent":
      return out.sort((a, b) => way * (a.addedAt ?? "").localeCompare(b.addedAt ?? ""));
    case "title":
      return out.sort((a, b) => way * byTitle(a, b) || newestFirst(a, b));
    case "length":
      return out.sort((a, b) => Number(a.durationMs <= 0) - Number(b.durationMs <= 0) || way * (a.durationMs - b.durationMs) || byTitle(a, b));
    case "artist":
      return out.sort((a, b) => {
        const one = creditOf(a, credits);
        const other = creditOf(b, credits);
        return way * collator.compare(filed(one.lead.name), filed(other.lead.name)) || collator.compare(company(one), company(other)) || newestFirst(a, b) || byTitle(a, b);
      });
  }
}

/** A shelf put in order: its records, the order they are in, the orders it could be in, and whose each record is. */
export interface Arranged {
  list: Release[];
  sort: Sort;
  sorts: SortMode[];
  credits: Credits;
}

/** A shelf's records in the order it stands in (`sortFor`). `mine`: it is a visitor's own library. */
export function arrange(records: readonly Release[], chosen: Sort | null, mine: boolean): Arranged {
  const sorts = sortsFor(records);
  const sort = sortFor(chosen, sorts, mine);
  const credits = creditsOf(records);
  return { list: sortReleases(records, sort, credits), sort, sorts, credits };
}

/** A stretch of a sorted shelf under one heading; `at` is where it starts in the shelf. */
export interface ShelfGroup {
  label: string | null;
  at: number;
  items: Release[];
}

/** The heading a record stands under when the shelf is filed by singer: the singer, and whoever it was made with. */
const billing = (c: Credit) => (c.others.length ? `${c.lead.name} + ${c.others.map((a) => a.name).join(", ")}` : c.lead.name) || "Unknown";

/**
 * A shelf (already in `mode`'s order) cut into the Index's groups: by year when it is ordered by date, by letter
 * when by title, and by singer when filed by singer, where what a singer made with someone else has a heading
 * of its own. Last-added order and length have no groups: each row says what it was sorted by instead.
 */
export function groupReleases(sorted: readonly Release[], mode: SortMode, credits: Credits): ShelfGroup[] {
  if (mode === "recent" || mode === "length") return sorted.length ? [{ label: null, at: 0, items: [...sorted] }] : [];
  const groups: ShelfGroup[] = [];
  let before: Credit | null = null;
  sorted.forEach((r, i) => {
    const credit = creditOf(r, credits);
    const label = mode === "date" ? r.year || "Undated" : mode === "title" ? letterOf(r.title) : billing(credit);
    const last = groups[groups.length - 1];
    // Filed by singer, a heading runs on for as long as `sortReleases` keeps its records together.
    if (last && (mode === "artist" ? before !== null && sameBilling(before, credit) : last.label === label)) last.items.push(r);
    else groups.push({ label, at: i, items: [r] });
    before = credit;
  });
  return groups;
}

/** What the Index shows on the right of a row: its year; the day it was added, in that order; how long it runs, in that one. */
export function sortTag(r: Release, mode: SortMode): string {
  if (mode === "length" && r.durationMs > 0) return r.kind === "song" ? clock(r.durationMs) : runtime(r.durationMs);
  if (mode !== "recent" || !r.addedAt) return r.year;
  const d = new Date(r.addedAt);
  return Number.isNaN(d.getTime()) ? r.year : d.toLocaleDateString("en", { month: "short", day: "numeric" });
}
