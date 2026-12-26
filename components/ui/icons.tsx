/*
 * The few pictograms the player needs, drawn on a 24-unit grid in the text colour: solid shapes for what a press
 * does at once (play, on, back, out), drawn lines for what it sets (the order, what repeats).
 */

const svg = (path: string) =>
  function Icon() {
    return (
      <svg viewBox="0 0 24 24" aria-hidden focusable="false">
        <path d={path} />
      </svg>
    );
  };

/** A pictogram drawn as a line, with whatever it has that is solid (`solid`). */
const line = (path: string, solid?: string) =>
  function Icon() {
    return (
      <svg viewBox="0 0 24 24" aria-hidden focusable="false">
        <path d={path} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="miter" />
        {solid ? <path d={solid} /> : null}
      </svg>
    );
  };

export const PlayIcon = svg("M7 4.5v15l13-7.5z");
export const PauseIcon = svg("M6 5h4.2v14H6zM13.8 5H18v14h-4.2z");
export const PreviousIcon = svg("M6 5h2.4v14H6zM19 5v14L9.4 12z");
export const NextIcon = svg("M15.6 5H18v14h-2.4zM5 5v14l9.6-7z");
export const SoundIcon = svg("M4 9.5h3.6L13 5v14l-5.4-4.5H4zM15.5 8.4a5 5 0 0 1 0 7.2l-1.2-1.3a3.2 3.2 0 0 0 0-4.6zM18 5.9a8.5 8.5 0 0 1 0 12.2l-1.2-1.3a6.7 6.7 0 0 0 0-9.6z");
export const MuteIcon = svg("M4 9.5h3.6L13 5v14l-5.4-4.5H4zM15.2 9.6l1.3-1.3 2 2 2-2 1.3 1.3-2 2 2 2-1.3 1.3-2-2-2 2-1.3-1.3 2-2z");
export const PageIcon = svg("M5 4h14v16H5zm2 2v12h10V6zm2 2.5h6v1.8H9zm0 3.6h6v1.8H9z");
/** Out with the disc. */
export const EjectIcon = svg("M12 5l7.5 9.2h-15zM4.5 16.6h15V19h-15z");
export const CloseIcon = svg("M6.5 5.1L12 10.6l5.5-5.5 1.4 1.4L13.4 12l5.5 5.5-1.4 1.4L12 13.4l-5.5 5.5-1.4-1.4L10.6 12 5.1 6.5z");
/** What is to come: a list, and where it is at. */
export const QueueIcon = svg("M4 5.5h16v2H4zM4 11h9.5v2H4zM4 16.5h9.5v2H4zM16 11.2v7.6l5-3.8z");
/** A list, and one more for it. */
export const AddIcon = svg("M4 5.5h16v2H4zM4 11h9v2H4zM4 16.5h9v2H4zM17 11h2v3.2h3.2v2H19v3.2h-2v-3.2h-3.2v-2H17z");
/** A list, and what goes in at its head: the queue's own picture turned over. */
export const PlayNextIcon = svg("M4 5.5h9.5v2H4zM4 11h9.5v2H4zM4 16.5h16v2H4zM16 5.2v7.6l5-3.8z");
/** Where it plays: a screen, and a phone before it. */
export const DevicesIcon = svg("M2 4h15v4h-2V6H4v7h8v2H2zM2 17h10v2H2zM14 10h8v11h-8zm2 2v5h4v-5z");
/** A device with a screen that stands: a computer, a television. */
export const ComputerIcon = svg("M4 5h16v11H4zm2 2v7h12V7zM2 17.5h20v2H2z");
/** One that is carried: a phone, a tablet. */
export const PhoneIcon = svg("M7 2.5h10v19H7zm2 2v12h6v-12zM11 18v2h2v-2z");
/** One that only sounds: a speaker, and whatever else Spotify plays on. */
export const SpeakerIcon = svg("M6 2.5h12v19H6zM12 5.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM12 11.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7zM12 13.5a1.5 1.5 0 1 1 0 3a1.5 1.5 0 1 1 0-3z");
/** A song's words: what they are sung into. */
export const LyricsIcon = svg("M12 2.5a3.6 3.6 0 0 1 3.6 3.6v5.3a3.6 3.6 0 0 1-7.2 0V6.1A3.6 3.6 0 0 1 12 2.5zM5.6 11h1.9a4.5 4.5 0 0 0 9 0h1.9a6.4 6.4 0 0 1-5.4 6.3v2.2H16v2H8v-2h3v-2.2A6.4 6.4 0 0 1 5.6 11z");
/** Two lines that cross on their way. */
export const ShuffleIcon = line("M3 7h3.2c1.9 0 3.1.9 4.1 2.6l2.4 4.8c1 1.7 2.2 2.6 4.1 2.6H20M3 17h3.2c1.5 0 2.6-.6 3.5-1.7M13.3 8.7C14.2 7.6 15.3 7 16.8 7H20M17.6 4.2L20.4 7l-2.8 2.8M17.6 14.2l2.8 2.8-2.8 2.8");
const ROUND = "M4 12.5V10a3 3 0 0 1 3-3h12.5M16.7 4.2L19.5 7l-2.8 2.8M20 11.5V14a3 3 0 0 1-3 3H4.5M7.3 19.8L4.5 17l2.8-2.8";
/** Round, and round again. */
export const RepeatIcon = line(ROUND);
/** The same, for the one track. */
export const RepeatOneIcon = line(ROUND, "M11 10.7l1.5-.9h1v4.9h-1.6v-3l-.9.4z");

/** Spotify's mark, for the links that lead to it. */
export function SpotifyIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden focusable="false">
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.6 14.4a.62.62 0 0 1-.86.2c-2.35-1.43-5.3-1.76-8.79-.96a.62.62 0 1 1-.28-1.21c3.81-.87 7.08-.5 9.72 1.11.3.18.39.57.21.86zm1.23-2.73a.78.78 0 0 1-1.07.26c-2.69-1.65-6.79-2.13-9.97-1.17a.78.78 0 1 1-.45-1.49c3.63-1.1 8.15-.57 11.24 1.33.36.22.48.7.25 1.07zm.1-2.85C14.71 8.9 9.38 8.73 6.3 9.66a.94.94 0 1 1-.54-1.79c3.54-1.07 9.42-.87 13.14 1.34a.94.94 0 0 1-.96 1.61z" />
    </svg>
  );
}
