import type { Trailer, YouTubeSearch, YouTubeVideos } from "@/lib/api/contracts";
import { STUDIOS, type Studio } from "@/lib/music/soundtrack";

/*
 * YouTube's answers made into a soundtrack's trailer, taking nothing for granted (YouTube's Data API v3: `search.list`
 * and `videos.list`, docs/api.md "A soundtrack's trailer"). A search finds the candidates; the first of them, by the
 * rules below, that `videos.list` says is public and may be embedded is the trailer.
 */

/** A video the search found: what is needed to choose one. */
export interface Found {
  videoId: string;
  title: string;
  channel: string;
  publishedAt: string;
}

/** What a trailer is to be of, and whose it is to be. */
export interface Wanted {
  film: string;
  short: string;
  /** The studios the record names, the likeliest first (`studiosOf`): their channels are looked at first. */
  studios: readonly string[];
  /** The record's year, 0 when not known: a trailer comes out in the years before its film, or that year. */
  year: number;
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** A trailer's title says it is one. */
const TRAILER = /\b(?:trailer|teaser)\b/;
/** And isn't about one, or something else of the film's. */
const NOT_TRAILER = /\b(?:reaction|reacts?|review|breakdown|explained|easter eggs?|fan ?made|parody|recap|featurette|behind the scenes|making of|clip|tv spot|spot|interview|soundtrack|score|music video|lyrics?|honest|edition|concept|vfx|red band|restricted)\b/;
/** The years about a record's in which its film's trailers came out: a trailer comes before its film, or with it. */
const YEARS = { before: 3, after: 1 } as const;
/** The most candidates looked up with `videos.list`, in one request. */
const LOOKED_UP = 5;

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
/** Every field of YouTube's shapes is optional (lib/api/contracts.ts): each is checked where it is read. */
const isObject = <T extends object>(value: unknown): value is T => typeof value === "object" && value !== null;

/** A character by its number; nothing for a number that is no character's (`String.fromCodePoint` would throw). */
const charOf = (point: number) => (point <= 0x10ffff ? String.fromCodePoint(point) : "");

/** A search's text comes HTML-escaped ("&#39;", "&quot;", "&amp;"): the few entities it uses, back to their characters. */
function unescaped(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|quot|lt|gt|apos));/gi, (_, dec: string, hex: string, name: string) => {
    if (dec) return charOf(Number(dec));
    if (hex) return charOf(Number.parseInt(hex, 16));
    return { amp: "&", quot: '"', lt: "<", gt: ">", apos: "'" }[name.toLowerCase()] ?? "";
  });
}

/** A title as it is compared: small letters and digits, the rest a space ("Spider-Man: Across" is "spider man across"). */
export function plain(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const holds = (title: string, name: string) => ` ${title} `.includes(` ${name} `);

/** The videos of a `search.list` answer; anything that isn't one, or is live or to come, is left out. */
export function foundFrom(body: unknown): Found[] {
  const items = isObject<YouTubeSearch>(body) ? body.items : undefined;
  if (!Array.isArray(items)) return [];
  const out: Found[] = [];
  for (const item of items) {
    const videoId = str(item?.id?.videoId);
    const snippet = item?.snippet;
    const publishedAt = str(snippet?.publishedAt);
    if (!VIDEO_ID.test(videoId) || Number.isNaN(Date.parse(publishedAt))) continue;
    if (snippet?.liveBroadcastContent && snippet.liveBroadcastContent !== "none") continue;
    out.push({ videoId, title: unescaped(str(snippet?.title)), channel: unescaped(str(snippet?.channelTitle)), publishedAt });
  }
  return out;
}

/** What may stand before a film's name in its trailer's title: whose film it is ("Marvel Studios' …"). */
const BEFORE_NAME = /^(?:marvel|studios|disney|pixar|dc|and|s|official|trailer|teaser)$/;
/** And between the name and the word "trailer": which trailer it is. A year there is weighed apart. */
const AFTER_NAME = /^(?:official|main|final|new|first|second|third|international|announcement|theatrical|original|movie|film|look|hd|4k|imax)$/;

/**
 * Whether a trailer's title names this film and no other: the name, nothing before it but whose film it is, and
 * nothing between it and the word "trailer" but which trailer it is ("Dune | Official Main Trailer") or the film's
 * year ("Arrival (2016) - Final Trailer"). "Dune: Part Three | Official Teaser Trailer" is another film's, and
 * "Dune | Official Main Hindi Trailer" another cut of this one's. Both are given as `plain` makes them.
 */
function names(title: string, name: string, aYear: (n: number) => boolean): boolean {
  const words = title.split(" ");
  const want = name.split(" ");
  for (let at = 0; at + want.length <= words.length; at += 1) {
    if (!want.every((w, i) => words[at + i] === w)) continue;
    const rest = words.slice(at + want.length);
    const end = rest.findIndex((w) => w === "trailer" || w === "teaser");
    const between = end < 0 ? rest : rest.slice(0, end);
    if (words.slice(0, at).every((w) => BEFORE_NAME.test(w)) && between.every((w) => AFTER_NAME.test(w) || (/^\d{4}$/.test(w) && aYear(Number(w))))) return true;
  }
  return false;
}

/**
 * The search's videos that may be the trailer, best first. Only a studio's own, whose title names the film and no
 * other (`names`): by its whole name, failing that its short one.
 *
 * Whose: a studio's the record names (its main channels first, then its others). When none of theirs has one, any
 * studio's of the table, but then only its main channel and only a trailer from the years about the record's: a
 * name alone is too little to go by (a search for "Monster" finds three films of that name).
 *
 * When: the ones that came out in the years about the record's, if any did. Failing that the older ones, which are
 * of a film whose music was pressed again later; one that came out after those years must say the record's year
 * ("Blade Runner (1982) Trailer"), or it may be of the film made again. A record with no year takes them all.
 * Then the earliest: the film's first trailer or teaser.
 */
export function candidates(found: readonly Found[], wanted: Wanted): Found[] {
  const studioOf = (channel: string): Studio | undefined => STUDIOS.find((s) => s.family.test(channel));
  const film = plain(wanted.film);
  const short = plain(wanted.short);
  const year = (f: Found) => new Date(f.publishedAt).getUTCFullYear();
  const trailers = found
    .map((f) => ({ f, title: plain(f.title), studio: studioOf(f.channel) }))
    .filter(({ title, studio }) => studio && TRAILER.test(title) && !NOT_TRAILER.test(title));
  // A year in a title is the film's when it is the record's, give or take one, or the trailer's own or the next.
  const naming = (name: string) => trailers.filter(({ f, title }) => names(title, name, (n) => Math.abs(n - wanted.year) <= 1 || n === year(f) || n === year(f) + 1));
  const named = naming(film);
  const byName = named.length || short === film ? named : naming(short);
  const from = wanted.year - YEARS.before;
  const to = wanted.year + YEARS.after;
  const about = (list: typeof byName) => list.filter(({ f }) => year(f) >= from && year(f) <= to);
  const theirs = byName.filter(({ studio }) => studio && wanted.studios.includes(studio.key));
  let pool: typeof byName;
  if (!theirs.length) pool = wanted.year ? about(byName.filter(({ f, studio }) => studio?.channels.test(f.channel))) : [];
  else if (!wanted.year) pool = theirs;
  else {
    const near = about(theirs);
    pool = near.length ? near : theirs.filter(({ f, title }) => year(f) < from || holds(title, String(wanted.year)));
  }
  // The record's studios, the likeliest first, and of each its main channels first.
  const rank = (studio: Studio | undefined, channel: string) => {
    const at = studio ? wanted.studios.indexOf(studio.key) : -1;
    const main = studio?.channels.test(channel) ? 0 : 1;
    return at >= 0 ? at * 2 + main : 1000 + main;
  };
  return pool
    .sort((a, b) => rank(a.studio, a.f.channel) - rank(b.studio, b.f.channel) || Date.parse(a.f.publishedAt) - Date.parse(b.f.publishedAt))
    .slice(0, LOOKED_UP)
    .map(({ f }) => f);
}

/** The ids to look up with `videos.list`, comma-separated. */
export const idsOf = (list: readonly Found[]) => list.map((f) => f.videoId).join(",");

/** A still of the video, the largest of YouTube's own pictures of it; only one of YouTube's image servers is taken. */
function stillOf(thumbnails: Record<string, { url?: string; width?: number; height?: number } | undefined> | undefined): Trailer["still"] | null {
  for (const size of ["maxres", "standard", "high"]) {
    const t = thumbnails?.[size];
    const url = str(t?.url);
    if (!url) continue;
    let at: URL;
    try {
      at = new URL(url);
    } catch {
      continue;
    }
    if (at.protocol !== "https:" || !/^i\d?\.ytimg\.com$/.test(at.hostname)) continue;
    const width = typeof t?.width === "number" && t.width > 0 ? t.width : 0;
    const height = typeof t?.height === "number" && t.height > 0 ? t.height : 0;
    if (width && height) return { url: at.href, width, height };
  }
  return null;
}

/**
 * The trailer: of `list` (best first), the first that `videos.list` says is public, may be embedded, is not kept
 * to YouTube's own signed-in adults (which no other site's player may show) and has a still. Its title and channel
 * are `videos.list`'s, which are plain text. Null when none is.
 */
export function trailerFrom(list: readonly Found[], body: unknown): Trailer | null {
  const items = isObject<YouTubeVideos>(body) ? body.items : undefined;
  if (!Array.isArray(items)) return null;
  for (const f of list) {
    const item = items.find((i) => str(i?.id) === f.videoId);
    if (!item || item.status?.embeddable !== true || item.status.privacyStatus !== "public") continue;
    if (item.contentDetails?.contentRating?.ytRating === "ytAgeRestricted") continue;
    const still = stillOf(item.snippet?.thumbnails);
    if (!still) continue;
    return {
      videoId: f.videoId,
      title: str(item.snippet?.title) || f.title,
      channel: str(item.snippet?.channelTitle) || f.channel,
      publishedAt: str(item.snippet?.publishedAt) || f.publishedAt,
      still,
    };
  }
  return null;
}
