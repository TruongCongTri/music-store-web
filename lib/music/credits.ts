import type { ArtistRef, Release } from "./types";

/** Whose a record is, as a shelf files it: the artist it stands under, and who else it credits. */
export interface Credit {
  lead: ArtistRef;
  others: ArtistRef[];
}

export type Credits = ReadonlyMap<string, Credit>;

const NOBODY: ArtistRef = { id: "", name: "" };

/**
 * For each record of a shelf (by its id), whose it is. A record that credits several stands under the one of
 * them the shelf holds most of, whoever the sleeve names first: "Alva Noto, Ryuichi Sakamoto" is filed with the
 * rest of Sakamoto's, as one he made with Alva Noto. Between equals, the first named.
 */
export function creditsOf(list: readonly Release[]): Map<string, Credit> {
  const held = new Map<string, number>();
  for (const r of list) for (const a of r.artists) held.set(a.id, (held.get(a.id) ?? 0) + 1);
  const credits = new Map<string, Credit>();
  for (const r of list) {
    let lead = r.artists[0] ?? NOBODY;
    for (const a of r.artists) if ((held.get(a.id) ?? 0) > (held.get(lead.id) ?? 0)) lead = a;
    credits.set(r.id, { lead, others: r.artists.filter((a) => a.id !== lead.id) });
  }
  return credits;
}

/** A record's credit on a shelf; one the shelf was not counted with stands under whoever it names first. */
export function creditOf(r: Release, credits: Credits): Credit {
  return credits.get(r.id) ?? { lead: r.artists[0] ?? NOBODY, others: r.artists.slice(1) };
}
