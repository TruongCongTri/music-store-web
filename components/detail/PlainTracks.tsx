import { artistNames, clock, copyrightLine, pad2 } from "@/lib/format";
import type { Release } from "@/lib/music/types";
import { DetailRow } from "./parts";

/**
 * An album's tracks as plain text, for a browser without scripts. The list in the page (Tracklist.tsx) asks for
 * an album's tracks with a script, and without one its rows would stay empty: the album's own page writes this
 * one inside `<noscript>`, where it comes after everything else, and a style in app/layout.tsx puts the empty
 * list away. It says what that list says (the discs, the advisory marks, the small print at its foot), and
 * nothing in it is pressed: without scripts nothing plays.
 */
export function PlainTracks({ album }: { album: Release }) {
  const by = artistNames(album.artists);
  const discs = new Set(album.tracks.map((t) => t.disc)).size;
  return (
    <section className="release-tracks release-tracks--plain" data-theme="grey" aria-label="Tracks">
      <div className="release-tracks_head">
        <h2 className="release-tracks_title heading-l">Tracklist</h2>
      </div>
      <ol>
        {album.tracks.map((track, i) => {
          const names = artistNames(track.artists);
          return (
            <li key={track.id}>
              {discs > 1 && (i === 0 || track.disc !== album.tracks[i - 1].disc) ? <h3 className="track-disc eyebrow">Disc {track.disc}</h3> : null}
              <div className="track">
                <span className="divider" />
                <span className="track_no eyebrow tabular">{pad2(track.number)}</span>
                <span>
                  <span className="track_title">
                    {track.title}
                    {track.explicit ? (
                      <abbr className="track_flag" title="Explicit">
                        E
                      </abbr>
                    ) : null}
                  </span>
                  {names && names !== by ? <span className="track_artists">{names}</span> : null}
                </span>
                <span className="track_time tabular">{clock(track.durationMs)}</span>
              </div>
            </li>
          );
        })}
      </ol>
      {album.trackCount > album.tracks.length ? (
        <p className="release-tracks_more eyebrow">
          The first {album.tracks.length} of {album.trackCount} tracks
        </p>
      ) : null}
      {album.copyrights.length || album.barcode ? (
        <dl className="release-tracks_print">
          {album.copyrights.map((line) => (
            <DetailRow key={`${line.type}:${line.text}`} label={line.type === "P" ? "Recording" : "Copyright"}>
              {copyrightLine(line)}
            </DetailRow>
          ))}
          {album.barcode ? (
            <DetailRow label="Barcode">
              <span className="tabular">{album.barcode}</span>
            </DetailRow>
          ) : null}
        </dl>
      ) : null}
    </section>
  );
}
