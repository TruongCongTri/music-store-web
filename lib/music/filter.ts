import { creditOf, type Credits } from "./credits";
import { slugify } from "./slug";
import type { ArtistRef, Kind, Release } from "./types";

/*
 * How a shelf is narrowed. A shelf can be asked up to three things about its own records: what they are
 * (`type`), when they came out (`era`) and whose they are (`who`; and of those made with others, with whom:
 * `with`). Answers picked to one question widen it (the 1980s or the 1990s); the questions narrow each other
 * (and Yellow Magic Orchestra's). Every answer is read off the shelf on show, so the shop's own shelf and a
 * visitor's library are each asked about what they hold, and a shelf is never narrowed to nothing: an answer
 * that would leave it empty can't be picked, and is let go of when another answer makes it so.
 */

export type FacetKey = "type" | "era" | "who" | "with";

/** The questions, in the order they are asked, written into an address and let go of. */
export const FACET_KEYS: readonly FacetKey[] = ["type", "era", "who", "with"];

/** What is picked: the ids of each question's answers. A question with none picked is not asked. */
export type Filters = Readonly<Partial<Record<FacetKey, readonly string[]>>>;

export const UNFILTERED: Filters = {};

export interface FacetOption {
  id: string;
  label: string;
  /** How many of the shelf's records it stands for, the other questions being answered as they are. */
  count: number;
  picked: boolean;
}

export interface Facet {
  key: FacetKey;
  label: string;
  options: FacetOption[];
}

interface Choice {
  id: string;
  label: string;
}

interface Tagged {
  release: Release;
  type: string;
  era: string | null;
  /** Whose it is alone (an answer's id), `WITH_OTHERS` when it credits several, null when nobody's. */
  who: string | null;
  /** Who it was made with. */
  partners: string[];
}

/** A shelf as it can be asked about: its records with their answers, and the answers each question offers. */
export interface ShelfFacets {
  list: Release[];
  rows: Tagged[];
  choices: Record<FacetKey, Choice[]>;
}

/** A shelf as it is narrowed. */
export interface Narrowed {
  /** What is left of it: the shelf itself, the very list, when nothing narrows it. */
  list: Release[];
  /** What narrows it, as it stands: without what the shelf doesn't offer, and without what would leave it nothing. */
  picked: Filters;
  /** How many answers are picked. */
  count: number;
  /** The questions the shelf can be asked, with their answers. */
  facets: Facet[];
  /** The picked answers in words, for the shelf's label. */
  words: string[];
}

/** `who`'s answer for what was made with others. An artist whose name comes to the same goes by their id. */
export const WITH_OTHERS = "with-others";

const LABELS: Record<FacetKey, string> = { type: "Type", era: "Era", who: "Who", with: "With" };

/** What a record is. An EP is a single to Spotify, and stands with the singles here too. */
const TYPES: Record<Kind, Choice[]> = {
  album: [
    { id: "album", label: "Albums" },
    { id: "compilation", label: "Compilations" },
    { id: "single", label: "EPs & singles" },
  ],
  song: [
    { id: "album", label: "On an album" },
    { id: "single", label: "Stands alone" },
  ],
};

/** The most singers, and the most of their partners, a shelf offers by name; each has two records on it at least. */
const WHO_MOST = 6;
const WITH_MOST = 8;
const NAMED_FROM = 2;

function typeOf(r: Release): string {
  if (r.kind === "song") return r.album && r.albumType !== "single" ? "album" : "single";
  return r.albumType === "compilation" || r.albumType === "single" ? r.albumType : "album";
}

const eraOf = (r: Release) => (/^\d{4}$/.test(r.year) ? `${r.year.slice(0, 3)}0s` : null);

/** An artist as an answer: their name as an address writes it, their id where that says nothing. */
function answerOf(a: ArtistRef): string {
  const name = slugify(a.name);
  return name && name !== WITH_OTHERS ? name : a.id;
}

/** Reads a shelf (in whatever order it is in) for what it can be asked. `credits`: whose each record is (./credits.ts). */
export function facetsOf(list: Release[], kind: Kind, credits: Credits): ShelfFacets {
  const alone = new Map<string, { label: string; held: number }>();
  const shared = new Map<string, { label: string; held: number }>();
  const count = (into: Map<string, { label: string; held: number }>, a: ArtistRef) => {
    const id = answerOf(a);
    const had = into.get(id);
    if (had) had.held += 1;
    else into.set(id, { label: a.name, held: 1 });
    return id;
  };
  const rows = list.map((release): Tagged => {
    const credit = creditOf(release, credits);
    const partners = credit.others.map((a) => count(shared, a));
    const who = partners.length ? WITH_OTHERS : credit.lead.name ? count(alone, credit.lead) : null;
    return { release, type: typeOf(release), era: eraOf(release), who, partners };
  });
  // Those the shelf holds most of come first.
  const named = (from: Map<string, { label: string; held: number }>, most: number): Choice[] =>
    [...from]
      .filter(([, a]) => a.held >= NAMED_FROM)
      .sort(([, a], [, b]) => b.held - a.held || a.label.localeCompare(b.label))
      .slice(0, most)
      .map(([id, a]) => ({ id, label: a.label }));
  const who = named(alone, WHO_MOST);
  if (rows.some((row) => row.who === WITH_OTHERS)) who.push({ id: WITH_OTHERS, label: "With others" });
  const eras = [...new Set(rows.flatMap((row) => row.era ?? []))].sort();
  return {
    list,
    rows,
    choices: {
      type: TYPES[kind].filter((c) => rows.some((row) => row.type === c.id)),
      era: eras.map((id) => ({ id, label: id })),
      who,
      with: named(shared, WITH_MOST),
    },
  };
}

/** A question is worth asking when it has two answers; with whom, as soon as there is anybody to name. */
const asked = (shelf: ShelfFacets, key: FacetKey) => shelf.choices[key].length > (key === "with" ? 0 : 1);

const holds = (row: Tagged, key: FacetKey, id: string) =>
  key === "type" ? row.type === id : key === "era" ? row.era === id : key === "who" ? row.who === id : row.who === WITH_OTHERS && row.partners.includes(id);

/** Whether a record answers what is picked; `skip` leaves one question out (whose, and with whom, are one). */
function passes(row: Tagged, picked: Filters, skip?: FacetKey): boolean {
  if (skip !== "type" && picked.type?.length && !picked.type.includes(row.type)) return false;
  if (skip !== "era" && picked.era?.length && (row.era === null || !picked.era.includes(row.era))) return false;
  if (skip === "who" || skip === "with" || !picked.who?.length) return true;
  if (row.who === null || !picked.who.includes(row.who)) return false;
  const partners = picked.with;
  return row.who !== WITH_OTHERS || !partners?.length || row.partners.some((p) => partners.includes(p));
}

const countOf = (shelf: ShelfFacets, picked: Filters, key: FacetKey, id: string) => shelf.rows.reduce((n, row) => n + Number(holds(row, key, id) && passes(row, picked, key)), 0);

/**
 * What is picked, as a shelf can take it: only answers it offers, and none that would leave it nothing, the
 * other questions being answered as they are. Where two questions can't both be answered, the earlier gives way.
 */
function settle(shelf: ShelfFacets, raw: Filters): Filters {
  const picked: Partial<Record<FacetKey, string[]>> = {};
  for (const key of FACET_KEYS) {
    if (!asked(shelf, key)) continue;
    const offered = new Set(shelf.choices[key].map((c) => c.id));
    const ids = [...new Set(raw[key] ?? [])].filter((id) => offered.has(id));
    if (ids.length) picked[key] = ids;
  }
  for (let dropped = true; dropped; ) {
    dropped = false;
    // With whom is only asked of what was made with others.
    if (picked.with && !picked.who?.includes(WITH_OTHERS)) delete picked.with;
    for (const key of FACET_KEYS) {
      const ids = picked[key];
      if (!ids) continue;
      const kept = ids.filter((id) => countOf(shelf, picked, key, id) > 0);
      if (kept.length === ids.length) continue;
      dropped = true;
      if (kept.length) picked[key] = kept;
      else delete picked[key];
    }
  }
  return picked;
}

/** Narrows a shelf by what is picked (`raw`: as an address or the visitor gave it; it is settled first). */
export function narrow(shelf: ShelfFacets, raw: Filters): Narrowed {
  const picked = settle(shelf, raw);
  const count = FACET_KEYS.reduce((n, key) => n + (picked[key]?.length ?? 0), 0);
  const list = count ? shelf.rows.filter((row) => passes(row, picked)).map((row) => row.release) : shelf.list;
  const facets: Facet[] = [];
  const words: string[] = [];
  for (const key of FACET_KEYS) {
    if (!asked(shelf, key) || (key === "with" && !picked.who?.includes(WITH_OTHERS))) continue;
    const options = shelf.choices[key].map((c) => ({ ...c, count: countOf(shelf, picked, key, c.id), picked: picked[key]?.includes(c.id) ?? false }));
    facets.push({ key, label: LABELS[key], options });
    const said = options.filter((o) => o.picked).map((o) => o.label);
    if (key !== "with") words.push(...said);
    else if (said.length) {
      // "With others" gives way to their names once some are picked.
      const at = words.lastIndexOf("With others");
      words.splice(at < 0 ? words.length : at, at < 0 ? 0 : 1, `With ${said.join(", ")}`);
    }
  }
  return { list, picked, count, facets, words };
}

/** Picks an answer, or lets go of it. Letting go of "with others" lets go of with whom. */
export function toggle(picked: Filters, key: FacetKey, id: string): Filters {
  const had = picked[key] ?? [];
  const now = had.includes(id) ? had.filter((v) => v !== id) : [...had, id];
  const out: Partial<Record<FacetKey, readonly string[]>> = { ...picked, [key]: now };
  if (!now.length) delete out[key];
  if (key === "who" && !now.includes(WITH_OTHERS)) delete out.with;
  return out;
}

export function sameFilters(a: Filters, b: Filters): boolean {
  return FACET_KEYS.every((key) => {
    const one = a[key] ?? [];
    const other = b[key] ?? [];
    return one.length === other.length && one.every((id, i) => id === other[i]);
  });
}

/**
 * The record of a narrowed shelf that stands nearest to `id` on the whole one (the one after it, between two as
 * near). Null when the whole shelf doesn't hold `id`, or nothing is left of it.
 */
export function nearestLeft(whole: readonly Release[], left: readonly Release[], id: string): string | null {
  const at = whole.findIndex((r) => r.id === id);
  if (at < 0 || !left.length) return null;
  const kept = new Set(left.map((r) => r.id));
  for (let away = 0; away < whole.length; away++) {
    for (const i of [at + away, at - away]) {
      const near = whole[i]?.id;
      if (near !== undefined && kept.has(near)) return near;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ in an address, and kept */

/** What an answer's id looks like: a name as `slugify` writes one, or an id. */
const ANSWER = /^[\p{L}\p{N}][\p{L}\p{N}-]{0,79}$/u;
/** The most answers read for one question. */
const MOST = 12;

const answers = (values: readonly unknown[]) => [...new Set(values.filter((v): v is string => typeof v === "string" && ANSWER.test(v)))].slice(0, MOST);

/**
 * What an address says narrows its shelf (`?era=1980s&era=1990s&who=yellow-magic-orchestra`). Whatever of it
 * doesn't read as an answer is passed over here; whether the shelf offers it is `narrow`'s to say.
 */
export function readFilters(search: string): Filters {
  const params = new URLSearchParams(search);
  const out: Partial<Record<FacetKey, string[]>> = {};
  for (const key of FACET_KEYS) {
    const ids = answers(params.getAll(key));
    if (ids.length) out[key] = ids;
  }
  return out;
}

/** Writes what narrows a shelf into an address's query, leaving the rest of it alone. Says whether that changed it. */
export function writeFilters(params: URLSearchParams, picked: Filters): boolean {
  const before = params.toString();
  for (const key of FACET_KEYS) {
    params.delete(key);
    for (const id of picked[key] ?? []) params.append(key, id);
  }
  return params.toString() !== before;
}

/** What was kept of how a shelf is narrowed (components/home/store.ts), read back with nothing taken for granted. */
export function filtersFrom(kept: unknown): Filters {
  if (typeof kept !== "object" || kept === null) return UNFILTERED;
  const fields = new Map<string, unknown>(Object.entries(kept));
  const out: Partial<Record<FacetKey, string[]>> = {};
  for (const key of FACET_KEYS) {
    const values = fields.get(key);
    const ids = Array.isArray(values) ? answers(values) : [];
    if (ids.length) out[key] = ids;
  }
  return out;
}
