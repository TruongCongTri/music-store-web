import type { Kind, Release, TrackRow } from "@/lib/music/types";
import { artistNames } from "@/lib/format";
import { stored } from "@/lib/storage";

/*
 * What was played on this site, kept in this browser: the last listens, and where the visitor left off. It is
 * what the home page's highlights show when no Spotify account is connected (connected, Spotify's own record of
 * the account's listening is used: it knows what was played elsewhere too).
 */

/** A track that was played here, small enough to keep a couple of dozen of. */
export interface LocalListen {
  /** The release it was played from: its cover and its page are read from the shelf that holds it now. */
  kind: Kind;
  releaseId: string;
  /** The track's place in the release (from 0). */
  index: number;
  trackId: string;
  title: string;
  artists: string;
  durationMs: number;
  /** ISO 8601. */
  playedAt: string;
}

/** Where the visitor left off. */
export interface LocalResume extends LocalListen {
  positionMs: number;
}

const KEEP = 24;

const isListen = (v: unknown): v is LocalListen => {
  if (!v || typeof v !== "object") return false;
  const l = v as Record<string, unknown>;
  return (
    (l.kind === "album" || l.kind === "song") &&
    typeof l.releaseId === "string" &&
    typeof l.index === "number" &&
    typeof l.trackId === "string" &&
    typeof l.title === "string" &&
    typeof l.artists === "string" &&
    typeof l.durationMs === "number" &&
    typeof l.playedAt === "string"
  );
};
const isResume = (v: unknown): v is LocalResume | null => v === null || (isListen(v) && typeof (v as { positionMs?: unknown }).positionMs === "number");

export const localListens = stored<LocalListen[]>("my-collection:listens", [], (v): v is LocalListen[] => Array.isArray(v) && v.every(isListen));
export const localResume = stored<LocalResume | null>("my-collection:resume", null, isResume);

export function listenOf(release: Release, index: number, track: TrackRow, playedAt: string): LocalListen {
  return {
    kind: release.kind,
    releaseId: release.id,
    index,
    trackId: track.id,
    title: track.title,
    artists: artistNames(track.artists.length ? track.artists : release.artists),
    durationMs: track.durationMs,
    playedAt,
  };
}

/** Puts a listen at the head of the list (each track once, its latest play). */
export function rememberListen(listen: LocalListen) {
  const rest = localListens.get().filter((l) => l.trackId !== listen.trackId);
  localListens.set([listen, ...rest].slice(0, KEEP));
}
