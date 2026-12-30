"use client";

import { SpotifyIcon } from "@/components/ui/icons";
import { SITE_API } from "@/lib/api/endpoints";
import { useShop } from "./store";

/**
 * Who is listening, in the header (components/home/Nav.tsx): the Spotify account and what can be done with it.
 * On a wide screen it is the row's last item, as clear as the rest of the header until a pointer rests on it and
 * the header's plate drops behind it; on the dock it is the top row, beside the shop's name. It says one of four
 * things:
 *  - no Spotify app is configured: the demo shelf, which a synthesiser plays (nothing to press);
 *  - the page is still asking whether the visitor is logged in;
 *  - they aren't: Log in, which goes to Spotify's sign-in and back to this page;
 *  - they are: their name, and Log out.
 * Its words have a set width (a long name ends in an ellipsis) and its button one size, whatever they say, and
 * the button's room is kept while the page asks: nothing in it moves as the answer comes in.
 */
export function NavAccount() {
  const shop = useShop();
  const { library } = shop;

  if (!shop.signIn) return <Who name="Demo shelf" note="Played by a synth" />;

  if (!library) {
    return (
      <>
        <Who name="Spotify" note="Checking…" />
        {/* The button's room, as tall and as wide as the button that will stand in it. */}
        <span className="nav_connect" data-quiet data-room aria-hidden>
          Log out
        </span>
      </>
    );
  }

  if (library.connected) {
    return (
      <>
        <Who name={library.profile?.name ?? "Spotify"} note="Logged in" />
        <button type="button" className="nav_connect" data-quiet aria-label="Log out of Spotify" onClick={shop.disconnect}>
          Log out
        </button>
      </>
    );
  }

  return (
    <>
      <Who name="Spotify" note="Not logged in" />
      <a className="nav_connect" href={SITE_API.login(shop.path)} aria-label="Log in with Spotify">
        <SpotifyIcon />
        Log in
      </a>
    </>
  );
}

/**
 * Whose account, and how it stands. The words are right-aligned, so new words of another width would move in place
 * (Spotify, then the visitor's name): each is keyed by what it says, and comes in as new text instead.
 */
function Who({ name, note }: { name: string; note: string }) {
  return (
    <p className="nav_account-who">
      <b key={`name:${name}`}>{name}</b>
      <span key={`note:${note}`}>{note}</span>
    </p>
  );
}
