import type { LrclibRecord, LyricLine, Lyrics } from "@/lib/api/contracts";

/*
 * LRCLIB's answers, made into the site's own shape for a song's words (`Lyrics`). Like Spotify's (lib/spotify/map.ts),
 * they are taken for nothing: what isn't the text it should be is dropped, and what is kept is only ever shown as
 * text. Timed words come as LRC: a line of the song to a line, led by when it is sung, `[mm:ss.xx]` (one line
 * sung more than once may carry each of its times).
 */

/** The most lines a song's words are kept as, and the longest a line may be: past these, something else was sent. */
const LINES_AT_MOST = 800;
const LINE_AT_MOST = 300;
/** The longest a track may be for its lines' times to be believed: LRCLIB's own limit, an hour. */
const TIME_AT_MOST_MS = 3_600_000;

const STAMPS = /^\s*((?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]\s*)+)(.*)$/;
const STAMP = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
/** A word's own time inside a line (`<mm:ss.xx>`), which some files carry: the site times lines only. */
const WORD_STAMP = /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g;

/** A line's words as they are shown: on one line, without the marks of a timed file, and no longer than a line is. */
const wordsOf = (text: string) => text.replace(WORD_STAMP, " ").replace(/\s+/g, " ").trim().slice(0, LINE_AT_MOST);

/** A fraction of a second as LRC writes it: one figure is tenths, two hundredths, three thousandths. */
const fractionMs = (digits: string | undefined) => (digits ? Math.round(Number(`0.${digits}`) * 1000) : 0);

/** The lines of a timed file, in the order they are sung. Empty when it holds none. */
export function syncedLines(lrc: unknown): LyricLine[] {
  if (typeof lrc !== "string") return [];
  const lines: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const found = STAMPS.exec(raw);
    if (!found) continue;
    const text = wordsOf(found[2]);
    for (const stamp of found[1].matchAll(STAMP)) {
      const seconds = Number(stamp[2]);
      if (seconds > 59) continue;
      const atMs = Number(stamp[1]) * 60_000 + seconds * 1000 + fractionMs(stamp[3]);
      if (atMs <= TIME_AT_MOST_MS) lines.push({ atMs, text });
    }
    if (lines.length > LINES_AT_MOST) return [];
  }
  lines.sort((a, b) => a.atMs - b.atMs);
  // A stretch without singing is one line with no words, and none before the first words or after the last.
  const kept = lines.filter((line, i) => line.text || (i > 0 && lines[i - 1].text));
  while (kept.length && !kept[kept.length - 1].text) kept.pop();
  return kept;
}

/** The lines of words that nobody timed: a line with nothing on it parts two verses. Empty when there are none. */
export function plainLines(text: unknown): string[] {
  if (typeof text !== "string") return [];
  const lines = text.split(/\r?\n/).map(wordsOf);
  if (lines.length > LINES_AT_MOST) return [];
  const kept = lines.filter((line, i) => line || (i > 0 && lines[i - 1]));
  while (kept.length && !kept[kept.length - 1]) kept.pop();
  return kept;
}

/** Something that may be one of LRCLIB's records: what it holds is still checked a part at a time. */
const isRecord = (value: unknown): value is LrclibRecord => typeof value === "object" && value !== null;

/** A record's words as the site shows them; null when it isn't one, or has nothing to show. */
export function lyricsFrom(record: unknown): Lyrics | null {
  if (!isRecord(record)) return null;
  const synced = syncedLines(record.syncedLyrics);
  if (synced.length) return { kind: "synced", lines: synced };
  const plain = plainLines(record.plainLyrics);
  if (plain.length) return { kind: "plain", lines: plain };
  return record.instrumental === true ? { kind: "instrumental" } : null;
}

/**
 * A track's title without what Spotify adds to it to tell one issue from another ("- Remastered 2011", "- Live",
 * "(feat. …)"): the words are the song's, whatever the issue, and are filed under its plain title.
 */
export function plainTitle(title: string): string {
  const plain = title
    .replace(/\s+-\s+[^-]*\b(remaster(ed)?|version|edit|mix|mono|stereo|live|bonus|deluxe|demo|single|acoustic|instrumental)\b[^-]*$/i, "")
    .replace(/\s*[([](feat\.?|featuring|with)\s[^)\]]*[)\]]/gi, "")
    .trim();
  return plain || title;
}

/**
 * The record of a list (a search's answer) that is this recording: as long as it, within `within` seconds, where
 * the track's length is known; timed words before untimed, then the nearest in length. Null when none is.
 */
export function nearestRecord(list: unknown, seconds: number, within = 3): LrclibRecord | null {
  if (!Array.isArray(list)) return null;
  const records = list.filter(isRecord);
  const off = (r: LrclibRecord) => (seconds > 0 && typeof r.duration === "number" ? Math.abs(r.duration - seconds) : seconds > 0 ? Infinity : 0);
  const timed = (r: LrclibRecord) => (typeof r.syncedLyrics === "string" && r.syncedLyrics ? 0 : 1);
  const near = records.filter((r) => off(r) <= within && lyricsFrom(r) !== null);
  near.sort((a, b) => timed(a) - timed(b) || off(a) - off(b));
  return near[0] ?? null;
}
