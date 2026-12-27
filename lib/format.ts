import type { ArtistRef, Copyright, Release, TrackRow } from "@/lib/music/types";

/** `3:07`, `1:02:45`. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** A running time said aloud: `43 min`, `1 hr 12 min`. */
export function runtime(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} hr${m ? ` ${m} min` : ""}` : `${m} min`;
}

export const artistNames = (artists: readonly ArtistRef[]) => artists.map((a) => a.name).join(", ");

/** A release date as precise as it is known: `14 March 2024`, `March 2024`, `2024`. */
export function releaseDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  if (!y) return date;
  if (!m) return String(y);
  const when = new Date(Date.UTC(y, m - 1, d || 1));
  return when.toLocaleDateString("en-GB", { timeZone: "UTC", year: "numeric", month: "long", ...(d ? { day: "numeric" } : {}) });
}

/** "2 days ago", "just now": when something was played or added. */
export function ago(iso: string, now = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const minutes = Math.round((now - then) / 60000);
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 31) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.round(days / 30);
  return months < 12 ? `${months} mo ago` : `${Math.round(months / 12)} yr ago`;
}

/** A time soon to come, with its day, by the visitor's own clock: `Mon 11:15`. */
export const dayTime = (at: number) => new Date(at).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" });

/** What a release is, for its page: `Album`, `Single`, `EP`, `Compilation`. */
export function releaseType(r: Release): string {
  if (r.kind === "song") return "Song";
  if (r.albumType === "single") return r.trackCount > 3 ? "EP" : "Single";
  return r.albumType === "compilation" ? "Compilation" : "Album";
}

/** Two digits: `03`. */
export const pad2 = (n: number) => String(n).padStart(2, "0");

/** How long a list of tracks runs, end to end. */
export const lengthOf = (tracks: readonly TrackRow[]) => tracks.reduce((sum, t) => sum + t.durationMs, 0);

/** Where a song stands on its album: `5 of 10`, or, past the first disc, where the numbers start again, `Disc 2, track 3`. */
export function trackPlace(r: Release): string {
  const track = r.tracks[0];
  if (r.kind !== "song" || !r.album || !track) return "";
  if (track.disc > 1) return `Disc ${track.disc}, track ${track.number}`;
  return r.album.trackCount > 1 && track.number <= r.album.trackCount ? `${track.number} of ${r.album.trackCount}` : "";
}

/** A copyright line as it is printed: the sign of its kind, then its words. */
export const copyrightLine = (c: Copyright) => `${c.type === "P" ? "\u2117" : "\u00a9"} ${c.text}`;

/** Why Spotify won't play something (`Release.restricted`), in the page's words. */
export function availability(reason: string): string {
  if (reason === "market") return "Not on Spotify in this region";
  if (reason === "product") return "Not on this Spotify plan";
  if (reason === "explicit") return "Held back by the account\u2019s explicit-content setting";
  if (reason === "payment_required") return "Has to be bought";
  if (reason === "age_verification_required") return "Needs a verified age";
  return "Not playable on Spotify just now";
}
