import "server-only";
import catalogue from "./catalogue.json";

/*
 * The stand-in's catalogue, so the shop has something on its shelves before a Spotify app is configured: the
 * records of Ryuichi Sakamoto and of Yellow Magic Orchestra. What is real is in catalogue.json, every title,
 * date, label and track with its length, and the discs a record of several is on (docs/api.md says where each
 * comes from, and what was left out), and under public/covers, the sleeves of most of them (covers.json). What
 * it doesn't know it doesn't say: no copyright line, no barcode, no recording code and no advisory mark, which
 * Spotify gives and its sources were not read for. What isn't real is the rest: a record whose
 * sleeve wasn't to be had wears a drawn cover (art.ts), and what plays is a synthesiser, not the recording
 * (lib/player/demoEngine.ts). Ids start with `demo-`, and the tracks' URIs with `demo:`, which the player takes
 * as "play this with the in-browser synth".
 */

export interface SeedArtist {
  id: string;
  name: string;
}

export interface SeedTrack {
  id: string;
  title: string;
  seconds: number;
  /** The disc it is on and its place there, both from 1. */
  disc: number;
  number: number;
}

export interface SeedAlbum {
  id: string;
  title: string;
  /** Its artists' ids: whose shop this is first, then whoever made it with them. */
  artists: string[];
  /** As precise as it is known: `YYYY-MM-DD`, `YYYY-MM` or `YYYY`. */
  date: string;
  /** Empty when it isn't known. */
  label: string;
  /** As Spotify types a release: an EP is a `single`. */
  type: "album" | "single" | "compilation";
  tracks: SeedTrack[];
}

/** A single, by the song on its first side. */
export interface SeedSong {
  id: string;
  title: string;
  artists: string[];
  /** The single's own date, not its album's. */
  date: string;
  label: string;
  /** The album it is a track of, when the shelf holds that album. */
  album?: string;
  seconds: number;
}

export const ARTISTS: SeedArtist[] = catalogue.artists;

export const SONGS: SeedSong[] = catalogue.songs.map((s) => ({
  id: s.id,
  title: s.title,
  artists: s.artists,
  date: s.date,
  label: s.label,
  seconds: s.seconds,
  ...(s.album ? { album: s.album } : {}),
}));

// A single that is a track of an album on the shelf is that track: the album lists it under the song's id.
const songAt = new Map(catalogue.songs.filter((s) => s.album).map((s) => [`${s.album}:${s.track}`, s.id]));

const typeOf = (type: string): SeedAlbum["type"] => (type === "single" || type === "compilation" ? type : "album");

/**
 * Where each of a record's tracks stands: its disc, and its place on that disc. `discs` is how many tracks each
 * disc holds, which the snapshot gives for a record of more than one; one that doesn't add up is one disc.
 */
function places(count: number, discs: readonly number[] | undefined): { disc: number; number: number }[] {
  const sizes = discs && discs.reduce((sum, size) => sum + size, 0) === count ? discs : [count];
  return sizes.flatMap((size, d) => Array.from({ length: size }, (_, i) => ({ disc: d + 1, number: i + 1 })));
}

export const ALBUMS: SeedAlbum[] = catalogue.albums.map((a) => {
  const at = places(a.tracks.length, a.discs);
  return {
    id: a.id,
    title: a.title,
    artists: a.artists,
    date: a.date,
    label: a.label,
    type: typeOf(a.type),
    tracks: a.tracks.map((t, i) => ({
      id: songAt.get(`${a.id}:${i}`) ?? `${a.id.replace("demo-al-", "demo-tr-")}-${i + 1}`,
      title: t.t,
      seconds: t.s,
      disc: at[i]?.disc ?? 1,
      number: at[i]?.number ?? i + 1,
    })),
  };
});

/** A small seeded generator (mulberry32), so every picture and every "added" day comes out the same each time. */
export function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * When a release was "saved", for the Recent order: a day in the three years before a fixed one, drawn from its
 * id, so the order never depends on when it is read and has nothing to do with the order by date.
 */
export function addedAt(id: string): string {
  const days = Math.floor(seeded(`added:${id}`)() * 1095);
  return new Date(Date.UTC(2026, 11, 20, 18, 30) - days * 86_400_000).toISOString();
}
