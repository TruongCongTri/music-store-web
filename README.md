# my collection — web

A record shop you spin with your thumb. Albums and songs stand on a 3D shelf as compact discs, each printed with
its cover; a tap sends the disc in front flying to its own page, and the music plays here through the visitor's
Spotify account. What plays is put into a CD player, in 3D too: its lid opens, the disc goes in, and it comes
out again when the music is stopped. Built for phones first, and it runs on a desktop too.

The interaction model (a row of discs that drags, steps with the wheel and snaps; a header with an Index that
grows out of it; loops drawn by hand round the disc under the pointer; a first load whose count goes round the
first disc as it rises, and is pushed off the screen by it; pages that cross by moving the same disc; a page's
head that ends in a living edge over a picture and writes itself in line by line; a name standing on the rules
drawn across that picture; the next release's title coming out from the middle to both sides as its page ends;
buttons that tilt and shudder), the lengths of a release's page and the sizes of the type follow
[a24.raviklaassens.com](https://a24.raviklaassens.com/).
The name, the words and the code are this project's own; the demo shelf lists real records and shows their
sleeves, which are not (see "The demo shelf"), and the CD player is a likeness of one of FiiO's (see "The
player"). Its folders follow the sibling project `bookstore-web`.

```bash
npm install
npm run dev     # http://localhost:3000 (logging in with Spotify: open http://127.0.0.1:3000 instead, see below)
npm run build   # prerenders both shelves and every release's page
```

It runs with no settings at all. The shop's own shelf is a stand-in inside the app (`lib/mock-api`), whatever
is configured: the records of Ryuichi Sakamoto and Yellow Magic Orchestra (197 albums, 65 songs, 46 artists) in
their own sleeves, which a small synthesiser in the browser plays. Everything on the site can be tried that
way; Spotify's recordings come with a Spotify app, for a visitor who logs in and hears their own library.

## Connecting Spotify

The recordings, and Spotify's own covers and pictures of the artists, come with a Spotify app of your own: it
lets **visitors log in with Spotify**, and their library then takes the place of the shop's shelves and plays
here. Spotify is asked nothing until a visitor has logged in: the shop's own shelf, which a visitor who hasn't
browses, is the demo shelf whatever is configured (see "What to know before trying it").

The app is made in Spotify's dashboard (the steps as Spotify's guides give them on 25 December 2026):

1. Sign in at <https://developer.spotify.com/dashboard> with the Spotify account that is to own the app. It
   needs Spotify Premium: Spotify asks that of an app's owner, and its player asks it of every account that
   plays here.
2. Press **Create app**. Give it a name and a description, and add this **Redirect URI**:
   `http://127.0.0.1:3000/api/auth/callback`. If the form asks which APIs the app uses, tick **Web API** and
   **Web Playback SDK**. Accept the Developer Terms of Service and the Design Guidelines, and **Save**.
   - Spotify refuses `http://localhost`: a loopback address is written as the IP, with its port, and the
     dashboard answers "This redirect URI is not secure" to `localhost` or to an address without its port. For a
     sign-in like this one (PKCE), Spotify's guide says any port of a registered loopback address is accepted,
     so the address above also does for `npm run dev` on another port; registering the exact address you use is
     the sure way, and the only one for a login to be asked for again unseen ("Staying logged in", below):
     Spotify takes that sign-in only at an address registered to the port.
   - In production, register the site's `https://…/api/auth/callback` as well (the app's settings take
     several).
3. On the app's page (its **Settings**), copy the **Client ID**. The site needs nothing else from there to log
   visitors in: their sign-in is PKCE, which uses no client secret. The **client secret** (**View client
   secret**, on the same page) is optional: given it, the site asks by itself for another login when Spotify
   ends one, so that a visitor doesn't have to ("Staying logged in", below).
4. Under **User Management**, add the Spotify accounts that are to log in. A new app is on the Personal tier,
   which lets in its owner and five more (see below).
5. Copy `.env.example` to `.env.local` (that name: Next.js reads no other) and set `SPOTIFY_CLIENT_ID`, and
   `SPOTIFY_CLIENT_SECRET` if you want it (step 3). Restart `npm run dev` (or build again: the pages are
   prerendered with these settings). A `.env.local` from before 26 December 2026 may still set
   `SPOTIFY_SHELF_ARTISTS`, `SPOTIFY_SHELF_ALBUMS`, `SPOTIFY_SHELF_TRACKS` and `SPOTIFY_MARKET`: nothing reads
   them now, and they can go. A `SPOTIFY_CLIENT_SECRET` left there from that time is read again since 29
   December 2026.
6. Open `http://127.0.0.1:3000` and press **Log in**, at the right end of the header (on a phone, in the dock's
   top row).

**Logging in to listen.** The demo shelf plays without logging in: the synthesiser needs no account. Spotify's
records are a visitor's own library, which is on the shelves and plays here once they have logged in. The
header's **Log in** goes to Spotify's sign-in and back to the page it was pressed on, and the header then says
who is logged in, with **Log out** beside it. **Log out** forgets the login in this browser and disconnects
Spotify's player, so that the tab is no longer among the devices the visitor's Spotify apps list (since 29
December 2026; before, it stayed one until the tab was closed). The app stays allowed on their account until
they remove it at Spotify.

**Staying logged in.** A visitor stays logged in for as long as Spotify takes their sign-in: six months, by its
own pages, or until they remove the app from their Spotify account. In between, nothing asks them to log in
again and nothing is put away:

- **Spotify's hourly token is renewed about five minutes before it runs out**, behind whatever is playing,
  which goes on. When that can't be done just then (the browser offline for a moment, Spotify not answering)
  it is tried again, every few seconds and then every minute, and at once when the network is back.
- **A library that can't be read is not a logout.** When Spotify doesn't answer, or asks the shop to wait
  (which a spent quota does for hours), the visitor stays logged in and the page says so in a passing line:
  "Spotify isn't answering just now. You're still logged in: your library is read again as soon as it does.",
  or "Spotify limits this shop's requests, whoever is logged in. Your library is read again after Mon 11:15.
  You're still logged in." The shelves keep the library they had, or are the shop's when they had none; the
  header says "Logged in" with **Log out**; and the library is read again by itself, after a wait when Spotify
  set one. A new sign-in doesn't wait: it asks Spotify at once, and only Spotify's answer brings the wait back.
  It does while the limit holds, for the app's owner as for anyone: what Spotify counts is every request the
  app makes, and each is made with somebody's login. Logging out and in again only throws away the library the
  tab had kept to show meanwhile.
- **The library is kept in the tab**, a day at most: a page loaded again shows it at once, and asks Spotify for
  it again only once it is five minutes old (every read counts against the app's quota). **Log out** throws it
  away, in this tab and, as each hears of it, in the visitor's others.
- **Only Spotify ends a login, and where the site has the app's client secret its end need not be seen** (since
  29 December 2026). When Spotify says the sign-in is over, the page asks for another by itself, in a frame
  nobody sees. A browser that is still signed in to Spotify, on an account that still allows the app, is sent
  straight back with a new sign-in: the visitor stays logged in, the music plays on, and nothing is said (0.5 to
  0.7 s on Spotify itself, from the old login's end to the new one's token). The library is read again, since the
  login is that of whoever is signed in to Spotify in that browser now.
- **Where that can't be done**, the page puts away what was Spotify's (the player, the queue, the visitor's
  shelves), offers **Log in**, and says "Your Spotify session has ended. Log in again to see your library and to
  listen." Logging in again is one press and a trip to Spotify's page and back, which loads the page anew. It
  can't be done with no client secret set; in a browser that keeps Spotify's cookies out of another site's frames
  (Safari, Firefox and Brave as they come, and a private window of Chrome's, by their makers' accounts: only
  Chrome as it comes was tried); for a visitor who has signed out of Spotify there, or removed the app from their
  account; and at an address that the Spotify app has not registered to the port.

Until 27 December 2026 any of the first two (a moment offline, a read Spotify refused) logged the visitor out
and put the record away mid-song. `docs/api.md`, "Staying logged in", has how it is done, and what of it
Spotify's own pages say.

| Setting | What it turns on |
| --- | --- |
| `SPOTIFY_CLIENT_ID` | Visitors can log in. A logged-in visitor's saved albums and songs become the two shelves; "Recently played" and "Continue listening" come from their account. |
| `SPOTIFY_CLIENT_SECRET` | Optional; only the server reads it. When Spotify ends a visitor's login (six months after they logged in, by its pages), the site asks for another without them, and they stay logged in ("Staying logged in"). The sign-in a visitor starts is PKCE either way and uses no secret. Unset: that visitor presses **Log in** again. |
| `NEXT_PUBLIC_SITE_URL` | The site's public address: canonical links, the sitemap, and where the sign-in comes back to. |
| `LYRICS` | Unset, the player's sheet can show the words of a song that Spotify plays, read from LRCLIB (see "The player", and its caveats). `off`, set before the build: it can't, and LRCLIB is asked nothing. |
| `YOUTUBE_API_KEY` | A key for YouTube's Data API v3 (a Google Cloud project with that API enabled, then Credentials, API key, restricted to it). The page of a visitor's soundtrack shows its film's trailer (see "A release's page"). Only the server reads it. Unset: no trailers, and YouTube is asked nothing. Set it before the build. |

What to know before trying it:

- **Playing in the browser needs Spotify Premium.** It is Spotify's Web Playback SDK, which turns the tab into
  one of the account's devices. A free account still sees its library on the shelves; pressing play explains,
  and every release has an "Open in Spotify" link.
- **Until the app's owner has Premium, Spotify refuses the app everything.** It answers every request with 403
  and "Active premium subscription required for the owner of the app", and the server's log quotes that line. A
  visitor who logs in meanwhile stays logged in, with the shop's shelves, and is told that Spotify isn't letting
  the shop show their library yet; pressing play says that Spotify isn't letting the shop play yet, not that
  their account isn't Premium (`OWNER_PREMIUM_REQUIRED`, `docs/api.md`). Spotify says that once the owner
  subscribes, it can take a few hours before it answers; here it took about two for the first app, and about
  half an hour for a second (the owner's report).
- **A new Spotify app is on the Personal tier** (what Spotify called development mode until December 2026): it
  signs in its owner and up to five more accounts, listed under its "User Management". Anyone else needs the
  Business tier, which Spotify grants to registered businesses that apply. One developer account can make up to
  25 apps. Spotify's guides don't say what an account that isn't listed gets; whatever account Spotify then
  refuses (403) when its library is read is logged out here at once, and the page says that only accounts the
  shop's owner has added can log in for now (`SPOTIFY_ACCOUNT_REFUSED`, `docs/api.md`), unless Spotify's 403
  says the owner has no Premium (above).
- Spotify's terms don't allow commercial use of this without their written approval.
- **Spotify is asked nothing until a visitor logs in.** The shop's own shelf, its albums' tracks and its
  artists are the stand-in's, for every visitor, so a build, a page made again and a visitor who hasn't logged
  in wait on nothing and spend nothing of the app's day's quota (which a Personal-tier app shares with every
  other app of its owner's). That is this site's choice, not one of Spotify's rules: Spotify's guides let an
  app read albums, artists and tracks with a token of its own, no visitor needed (`docs/api.md`, read on 26
  December 2026), and the shop's shelf was read that way until then; its whole artists' hundreds of records
  spent the day's quota, after which every page the development server made logged a refused read. A
  logged-in visitor's own token reads their library, what they played and the artists of their records, and
  plays.
- **Signed in, the demo's records are still the synthesiser's.** A visitor's saved albums and liked songs take
  the place of the shop's shelf of the same kind; where they have none, the shop's shelf stays, and a
  synthesiser plays its records, not Spotify. The first one a signed-in visitor plays says so, and the page's
  foot says the shelf is a demo. Spotify plays what comes from Spotify: the visitor's own library.
- The sign-in is the authorization-code flow with PKCE, with a client secret set or without. Tokens stay in
  `httpOnly` cookies; the browser is only ever handed a short-lived access token, because Spotify's player asks
  for one there. The client secret, where there is one, never leaves the server, and serves one thing: the
  sign-in that asks again for a login Spotify has ended. `docs/api.md` has every call.
- **A release from Spotify has a page of what Spotify's API says of it**: beside the cover, title, artists,
  date, type and label, an album's tracks (a long one's past the first fifty read as its list is scrolled near
  them), each track's advisory mark and
  whether Spotify says it plays, the record's copyright lines (© and ℗) and its barcode, and for a song its
  place on its album and its recording code (ISRC). See "A release's page". What Spotify's own pages show and
  its API doesn't give is not there: how often something was played, an artist's followers, monthly listeners
  and genres, credits, a song's moving picture, more pictures of a record than its cover, lyrics (`docs/api.md`
  lists what was read, and when). A song's words are shown in the player all the same, from somewhere else
  ("The player").

## Deploying

The site is one Next.js app: no database, and no service but Spotify, for a song's words LRCLIB (unless
`LYRICS=off`), and for a soundtrack's trailer YouTube (with `YOUTUBE_API_KEY`). Wherever it runs:

1. **Its address.** Set `NEXT_PUBLIC_SITE_URL` to the public address (`https://…`, no slash at the end) before
   building: the pages' canonical links, the sitemap and the sign-in's way back are written with it. On Vercel
   the production domain is used when it is unset; anywhere else `next build` warns that the pages would say
   `http://127.0.0.1:3000`.
2. **Spotify's side.** In the app's settings, add `<address>/api/auth/callback` to the Redirect URIs (https, and
   exactly that), and add every account that is to log in under User Management (the owner and five more on
   the Personal tier). Visitors log in at that address: a preview deployment's sign-in comes back to it, not to
   the preview.
3. **The settings** of `.env.example`, in the host's environment, for the build and the server alike:
   `SPOTIFY_CLIENT_ID`; and `SPOTIFY_CLIENT_SECRET`, if a login that Spotify ends is to be asked for again
   unseen (the sign-in itself is PKCE and needs none; keep the secret where the host keeps secrets, never in
   the repository). `SPOTIFY_API_TIMEOUT_MS`, if set, is a number of milliseconds. `LYRICS=off` leaves a song's
   words out; read "A song's words" in `docs/api.md` before putting a site that shows them in front of the
   public.
4. **Node.js 20.9 or later**, which Next.js 16.5 asks for.

**On Vercel** nothing more is needed. The build prerenders every page with the demo shelf, which is part of the
app, so neither a build nor a page made again asks Spotify anything, however often the site is deployed.
Spotify is asked only for a visitor who has logged in, with their own token: their library, what they played,
an artist of one of their records (which only their browser keeps), and the music. LRCLIB is asked only when
a logged-in visitor asks to see the words of a song that Spotify plays, by the server, with the song's names
and length and the site's name and address. YouTube is searched only when a logged-in visitor opens the page of
a soundtrack, by the server, with the film's name and the site's key; that visitor's browser then loads the
trailer's still from YouTube's image server, and YouTube's player if they press **Trailer**. A visitor's session
is in their cookies, so whichever copy of the server a request reaches can answer for it. What a renewal of their
token brought is held for a minute in the memory of the copy that made it, which the other copies don't share:
so the page sends the route that renews one request at a time, in a tab and across the visitor's tabs
(`docs/api.md`, "Staying logged in").

**On a server of your own** (`npm run build`, then `npm run start` behind an https proxy), set
`NEXT_PUBLIC_SITE_URL`, or have the proxy pass on the address the visitor used (`X-Forwarded-Host` and
`X-Forwarded-Proto`), since the sign-in reads it from there.

Every answer carries `X-Content-Type-Options: nosniff`, a `Referrer-Policy` and a refusal to be shown in another
site's frame (`next.config.ts`); `Strict-Transport-Security` is left to the host (Vercel sends it, but not for
a preview at a branch's own domain). There is no Content Security Policy: Spotify's player loads its own
scripts and frame, and a policy that kept them out would stop the music without a word on the page.

## The demo shelf

What the stand-in serves is a snapshot of two discographies, Ryuichi Sakamoto's and Yellow Magic Orchestra's
(`lib/mock-api/catalogue.json`, read on 24 December 2026):

- **The albums' shelf**: 197 records with 3,116 tracks, from 1975 to 2026. 144 albums (studio records,
  collaborations, concerts, soundtracks, records of remixes), 43 compilations and 10 EPs; 150 are Sakamoto's
  and 47 the band's.
- **The songs' shelf**: 65 songs, one to a single (two where a single leads with both sides). 33 of them are a
  track of an album on the other shelf: the song's page names that album, and the album's list plays the same
  song. The other 32 stand alone. Every other song is found as a track on its album's page.
- **46 artists**: the two, and whoever a record is credited to beside them (Alva Noto, David Sylvian, Fennesz,
  Jaques and Paula Morelenbaum…). The shop's artist is named first.

**What is real**: the titles, the release dates (to the day where it is known; 23 albums and 34 songs only to
the year), the labels, the tracks in their order and their lengths, the discs they are on (33 records have
more than one, up to the ten of *Ryuichi Sakamoto Collection*), and the sleeves: 174 of the 197 albums and
53 of the 65 songs wear their own (see "The sleeves" below). **What it doesn't know, it doesn't say**: a
record's copyright lines and barcode, a recording's code and a track's advisory mark are what Spotify says of
its own records, and a demo record's page has no row for them. **What is not real**: the synthesiser plays a tune made
from a track's id, not the recording; the day a record was "added", which the **Recent** order and "Recently
added" go by, is made up from its id (a day in the three years before 20 December 2026); and a record whose
sleeve wasn't to be had wears a cover drawn from its id (`lib/mock-api/art.ts`). There is no picture of any
artist: where one would stand on a release's page, the record's sleeve does. Spotify's recordings, sleeves and
pictures of artists come with a visitor's own library, once they have logged in (above).

**The sleeves.** `public/covers` holds a scan of each record's front cover from the
[Cover Art Archive](https://coverartarchive.org/), found through the record's entry on MusicBrainz and fetched
once, on 24 December 2026; the site itself calls neither. There are 203 of them, each as a WebP of 640 px at
most and a smaller one of 320 px for the lists (406 files, 9.4 MB), and `lib/mock-api/covers.json` lists them
with their sizes. A song wears its single's sleeve (29 do) or, failing that, the sleeve of the album it is a
track of (24). Where the scan of a record's own edition was small or cut off, a better one of another edition
was taken, and two singles' scans that were far from square were cut to one. Eight are still under 360 px
across; a release's page, which shows the sleeve large, shows those out of focus. For 23 albums and 12 songs
there was none to be had: the archive holds no cover for 22 of those albums (compilations and concert records,
mostly) nor for those songs, and of *L-R Trax* only a narrow strip. They wear the drawn cover. The artwork
belongs to the labels and artists who published it, not to this project: settle that before putting a site
with these files in front of the public.

**More of a record than its front.** For 56 records (51 albums, 5 songs) the archive also has scans of the
back, the disc, the booklet, the obi strip or the tray: 111 of them, four to a record at most, fetched once on
27 December 2026 and kept under `public/covers/more` as WebP of 640 px at most (3.3 MB), listed in the same
`covers.json` under `more`. A release's page shows them after its cover ("A release's page"). Scans too small
to show (under 300 px) and narrow strips (a spine) were left out, which is why some records have fewer than the
archive does. The same goes for these as for the sleeves: they are their publishers'.

**Where it comes from.** The lists of records are those of English Wikipedia's two discography pages (titles,
dates, labels), each record paired with its entry on [MusicBrainz](https://musicbrainz.org/), which gives the
tracks and their lengths; almost forty more records, which those lists don't have or file differently, were
taken from MusicBrainz (concerts, compilations, the three *Yae no Sakura* soundtracks, records of remixes). One
edition stands for a record: an official one with the usual number of tracks, the earliest of those, a CD
before another medium. Titles are in Latin script where any edition gives them so; 199 track titles on 15
records (those soundtracks and the collections of music for advertising and television, mostly) are known only
in Japanese and stay that way.

**What is not on it.** About thirty entries of those lists:

- records MusicBrainz has nothing for under either name: *Chanconette Tedesche*, the *Playing the Piano*
  selection from the USA and Korea, *Tengai Makyō: Ziria*, *Tokyo Decadence*, *Seven Samurai 20XX*, *Dawn of
  Mana*, *Indigo*, *Women Without Men*, *Dhobi Ghat*, *Your Face*, *Love After Love*, and the singles *Ieta*,
  *Freeflow*, *The Unfinished* and *Good Morning, Good Night*;
- records it has only as a video, or without the tracks' lengths: *Sweet Revenge Tour 94*, *Playing the Piano
  /05*, *Insen Live*, *Playback 2022*;
- records that are somebody else's, or several people's: *Paraiso*, *Daijōbu, My Friend*, *To the Moon and
  Back*, and the singles *Computer Obaachan*, *Neo-Plant* and *A Word I Give*;
- two soundtracks of which one theme is his (*Poppoya*; *After Yang*, whose theme is among the songs), two
  boxes of records that are here one by one (*Complete Güt Box*, *EUYMO*), and one single that is on no album
  here (*Front Line*).

An album comes with its first fifty tracks, the way Spotify sends an album with one page of its tracks, and
the rest are asked for fifty at a time. Four boxes have more than fifty (*Ryuichi Sakamoto Collection*, 125;
*L-R Trax*, 93; *Techno Bible*, 69; *YMO 1979 Trans Atlantic Tour Live Anthology*, 65): their pages list every
track, disc by disc, and give the runtime of the whole.

## Stack

- **Next.js 16.5** (App Router, Cache Components). The shop's shelf is read on the server in `"use cache"`
  functions with a `cacheLife` profile and tags; both shelves and every release's page are prerendered.
- **Three.js** — the discs (`components/three`) and the CD player they are played in, on a stage of its own. A
  disc's printed face is its cover on a half-metal ground under a clear lacquer: the picture stays, a white
  greys to silver, and the face catches the light as it tilts, with a fine grain, two broad rings rougher than
  the rest and a scratch or two. Its data side is a dark metal mirror under a thin film, green turning to plum
  with the angle it is seen at, with rings too fine to count. Both mirror a studio of the disc's own, the same
  all the way round: slate walls, a ring of light overhead and two long strips, one above the eye and one below.
  The grain, the scratches, the rings and the studio are drawn on the graphics card as a stage is made
  (`discSurface.ts`), not downloaded, and the scratches fall in new places on each visit.
- **GSAP** (ScrollTrigger, SplitText, CustomEase) — text reveals, the header, the player's sheet, the flights.
- **Lenis** — smooth scrolling, driven by GSAP's ticker so the scroll, ScrollTrigger and the 3D stage agree.
- **Tailwind CSS 4** for tokens; the components' styles are plain CSS in `app/globals.css`. Fonts: Fraunces
  (display) and Geist, both with Vietnamese coverage.
- **Spotify Web API + Web Playback SDK**, behind this site's own routes.

## The pages

| Address | What |
| --- | --- |
| `/` | The albums' shelf, then the highlights. |
| `/songs` | The songs' shelf (singles and saved tracks), then the highlights. |
| `/album/<name>`, `/song/<name>` | A release: its disc, credits, the singer's or band's picture, the tracklist, and the next release waiting at the end. |

All four are one persistent experience (`components/home/Experience.tsx`, mounted by `app/(store)/layout.tsx`).
The 3D stage, the header and the player stay while the address changes, which is what lets a disc fly from the
shelf to its page. The route files add only metadata and structured data.

**The page's scrollbar is its own** (`components/home/PageScrollbar.tsx`), drawn as the Index's is: a grey track
at the right with a black thumb on it, square at the ends, 0.375em wide over the middle half of a wide screen,
and 0.5em wide on a short track in the middle of a narrow one. It sits nearer the edge than the Index's, in the
page's margin, clear of its text and rules. The thumb is the window's share of the page (a fifth at the least)
and follows it, smoothly scrolled or not; it can be dragged, and a press on the track brings it there. The
browser's own is not shown and takes no room, so holding the page still (the first load, the sheet, the Index)
moves nothing sideways. It is not there before the first load has played, while the page holds still or crosses
to another, or when the page does not scroll. On a screen without a pointer that hovers it shows only while the
page moves, and for 0.9 s after, as a phone's own would.

**A release's address is its name** (`lib/music/slug.ts`): `/album/solid-state-survivor`, `/song/tong-poo`.
On the demo shelf the name is the record's id without the prefix that says what it is. A release from a
visitor's own library goes by its Spotify id: the server never sees a library, so it has no shelf to name it
on. An address made of an id still opens its release (`/album/demo-al-solid-state-survivor`, from before the
names), and the browser then puts the name in the address bar; the canonical link and the sitemap give only
the name.

### The header

The shop's name, its two shelves, the Index and the Spotify account (`components/home/Nav.tsx`, `NavIndex.tsx`,
`NavAccount.tsx`).

- **On a wide screen** (992px and up) it stands at the head of the page, in the middle, with nothing behind it;
  over a dark part of the page its text turns light. **Up to 991px** it is a dock at the foot of the screen, a
  plate of a set width in two rows: the shop's name and the account, then the two shelves and the Index.
- **The account** says who is listening: the demo shelf (no Spotify app), "Checking…" while the page asks,
  "Not logged in" with **Log in**, or the visitor's name with **Log out** (plain "Spotify", "Logged in", while
  their library can't be read). Its words have a set width (a long
  name ends in an ellipsis) and its button one size, and the button's room is kept while the page asks, so
  nothing in the header moves when the answer comes; new words come in as new text, not as the old ones
  changing width in place. On a wide
  screen it is the row's last item, as clear as the rest of the header, and the header's plate drops behind it
  as it does behind the Index: while the pointer rests on it, while a key is on its button, and while the Index
  is open, beside whose plate it then hangs. The name and the shelves stay in the middle whatever it says.
- **A dot** sits under the shelf the page is on and travels to the other one. On a release's page neither link
  is marked.
- **The Index** opens by resting the pointer on it (wide screens, fine pointers) or by a press; Escape, a press
  anywhere else, or leaving it shuts it (it stays open while its field is being typed in). A plate grows out of
  the header (downward on a wide screen, upward out of the dock), the page behind dims and holds still, and the
  label rolls from "Index" to the shelf's count: of a narrowed shelf, how many records are left on it. A press
  on the dimmed page shuts the Index as it is let go, and goes no further: the disc under the dim doesn't open. The
  word and the count stand in the one place, as wide as the wider of them, so nothing beside the label moves.
  Inside, from the top: a field that finds a title or a singer, with **Filter** beside it; the orders; the
  shelf in the current one (a row brings its disc to the front, or opens it from a release's page), with a
  thumb to drag beside the list. The next two parts say what they do.
- **While a page loads** (the first load, and every crossing) the links slide out through their masks, and a
  word with a spinner stands in for them: Cueing, Spinning, Flipping… The links keep their room unseen and the
  word stands over it (where the links start on a wide screen, over the dock's two shelves), so the shop's name
  and the account don't move, and neither does the dock's plate. It stays at least 1.6 s, then the links slide
  back.
- **What is playing** has a plate of its own: on the dock (it steps aside while the Index is open), or alone
  at the foot of a wide screen. The shelf's foot (the hint, the queue button and **Play**) keeps its line
  whether or not something plays: on the dock it always stands clear of where the plate comes up, and on a wide
  screen the plate, in the middle, never reaches it. **Play** is as wide as **Pause** whichever it says, so
  nothing beside it moves as one turns to the other (on a phone the hint beside it takes two lines).

### Shelves and their order

- **Two categories**: Albums and Songs, switched from the header.
- **Whose shelf.** A logged-in visitor's own library, when it holds something; otherwise the shop's shelf. The
  shelf's label says which ("your library", "demo shelf").
- **Five orders** (`lib/music/sort.ts`), chosen in the Index and kept between visits (`localStorage`). Asking
  for the order the shelf is already in turns it round, and an arrow beside its name says which way it runs.

  | Order | Starts | Headings in the Index | On the right of a row |
  | --- | --- | --- | --- |
  | **Date** | newest release first | the years | its year |
  | **Recent** | last added first | none | the day it was added |
  | **Singers** | A to Z | each singer, then each of their partnerships | its year |
  | **Title** | A to Z | the letters, with `0–9` before them and `Other` after | its year |
  | **Length** | longest first | none | how long it runs |

  - **Singers** files a record under the one of its artists the shelf holds most of, whoever the sleeve names
    first (`lib/music/credits.ts`): "Alva Noto, Ryuichi Sakamoto" stands with the rest of Sakamoto's. A
    singer's own records come first, then what they made with others, one partnership after another, each
    under a heading of its own ("Ryuichi Sakamoto + Alva Noto") and each newest first.
  - **Title** passes over what stands before a title's first letter or figure, and over a leading *The*, *A*
    or *An*: "/04" is filed with the figures, "The End of Asia" under E. A letter with an accent is filed as
    the letter; a title in another script, or one that is all signs, under `Other`.
  - **Length** puts a record whose length isn't known last, whichever way it runs.
  - **Recent** is offered only where the records say when they were added (a visitor's library; the demo
    shelf, whose days are invented), and **Length** only where some length is known.
  - **A shelf's own order**, until the visitor has chosen one, and where a shelf can't be put in the one they
    chose: last added first for their own library, newest release first for the shop's.
- **A heading brings its records round.** On a shelf, a press on a year, a letter or a singer in the Index
  brings the first record under it to the front, as a press on a row brings that row's.

### Narrowing a shelf

**Filter**, in the Index, opens what the shelf can be asked (`lib/music/filter.ts`): chips at the head of the
list, each with the number of records it stands for.

| Question | Albums | Songs |
| --- | --- | --- |
| **Type** | Albums, Compilations, EPs & singles | On an album, Stands alone |
| **Era** | the decades its records came out in | the same |
| **Who** | the singers it holds most of alone (six at most, each with two records at least), and **With others** | the same |
| **With** | once **With others** is picked: who with (eight at most, each on two records at least) | the same |

- **Answers to one question widen it, and the questions narrow each other**: the 1980s or the 1990s, and
  Yellow Magic Orchestra's. A chip's number is what it would show with the other questions answered as they
  are.
- **A shelf is never narrowed to nothing.** A chip that would leave it empty is faint and can't be pressed; an
  answer already picked that another one empties is let go of, the earlier question giving way.
- **The answers are read off the shelf on show**, so the shop's shelf and a visitor's library are each asked
  about what they hold, and a question with fewer than two answers isn't asked. The demo shelf's albums: 144
  albums, 43 compilations, 10 EPs and singles; six decades; 109 of Sakamoto's own, 46 of Yellow Magic
  Orchestra's and 42 made with others (Alva Noto on ten of them).
- **What the shelf does about it.** Its row is dealt again (see "Motion"): the disc in front stays for as long
  as the shelf still holds it, and when it doesn't, the nearest one left comes round. The shelf's label says
  what it is narrowed to ("Albums · 1980s · Yellow Magic Orchestra"; "3 filters" for more than two answers) beside
  a cross that gives the whole shelf back; the counts follow (the shelf's "05 / 11", the header's label); and a
  release opened from a narrowed shelf is followed by the next of that shelf. A release it doesn't hold (opened
  by its address, or a song's album from the song's page) still opens: it is followed by the next of the whole
  shelf, and no row of the Index is marked.
- **It is in the shelf's address**: `/?era=1980s&era=1990s&who=yellow-magic-orchestra`,
  `/songs?who=with-others&with=david-sylvian`. A narrowed shelf can be passed on, reloaded and come back to.
  The address has the first word when a page loads on a shelf; what the shelf doesn't offer is dropped from
  it, and the rest of it (`?quality=`) is left alone. Each shelf keeps its own, and the tab remembers both
  (`sessionStorage`): a release's page, whose address stays clean, still knows which records come after it
  when it is reloaded. A visitor's library is waited for before anything is dropped, since an answer may be
  one of its own. The order is not in the address: it is the visitor's preference, not the shelf's.
- **Find**, the field at the top of the Index, shows only the rows whose title or artists hold every word
  typed, whatever their case or accents. It looks through the shelf as it is narrowed, and changes nothing on
  it. Enter takes the first row found (brings it round, or opens it from a release's page), ↓ goes down into
  the rows, and Escape takes back what was typed, then shuts the Index; opened again, the field is empty.
  Typing folds the chips away, so that what is found is in sight.
- **Not asked**: a genre or a popularity, which Spotify no longer answers with, and a label, which it marks
  deprecated (`docs/api.md`) and of which a shelf has too many to make chips of (52 on the demo shelf's albums,
  30 of them with one record). Find doesn't look through tracks: a page is sent the shelf without them.

### Highlights (below each shelf)

- **Continue listening**: what the player holds now; failing that, what Spotify says the account was playing;
  failing that, where this browser left off (kept in `localStorage`, noted every five seconds while it plays).
  A title has room for two lines, from the first (a short one leaves the second empty), and the button is as
  wide whether it says **Resume**, **Play** or **Pause**. The line under the title is one line: the time keeps
  its width, and long artists are cut short.
- **Recently played**: the account's last listens from Spotify, each song once, with what was played here since
  the page loaded in front. Without an account: what was played in this browser. A song that begins goes in
  front by changing what the cards show: none of them moves. Its count is as wide whether it says "—" or a
  number.
- **Recently added**: the shelf's last-saved releases (a library's `added_at`). A shelf with no such dates
  shows its first dozen as "New on the shelf".

The highlights' blocks keep their height whatever they show. With nothing in them yet, "Continue listening" and
"Recently played" keep the room of a record and of a row, empty, under their words: the first song played takes
it. Every card has room for a title of two lines and two lines under it, so a row is as tall whatever its cards
show; and a card's title has two lines of its own (a short one leaves the second empty), so the lines under it
stand in one place whatever the title.

### A release's page

Four parts, set and sized after the reference's page for a film (both pages were measured at 390×844 and at
1440×900):

- **The head.** The way back to the shelf and the release's place on it (01 / 197) in the top corners; the title
  in the display capitals; under a rule, the credits (by, label, released); the facts as rows from one edge to
  the other (year, type, tracks, discs when there are several, runtime, a song's album and its place on it,
  "2 of 16", and what Spotify says when it won't play the release); then the disc. On a phone the head has two thirds of
  the screen, more when it needs it (a title of several lines), and the disc stands at its foot. On a wide
  screen it has the whole screen, and the disc stands in a frame marked by four plus signs, over **Play** and,
  for a release from Spotify, **Spotify**. **Play** is as wide whether it says **Play album** (or **Play song**)
  or **Pause**, so **Spotify** beside it stays where it is.
- **The artist's picture**, about a screen long (0.96 of one on a phone, 1.24 on a wide screen). The head is a
  sheet of paper lying on it, and the sheet's lower edge is not cut straight (see Motion), so a little of the
  picture already shows at the foot of the first screen. The picture is ruled across five times at even steps,
  and the artist's name stands on the rules in the display capitals: a line to a rule, each line somewhere else
  along its rule (`components/detail/ruled.ts`; the places are drawn from the name itself, so a name is always
  set the same way, and a name too long for its rules is set smaller). **Listen** hangs from one of the rules,
  the first on a phone and the third on a wide screen, and reads **Pause** while this release plays, as wide
  either way (**Trailer** beside it stays where it is); on a phone it is the page's play button. The lines keep
  clear of it whatever it says. The picture comes from Spotify and is dimmed under the words, which are the
  paper's white. An artist without one gets the release's cover instead, and so does every artist of the demo
  shelf, which has no pictures of them: the sleeve as it is, or out of focus when its scan is under 360 px
  across. Where there is neither, the name stands on a shorter, dark
  frame. A soundtrack of a visitor's (a title such as "Interstellar (Original Motion Picture Soundtrack)" or
  "Arrival (Original Score)") shows its film's trailer instead, on a site with a YouTube key: the first teaser or
  trailer of the film's studio's own channel, found by the server ("A soundtrack's trailer" in `docs/api.md`).
  Its still is the picture, without the black bars that YouTube's still of a wide film has above and below it
  (the page measures them and keeps them outside the frame; a small still that leaves little picture is shown
  out of focus, as a small cover is). **Trailer** hangs from the last rule, and at the frame's foot it says whose
  it is, on YouTube, with YouTube's terms. **Trailer** pauses the music and plays it there, in YouTube's own player, in the
  frame's middle and brought to the screen's, clear of the header and the player's plate, with **Close** under
  it (Escape too); music started again puts it away. The picture waits up to three seconds for the answer, so
  one picture never gives way to another: a trailer found later gets its button and leaves the picture as it is.
  No studio's channel has one that is surely this film's, or YouTube can't be asked: the artist's picture, as for
  any record. A trailer is taken only from a studio's own channel and only when its title names the film and no
  other; when the record names no studio, only from a studio's main channel and the record's own years. So a
  soundtrack on a label that isn't its film's studio's may get none, rather than another film's.
- **About it**, on the page's grey: a sentence in large type saying whose release this is, who else is on it and
  how many more of theirs the shelf holds; for what comes from Spotify, links to the artist and to the release
  there (**Artist**, **Spotify**); and four of their other releases as rows, each with its sleeve at its head,
  the nearest to this one in time. Then **the pictures** (`components/detail/Pictures.tsx`): what there is to
  see of the release, a square frame each, numbered and named, in a row that is thumbed along on a phone and
  stands side by side on a wide screen. First the cover, whole and flat (everywhere else it is printed on a
  disc). For a demo record, the scans there are of its back, its disc and its booklet ("The demo shelf"); for a
  song that is on an album with a sleeve of its own, that sleeve, which leads to the album. For a release from
  Spotify, which has one picture of a record and none of a track, the picture of each artist it credits (four
  at most), each leading to that artist on Spotify, as the cover leads to the release there; an artist Spotify
  has no picture of keeps a frame that says so. Nothing is cut to fit a frame, and every frame is there, at its
  size, before its picture comes, so nothing under them moves. Then the **tracklist**: its heading and credits (tracks, runtime, by) and the tracks (any track plays; the
  one playing shows an equaliser). A record of several discs names each over its first track, where the
  numbers start again. A track with an advisory wears Spotify's boxed **E**; one Spotify says it won't
  play is dimmed, says "Not available" and can't be pressed. A song that came with its single's
  other sides lists them ("The single"), and they play on after it. At the list's foot, the **small print**:
  the album a song comes from, the record's copyright lines (© and ℗), its barcode, a song's recording code
  (ISRC), and, for an album whose list stops short of it (past 500 tracks, or with a track Spotify can't list,
  or one of the shop's whose later tracks couldn't be read), how many of them are shown. An album of a
  visitor's of more than fifty tracks shows no runtime and no count of discs: Spotify sends it with its first
  fifty, and both could only be added up from all of them. Only the rows there is something to say in are
  there: the demo shelf has no small print.
  An album of the shop's shelf gets its tracks as its page opens (see "Rendering
  notes"): until they are in, each track holds its place with an empty row and each disc's name its room, so
  the list is as long before as after, a title that runs to a second line aside; if they can't be read, the
  list says so and offers to try again. A long album of a visitor's own lists all its tracks too, up to 500:
  the rows past its first fifty hold their places the same way, without a number (a track's number on its disc
  is not known before it is read), and are read fifty at a time as the list is scrolled to within two screens
  of them, so they are there by the time they are reached and nothing on the screen moves when they come.
  Such an album names its discs from the start, even one that turns out to have a single disc: a name put
  over its first track later would move the whole list. If a page can't be read, the row where the list
  stops says "Couldn't be read. Try again", and pressing it does. Reading only what is scrolled to is the
  point of the fifty: each page is a request against Spotify's limits, and most long albums of a library are
  never opened that far. **Play**, **Add to queue** and **Play next** take the whole album: the rest is read
  first, and if it can't be, what was read plays, and the sheet says how many of the album's tracks that is.
- **The next release**: a last frame (0.85 of a screen on a phone, 1.24 on a wide one) ruled like the picture,
  with the next title standing on its rules and its disc coming up from under the screen's foot. A title of one
  word stands on one rule; one of more is cut into two or three lines, a line to a rule, which start in the
  frame's middle and come out to both sides as the page is scrolled to its end (see Motion).

`components/detail/parts.tsx` holds the two pieces the head and the tracklist are set with: the credit (a small
label, then its value) and the row (label at the left, value at the right, a rule over it).

### Type

The sizes follow the reference's scale. `1rem` is a share of the screen's width, not a fixed size: 13px on a
390px-wide phone and 12px at 1440px, growing with the screen from there (`app/globals.css`, "Fluid type"). Text
is set in a few named steps of it: five display headings (`heading-xl` to `heading-xs`; a release's title is
36px on that phone and 72px on that desktop), five text sizes (`paragraph-xl` to `paragraph-xs`) and the small
spaced capitals of the labels (`eyebrow`: 8px, and 7.5px on the desktop). Spacing, cards and controls are
measured in the same unit, so a page keeps its proportions as the screen grows. What a finger has to find stays
the size of one on a phone: the player's round controls are 44px there, and **Listen** answers from a little
outside itself.

## The player

`lib/player/store.ts` is one player for the whole site. What plays a release is picked by its address:

- `spotify:…` → **Spotify's Web Playback SDK** (`lib/player/spotifyEngine.ts`). The script is loaded as soon as
  the visitor is signed in, so that the first press is quick; when it can't be (no Premium, a browser without
  the encrypted media Spotify's player needs, a blocker), the browser's console says why (`[player]`) and
  pressing play says so. The browser's device is started through `PUT /api/player/play`, one track at a time,
  by its own address; what follows is the queue's (below). The tab has one player for as long as the page is
  open, so the visitor's devices list it once, and it never makes a second: on Spotify itself a second player
  made in a page was named a device that Spotify's servers never listed (`docs/api.md`, "The tab's player, over
  time"). When the visitor logs out, or their session is over, it is disconnected, so that the tab is no longer
  one of their devices, and connected again for whoever logs in next; if it asks for a token to leave their
  devices (its own runs out after an hour), it is handed the one the page held, which the page keeps for a
  minute after the session's end for that alone. One still connecting is disconnected once its device is
  registered (its `ready`): a disconnect before that can't stop it. After the page has sat unused, or once
  playing has moved to another device, Spotify's player may no longer hold what it played: play then starts the
  record again from where it was, rather than resume and fail. **Pause** shows at once, and Spotify's player is
  told until it says it is paused: again every 0.4 s, eight times at most. Told as a track comes on, it plays on
  without a word; told while the track is still on its way, it refuses ("no list was loaded") and then plays all
  the same. So a pause pressed on the way is told once the track has come on, and **Play** pressed before then
  lets it come on as asked; pressed while an album's tracks are still being read, nothing is asked of Spotify at
  all. (On another device that is followed, a pause is told once, as before.) A player that drops (offline, the
  tab asleep) is
  asked at the next press to connect again; one that then says nothing for 8 s is disconnected and asked once
  more, for up to 20 s, before the sheet says "Spotify's player did not answer." One that can't connect, one
  that Spotify no longer knows ("Spotify lost sight of this tab. Press play again.") and one that refuses its
  token while the visitor is still logged in ("Spotify's player lost its connection. Press play to go on.") are
  disconnected and kept: the next press, or **Try again**, connects that same player again, which registers the
  tab anew under the same id, and the music comes back without a reload. One refused for the account's plan is
  asked again at each press, so that a Premium that has just come through plays. Every token Spotify's player
  asks for is handed over, late if need be, since its script waits for one without end; while none can be had,
  one is asked for again, and nobody is logged out ("Staying logged in", above). Spotify's own words go to the
  console (`[player]`); the visitor is told in the site's (`docs/api.md`, "Playing"). The music can also be on
  another of the visitor's devices, which the page then follows ("Where it plays", below).
- `demo:…` → **the synthesiser** (`lib/player/demoEngine.ts`): a tune made from the track's id, so each demo
  track always sounds the same. A signed-in visitor, who expects Spotify, is told so the first time one plays
  ("A demo record, so a synthesiser plays it…", for six seconds).

**One queue, and what it lists is what plays.** A press of **Play**, on a release or on one of its tracks, puts
that track on and queues the tracks that follow it on the release, under the release's name, to play next. A
press to queue adds to the same queue. What was queued before stays: another album played over a queue goes
first, and what was there follows it (only the rest of that same release, from an earlier press of **Play**, is
replaced). So the sheet's "Next in queue" is all that is to come, in the order it will play, and any of it can be
taken out: a track, an album's tracks together, or all of it with **Clear**. As it moves on, nothing in the list
moves: its lines (an album's name, a track) keep their places, each line saying what follows it once a track
begins, and the list keeps its tallest room while the sheet is open, so what stands under it stays put too.
Being one list, it ties no track to its album's line for a screen reader: each of an album's tracks says it,
after its title and artists ("3 of 23 from" and the album's name). It is kept in the page
(`lib/player/sequence.ts`), for Spotify's tracks and the demo shelf's alike. Shuffle puts each album in the
queue in a random order where it stands, and back in its own; repeat goes round nothing, everything, this track.
Everything: when the queue runs out, what has played since the last press of **Play** comes round again. A
track repeats only when it has played to its end, never when it is skipped. **Next** goes to the queue's first;
**Back**, past a track's first three seconds, is to its start, and before that to the track that was on before
it, which the track left then follows again. A shelf's panel has a round **+** for the release in front, and
each row of a tracklist one for its track: with something on, a press asks where
(`components/player/QueueChoice.tsx`), **Play next** (after the track that is on, before the rest of the queue)
or **Add to queue** (at its end). The head of a tracklist has both as buttons, for the whole release. A word at
the foot of the screen says what was added ("Plays next.", "5 tracks added to the queue."). With nothing on, a
press to queue starts the queue: its first track comes on and the rest of the press is queued ("The first of 5
tracks plays now; the rest are queued."). The two kinds of track can't follow one another, and a word says so
when one is offered to the other's queue. Taking the disc out (the plate's cross, or **Eject**) drops the queue.
(Until 27 December 2026 an album played with **Play** was Spotify's to run through, listed apart from the queue
under "Next from …". The owner found the two came apart: an album whose other songs were never in the queue, and
a queue that held the next album's songs but none of the one playing.)

**Spotify is asked for one track at a time.** Its queue can be added to but never taken from, and what it does
when what it was asked for is over is not the page's to set. So each track is asked of it by its own address,
and it is handed the queue's first only when the track that is on has 30 seconds left: whatever is taken out,
moved or shuffled before then costs nothing. That track then comes on by itself, with no gap, and leaves the
queue. A track taken out, or put behind another, after Spotify has it is passed over when it comes on: the page
asks for the queue's first in its place, and nothing of the other is heard (the sound goes a quarter of a second
before the end) or shown. Should Spotify not have the next track in time (it refused it, or the queue was
changed in a track's last second), it stops at the track's end and the page asks for the queue's first outright:
a second's silence, and no track skipped or played twice. All of this is the page's doing, so the tab has to
stay open for the queue to go on, also while the music plays on another device. There the hand-over is made the
same way while the page is seen, and at once when it isn't (a browser holds back the timers of a page that is
neither seen nor heard); and since the sound of another device is not the page's to turn off, about a second of
a track that is passed over is heard there. What Spotify was seen to do, on which this rests, is in
`docs/api.md` ("Seen on 27 December 2026").

**When the queue is over the music stops.** Spotify, asked for one track, has nothing more to play: the last
track stays the one that is named, over, and **Play** starts it again. Where Spotify lists picks of its own to
follow the queue (its Autoplay; not seen to happen for tracks asked for this way), the sheet says so under the
queue, "After the queue", with a switch, **Don’t play**: pressed, it reads **Play these**, a line says "Not
played: the music stops when the queue is over.", and **Next** has nowhere to go once the queue is empty. The
switch is kept in the browser. Spotify can't be told to stop after a track, so the page turns its sound off a
quarter of a second before the last track ends and pauses it as it goes on: nothing of the pick is heard in
this tab, the track that was on stays the one that is named, and a word says why ("Stopped here: what comes
after the queue is switched off."). On another device the start of the pick is heard before the pause lands.

**What the visitor's other Spotify apps do is followed.** A track queued in one of them is listed in the queue
where Spotify will play it, first, and can be taken out here (it is then passed over when it comes on), but not
gone straight to. Music begun in one of them, on this tab's device or on one the page follows, takes over
(also when it is a record of this shelf that the other app started): the sheet says "Playing from Spotify" and
lists what Spotify has next under "Next from Spotify", the rest of a release that **Play** had queued here goes
(as it would in Spotify's own apps), and what was queued by hand stays and plays first, as Spotify plays its
queue first. A press of **Play** here makes the order the page's again.

**The plate** (`components/player/DockPlayer.tsx`) comes up once something has been played: on the dock on a
phone, alone at the foot of a wide screen. On it lies the CD player, small and seen from above, the disc that
is in it turning under its lid: a press on it plays or pauses. Beside it, the track's title and whose it is,
in the shop's own type (a press there opens the sheet), then **Next**, and a cross that takes the disc out and
puts the player away; a wide screen has room for the time and for **Back** as well. A rule along the plate's
head fills as the track goes. That small player is a likeness drawn in CSS, to the real one's proportions; the
3D one comes up out of exactly its place when a disc is changed, and the likeness is out of sight for as long.

**The sheet** (`components/player/PlayerSheet.tsx`) is the player in full: five black strips rise over the
page, and the CD player stands on them in 3D. Under it are the track (a title takes two lines at most, and the
room for two is kept for a short one too, which starts on the first: the player, or a song's words, keeps its
height from one song to the next, and neither the title's first line nor the artist under it moves), the timeline
(to drag, or to step with the arrow keys), and what a player has on its face: shuffle, back, play, next, repeat.
At the sheet's foot:
the queue, the sound (mute, and on a wide screen how loud; a phone has buttons of its own for that), the device
it plays on, a song's words, the release's page, and **Eject**, which takes the disc out and puts the player
away. The queue is the sheet's
other pane, beside the player on a wide screen and in its place on a phone: what is on, then the queue, and,
where Spotify will go on after it with picks of its own, a line that says so with the switch that leaves them
unplayed (above; they are not listed: nobody asked for them). Tracks queued together (an album's) stand under its
name, numbered; a cross takes out one track, or the album's all at once, and **Clear** empties the queue. With
Spotify, a track
queued in another of the visitor's Spotify apps is listed as Spotify will play it, and can be taken out too; a
track the page didn't ask for is shown as itself ("Playing from Spotify", with its album). A row of the queue
goes straight to its track, and what stood ahead of it is passed by; only a track that another app put in
Spotify's own queue can't be gone to (Spotify has no such command). A row that was pressed is seen to have
been: the list goes back to its head, where that track now stands as the one that is on, and its row is lit
for a moment and a half (a light plate under it, its ink turned dark), its bars waiting low until it plays; on
a phone, where a press is over before a pressed row could show, that is the only sign there is. A row that
can't be gone to answers a press with a word ("Spotify plays this in its turn…"). In
the sheet the player leans to a pointer over it, and a drag turns it round a little. **Hide** or Escape shuts
the sheet. What went wrong is said in the
sheet with what to do about it: log in, play again, or open in Spotify (not Premium, Spotify not yet letting the
shop play for want of its owner's Premium, unsupported browser, or a release Spotify has said it won't play, for
which nothing is asked of it). An album
whose first track is withheld starts on the first that plays. The disc of whatever is playing turns on the
shelf and on its page.

**Where it plays** (`components/player/DeviceChoice.tsx`; Spotify Connect). The foot's **Device** cell lists
this browser and the visitor's other devices that are open just now: their phone's app, a computer's, a
speaker. A press on one moves what is playing there, as it was, and a word says so ("Now on Kitchen."). The
page then follows that device: it asks Spotify every few seconds what the account plays, and shows it (the
title, the time, the disc turning); what is pressed here (pause, next, back, a place in the track, how loud,
shuffle, repeat, another record, the queue) is sent to that device. Music the visitor takes over in one of
their own apps is followed the same way while it plays there, and comes back to the tab when they bring it
back, choose **This browser**, or play a demo record. A device that takes no commands from other apps is
listed and can't be chosen. What Spotify says it won't do just now is not offered: no going back from an
advertisement or about in it, no shuffling what it won't shuffle. A podcast's episode or an advertisement that
Spotify plays is shown as what it is. On an iPhone, where a page can't set how loud Spotify's player is, the
sound's cell is not offered.

**A song's words** (`components/player/Lyrics.tsx`). The foot's **Lyrics** cell puts the words of the song
where the CD player stands: the line being sung is lit and kept at the same height, what was sung is fainter
and what is to come fainter still, and a press on a line goes to it. Moved by hand, they are left where they
were put for four seconds, then follow again. They follow the track's own clock, so they also follow a device
the page is following. Spotify gives an app no lyrics, so these are read from [LRCLIB](https://lrclib.net), a
free catalogue its users keep, by this site's server (`GET /api/lyrics`), and only when a visitor asks to see
them: some songs have none there ("No words were found for this one."), some only words nobody timed, which
are shown as they are and don't follow, and an instrumental says that it is one. Under the box they scroll in,
at the foot of their place, "Words from LRCLIB, not from Spotify" stays put whatever they do: as they follow the
song or a hand, and once their last line is sung. With no words to credit it is not shown, and its room is
kept, so that the box keeps its height. Only Spotify's tracks are looked up: the demo shelf's are a
synthesiser's tunes, and the cell is there and can't be pressed for them. Before a site with this on is put in
front of the public, read "A song's words" in `docs/api.md`: lyrics are their writers', LRCLIB states no
licence for them, and Spotify's developer policy has two lines that may be read against showing another
service's content in time with its music. `LYRICS=off` leaves the cell out.

**The light behind the player** (`components/player/Backdrop.tsx`). Spotify's own apps show a short moving
picture behind a song (its "Canvas"); Spotify gives an app no way to have it (`docs/api.md`, read on 27
December 2026), and the ways round that break its terms. So the sheet has a light of its own instead: three
soft pools of the cover's colours (read from the cover in the browser, `lib/player/palette.ts`), going slowly
round one another behind the player for as long as the music plays, each track starting them somewhere else.
It is the player's, not the queue's: on a wide screen it stops where the queue begins, on a phone it goes when
the queue takes the player's place. Paused, it holds still. It is not the artist's picture of the song, and
shows nothing of the cover's drawing, which Spotify's design rules keep whole and still.

**The CD player** (`components/three/deckParts.ts`) is a likeness of FiiO's DM15 portable CD player, the white
one with the AKM converters, built from FiiO's own figures and pictures ([its page](https://www.fiio.com/DM15),
[its parameters](https://www.fiio.com/dm15_parameters) and [its pictures](https://www.fiio.com/dm15_picture),
read on 24 December 2026: about 144 × 137 × 25.5 mm without its feet and knob; white aluminium; a
tempered-glass lid and front). A flat white box under a glass lid in a
white frame, hinged along the back; under the glass a silver tray with the disc's well, a finger's scoop, the
spindle with its three steel balls and the plate over the laser's sled; on the front a strip of black glass
with two headphone sockets, three slide switches, the little screen, six buttons and the knurled volume knob.
Its screen says what a CD player's does: the track and its time, PLAY, PAUSE, READING, OPEN or NO DISC, the
track's number of how many, the volume, and SHUF and RPT when they are on. Its knob is turned to the volume,
and its own buttons give when play, next, back or stop is pressed anywhere on the site. The name and the
design are FiiO's; this is a drawing of the player, not a model from FiiO, and the site has nothing to do with
FiiO. The sockets on its back are left out, and since no picture of FiiO's shows the lid open, how far it
opens here (97°) is a guess. How a disc is put in and taken out is under Motion.

## Motion

Every ease and duration is in `lib/motion.ts`, mirrored as CSS tokens in `app/globals.css`.

- **First load** (a shelf's; `components/home/Preloader.tsx`, timed by `MOTION.preloader`). A nought comes up
  at the foot of the screen (over the dock, on a narrow one). On its first beat it gives way to the shop's mark,
  M–C, and the header comes on with its loading word; on three more it shows a number between 40 and 52, one
  between 68 and 80, and 100, rolled to on drums that only turn forward. Meanwhile the first disc rises from
  just above the count, small and edge-on, turning to face as it comes, and the count goes round it: from under
  it, past its left, to over it. On a wide screen the shelf's name stands at the left edge and the years of its
  records roll by at the right, from the oldest to this one. Then the disc grows to its size and pushes the
  count up out of sight a figure at a time, the shelf fans out from behind it, and the page writes itself in.
  The count says what has loaded: the stage being ready (the visitor's library answered, the first cover in,
  the shaders compiled) is its first 18 %, the covers round the first disc the rest. It is never ahead of its
  2.85 s, nor at 100 before the display face is in, and a stage that is ready late still has the whole of its
  rise (1.8 s). The stage compiles its shaders before it draws anything, and off the main thread where the
  browser can (`KHR_parallel_shader_compile`): a graphics driver may take a second or more over them, during
  which the count keeps moving. Where the browser can't, they are compiled as the stage is made, before
  anything moves. Until its first beat the count does not run while the page is stopped (a frame a quarter of a
  second late or more, and four seconds of that at most), so the nought is seen to come up whatever held the
  page. Its cells keep their full width as laid out throughout: one opens and folds by a clip, and the others
  close up beside it by a slide, so nothing of it is moved by layout.
  A release's page opened directly has no count: the header's word and spinner stand for the wait. Then its
  disc comes up from under the screen's foot (from behind the dock, on a phone), small and tipped right back,
  and flies to its place with one full turn, its data side flashing past, over 1.35 s
  (`MOTION.transitions.rise`), while the page writes itself in. A visitor's own release, opened before their
  library has answered, has no page yet when the wait for it is given up (3.5 s): nothing stands on the stage
  meanwhile, and the disc comes up when the page does.
- **The shelf.** Drag or flick sideways, ←/→ and Home/End; the row follows with a little give and springs to a
  whole disc. A tap on another disc brings it round; a tap on the one in front (or Enter) opens it; Space turns
  it over. The panel above rewrites itself as the disc in front changes: lines out, lines in.
- **The wheel turns the shelf** (`components/three/wheelSteps.ts`): one notch, or one swipe on a trackpad, is
  one disc, with a small kick; a held scroll goes on stepping. Sideways scrolling always does. Up and down do
  while the page is at its top and there are discs left that way; at either end of the row, and once the page
  has been scrolled, the wheel is the page's again. "Highlights below" at the shelf's foot scrolls there
  directly. A finger scrolls the page as it always did.
- **Under a pointer** (fine pointers; `components/three/scribble.ts`): the disc in front leans to the pointer
  and two loops are drawn round it by hand, redrawn ten times a second and trailing a little as the row moves;
  the same loops mark the disc in front while the row is walked with the arrow keys. A pointer swept quickly
  onto a disc knocks it; a press on one that isn't in front tips it as it comes round. The disc in front can
  also be turned in the hand.
- **Shelf → release, and back** (`flight`): the disc presses in, then flies to its place on the page with one
  full turn, its data side flashing past, while the others fall away and the copy writes itself in. Going back,
  it flies home and the row fans out around it; the release that was open stays in front.
- **Release → the next one** (`next`): the next release's disc waits at the page's end, under its title, far
  larger than the frame it stands in, so only its top comes up into view; it turns with the scroll and leans to
  a pointer, with the same loops round it. **A title of more than one word comes out from the middle to both
  sides** (`components/detail/ScrollNext.tsx`, `ruled.ts`): its lines start one under the other in the frame's
  middle and move apart with the scroll, the first to one side, the next to the other, each towards the place
  it is given along its rule. By the page's end they have gone 0.6 of the way (`MOTION.scrollNext.travelRest`),
  and a push past the end takes them the rest. A title of one word stays where it stands. Pushing on past the
  end (wheel, a finger, ↓ / Page Down / Space) lifts the disc, and a line is drawn round its rim as far as the
  push has got; let go short of it and the push runs out, and the lines come back. Pushed all the way (or
  tapped), it opens its page: the title leaves upward, the rules fold, and the same disc flies up to the top,
  still turning.
- **Release → one picked by its sleeve** (`pick`): a row of "Also on the shelf", and the album's sleeve among a
  song's pictures, show the sleeve of the release they lead to. Pressed, that release's disc comes out of the
  sleeve edge-on, as large as the sleeve, turns to face (0.6 s) and flies to where a release's disc stands when
  its page is at its top (1.05 s, as every flight), growing to its size, while the page round it dims. There it
  turns on its own axis for as long as its page takes to come. Then the page writes itself in around it, and
  the disc makes one full turn and comes to rest the right way up. It is one disc from the press to the page
  (`call` and `land` in `components/three/DiscScene.ts`), whichever shelf it is on: a song picked from an
  album's page lands as the songs' own. A page that hasn't come after 15 s gets no disc from the row, and
  turns its own in.
- **Anything else** (`flip`: Albums ↔ Songs, another order, a release named in words, as in the Index or the
  album in a song's head): the disc in front turns edge-on and is gone, and the new one turns in at its place,
  to face, whichever disc it was on the page before.
- **A shelf narrowed, or widened again** (`redealItems` in `components/three/DiscScene.ts`, timed by
  `MOTION.transitions.redeal`): the row is dealt again without turning over. The discs it still holds keep to
  the row and close up round the one in front; those it no longer holds step back, shrinking, and are gone in
  0.32 s; the ones it gains come out between them over 0.6 s, after 0.12 s, the nearest to the front first
  and each 0.05 s after the one before. When the disc in front is one of those that go, the nearest one left
  takes its place.
- **Back and forward** cross by the look of it: a flight when both pages share the disc, a flip otherwise.
  Every new page starts at its top, and the page is held still during a crossing and for a moment after it, so
  a push or a flick that outlives the crossing doesn't scroll the new page away.
- **Reveals** (`lib/reveal.ts`): headings by line, rules drawn from the left, buttons popping, cards rising, as
  each block is scrolled to. The artist's picture drifts against the scroll. **The head of a release's page**
  writes itself in to the reference's measure (`headIn`, timed by `MOTION.detail`): the title's lines rise out
  of their masks first, 0.08 s apart; every other line follows from 0.12 s on, 0.03 s after the one before; the
  rules draw from the left from 0.08 s, 0.06 s apart; the four corner marks pop from 0.38 s; and from 0.48 s
  each button draws its two rules from the left and, 0.04 s later, raises its label out of its own mask. A line
  takes 0.7 s. Leaving, the lines go up, and the rules and the buttons' rules fold to the right. A block cut
  into lines keeps the shape it has whole, so nothing below it moves as it is cut, or as its lines are put back
  together once they have landed.
- **A ruled frame** (`components/detail/ruled.ts`: the artist's picture, the page's last frame) is written in a
  rule at a time, as each rule comes onto the screen: the rule is drawn out from its middle, the line standing
  on it rises out of it, and the button hanging from it draws its own two rules and raises its label.
- **The edge of a release's cover** (`components/detail/dissolve.ts`): the head of a release's page ends in a
  shoreline over the artist's picture, higher in the middle and never still; at rest it stands as much as a
  fifth of the head's length above the head's foot, which is the picture's first showing. It draws back up the
  sheet as the page is scrolled and runs ahead of a fast scroll. A fine pointer swept quickly through it leaves
  a dent that spreads and heals in about a second: swept upward it bites into the paper, downward it pushes the
  paper out over the picture. A slow pointer, a finger, and a pointer close to a link or a button leave it
  alone. It is redrawn only while it is on screen.
- **Hover** (fine pointers): a link's text rolls over to a copy of itself; a button grows a little and tilts
  (1.03, −0.75°), its two rules shudder out of step, and its label wiggles as it rolls over to a copy of itself;
  pressed, it shrinks. Under a finger a button is squeezed and shudders for as long as it is held. A row of the
  Index takes a plate from whichever side the pointer came in by, its tag sliding in, and will not keep still
  while held; a row of the tracklist is washed in ink; a card slides its disc out of the sleeve.
- **The CD player** (`components/three/DeckScene.ts`, on a canvas of its own over everything; timed by
  `MOTION.deck`). A disc is put in when something is played, changed when the track that comes on is another
  release's, and taken out when the player is stopped; the next track of the same release is the same disc,
  and nothing moves. With the sheet shut, the player rises from its plate to stand over it for as long as the
  change takes, then goes back; in the sheet it is standing already. The lid opens, the disc that is in rises
  off the spindle and leaves, the new one comes in and is set down, the lid shuts, and the disc turns. Asked for
  something else meanwhile, it hurries (2.4 times as fast) and then does that too. A change is stepped by the
  frames that are drawn, not by the clock, so a slow frame at the press doesn't swallow its start; and it waits
  for the new disc's cover (0.7 s at most), so that no disc flies in blank.
- **A disc goes round the lid, never through it** (`components/three/deckRoute.ts`). The open lid stands along
  the player's back, a little past upright, like a wall. A disc comes from its own place on the page when it
  stands there in sight, and else out of the place that was pressed, grown from nothing. From anywhere higher
  on the screen than the player, which is behind it, it is carried to over the lid's far edge, brought forward
  over that edge and let down the spindle's line, in front of the glass. From lower on the screen, which is in
  front of the player, it rises there and comes in over the player's front edge. With no place to come from,
  and in the sheet, where there is no room over the lid (unless the press was in front of the player), it
  slides in along the lid from off the screen's left. A disc that leaves takes the same way back to its place
  on the page, when that is in sight and the sheet is shut, and else slides out along the lid, off the screen's
  right. Those arriving pass the lid left of its middle and those leaving right of it, so the two never meet.
- **The page's disc is never over the player.** The disc that flies is a copy of the page's own, lit and seen
  alike, with the same marks (`components/three/studio.ts`, `discSurface.ts`), but set back along the eye's own line until it is behind the player,
  and made larger by as much, so that it looks just as the page's did. By the time it comes over the lid it is
  no larger than the player's own disc, and lies level.
- **Eject**: the lid opens, the disc leaves, the lid shuts; the sheet, if it is open, shuts 1.4 s after, and the
  plate goes 2.6 s after, once the player is back on it.
- **In the sheet** (timed by `MOTION.player`). The CD player fades for a song's words, and for the queue on a
  phone, in 0.35 s; the 3D one is as faint as the frame it stands in. On a phone the pane that goes (the player,
  or the queue) is seen through its fade but takes no press from the moment the other has its place: what is
  pressed there is the pane that came. The words move under the line being sung
  in 0.6 s; nothing about a line changes but its colour, so no line shifts another. The light behind the player
  takes 38 s to go once round, and a new cover's colours come in over the old in 1.2 s; it is drawn small (48 by
  80) and stretched, and only while it moves. A pressed row of the queue is lit for 1.5 s: the plate rises under
  it, holds and sinks.
- **Reduced motion**: no count, no flights, no smooth scrolling. Pages and discs are simply in place; the
  header changes without sliding; the shelf's loops and the push's line are drawn once and hold still; a
  release's cover ends in a straight foot, and the picture under it stands ruled and named from the start; the
  account's plate is simply there or not; the
  head of a release's page is simply written, and the next title's lines stand at their places from the start;
  buttons change at once, without the shudder; the wheel still steps the shelf, one disc at a time, without the
  glide. A shelf narrowed is simply the row that is left. The CD player simply has the new disc, or none:
  nothing flies, the sheet covers the page at once, and Eject shuts it and puts the plate away at once. In the
  sheet the player and the queue change places on a phone at once, the light behind the player stands still, a
  song's words step to the line being sung without sliding, and a pressed row's plate is there and then is not,
  without rising or sinking.

## Where things live

| Path | What |
| --- | --- |
| `app/(store)/layout.tsx` | Reads the shop's shelf and mounts the persistent experience. |
| `app/error.tsx`, `app/global-error.tsx`, `app/not-found.tsx` | What a page says when it breaks (try again, or back to the shelves; what went wrong is the log's), and when an address is nobody's. |
| `app/(store)/page.tsx`, `songs/page.tsx`, `album/[id]/page.tsx`, `song/[id]/page.tsx` | Metadata and structured data for each address (`lib/metadata.ts`, `lib/structuredData.ts`). Release pages are prerendered from the shelf; `[id]` is a release's name, or its id. |
| `app/api/auth/*`, `app/api/me/library`, `app/api/me/albums/[id]/tracks`, `app/api/albums/[id]`, `app/api/artists/[id]`, `app/api/player/*`, `app/api/lyrics`, `app/api/trailer`, `app/api/art/[id]` | This site's routes: the sign-in, the visitor's library, a page of a long album's tracks from it, an album of the shop's shelf with its tracks, an artist, what Spotify's player is asked and told (`play`, `pause`, `resume`, `next`, `previous`, `seek`, `volume`, `queue`, `shuffle`, `repeat`, `transfer`, and the reads `state` and `devices`), a song's words, a soundtrack's film's trailer, the cover drawn for a demo record that has no sleeve. |
| `public/covers/album`, `public/covers/song`, `public/covers/more` | The demo shelf's sleeves, by record: `<name>.webp` and a small `<name>-s.webp`; and, under `more`, the other scans of a record (`<name>-<n>.webp`). Served to be kept a day (`headers` in `next.config.ts`). |
| `components/home/Experience.tsx` | The orchestrator: what is on the shelves, which release is in front, the first load, and how each crossing is staged. |
| `components/home/*` | The shelf's panel, the highlights, the header (`Nav.tsx`), its Index (`NavIndex.tsx`) and its account (`NavAccount.tsx`), the first load's count (`Preloader.tsx`), smooth scrolling and the page's scrollbar (`PageScrollbar.tsx`), the visitor's library as the page holds it, with the copy the tab keeps (`library.ts`), and the shop's context with what is kept of the order and of how each shelf is narrowed (`store.ts`). |
| `components/detail/*` | A release's page: head, artist, pictures (`Pictures.tsx`), tracklist, the next release. `parts.tsx` holds the credit and the row the head and the tracklist are set with; `dissolve.ts` draws the living edge at the head's foot; `ruled.ts` cuts a name into lines, stands them along a frame's rules and writes the frame in; `PlainTracks.tsx` is an album's tracks for a browser without scripts. |
| `components/player/*` | The plate of what is playing (`DockPlayer.tsx`), the sheet and its queue (`PlayerSheet.tsx`), the choice of where in the queue a press puts what it is for (`QueueChoice.tsx`), the choice of the device it plays on (`DeviceChoice.tsx`), a song's words (`Lyrics.tsx`), the light behind the player (`Backdrop.tsx`), and what tells the 3D CD player what the site's player is doing (`Deck.tsx`). |
| `components/three/DiscScene.ts` | The 3D stage: the row, the row dealt again when its shelf is narrowed, the flights, the disc called out of a row's sleeve, the pointer, the wheel, the first load's rise and fan, and the warm-up that compiles its shaders ahead of the first frame. `discParts.ts` builds a disc, `discSurface.ts` draws what its faces are made of (grain, scratches, the data side's rings) and the studio it mirrors, `covers.ts` loads covers into textures, `quality.ts` picks a tier for the device, `scribble.ts` draws the loops and the push's line, `wheelSteps.ts` turns a wheel's stream into steps. |
| `components/three/DeckScene.ts` | The player's own 3D stage, over everything: the CD player in its three places (on the plate, over it, in the sheet), its lid, its little screen, and the discs put in and taken out. `deckParts.ts` builds the player, `deckRoute.ts` is the way a disc takes round its lid, `studio.ts` is the camera and the lights the two stages share, and the room the player mirrors. |
| `components/transitions/*`, `lib/pageTransition.ts` | Links that leave with an animation (`PageLink`, `useGo`), and the hand-over to the router. |
| `components/ui/*` | Button, the flat CSS disc (`Cd`), icons. |
| `lib/api/endpoints.ts`, `contracts.ts` | Every endpoint in one place, and the shapes Spotify answers with. `docs/api.md` describes each call. |
| `lib/api/http.ts`, `errors.ts`, `cache.ts`, `problem.ts`, `browser.ts`, `albumTracks.ts` | The server's client (timeouts, retries, paging), its errors, the cache's profiles and tags, problem documents, and the browser's calls to this site's routes, with its hold on the visitor's session (the token asked for again before it runs out), and what the tab has read of a long album's later tracks. |
| `lib/data/*` | The server's reads: the shop's shelf (the stand-in's, cached), a visitor's library and a long album's later tracks (never cached), artists, a song's words (LRCLIB's, cached), and a film's trailer (YouTube's, cached). |
| `lib/lyrics/map.ts` | LRCLIB's answer turned into the lines the sheet shows: timed, untimed, or none. |
| `lib/youtube/map.ts`, `still.ts` | YouTube's answers turned into a film's trailer: which of a search's videos are a studio's own trailers of this film and no other, in what order, and the first that may be shown; and, in the browser, how much of a still is black bars. |
| `lib/spotify/*` | Spotify's shapes turned into the shop's (`map.ts`), the visitor's session, its renewals and what ends it (`session.ts`), and what every command to the visitor's player goes through (`command.ts`). |
| `lib/mock-api/*` | The stand-in: the snapshot of records (`catalogue.json`, read by `seeds.ts`), which of them has a sleeve under `public/covers`, and which other scans (`covers.json`), the cover drawn for the rest (`art.ts`), and the same paths Spotify answers. |
| `lib/music/*` | The shop's own shapes, the orders a shelf can stand in (`sort.ts`), whose each record is (`credits.ts`), what a shelf can be narrowed by and how that is written into an address (`filter.ts`), the names releases go by in their addresses (`slug.ts`), how many tracks an album comes with (`tracks.ts`), and the film a soundtrack is of and its studios (`soundtrack.ts`). |
| `lib/player/*` | The player (`store.ts`), its two engines, the order of play, one queue for both (`sequence.ts`), Spotify's own list of what comes next made sense of (`spotifyQueue.ts`), a track nobody asked for here shown as itself (`foreign.ts`), a cover's colours (`palette.ts`), and what this browser remembers of its listening. |
| `lib/scribble.ts` | The line drawn as if by hand, which the 3D stage bends its loops and the push's line along. |
| `lib/motion.ts`, `lib/gsap.ts`, `lib/reveal.ts`, `lib/media.ts` | The motion profile, GSAP's set-up, the reveal vocabulary (`data-split`, `data-line`, `data-rule`, `data-pop`, `data-button`, `data-fade`), and the two media queries the scripts ask about (the dock's layout, a pointer that can hover). |

## Rendering notes (Next.js 16.5)

- `cacheComponents` and `partialPrefetching` are on. The store's layout wraps the experience in `<Suspense>`:
  it reads the address with `usePathname()`, which suspends for a dynamic segment.
- **The shop's shelf and artists are cached with `use cache`** (`lib/data/catalog.ts`, `artists.ts`): they are
  the stand-in's, read from the app itself, so each instance keeps its own copy (Next.js's guide keeps a remote
  cache for rate-limited or costly sources, and advises against one for what is already fast and local). The
  prerendered pages hold the shelf all the same; the cache's profiles (`cacheLife` in `next.config.ts`) say how
  often they are made again.
- **A soundtrack's trailer alone is cached with `use cache: remote`** (`lib/data/trailers.ts`): YouTube gives a
  key a hundred searches a day, and on a host whose instances come and go a copy in each one's memory would
  spend a search in each. On a host with a shared cache (Vercel's runtime cache) every instance finds the one
  copy; under `next start` and `next dev` it is kept in memory as the rest is. Not seen on a host.
- Release pages export `instant = false`: their content depends on the name in the address, so there is no
  instant shell to validate. Their names come from `generateStaticParams` (the shop's shelf); an address made
  of an id is drawn when it is asked for. The experience then puts the name in the address bar with
  `history.replaceState`, which the router follows (`usePathname` gives the name from then on), so nothing is
  loaded again.
- **How a shelf is narrowed is in its address, and no page waits for the address to be read.** Both shelves
  are prerendered whole. The browser reads the query once, when a page loads on a shelf (`shelfFilters` in
  `components/home/store.ts`, read with `useSyncExternalStore`, whose server snapshot is the whole shelf),
  and writes it back with `history.replaceState` as chips are pressed, which the router follows without
  loading anything. `useSearchParams` is not used: on a prerendered route it leaves everything up to the
  nearest `<Suspense>` to be drawn in the browser, and here that is the whole experience. Without scripts a
  narrowed shelf's address shows the whole shelf.
- **Every page carries the whole shelf**, since the layout's experience draws all of them, so the shelf is sent
  without the albums' tracks and copyright lines (`shelfForPage` in `lib/data/catalog.ts`): with some 3,000
  tracks on it they would be about a megabyte of every page. An album's are asked for when its page or the
  player needs them, from `GET /api/albums/{id}` (`fetchAlbum` in `lib/api/browser.ts`: once an album for a
  visit, and cacheable). An album's own page still names its tracks in its structured data. A song keeps its
  one track (and its single's other sides), and a visitor's library comes with a page of each album's tracks,
  fifty at most, as Spotify sends it; a longer album's others are read with the visitor's token when its list
  is scrolled near them or it is played whole (`GET /api/me/albums/{id}/tracks`, never cached on the server;
  `lib/api/albumTracks.ts` keeps them in the tab for the page's life).
- **A long list comes in a screen at a time.** The rows of a tracklist rise as they are scrolled to; a jump to
  the end of a box of a hundred tracks reaches them all at once, so those already past the top of the screen
  are simply put in place and only the ones in sight are staggered.
- A release that isn't on the shop's shelf (one from a visitor's own library) is drawn in the browser once the
  library has answered; an id nobody has shows "Nothing filed here". Such pages are marked `noindex`. The
  server, which never sees a library, can title such a page only "Album" or "Song", so the browser's tab is
  named in the browser too, in the words the shop's own pages are named in ("Hosono House — Haruomi Hosono — my
  collection"): the release's page renders a `<title>` of its own and keeps it the first in the document's
  head, which is the one a browser reads (`components/detail/Detail.tsx`). It has to be kept there: Next.js
  writes the route's own title in its own time, often after the page is drawn, and until 27 December 2026 that
  one won, so a release opened from the shelf was named "Album — my collection" (one opened by its address was
  named rightly). The page's title goes when the release leaves the page, and the route's own shows again.
- `allowedDevOrigins: ["127.0.0.1"]` in `next.config.ts`: `next dev` serves its scripts to `localhost` only,
  and the Spotify sign-in needs the site opened at the IP.
- Browser scroll restoration is off (said through `ScrollTrigger.clearScrollMemory`, which otherwise turns it
  back on at each refresh); the experience puts every new page at its top itself.
- A route handler's `request.url` names the server (`localhost`) under `next start` and `next dev`, whatever
  address the browser used. The sign-in needs the real one (Spotify tells `localhost` from `127.0.0.1`), so it
  reads the forwarded host instead (`lib/api/origin.ts`).

## Performance and fallbacks

- **Phones first.** The canvas lies in the page and is moved to the screen on each frame it draws, so it stays
  put against the text while a phone scrolls off the main thread (a fixed canvas trails by a frame or two).
- **Nothing is drawn while nothing moves.** A still shelf costs nothing.
- **Two tiers** (`components/three/quality.ts`): pixel ratio capped at 2 or 1.5, covers drawn at 640 or 384 px,
  the maps of a disc's grain, scratches and rings at 1024 or 512 texels, and three or two discs kept alive either
  side of the one in front. `?quality=low|high` forces one.
- **A disc's surfaces are drawn once a stage**, as it is made, and again only if the graphics context is lost:
  three small shaders and the studio's environment map, about 17 MB of the graphics card's memory on the high
  tier and 7 MB on the low. The shelf's stage mirrors nothing else, so it no longer makes the room the player
  mirrors (4 MB of that). The maps' shaders are set compiling before the studio is made, so that where the
  browser compiles side by side they are ready when the studio's are and drawing them waits for nothing: making
  the shelf's stage holds the page 0.94 to 1.1 s on this machine, under the first load's count, against 1.23 to
  1.53 s with the maps compiled after.
- **The player's stage is a second canvas**, over the page, on the same tier. It is made 2.4 s after the first
  load has played, at the browser's next spare moment, or at the first play if that comes sooner, and compiles
  its shaders then, so the first load pays nothing for it and the first change of disc little. It draws only
  while the player is out of its plate (a change of disc, the open sheet) and something moves; lying on its
  plate, the player is the CSS likeness and the canvas is idle. It keeps four covers as textures. The first
  change of disc in a new browser profile still costs a long frame (0.2 to 0.3 s on this machine, while the
  graphics driver builds what it has not seen before), which is why a change is stepped by the frames drawn.
- **No WebGL, or no JavaScript**: the disc in front is drawn flat in CSS, linked to its page, and the pages
  read as plain documents. Without WebGL the player's sheet shows a disc drawn flat where the CD player would
  stand, and the plate keeps its likeness; the music, the queue and every control work the same. Without
  scripts the header keeps its name and its two shelves (the Index needs a script to open, and only a script
  can ask whether the visitor is logged in, so the account is left out), and a `<noscript>` style in `app/layout.tsx` shows what a script would otherwise have
  revealed. On a release's page the artist's name then stands in the middle of its rules, on the dark (the
  picture is asked for by a script), and **Listen** is left out. An album's tracks, which a script asks for,
  are written plainly instead, as the page's last part (`components/detail/PlainTracks.tsx`). That holds for a
  build's prerendered pages; `next dev` streams every page, and shows nothing without scripts.
- **Weight.** With 262 releases on the two shelves a page's HTML is 283 to 498 KB, 32 to 46 KB compressed (the
  albums' shelf 44, an album's page 36, a song's 32, the page of a box of 125 tracks 46, most of it the plain
  list for a browser without scripts); an album's tracks are another 0.6 to 3.2 KB. The stage
  keeps a disc only for the releases near the one in front, and at most 28 covers as textures. A first visit to
  the albums' shelf asks for 17 sleeves (five at 640 px for the discs near the front, twelve small ones for
  the cards below), about 290 KB in all, and 150 KB on the songs' shelf; a release's page asks for four or
  five large ones, 80 to 260 KB. A sleeve is a WebP of 33 KB on average at its large size, and a browser keeps
  it for a day.
- **Keyboard and screen readers**: the shelf is a focusable carousel with its keys announced; the Index, the
  player's sheet and the timeline are operable from the keyboard; the stage itself is hidden from assistive
  technology and the panel beside it carries the words.

## Checks

```bash
npx next typegen && npx tsc --noEmit
npm run lint
npm run build
```

There are no automated tests yet. The site was walked through in a phone-sized headless browser (390×844) on
the stand-in: first load, drag, the Index and its orders, shelf → release → next release → back, Albums ↔ Songs,
playing and pausing, the sheet, the highlights after playing and after a reload, a song's page, an unknown id, a
404, back and forward, reduced motion, and a desktop width, on `next dev` and on the production build. The
sign-in's own routes were checked by hand with a made-up client id, without following the redirect to Spotify:
the address it sends visitors to, the move from `localhost` to `127.0.0.1`, a cancelled sign-in, a state nobody
was given, a `returnTo` on another site, and the refusals of the token, play and logout routes.

The header, the wheel, the loops and the push past a page's end were walked the same way: at 390×844 with
touch and at 1440×900, on `next dev` and on the production build, and again with reduced motion (on `next dev`);
the header was also looked at on a tablet's width (820×1180).
That covered the first load's word and every crossing's, the dot, the header over a dark part of the page, the
Index (opened by resting on it, by a press and from the keyboard; its orders; a row picked on a shelf and on a
release's page; its thumb dragged; a finger and the wheel on its list; Escape, a press outside, the pointer
leaving), what is playing on its own plate, one notch for one disc and the wheel handed back to the page at the
row's end, the loops under the pointer and under the arrow keys, the next disc's loops, its line growing with a
push, a push let go and a push carried through by a finger and by the wheel, and the pages with scripts off
(production build). Two things about that headless browser: it delivers wheel events too slowly for a push to
outlast its own running out, so the wheel's full push was made with events dispatched inside the page; and a
screenshot taken at 2× while a finger is down moves that finger, so those were taken at 1×.

The release page's sections, the cover's edge, the buttons, the Index's label and the row of what is playing
were walked on `next dev` at 390×844 with touch, at 1440×900 and with reduced motion. That covered the header's
items read every frame while the label changes (none moves); the artist and the tracklist on an album and on a
song, on a tablet's width, and with a long name, several artists and no picture put in by hand; the edge at
rest, drawing back with the scroll and still once out of sight, bitten and pushed by a quick pointer, left alone
by a slow one and by a finger, rebuilt after a resize and gone after leaving the page; a button under the
pointer, pressed, focused from the keyboard and under a finger; the player's disc (as the player then was: a
disc on its plate, with loops drawn round it while it played) pressed by a finger, a mouse and the keyboard,
its loops drawn in, redrawn and drawn out, the sheet opened from its text, and the plate stepping aside for the
Index. The label, an album's page, the edge under a scroll, shelf → release → next
release and the player (a phone, a desktop, reduced motion) were walked again on the production build. Two more
things about that headless browser: the edge answers a pointer's speed, so its strokes were dispatched inside
the page, 16 ms apart; and its emulated finger only marks a button as pressed as the tap ends, so a held press
was looked at by forcing that state.

The release page's lengths, its ruled frames and the type scale were first measured against the reference, both
pages read by the same headless browser at 390×844 and at 1440×900: how long each part is, where the rules fall,
and the size of every kind of text. They were then walked on `next dev` at 390×844 with touch, at 1440×900, on a
tablet's width and with reduced motion. That covered an album and a song; names and titles of one, two and three
lines, with accents, and laid again at a narrower width; the rules and the lines written in as they come up;
**Listen** pressed and pressed again, and pressed by a finger from just outside it; an artist with no picture
(the request answered 404 by hand), whose release's cover then stands in; the cover's edge on the new head; shelf
→ release → next release, by a finger and by the wheel; and the shelves, the highlights, the Index, the not-found
page and the player's row and sheet under the new sizes. An album's page (and again with reduced motion), a
song's with a long title, that crossing, **Listen**, the player and the page with scripts off were walked again
on the production build.

The demo shelf of Ryuichi Sakamoto's and Yellow Magic Orchestra's records was walked on the production build
at 390×844 with touch, at 1440×900 and with reduced motion. That covered both shelves (197 and 65 discs), the
Index with every row under its three orders, "Recently added", an album's page with its tracks read in, a box
of 93 tracks (by its first fifty, as it was then shown), a soundtrack with Japanese titles, a song that is a track of an
album and that album's list, a song that stands alone, a title of four lines; playing an album from its page,
from a row of its list, from the shelf and from a card before its tracks had ever been read; the list when its
tracks can't be read (the request refused by hand) and after **Try again**; and an album's page with scripts
off. The snapshot itself was checked by reading the track lists of some twenty well-known records (*Thousand
Knives*, *B-2 Unit*, *Solid State Survivor*, *BGM*, *Technodon*, *async*, *12*…) against what those records
hold.

The sleeves, the names in the addresses and the shelf of whole artists were walked on the production build at
390×844 with touch, at 1440×900, with reduced motion and with scripts off. That covered both shelves and the
cards under them in their sleeves, with no picture missing or broken; a record without a sleeve, in its drawn
cover; a small scan, out of focus on its page; a song in its single's sleeve and one in its album's; an address
by name, and one by id put right in the address bar; shelf → release → back, a song → its album, a release →
the next one, back and forward, and a name nobody has; playing from **Listen**, from a row, from the shelf and
from a card; and listens kept in the browser by the version before this one, whose cards now take their cover
and their page from the shelf. The shelf of whole artists was built and served against a pretend Spotify: a
local script, written from Spotify's reference, that answers the paths this site calls (an artist's albums ten
at a time, an album by itself, twenty at once or that request refused, a 429 now and then, an artist it doesn't
know). It held 268 records of two artists, among them a reissue under the same title, two of one title and
year, a title in Japanese, one with accents, and one with nothing to make a name of. That showed the paging,
the retries, both ways of reading the records, the two shelves filled (206 albums, 62 songs), every name
different, and the fall back to the demo shelf when a read fails.

What a release's page says of a record (its discs, every track of a long one, the advisory marks, what Spotify
withholds, the small print) was walked on the production build at 390×844 with touch, with reduced motion and
at 1440×900, on both shelves. **On the demo shelf**: a box of 93 tracks on eight discs with its tracks held
back by hand (93 empty rows, the first disc named and room kept for seven more), then read (every track, each
disc starting again at 01, the head counting tracks, discs and the runtime, and the list longer only by the
titles that run to a second line); its 72nd track played; a record of two discs, whose list is as long before
its tracks as after but for one such title; a record of one disc and a song that stands alone, which read as
they did; a song with its place on its album; and, at the phone's size only, the two-disc record with scripts
off and the earlier walk of addresses, crossings and playing. **Against the pretend Spotify**, which now also
answers an album's later tracks a page at a time, a track by its id, copyright lines (their sign spelled out,
as a sign, or left off; some long, some with the recording's line alone), barcodes of twelve and thirteen
digits, advisory marks, a track and a whole record withheld from the market, and one album's later tracks
refused: an album with two marked tracks, one withheld (dimmed, not to be pressed) and its small print;
copyright lines of over a hundred characters, which turn under themselves on a phone and stay on the page; a
withheld record (every row dimmed, the sheet saying why); a box of 125 tracks on ten discs, read to its end,
and a jump to that end with its last rows in place; the album whose later tracks were refused (its first
fifty, the list saying so, no runtime); songs listed by id (their place on the album, their recording code,
one on a second disc, one withheld); and a single of three tracks, listed as one.

The first load was studied on the reference before it was written here: its script was read through, and its
page recorded a frame at a time in the same headless browser, at 390×844 with touch and at 1440×900 (and one of
its release pages, which has no count). A recording is the screen as it was drawn, with the place of the count,
the width of each of its cells and the figure on each drum read on every frame. This site's production build
was recorded the same way, on the machine's own graphics card for true speed and under software rendering:
the albums' shelf at 390×844 with touch and at 1440×900, and the songs' at 390×844, from the nought to the
written page (the mark 0.83 s into the count, or 1.1 s in the one run whose first frame was held up for a
quarter of a second; 100 at 3.1 to 3.4 s; the count gone at 4.6 to 4.9 s; the count starts where the
reference's does, to a pixel on the wide screen, takes the same way round the disc and ends in the middle,
over it); a release's page opened directly, an album's at 390×844 and a song's at 1440×900 (no count, the
header's word, the disc turned in); reduced motion at 390×844 (no count); a browser that can't say when a
shader is compiled (the extension hidden by hand: the stage waits for its shaders as it is made, and the count
then runs as it should); a window turned on its side, and one made smaller, while the count was going; both
shelves and an album's page with scripts off (nothing of the count, the page there to read); and one first
load on `next dev`, whose console stayed clean. A CPU profile and the browser's own record of long frames
showed what the count had to live with. Before the stage compiled its shaders ahead, the frame that first
showed a disc stopped the page for 2.7 s in the middle of the count on this machine (Intel graphics through
Direct3D; the reference stops for about 2 s at the same point); now they compile in about a second, under the
nought and the first of the mark, and the longest gap between two frames of the count was 0.27 s, at its very
first frame (the page starting up), and 0.15 s after that. Under software rendering the stage's first frames
stop the page for seconds whatever is done: the count waited for them at its nought (3.9 s of the 4 s it will
wait) and then ran the same way, slowly.
The earlier walks of the addresses and crossings, of the shelves, the Index, the release pages and playing,
and of what a release's page says were run again at the phone's size, and passed. Not run: a real phone or
tablet, Safari or Firefox, and a slow network.

The CD player and the order of play were walked on `next dev` and on the production build, at 390×844 with
touch and at 1440×900, each change of disc recorded a frame at a time and the frames looked through. That
covered a release played from the shelf (its disc leaving its place, dropping back behind the player, coming
over the lid and down), from its own page, and from a row of its tracklist; the next track of the same release
(nothing moves, and the player stays on its plate); another release (one disc out, the other in); the same
inside the open sheet (one out to the right along the lid, one in from the left); the disc taken out by the
plate's cross and by **Eject**; the plate's likeness giving way to the 3D player and taking its place again;
and, at the phone's size, the same with reduced motion (the disc simply there, or gone). The order of play was
walked on the demo shelf by a script that presses and reads the page (a phone, a desktop, reduced motion): a
track and a whole album queued and the words that say so, the sheet's two panes, the queue playing first and
the album going on from where it was, **Back** early and late in a track, shuffle on and off, the three
repeats, three tracks queued, one taken out, the queue cleared, a row pressed, and Eject. The disc's way was
also tried by itself: the project's own route (`components/three/deckRoute.ts`) run from a grid of starting
points on and around the screen, in and out of the player as it stands over its plate and in the sheet, on a
phone's screen and a desktop's. Of 58,352 runs none brought a disc within 0.04 of its radius of the open lid
or of the box. With WebGL turned off (production build, 390×844) the plate, the sheet with its flat disc,
playing and Eject worked the same.

The three routes that give Spotify's player its orders, and the one that reads its queue, were checked against
a pretend Spotify: this time a script loaded into the server's own process (production build) that answers for
Spotify's two addresses, so that nothing left the machine, with a made-up session. That covered a request from
another site (403); a body that isn't JSON, a device, a track or a state that doesn't fit, and more than
thirty tracks (400, each a problem document); nobody signed in (401); three tracks queued as three requests in
their order, shuffle on and off, the three repeats, and the queue read back (thirty tracks at most, what isn't
a track left out, never cached); Spotify's refusals (not Premium, no device, slow down, a failure) passed on
in this site's own words, each asked once and never tried again; and a refusal part of the way through a list
(what was added before it is counted, the rest not sent). That shows what these routes do with Spotify's
answers as its reference describes them, not what Spotify does.

The head's write-in and the next title's travel were studied on the reference first: one of its release pages
recorded a frame at a time in the same headless browser, at 390×844 with touch and at 1440×900, with the place
of every revealed thing read on each frame (when each line, rule, mark and button begins and ends; where the
next title's lines stand as the page is scrolled to its end, pushed on, and let go). On a phone with touch the
reference keeps that title as one still block; here it parts on a phone as well. This site was then measured
the same way on `next dev` and on the production build, at both sizes. That covered titles of three lines, of
two, and of one word (which stays put); the lines 0.6 of their way out at the page's end, the rest of it with
a push, and back when the push is let go; a push carried through by a finger and by the wheel, and the next
page's own title starting in the middle; the head's lines and rules, and on the wide screen its corner marks
and its button, against `MOTION.detail`, to within a frame; the head leaving; nothing left on a button once it
stands; and reduced motion (the head simply written, the lines at their places from the start).
The earlier walks were then run again on the production build, and passed: the addresses and crossings (a
phone, a desktop, reduced motion), and at the phone's size the shelves, the Index, the release pages and
playing, and what a release's page says.

The orders, the narrowing of a shelf and Find were checked in three ways. The rules themselves
(`lib/music/sort.ts`, `filter.ts`, `credits.ts`) were run outside a browser on the demo shelf's 197 albums and
65 songs: every order both ways holds every record once, under headings that start where they say and never
come twice; every pair of answers, and 4,000 presses of chips at random on each shelf, left something on the
shelf (37 of them on the albums and 89 on the songs made another answer give way); what an address says is
read and written back with the rest of the address untouched, and what isn't an answer is dropped. A made-up
library went through the same rules for what the demo shelf has none of: titles that begin with a sign, a
figure, Ø, Æ, Þ or ß, in Greek and in Japanese, and singers whose names are filed alike. Then a script
walked the production build at 390×844 with touch, the same with reduced motion, and at 1440×900, pressing
and reading the page: the five orders and each turned round, with what is kept of them; a heading bringing
its first record round; chips, their numbers, the faint ones, the header's count and the shelf's label and
cross; the address as it changes, a reload of it, and one that asks for what the shelf doesn't have; a release
opened from a narrowed shelf, the next one after it, that page reloaded, and back; each shelf keeping its
own; the disc in front staying, and the nearest taking its place when it goes; the cross; and Find (rows
found, nothing found, Escape, Enter, opened again). The row dealt again was recorded a frame at a time on a
phone and a desktop and the frames looked through. A release the narrowed shelf doesn't hold was walked too
(a song's album, from the song's page), and the new parts of the Index from the keyboard alone at 1440×900.
A visitor's library was pretended in the browser: a build made with a client id and no secret, so that the
page asks for a library and nothing is asked of Spotify, and the answer of `GET /api/me/library` given by the
script (twelve albums of three singers, five songs with no day of adding). That showed the library in the
order it was added with nothing chosen, its own chips, a shelf without such days offered four orders, an
address naming one of the library's own singers still asking when the library answered, signing out letting
go of what the shop's shelf can't answer, a record of the library opened from the narrowed shelf, and one of
the shop's opened beside it. That walk ran before the last changes to the headings and the header; those
were checked on the demo shelf after. Two faults older than this work turned up and were put right: with
reduced motion the Index's plate still grew open (its open state's own pace outranked the reduced one), and
on a phone a tap on the dimmed disc beside the open Index shut the Index and opened the disc as well. The
earlier walks (addresses and crossings at both sizes; the shelves, the Index, the release pages and playing,
the queue, the CD player, reduced motion and no WebGL at the phone's size) were run again on the final build,
and passed. Not run: a real phone or tablet, Safari or Firefox, a screen reader, and a library read from
Spotify.

**Logging in to listen** was walked at 390×844 with touch, with reduced motion too, and at 1440×900, on a
production build whose server was answered by a pretend Spotify (nothing left the machine): the app's
settings made up, six albums and three songs of the demo shelf dressed as Spotify's, and a visitor whose
library is empty. Spotify's sign-in page was stood in for by the browser script, which read the address the
site sent the visitor to (the client id, `response_type=code`, an S256 challenge, the scopes that play, the
callback at `127.0.0.1`) and sent them straight back with a code. That showed **Log in to listen** on both
shelves, on the artist's picture and in a release's head, each linking to the sign-in with its record's page
to come back to (the one on the artist's picture was followed there and back); no **Add to queue**; the
Index's **Log in**; a row of the tracklist opening the sheet on the same offer; the site's own callback
exchanging the code without the secret (the pretend Spotify noted what it was asked), the toast, **Listen**
and **Add to queue** back once logged in, **Log out**, and the offer back after it. Playing itself was not
tried there: it needs Spotify's player script, which the walk refused. The name on the artist's picture kept
clear of the longer button at both sizes. A build with a made-up client id and nothing else (the demo shelf,
logging in on) kept **Play**, the queue button and **Listen**, and played without asking anyone to log in; the
earlier walks on the demo shelf were run again on the final build. Not run: Spotify's real sign-in page and an
account logging in for real.

**The header's word and the shelf's foot** were measured on the production build at 390×844 with touch (with
reduced motion too) and at 1440×900, every frame of a crossing: the shop's name kept its place through the first
load's word and through a crossing's, and the dock's plate kept its width; the shelf's foot kept its line as
something started playing, the player's plate clear of the hint and the buttons and Play still what a press
there reaches, also at 992, 1024 and 1180 px wide (with **Pause** showing). Without scripts the header still
shows its two links. The header held still while the Index opened and shut, and the earlier walks (the Index
and its filters at both sizes and from the keyboard, the tap beside it, addresses and crossings, the shelves,
playing and the queue, the CD player, reduced motion and no WebGL) passed again.

**The discs' print and their data side** were compared with the reference's discs at 1440×900, face on and
turned, and walked on the production build at 390×844 with touch (with reduced motion too, and on the low tier)
and at 1440×900, on this machine's graphics card (Intel Arc, through Direct3D 11). The print's whites read
silver-grey as the reference's do (121 to 145 here against its 118 to 152), its highlights pass over it without
glitter, and the data side is dark, its colour turning from green to maroon with the angle, its rings faint (on
the low tier too). A disc flown into the CD player and out again keeps its marks, and a graphics context lost
and given back draws the same faces again (both stages); the CD player's walk and the earlier walks passed.
Making the shelf's stage holds the page 0.94 to 1.1 s, under the first load's count, and the player's 0.38 to
0.54 s, 2.4 s after the first load. Under SwiftShader (no graphics card) making the player's stage holds the
page about 5 s, most of it its shaders. There one of the earlier walks failed to press the 72nd row of a box's
tracklist in two runs out of three; the cause was the reveals (copy cut into lines, below). Not seen: other
graphics cards, and real phones.

**The page's scrollbar** was walked on the production build at 390×844 with touch (with reduced motion too) and
at 1440×900, on a box of 93 tracks and on the albums' shelf. The browser's own took no room, the track and thumb
were the Index's colours, the thumb was the window's share of the page and followed a smooth scroll to within a
pixel, a drag scrolled the page as far in proportion (40 px of thumb from a 24 px finger on the phone), a press
on the track brought the thumb there, and opening the Index hid it and left the page as wide as it was. On the
phone it was hidden at rest, there while the page moved and gone again after. At first a finger on it went to
the add-to-queue button beside it, and the page scrolled instead: Chrome hands a touch to a nearby element that
answers a tap when what is under the finger does not, and a style that hangs on `:active` makes the scrollbar
answer. With it the drag held, also after the page had been swiped. Not tried: a real phone, Safari and Firefox.

**Copy cut into lines** (a release's title, the artist's summary, the tracklist's heading, the shelf's title and
the Highlights' heading) was measured on every frame in development at 390×844 with touch and at 1440×900, and
again on the production build at 390×844. In the last frame it was cut and the first after it was put back
together, each line of text, the block and the block after it stood where they had been, to a hundredth of a
pixel; the title's reveal, recorded with and without the change, showed every line whole in its mask. Before,
each line after the first stood 0.14em too low while cut, so what came below a block of two lines or more dropped
as it was cut and rose again as it was put back (5 px under a release's title, 7 under the artist's summary), and
the walk that presses the 72nd row of a box's tracklist missed it in two runs out of three. It passed three of
three, and the earlier walks passed again. Chrome's layout-shift record still lists a release's title once, as it
is put back: the rect it gives the title grows 6 px upward to take in the full height of its type, which is taller
than the heading's tight lines, though no letter and no box moves. With reduced motion nothing is cut. Not tried:
Safari and Firefox, and real phones.

**Spotify's quota, and a build that reads the shelf once** (25 December 2026). Once Spotify answered the app, a
build read the real shelf (133 records of Ryuichi Sakamoto's and 30 of Yellow Magic Orchestra's in VN) in seven
processes, each for itself: 198 requests, 87 of them for albums twenty at a time. Partway through, Spotify
refused albums and artists with 429 `QUOTA_EXCEEDED` and a `Retry-After` of a day (an artist's list of records
still answered); the build tried each refusal three times, served the demo shelf and passed. Against the pretend
Spotify, now counting a quota as Spotify does (an item per record, shared by every process), a build in its
default four processes read a shelf of 262 records four times (1,068 items), and in one process once (267).
With the quota run out partway, Spotify was asked once and not again: one refusal, no retry, nothing more for
albums, the demo shelf served, the build passed. With a short refusal every seventh request (`Retry-After: 1`)
each was waited out for its second, and the shelf was built whole. Then the demo shelf was built with the app's
id kept and no shelf set, asking nothing of Spotify, and the sign-in walk passed on it at 390×844 with touch.
Not run since: a build from the real Spotify, which waits for the quota to come back.

**Spotify's answers kept on disk, and a signed-in visitor on the demo shelf** (25 December 2026). Against the
pretend Spotify (262 records of two artists, one process): a first build read the shelf once (267 items) and
kept its 47 answers; a second asked for nothing but the app's token and built the same 262 records; with the
answers two days old and every read refused, they stood in and the shelf was built whole, with three lines in the
log; two days old with Spotify answering, the shelf was read again and every answer replaced; eight days old and
refused, they were deleted at the first read, and the build served the demo shelf and passed. Builds had also
been leaving each answer in `.next/cache/fetch-cache` (Next.js does so while it prerenders), under a key with the
token in it, so that no later build read them and nothing deleted them: 763 were there, 93 of them Spotify's own
from that day's build. They were deleted, requests to Spotify are now `no-store`, and no build since has left
one. Then a visitor signed in with nothing saved, the pretend Spotify answering the sign-in (the trip to
Spotify's page stopped in the browser and sent back with a pretend code, Spotify's player script kept from
loading), at 390×844 with touch, with reduced motion and at 1440×900: the demo shelf stayed, the page's foot said
it was a demo, the console said why Spotify's player wasn't ready, and the first demo record played said what
plays it, at the head of the screen, over nothing that can be pressed, for 6.0 s by the page's clock (in front of
the "Logged in" word when the two met); the next track said nothing. The sign-in walk passed signed out as
before, and the demo shelf was built again with the app's id, asking Spotify nothing.

**The name, the account in the header, and what a deployment needs** (25 December 2026). On a build of the
demo shelf with the app's id, asking Spotify nothing, at 390×844 with touch, at 1440×900, 320 and 992 wide, and
with reduced motion: the header's account said "Checking…" while the library was asked, then "Not logged in"
with **Log in**, or for a pretend visitor with a long name that name, cut short by an ellipsis, with **Log out**;
no box in the header moved as its words changed (the shelves' links come back from the loading word as they
always have, and stand still with reduced motion). On a phone it shares the dock's top row with the shop's
name, clear of it, with the shelves and the Index below; on a wide screen it is the row's last item, clear, and
its plate dropped from the top of the screen under a resting pointer, with the Index open (meeting the Index's
plate) and under the keyboard, its words light over a dark part of a page as the header's are. The footer's
mark, "my collection", fits its line at every width (334 of 351 px at 390). A fault made on purpose in the
browser brought up the error page, with nothing of the fault on it and the `[page]` line in the console, and
**Try again** brought the shop back in the same page. Against the pretend Spotify, at 390×844, with reduced
motion and at 1440×900: **Log in** in the header went to Spotify's sign-in and came back named, saying "Logged
in with Spotify."; **Log out** left no cookie; a sign-in cancelled at Spotify said so; an account Spotify
refuses (403 on `/me`) was logged out, its cookies cleared, and told why, never "Logged in". Every answer of
the server carried `nosniff`, a `Referrer-Policy`, `X-Frame-Options: DENY` and `frame-ancestors 'none'`, and
none said `X-Powered-By`. With the pretend Spotify serving a shelf of two artists, `GET /api/artists/{id}`
answered those artists for anyone (Spotify asked once each, then the cache), refused without a login an id the
shelf doesn't credit (Spotify not asked), and asked with the visitor's token when there was one. The earlier
walks (the filters, the keys, the queue, the pages' names, reduced motion, no WebGL, the footers, the header
held still as the Index opens, scrolling, the disc and the deck) passed again on the last build. Every build
passed, and warned that `NEXT_PUBLIC_SITE_URL` was not set. Not run: a real account refused by Spotify, the
root layout's error page (`app/global-error.tsx`, which only a fault in the layout itself brings up), real
phones, Safari and Firefox, and a deployment.

**The login cookies' new names** (26 December 2026). The cookies that keep a visitor logged in are now named
after the shop: `mc_at`, `mc_rt` and `mc_pkce` (they were `bs_…`). A browser logged in before then was logged
out once; nothing reads the old cookies, and they run out by themselves (the refresh token's within 60 days). On
a build of the demo shelf, against the pretend Spotify, at 390×844 with touch, with reduced motion and at
1440×900: while Spotify's sign-in was open the browser held `mc_pkce`, `httpOnly`, for `/api/auth` alone; back
on the site it held `mc_at` and `mc_rt`, `httpOnly` and `SameSite=Lax`, the refresh token's for 60 days, and
`mc_pkce` was gone; after **Log out**, and after an account Spotify refuses, it held none of them, and never a
cookie named `bs_`. Asked directly, the server turned `mc_rt` alone into a new `mc_at`, handed Spotify's player
its token from `mc_at` and asked Spotify for an artist with it, and took the old cookies alone for a visitor who
isn't logged in, asking Spotify nothing. The signed-in walk of the demo shelf passed again.

**The player after a page sits idle, and the owner's Premium** (26 December 2026). The owner reported that
after switching to a second app, made under an account just given Premium, play was refused with the Premium
notice and **Open in Spotify** for about half an hour, then worked; and that after the page had sat open unused,
play said "Cannot perform operation; no list was loaded." until a reload. On a build of the demo shelf, against a
pretend Spotify (the site's routes ran; nothing reached Spotify) and a stand-in for Spotify's player script, at
390×844 with touch, with reduced motion and at 1440×900, all 50 checks passed in each. A record paused and then
forgotten by Spotify started again from where it was (1.7 s in) on the same device, with no notice; so did one
whose playing another device had taken. A connection that dropped and came back kept the same player, and
another record played on it too: the tab was one device, where before it became two. A player that never came
back was replaced after 8.3 s, and the old one disconnected. A player that said it held the record but didn't
said "Spotify had let go of this in the meantime. Press play to start it again.", and **Try again** played it;
**Next** with nothing loaded said the same, and play then played. A player that never said what it held was
started again after 1.5 s (2.0 s from the press). A device Spotify no longer knew said "Spotify lost sight of this
tab. Press play again.", and that press played on a new player, with no reload. Spotify's 403 for the owner's
Premium, in plain text as Spotify sent it and as JSON, said "Spotify isn't letting this shop play yet…" with
**Open in Spotify**; the same 403 to the library left the visitor logged in, cookie kept, on the shop's shelves,
with "Spotify isn't letting this shop show your library yet…". The listener's own plan, another app's tokens and
an account Spotify refuses went as before. No notice or toast carried Spotify's own words; the console had them
(`[player]`). The sign-in walks and the signed-in demo walk passed again, and the typecheck, the lint and the
build. Not run: Spotify's own player script, and a real app or account. Whether that script connects again by
itself after a drop, with which id, and what it says it holds after a long while unused, Spotify's reference
doesn't say: the stand-in assumed it (`docs/api.md`, "Playing").

**The shop's shelf without Spotify** (26 December 2026). The owner asked that the page a visitor sees before
logging in stop asking Spotify for the shop's albums and songs: the development server's log showed that read
refused on every page it made (429, then 401 to the app's own token). The shelf is now the stand-in's for
everyone, and the app's own token, Spotify's answers kept on disk and the settings for a shelf of Spotify's are
gone (`docs/api.md`, "Status"). With the real `.env.local` (its client id, and the old secret and shelf settings,
which nothing reads now), a build made its 282 pages, in 21 processes, while a preload that refuses anything
bound for Spotify, loaded in all 17 of the build's processes and in the server's two, noted no request. Signed
out, on that build, at 390×844 with touch, at 1440×900 and with reduced motion: both shelves were the demo shelf
(01 / 197, 01 / 65) with **Log in** in the header; nothing asked to log in to listen; **Play** put a demo record
on the plate with no notice; an album's page said **Listen** and had its tracks and its artist; the page's foot
said the shelf is a demo; the browser asked no host but the site, and the console was clean. Asked directly,
the pages answered in 0.04 to 0.08 s, the stand-in's artist came public and cached, a Spotify artist's id
without a login was refused (401 `SIGNED_OUT`) with Spotify not asked, and the box of 125 tracks came whole. The
development server, restarted by the change, logged no refused read; its pages took 2 to 3 s there as they had
before, so the reads were not what made them slow. Against the pretend Spotify, the sign-in walks (the header's
account at three sizes, a signed-in visitor on the demo shelf) and the player's walk after a page sits idle (its
50 checks at three sizes) passed again, and the pretend Spotify was asked only for the visitor (their sign-in, a
refresh, and reads and commands with their token), never for the app's own token or a shelf. The typecheck,
the lint and the build passed. Not run: Spotify itself, and a real sign-in or play.

**The records' own login buttons, and names from titles, removed** (26 December 2026). With the shop's shelf
the stand-in's, a visitor who hasn't logged in is shown no record that Spotify plays, so the **Log in to listen**
that took the place of **Play** on the shelf, in a release's head and on the artist's picture (and of **Add to
queue** under the tracklist's heading) could no longer show. It is gone (`Shop.signInFor`); the player's sheet
keeps its own, for a login that lapses. `lib/music/slug.ts` no longer names a release by its title or tells two of
one title apart by their years: a release's name is its stand-in id without the prefix, as it already was for
every record on the shelf (`slugify` stays, for the filters). Run over the stand-in's 197 albums and 65 songs, the
old rules and the new gave every release the same name, and the new build's sitemap lists exactly those 262. On
that build (the real `.env.local`, and the preload that refuses anything bound for Spotify, which noted no
request), signed out, at 390×844 with touch, at 1440×900 and with reduced motion, all 29 checks passed in each:
both shelves offered **Play** and the queue; an album's page had **Play album** in its head on a wide screen,
**Listen** on the artist's picture, **Add to queue** under the tracklist's heading, and no link to the sign-in but
the header's **Log in**; its play button played its first track with no notice, and **Add to queue** then queued
its eight; a song's page opened by its name, and an album's address made of its id opened the album and then gave
its name. Against the pretend Spotify, the sign-in walks (27 checks at three sizes, 15 for a signed-in visitor)
and the player's walk after a page sits idle (50 at three sizes) passed again, asking it only for the visitor. The
development server took each change without an error. The typecheck, the lint and the build passed. Not run:
Spotify itself.

**The sheet's words for a site with no Spotify app, removed** (26 December 2026). The player's sheet had words of
its own for a Spotify record pressed while no Spotify app is set up: "This shelf plays through Spotify, and no
Spotify app is set up for this site yet." With no app nobody can log in, so every record is the stand-in's, and
the history kept in the browser is read from that shelf: nothing could show those words, and they are gone. The
sheet now always says what the player says; its **Log in to listen** still shows only when an app is set up
(without one the sign-in answers 503). On the new build (the real `.env.local`, and the preload that refuses
anything bound for Spotify, which noted no request), at 390×844 with touch, at 1440×900 and with reduced motion:
signed out, the 29 checks passed again; against the pretend Spotify, a login that lapsed between two records (its
cookie taken away) had the second record's start refused (401 `SIGNED_OUT`), and the sheet said "Your Spotify
session has ended. Log in again to keep listening." with **Log in to listen**, back to the page (its sign-in
address made, Spotify not asked), and **Open in Spotify** (9 checks); the player's walk after a page sits idle (50
checks) passed again, asking the pretend Spotify only for the visitor. The development server took the change
without an error. The typecheck, the lint and the build passed. Not run: Spotify itself.

**The queue kept by the page, for Spotify too** (27 December 2026). The owner asked that the queue could be
emptied, and an album or one track taken out of it, and that what the page shows of it never differ from what
Spotify plays. Spotify's Web API adds to its queue, a track a request, and reads it, but can't take from it,
empty it or reorder it (its reference and its developer forum, read on 26 December 2026). So the page keeps the
queue and gives Spotify its first track only, the next when that comes on; a track taken out once Spotify has
it is passed over when it comes on, with the sound off (`docs/api.md`, "Playing"). The same reading of Spotify's
list now shows a track queued in another of the visitor's apps as queued rather than as the album's, a track the
page didn't ask for as itself, the album's own rest after a new record is played, and none of the repeats
Spotify pads a short list with. A browser walk drove the page against a stand-in for Spotify's player that keeps
a queue as Spotify's does (a track a request, played first, never taken from, a short list padded, and in one
case emptied by a play), the site's own play and queue routes answering through the pretend Spotify on the
server. At 390×844 with touch, at 1440×900 and with reduced motion, its 59 checks passed in each: an album
queued stood under its name, numbered, with a cross for it and for each track, and Spotify was given one track
at a time; a track taken out before Spotify had it was never sent, and one taken out after was passed over, the
sound off before it came on or within the moment it did, its name never on the plate; the album taken out
whole, a song taken out alone and **Clear**; a track queued in another app listed first, as Spotify plays it,
and taken out; a track from elsewhere named as itself, "Playing from Spotify", with no page; another record
played with the queue kept, and its first given again when the play emptied Spotify's queue; **Next** and
**Back** past a track taken out; the plate's cross dropping the queue; and the demo shelf's queue, with its
groups, crosses, **Clear** and rows that play. The page's console had only the warning expected, when the play
emptied Spotify's queue. On the same build, the walks from before passed again: the player after a page sits
idle (50 checks at three sizes), a login that lapses (9), the signed-out shelf (29 at two sizes, the preload
that refuses anything bound for Spotify noting no request) and the sign-in (27 for the header's account, 15
for a signed-in visitor, the pretend Spotify asked only for the visitor). The typecheck, the lint and the build
(282 pages, that preload loaded 18 times over and noting no request) passed. Not run: Spotify
itself. Only it can show whether a play empties its queue (the page copes with both), whether its player says
so when its queue changes (the stand-in does; the sheet, open, reads the list itself), how its **Back** treats
a track passed over, and how much of one is heard when it comes on unannounced over a real connection. Were
Spotify's list to leave out a queued track it holds, twice in a row, the page would give it again, and it
would play twice.

**The queue kept through another choice, and Play next** (27 December 2026). The owner reported that, with the
queue playing, choosing another song made the queue's songs give way to tracks nobody had asked for, and asked
that a press could queue to play next as well as at the end. A walk against the build of the day before
reproduced it at 390×844 (10 checks failed), with a stand-in for Spotify's player whose queue a new play
empties and which goes on, after a song, with picks of its own: once a song (or an album's last track) had been
chosen, the page never gave Spotify the queue's next again, because with nothing of an album to come it could
not tell where the queue ended in Spotify's list and so decided nothing; the picks then played, and the sheet
listed them as what came next. The page now counts what it gave Spotify against the whole list where it can't
tell, reads that list whenever anything but the queue's first comes on while Spotify holds a track of the queue,
gives the queue's next again when two reads miss it, and lists none of Spotify's picks: the sheet says "Then
Spotify's own picks." (`docs/api.md`, "Playing"). A shelf's **+** and a row's now ask **Play next** or **Add to
queue**, and a tracklist's head has a button for each; with Spotify, what is to play next is given to it at
once, and the track it had before is passed over when it comes on and given again in its turn. The walk of the
day before, grown to 100 checks, passed at 390×844 with touch, at 1440×900 and with reduced motion: the three
cases above (the play emptying Spotify's queue or keeping it, a song chosen on the shelf or the album's last
track in the sheet), in each of which the queue's next played after the track chosen and no pick was listed or
played; an album and a song put to play next ahead of a queued album, Spotify given the new first, the old one
passed over unheard and unshown, then given again and played in its turn; the choice standing beside the button
that opened it, on the screen, going to another row's button and shut by the same one, by a drag or a wheel
that turns the shelf; the demo shelf's queue in the order asked; and everything the walk held before. A probe
at both sizes added that Escape and a scroll shut the choice, and that the keyboard alone opens it, reaches its
two buttons and chooses, the focus going back to the button. The page's console had only the warning expected
where a play emptied Spotify's queue. On the same build the walks from before passed again: the player after a
page sits idle (50 checks at three sizes), a login that lapses (9), the signed-out shelf (29 at two sizes, now
looking for both buttons under a tracklist's heading; the preload that refuses anything bound for Spotify noted
no request) and the sign-in (27 for the header's account, 15 for a signed-in visitor, the pretend Spotify asked
only for the visitor). The typecheck, the lint and the build (282 pages, that preload loaded 17 times over and
noting no request) passed. Not run: Spotify itself. Whether a new play empties its queue is still not known
(the page copes with both, and the stand-in was run both ways); that its player in the browser goes on with
picks of its own is taken from the owner's report and from what its apps do, not from its reference, which says
nothing of it; and how much is heard of a track passed over because another was put before it depends on a real
connection, as it does for one taken out.

**Spotify's other devices, and what its player won't do** (27 December 2026). The owner asked that the player use
everything Spotify's player offers a Premium account's app, what was already here included. Its reference was read
again for all of it, the Web Playback SDK's and each of the player's commands (`docs/api.md`, "Read on 27 December
2026"), and what was missing was added: the visitor's other devices and a move of the music to one (Spotify
Connect), the page then following that device and sending it what is pressed here; music taken over in another of
the visitor's apps, followed the same way; what Spotify says it won't do just now, not offered, and a refusal said
in passing; the volume read back from the player, and its cell not offered where a page can't set it; a podcast's
episode and an advertisement, shown as what they are; and what another app starts on this device, named as
Spotify's. Saving a record to the visitor's library is left out: it needs a scope the login doesn't ask for
(`docs/api.md`, "What of Spotify's player the site doesn't use"). A browser walk drove the page against the
stand-in for Spotify's player and a pretend Spotify on the server that keeps a visitor's devices as the reference
describes them: a phone, speakers, one that takes no commands from other apps, one with nothing to ask for it by,
one that goes away, each with its own volume. Its 238 checks passed at 390×844 with touch and with reduced motion,
and its 233 at 1440×900 (there the first run failed one, the walk's own: it allowed a drag of the volume five
requests, and a drag that took longer under load made six, a quarter of a second apart as meant; the limit now
follows the drag's length). They showed: the devices listed over the foot's cell, on the screen and on one foot
however long the list, this browser first and marked, a device that can't be chosen listed and never asked for,
and nothing of the sheet moving for it; with no other device open, how one comes to be there, and a list that
can't be read saying so; a move to the phone asked once, "Now on Pretend Phone.", the sheet and the plate saying
where, and the music never shown as stopped on the way; then pause, play, next, back, a place in the track,
shuffle, repeat and the volume each sent to the phone and none to the tab's own player, the phone asked what it is
doing every few seconds and no more; the music brought back to the tab; a take-over in another app followed by
itself, and one paused there not followed; a device that went away shown paused and said ("Kitchen is no longer
there. Press play to listen here."), play then starting here from about where it was; "Spotify won't do that just
now." for what it refuses in passing, the device left alone for a while when Spotify asks the page to slow down,
and the refusal for an account without Premium explained in the sheet; back, next, the timeline, shuffle and
repeat not offered where Spotify's player says it won't, and repeat going past the kind it refuses; the volume as
another app set it, a followed device's own, and no cell for the sound where a device's volume isn't to be set or
an iPhone's player doesn't take it; something started elsewhere on this device named "Playing from Spotify", with
Spotify's own list after it; an episode and an advertisement named as such, an advertisement with no going on,
back or about in it, and neither written among what was listened to; another record and the queue given to the
device that is followed, a track at a time; and **Eject** or a demo record pausing that device first. On the same
build the walks from before passed again: the queue's (100 checks at the three settings; a row for a queued track
is now a button that only explains, as the next entry says), the player after a page sits idle (50 at the three)
and the signed-out shelf (29 at two sizes, the preload that refuses anything bound for Spotify noting no request);
the sign-in's are under the next entry. The typecheck, the lint and the build passed. Not run: Spotify itself, a
second real device and a real iPhone. The stand-in follows Spotify's reference; only Spotify can show how soon its
own player lets go of music moved away (the walk ran it letting go at once and late), what it says it won't do and
when, how a real phone's volume reads, and how long a move takes over a real connection.

**A song's words, a light behind the player, a pressed row, and more pictures** (27 December 2026). The owner
asked for the short video Spotify shows behind a song, for lyrics that follow the song, for a sign that a row of
the queue was pressed, and for more of a record's pictures on its page. Spotify gives an app neither that video
(its "Canvas") nor lyrics, and has one picture of a record and none of a track (`docs/api.md`, "Read on 27
December 2026"). So the sheet has a light of its own, made of the cover's colours; the words are LRCLIB's, read by
the site's server; a pressed row is lit at the list's head; and a release's page shows its cover whole and, for
the stand-in's records, the scans there are of its back, its disc and its booklet, for Spotify's, each artist it
credits ("The player" and "A release's page" above). A browser walk drove all four against the stand-in for
Spotify's player and a pretend LRCLIB on the server whose words were invented: no request left the machine and no
real lyrics were read. Its 116 checks passed at 390×844 with touch and with reduced motion, and its 112 at
1440×900. The words: nothing asked of LRCLIB until they were asked for; shown where the CD player stood, nothing
of the sheet moving for them; all 38 lines, a stretch without singing as one; "Words from LRCLIB, not from
Spotify"; LRCLIB asked once, for that recording, and told the site's name, version and address and nothing of the
visitor; the site's own answer `private`; the line being sung lit, what was sung fainter and what is to come
fainter still, and kept at the same height as the words moved under it; moved by hand, left where they were put
while the song went on, then following again; a press on a line going to it, Spotify's player asked for that
place; the CD player given its place back. Words nobody timed were shown as they are and said so; an instrumental
and a song LRCLIB doesn't have said so (asked for by its recording, then by its title); a failure was said, with
**Try again**, and kept by nobody; a title marked "- Remastered 2011" was searched without the mark and the
recording nearest in length taken; a wait LRCLIB asked for was kept; a second visit was answered from what the
server keeps, LRCLIB not asked; and a visitor not logged in (401), a request with no title, a name too long or no
length (400) were refused without LRCLIB being asked. The light: nothing drawn while the sheet is shut; a picture
of 48 by 80 stretched over the sheet in the cover's colours, moving while the music plays, holding and drawing
nothing when paused, and standing still with reduced motion (three strokes, and no more); gone under the queue on
a phone and ending where the queue begins on a wide screen; another record's colours for another record; the same
on the demo shelf, where the words' cell is there and can't be pressed. The pressed row: the track named at the
list's head within a third of a second and lit for about a second, a light plate under dark ink (with reduced
motion there and then not, without rising), its bars waiting until it plays; the list back at its head and the row
where the row before it was; pressed again, lit again; a track that came on by itself not lit; and a queued row
answering "Spotify plays this in its turn: it can’t be sent straight to a track in its queue." with nothing else
changing. The pictures: every frame there before any picture had come, the cover first, then the scans, counted
and numbered, each the file the shelf lists, whole in a square frame, nothing under them moving as they came;
"Scans from the Cover Art Archive"; a row to thumb along on a phone, the page no wider for it; a record with only
its cover claiming no scans; a song showing its own scans and its album's sleeve, which leads to the album; each
record under "Also on the shelf" with its sleeve; and for a record of Spotify's, the cover leading to it on
Spotify and a frame for each artist before any was read, their pictures leading to them on Spotify, one that
Spotify has no picture of keeping its frame ("No picture"). Between runs the walk's own mistakes were put right
(it had taken a cell's padding beyond the foot's edge for a cell off the foot, read the colours before any line
was sung, compared a centred title's width between two tracks, and compared a still canvas with its first reading,
which Chrome changes by a step in a few values as it moves the canvas to memory), and each run now names its
tracks its own way, since a second run found the first one's words kept by the server, as they are meant to be. On
a build made with `LYRICS=off` (9 checks at both sizes) the foot had no cell for the words and the page nothing of
them, the light was on all the same, `GET /api/lyrics` answered 404 `LYRICS_OFF` to anybody, and LRCLIB was asked
nothing. The owner's `.env.local` now names the deployed site as `NEXT_PUBLIC_SITE_URL`, and a build made with it
sends a sign-in back there, not to the server under test: on it the walk of a login that lapses passed 8 of its 9
checks, the ninth being where the sign-in returns, and the two sign-in walks stopped at that return, their request
refused by the walk. So the three were run on the build with `LYRICS=off`, made with that address emptied, and
passed (9, 27 for the header's account, 15 for a signed-in visitor), the pretend Spotify asked only for the
visitor. The typecheck, the lint and the build (292 pages, the preload that refuses anything bound for Spotify or
LRCLIB loaded in each of its processes and noting no request) passed; the build was then made again as the owner's
settings make it, and on that one the devices' walk at 1440×900 (233 checks), this walk at 390×844 (116) and the
signed-out shelf at 390×844 (29) passed once more. Not run: Spotify itself, and LRCLIB itself, so not whether its
answers are as its documentation says, how many of a real library's songs have timed words there, or how long it
takes; the reading of a cover's colours from Spotify's picture host (recorded as allowed on 23 December 2026: were
it refused, the sheet would stay black); and a real phone.

**A queue started with nothing on, a switch for what comes after it, and a tab's own name** (27 December 2026). The
owner reported that a first album put in the queue was not in it (its first track played and the rest stood under
"Next from …", with "Nothing queued" over them, while the next album queued went in whole); asked for a way not to
have what stands under "Next from …" played, since it was never queued; and reported that, logged in, the tab of a
release's page read "Album — my collection". The first was the page's own doing: with nothing on, a press to queue
played the release as **Play** does. It now starts the queue ("The player", above). For the second, Spotify's
reference was read again that day (the Web Playback SDK's, and its command to start playing): nothing in it stops
the player after a track or turns Autoplay off, so the page turns the sound off just before the last track ends and
pauses the player as it goes on (`docs/api.md`, "Playing"). The third was reproduced before it was mended: a probe
that writes down every title a tab has had, run at 390×844 against the build of before, failed 8 of its 24 checks.
A release opened from the shelf, one pushed on to, a song from the songs' shelf and that song's album were each
named "Album — my collection" or "Song — my collection"; one opened by its address was named rightly, and so were
the browser's Back and Forward. On a crossing the page named the tab before Next.js had put the route's own title
in the head, and that one, put in later and ahead of the page's, won ("Rendering notes", above).

The queue's walk, grown to 217 checks, passed at 390×844 with touch, at 1440×900 and with reduced motion, against
the stand-in for Spotify's player. With nothing on: an album's **Add to queue** and **Play next**, the shelf's
**+** and a row's **+** each had Spotify asked for one track by its own address, that track on and "Playing from
the queue", the album's others under "Next in queue" as one group, no "Next from …", and each next given to
Spotify as one came on; another album joined the queue and a third was put to play next; and **Play** was as it
had been, the album's rest under its name, now with the switch. The switch: pressed, its heading, itself and the
first row under it stood where they were, the rows dimmed and still to be pressed, **Next** with nowhere to go;
the sound was off before the track's end, Spotify's player paused within a millisecond or two of going on and
nothing of the next track heard, the track that was on still named, the word said, and **Play** started it
again; switched on again, the album went on; switched off on an earlier visit, it was still off; the queue played
first, and the music stopped when it was over; and Spotify's own picks after a song were stopped at the first of
them, or, switched on, said to come and played. A track queued in another of the visitor's apps played first:
with the sheet open, and with the sheet never opened, where it was found by the read made 5 s before the track's
end (one read as the track came on, none as the other app queued, one more before the end); one queued in a
track's last 3 s was stopped as it came on, as `docs/api.md` says it is; with the switch on and the sheet shut,
Spotify's list was not asked for at all; and a skip made in another app was not taken for the track's end. A
queue started by itself played through, and Spotify was stopped at its first pick after it; an album begun in
another app meanwhile was named Spotify's and left to play. With a repeat set, all of an album was not gone on
with, one track still repeated (the line under the dimmed rest saying so), and a queue started by itself with
everything set to repeat stopped at its end, nothing said of a switch. On the demo shelf: the same starts of the
queue from a release's page, from the shelf (the album read first) and from a row; the switch holding back the
album's rest; and a row's track, queued with nothing on, playing alone, the music stopping at its end.

The devices' walk gained the switch pressed while the music is on the pretend phone: one pause sent to the phone,
about half a second of the next track played there before it landed (0.4 to 0.6 s; the pretend phone answers at
once), the track that was on still named and not playing, the word said, Spotify's list read with the sheet shut,
and **Play** asking the phone for the album again from the track that was on. Its 249 checks passed at 390×844
with reduced motion and its 244 at 1440×900; at 390×844 with touch 248 passed, and the one that didn't was the
walk's own. It had moved the pretend phone to 9 s from the track's end; the page asks a followed device what it is
doing every 5 s, and where it first heard of that with under 5 s to go, the read made 5 s before the end was not
made (`docs/api.md` now says so). Moved to 14 s, the new part passed three runs of three there. The queue's walk
had one of its own as well: with reduced motion it pressed the sheet's timeline 0.3 s after the queue had given
the player its place back, and the press went to the queue's list (a fault of the sheet's: the next entry); it now waits until
the timeline is what a press reaches, and passed whole. The probe of the tab's title passed its 24 checks at the
three settings: a release by its address, from the shelf, pushed on to, a song's album from the song, and the
browser's Back and Forward, each named for the release and its artists ("Unknown" for a record with none); an
address on no shelf still "Album — my collection"; not logged in, the server's own title, the same in the page as
sent; after a crossing the tab said no more than its kind for 0.2 ms at most (while Next.js puts its title in and
the page puts its own back first); and no `<title>` was left in the head after leaving. A release opened by its
address says "Album — my collection" until the library has answered and its page is drawn (0.6 to 2.7 s in the
probe), as it did before: only the browser knows what it is. The probe's 19 checks for a logged-in visitor passed
on the owner's `next dev` too, every request to the site's own routes answered in the browser so that none could
reach Spotify: there Next.js puts its title in several times in a crossing, and the page's own was first again
within 0.6 ms each time. On the same build the walks from before passed again: the sheet's words, light, pressed
row and pictures (116 checks at 390×844), the player after a page sits idle (50 at the three settings) and the
signed-out shelf (29 at two sizes, the preload that refuses anything bound for Spotify noting no request). The
typecheck, the lint and the build (292 pages, that preload loaded 17 times over and noting no request) passed. Not
run: Spotify itself and a second real device, so not how much of the next track a real phone plays before the
pause lands, how soon Spotify's own player says it has gone on (on which hearing nothing of the next track in
this tab depends), or what it does after a queue started by itself (the sheet says only what it may do); and the
sign-in's walks, which nothing here touches. Seen on the way, being none of this, and mended after (the next
entry): on a phone, the pane of the sheet that had just gone (the queue, or the player) still took presses for the
0.35 s its fade lasts, and with reduced motion, where no fade is seen, for as long.

**The sheet's pane that has gone takes no press** (27 December 2026, later). The fault the queue's walk had met
(the entry above) was mended at the owner's word. On a phone the sheet's two panes share one place, the queue
drawn over the player, and the one that went was hidden only when its fade was over. It was reproduced first, by a
probe on the demo shelf that changes the pane and, from the moment the sheet names the new one, writes down every
20 ms what a press on **Pause** would reach, and presses there at once. At 390×844 with touch, on the build of
before, a row of the queue lay there for 0.36 to 0.38 s (three runs, one of them with reduced motion); the press,
made about 20 ms after the change, went to that row, and its track came on in place of the one that was playing.
The other way round, a row pressed just after the queue had come was reached, the queue being on top; but with
reduced motion the queue was within reach only once the next frame had been drawn (84 ms on, in the probe): the
0.01 s its fade was cut to was a transition of its `visibility` as well.

Now the pane that goes is out of reach from the moment it goes, its fade as it was, and with reduced motion the
two change places with no transition (`app/globals.css`; "Motion", above). On the new build the probe passed at
390×844 with touch, with and without reduced motion, and at 1440×900, where both panes are in sight: **Pause**
was what a press reached 5 ms after the change (3 ms with reduced motion), the press made about 20 ms after it
paused the music on the track that was on, and a row of the queue took a press 5 ms after the queue had come.
Read frame by frame through a change, the fade was as before (the pane that goes at about two thirds after
0.13 s, and hidden 0.37 s after the change), with that pane out of reach from the first frame; with reduced
motion both panes were as they end from the first frame. The three scenarios of the queue's walk that had met the
fault passed pressed as they first were (0.3 s after the change, with reduced motion), and pressed 60 ms after it,
with and without reduced motion (13 checks each time). The walks that change the sheet's pane passed again on that
build: the queue's 217 checks at 390×844 with touch and with reduced motion, and nine of its scenarios (68 checks)
at 1440×900 with and without reduced motion; the sheet's words, light, pressed row and pictures (116 checks at
390×844, and for the first time with reduced motion too); and the devices' 249 at 390×844. The typecheck, the lint
and the build (292 pages, the preload that refuses anything bound for Spotify loaded 17 times over and noting no
request) passed. Not run: a real phone under a real thumb (the presses are Chrome's own touch events at a phone's
size), Spotify itself, and the walks that never change the sheet's pane (the tab's title, a page left idle, the
signed-out shelf, the sign-in's). Seen on the way and left as it is: with reduced motion the light behind the
player still takes 0.35 s to go when the queue takes the player's place on a phone (its own rule outranks the one
that cuts the sheet's fades short).

**One queue, and Spotify itself watched** (27 December 2026, evening). The owner reported that, logged in, an album
played with nothing on put only its first song on: "Next in queue" said "Nothing queued", the album's other songs
were not in it, and only an album added after it filled the queue, with none of the songs of the one that played.
They asked how to test against Spotify itself, to settle it. Every walk until then had run against a stand-in that
answers at once and as Spotify's reference says. So, at the owner's word, a Chrome profile kept for this was logged
in by the owner (their password went through no script, and no token or cookie was read), and a walk drove their
development server in it, headless and muted, at 390×844. It writes down what the page sends to its own routes and
what they answer, every word of Spotify's player (the SDK's events) and what the sheet lists, by the millisecond.
Fifteen such walks were made that day, each a minute or so of an album from the owner's library; a walk leaves the
account alone when it finds it playing somewhere.

Seven of them were of the page as it was. **Play** sent the album to Spotify as one, and its other tracks stood
under "Next from …", never in the queue: the report. With what follows the queue switched off, the music stopped
after the first track. And a track handed to Spotify's queue was handed a second time and played twice: Spotify's
list of what comes next was seconds behind its player, and the page took the track for lost. What they showed of
Spotify is in `docs/api.md` ("Seen on 27 December 2026"): a track asked for by its own address stops at its end;
Spotify's queue plays first, and after it Spotify is back at the track it was last asked for, paused; its list is 2
to 5 s behind its player; told to skip as a track comes on, it stays where it is. Asked where an album's other songs
should go, the owner chose the queue, with what was queued before kept behind them ("The player", above).

Eight were of the new build. An album played from the shelf with nothing on had its first track on and its others
under "Next in queue", under its name. Nothing was handed to Spotify with 36 s of the track left; with 8 s left (the
walk puts the timeline there) the queue's first was, and it came on by itself as the track ended, twice in a row,
each leaving the queue as it did. A track pressed on an album's page brought the tracks after it. After an album's
last track the music stopped, that track still the one named, and **Play** started it again. **Back**, in a track's
first second, went to the track before, and the track left stood first in the queue again. The fourth track of the
queue, pressed, came on at once, and the three ahead of it were gone. A track taken out after Spotify had it was
neither named nor listed again: the page asked for the next in its place. **Next** went to the queue's first, and
**Clear** emptied the queue, the music stopping at the track's end. Shuffle put the album's rest in another order,
and back in its own. With everything set to repeat, an album's last two tracks came round again, and were queued for
the round after; one track set to repeat began again by itself. The shelf's **+** with nothing on started the queue.
A whole album put to play next while another played stood ahead of that one's rest, and a track of it pressed on its
page then brought the tracks after it ahead of both, the album queued before still behind them: what was queued is
kept. Across the eight no track played twice and none was passed by that should have played. Two things went wrong
on the way, were mended, and were walked again: a track taken out stood in the list for a second after it had been
passed over (Spotify's list still had it), and Spotify's player, told to skip a track as it came on, stayed on it,
so the page now asks for the next outright. One was seen and stays as it is: a hand-over made in a track's last
second (the walk switched a track's repeat off a second and a half before its end, and Spotify answered the
hand-over 0.66 s before it) missed that end; Spotify stopped, and the page asked for the next within a second, which
then played.

The stand-ins for Spotify's player and for the account's other devices were then made to do as Spotify had been seen
to (a track asked for by address stops at its end; the queue first, then back at the asked track, paused; the list
seconds behind and filled out with that track; a skip ignored while a track loads; a late hand-over missing the
end), and the walks were written again for one queue. The queue's walk (25 scenarios, 125 checks) passed at 390×844
with touch, with reduced motion, and at 1440×900. With Spotify's tracks: **Play** on an album with nothing on had
Spotify asked for the first track by its own address and for nothing more, the album's others listed under its name,
numbered, each a way to its track and each with a cross, and nothing listed apart from the queue; nothing was handed
over 40 s from a track's end, and the queue's first was, once, within its last 30 s; Spotify's list, behind its
player, changed no row; each track came on by itself, handed over once and played once; at the last track's end
Spotify went back to the track it had been asked for, which was never shown, the last stayed the one named, over,
and **Play** started it again. A track pressed on an album's page brought the tracks after it, **Next** and **Back**
moving through them. **Play** on another album over a queue put its rest first and left what was queued behind it.
The shelf's **+** with nothing on started the queue and played through two changes; a row's **+** played its track
alone. Once Spotify had the queue's first: a song put to play next, a track taken out, and **Clear**, each had the
track Spotify held passed over when it came on (the queue's first asked for about 20 ms after it, the sound off
since before the end, nothing of it shown and no row left of it; or, with nothing queued, Spotify stopped there and
**Play** started the track again); **Next** was then Spotify's own to do, and the queue's first row, pressed, was
not asked for twice. A hand-over refused, and one made in a track's last second: Spotify stopped at the end, the
queue's first was asked for outright, once, and the late copy was passed over when it came on. Shuffle and back;
everything set to repeat brought round by the page; one track repeated by Spotify, with nothing handed over
meanwhile. A track queued in another of the visitor's apps was listed first and played before the queue, and, taken
out here, was passed over. An album begun in another app took over: the rest that **Play** had queued went, what was
queued by hand played first, and what Spotify had next was shown from its player's word until its list had caught
up. Spotify's own picks after the queue were said under it with the switch, and played; switched off on an earlier
visit, Spotify was stopped at its first pick, unheard. On the demo shelf: the album's rest queued by **Play** and
the synthesiser given the next at each end; another album played over a queue; **Add to queue** with nothing on; a
row's **+**; and both kinds of repeat.

The devices' walk, written again for one queue (21 scenarios, 277 checks), passed at 390×844 with touch and with
reduced motion, and its 272 for a wide screen (three of its scenarios are an iPhone's) at 1440×900. On the pretend
phone **Next** and **Back** are each a track asked of the phone by itself; while the page is seen nothing of the
queue is handed to the phone until the track's end is near, and unseen it is handed over at once; another record
played there goes ahead of the queue (its rest, then the first album's, then what was queued by hand); at the
queue's end the phone stops by itself, the page shows the last track, over, and sends the phone no pause; Spotify's
own picks, switched off, are paused there; a record of this shelf begun in the phone's own app is taken for
Spotify's ("Playing from Spotify", "Next from Spotify"); a phone that says it won't go on while something is queued
here still has **Next**, which asks it for the queue's first; and of music begun elsewhere **Next** goes when
Spotify says it won't go on. In an earlier run of that walk one check of 272 failed, "pause shows at once" (looked
for 350 ms after the press), while two other browsers were at work on the machine; alone, that scenario passed, and
so did the whole walk after it.

The sheet's walk (a song's words, the light, the pressed row, the pictures; 118 checks) passed at 390×844 with and
without reduced motion, and its 114 for a wide screen at 1440×900, its two scenarios of the pressed row written
again: every row the page queued can be gone to, and only a track that another app put in Spotify's queue says it
can't. The tab's title (24 checks) passed at the three settings. The page left idle (50 checks, at the three
settings) passed with one scenario written again: **Next** with nothing loaded in Spotify's player used to fail in
the site's words, and now asks for the next track outright, which plays. The signed-out shelf (29 checks, at the
three settings) passed, the pretend Spotify noting no request during it. The typecheck, the lint and the build (292
pages) passed. Not run: a second real device, so a followed device, music begun in another app and Spotify's own
picks were seen only against the stand-in, which does there what this tab's player was seen to do (a guess, for a
phone or a speaker); a real phone, Safari or Firefox; the sign-in's walks, which nothing here touches; and Spotify
itself after the last changes (the sound kept off through a pass-over, a refused hand-over offered again, the list
read again for music begun elsewhere, a stopped player not paused, **Next** kept whatever Spotify says of going on).
Three more walks were started for those, and none was made. Two found the account playing and left it alone: the
owner was listening on the development server, whose log has a part of it (after a play, ten tracks handed to
Spotify's queue one after another, each answered 200, and no command refused; it says neither which tracks nor what
was heard). The third, at 16:05, found the library refused: Spotify answered its reads with 429 and a wait until
11:14 the next morning, the day's walks, page loads and edits having met a quota (`docs/api.md`, "Seen on 27
December 2026"). A page loaded with that app then showed the shop's shelves and **Log in**, though the visitor's
session was kept (the next entry changes that); the owner's page, open since before, went on playing (two more
tracks were handed over in the minutes after).

**Staying logged in** (27 and 28 December 2026). The owner reported that when a session ran out while music played,
the page put the record away by itself and went back to **Log in**, and asked whether a visitor could be logged in
again without being asked, the music uninterrupted. Nothing of Spotify's had ended when that happened: the site took
a failure for a logout. A library that could not be read (a moment offline, Spotify not answering, the spent quota
of the entry above) was taken to mean that nobody was logged in, and what played was put away; so was a token that
could not be fetched for Spotify's player; any refusal from Spotify's account service cleared the cookies; and a
token was renewed only when it was needed, by whichever request came first, so that two could spend one refresh
token and Spotify turn the second away. What the site does now is under "Connecting Spotify" ("Staying logged in");
how, and what Spotify's own pages say of it (read on 27 and 28 December 2026), is in `docs/api.md`.

It was walked against a stand-in for Spotify's account service, loaded into the server of the built site, so that
the site's own routes ran, cookies and all, and nothing reached Spotify. The stand-in's tokens run out (in seven
minutes, or sooner where a scenario says so) and each renewal replaces the refresh token; it can be told to refuse a
refresh token as Spotify does once a visitor has removed the app, to give no answer, to fail, to take its time, and
to ask to be left alone; and the library behind it can be refused whole or in part. Spotify's player was the
stand-in script of the walks above.

The routes by themselves, asked by a script with no browser (44 checks). Two requests arriving together with one
refresh token shared one renewal, and a third, a little after and still with the token that renewal had spent, was
given the same tokens, Spotify asked once in all; a minute on, that spent token was refused, the token route alone
cleared the cookies for it, and the token that had replaced it still renewed. The refresh token's cookie is set for
180 days and the access token's until its end, and the answer says how long the token lasts. A 503 from the account
service, no answer at all, and the app itself turned away (`invalid_client`) each ended in 502 with the cookies
untouched, and a token that still worked was handed out as it was. After a 429 that set a wait, no renewal was sent
inside it, for that visitor or for another, and the route said what was left of the wait. A token that Spotify's Web
API refused was renewed and the call made once more. With nobody logged in the token route answered 200 and `null`,
the library route an empty library and a player's route 401, with nothing asked of Spotify; another site asking was
refused. A library whose albums Spotify refused for a while said which part was missing; one whose profile it
refused answered 429 with Spotify's wait, and inside that wait Spotify was not asked.

The page, at 390×844 with touch, the same with reduced motion, and at 1440×900 (14 scenarios, 107 checks at each:
thirteen in one walk, and a fourteenth, of two tabs loaded at once, added after and walked by itself):

- **Nobody logged in**: one request, answered `null`; the library was not asked for, and Spotify was asked nothing.
- **The library refused as the page loaded** (502): the header said "Logged in" with **Log out**, the shop said that
  Spotify wasn't answering and that the visitor was still logged in, the shelves were the shop's, the tab was made a
  Spotify device all the same, the cookies were kept, and about 15 s later the library came by itself, the header
  naming the visitor. Refused with a wait (429): the line with the time the wait ends; a page loaded again inside
  the wait did not ask for the library; it was asked for 33 s after a refusal that had set 32, and came. The header
  never said **Log in**.
- **What the shop says**: a line stays up ten seconds, and one was still up four seconds after it came and gone by
  eleven and a half, though what it was about was over 0.2 s after it came up. Back from Spotify's sign-in, "Logged
  in with Spotify." was said once, and nothing at **Log out**.
- **A token renewed while a song played.** The stand-in's token, good for six minutes (seven, less the one the site
  keeps back), was renewed about a minute into a song, five minutes before its end, with the refresh token that the
  renewal before had brought: the song played on, no player was made anew, the library was not read again, nothing
  was said, the cookies held the new tokens, and Spotify's player, asking then, was handed the new token with no
  request made. Then the stand-in was told that the app had been removed: at the next renewal the header said
  **Log in**, the shop said "Your Spotify session has ended. Log in again to see your library and to listen.", the
  player was put away, the shelves were the shop's, and the cookies and the tab's copy of the library were gone.
- **The account service failing as the token came due**: three renewals failed, each tried later than the last; the
  song played on, the header said "Logged in", nothing was said, the token route went on handing out the token that
  still worked, and the fourth try, the service answering again, renewed it.
- **A session that has ended, found by a press**: the play route answered 401 and the token route, asked for a fresh
  token, `null`; the header said **Log in**, the shop that the session had ended, and the player was put away with
  no notice left in the sheet. And a route made to answer 401 while the session stood, as one sent cookies that a
  renewal had replaced would: the page asked for a fresh token, was given one, made the call once more, and the
  record played, with nothing said.
- **The tab's copy of the library**: a page loaded again asked who was logged in and did not ask for the library;
  with the copy six minutes old it was shown at once and the library read again, another library at Spotify taking
  its place; a read that then failed left the copy on the shelf, with the line; the albums refused alone left the
  copy's albums there, with nothing said; a copy a day old was not shown; **Log out** removed it.
- **Two tabs**: **Log out** in one logged the other out by itself, its shelves the shop's and its copy gone, with
  nothing said there of a session ended. And two loaded at once, each with only a refresh token to go by: while
  one's request to the token route was out (the stand-in took five seconds over the renewal) the browser listed the
  lock as held by one and asked for by the other; the second request left 9, 10 and 42 ms after the first was
  answered, found the new cookies, and Spotify was asked once.
- **Spotify's player refusing its token**: the page asked for a fresh one, the visitor stayed logged in, the sheet
  said "Spotify's player lost its connection. Press play to go on." with **Try again**, which made a second player,
  and that played; refused again with the app removed, the session ended as above.
- **No token to be had when Spotify's player asked** (the token run out, the account service giving no answer): the
  token route answered 502, the player was handed nothing, nobody was logged out, and once the service answered the
  player was handed a new token. The stand-in player played on meanwhile; what Spotify's own does then is not in its
  reference.

The walks of the entries above ran on the same build, each at the three settings, and passed: the queue's (125
checks), the devices' (277, 277 and its 272 for a wide screen), the sheet's (118, 118 and 114), the tab's title
(24), the page left idle (50) and the signed-out shelf (29, the pretend Spotify noting no request during it). Two of
them had a check written again, a page with nobody logged in no longer asking for the library: the idle page's case
of cookies left by another app (the token route says that nobody is logged in and clears the refused token; the
library is not asked for), and the signed-out shelf's (who is logged in is asked on each page loaded, the library
never). The walk of a login that lapses mid-visit is retired: its case is the session's now, and it ends in the
header and a passing line, where it ended in the sheet with **Log in to listen**. The sign-in's two walks, on
another build of the same code and against the pretend Spotify for sign-ins, passed at the three settings as well:
the header's account through a whole sign-in, a logout, an account Spotify refuses and a cancelled sign-in (27
checks, its cookie now 180 days, and a page loaded again after the refusal not asking for the library), and a
visitor with nothing saved on the demo shelf (15). The typecheck, the lint and the build (292 pages) passed.

Not run: Spotify itself. Its quota for the library's reads (the entry above) lasts until 11:14 on the 28th, and a
session cannot be made to end on a real account without removing the app from it. So these rest on Spotify's pages
or on a guess, and on nothing seen: that its account service answers as its pages say (a refresh token that is no
good as `invalid_grant`, a new one with a renewal); that a token goes on working for its last minutes once a renewal
has replaced it, which those pages don't say and renewing ahead leans on (if it does not, Spotify's player has to
ask for a token at each renewal, and is handed the new one; should it refuse the old one instead, the sheet says
that the player lost its connection, once an hour); and what Spotify's player does with its music while it waits for
a token, or after refusing one, which its reference doesn't say. A real hour was not waited out: the stand-in's
tokens last seven minutes. One copy of the server only: a host that runs several (Vercel) is what the page's one
request at a time is for, and that was walked for two tabs on one copy, not for two copies. Chrome only, on this
machine: no real phone, and no Safari or Firefox, where the turns the tabs take (the Web Locks API) were not tried.
(A renewal ahead of a token's end was seen on Spotify itself later that day: "Staying logged in, on Spotify
itself", below. So were renewals that fail, what Spotify's player does with no token to be had, and Spotify's
`invalid_grant` as it really comes: "Renewals that fail, a track's end on a token run out, and a session's end,
on Spotify itself", below.)

**All of a long album** (28 December 2026). The owner reported that a saved album of seven discs and 80 tracks
showed "The first 50 of 80 tracks", and asked for the rest to come as the list is scrolled, with a way to have the
whole album if stopping at fifty had a point. It has one: each page of tracks is a request against Spotify's
limits, which a day of reads has met before. So the rest is read a page at a time as the list comes within two
screens of it, which is the way to have it all, and an album played or queued whole is read to its end first. What
the page does now is under "A release's page"; the route and how it reads Spotify, in `docs/api.md` ("A long album
of the visitor's").

It was walked against `next start` with a stand-in for Spotify loaded into the server, so that the site's new route
ran, and Spotify's player was the stand-in script of the walks above; the visitor's library, with an album of 80
tracks on seven discs that came with its first 50, was pretended in the browser. Seven scenarios, 55 checks, passed
at 390×844 with touch, at the same with reduced motion, and at 1440×900:

- **Scrolled**: 80 rows from the start, the 30 to come as tall as a track's row, without numbers; discs 1 to 5
  named; nothing read while the page's head was in sight. With the list scrolled near them, one request (offset
  50, fifty asked, 30 answered), the rows filled in the album's order, discs 6 and 7 named, and a row in sight did
  not move while they came. Track 60 then played, with 61 to 80 queued.
- **Played at once**: row 3, pressed before anything was read, waited for the rest (read before Spotify was asked
  to play), then played, with 4 to 80 queued; the list filled from the same read.
- **Queued whole**: **Add to queue** with nothing on played the first of 80 and queued 79; **Play next** while one
  of its tracks played alone queued all 80 after it.
- **A short album** asked for nothing and named no disc.
- **A page that can't be read**: row 51 said "Couldn't be read. Try again" at a track's row's height, without a
  number, nothing moved, a screen reader was told, scrolling did not ask again, and pressing it read the rest.
  Pressed to play then, the album played its 50 and the sheet said "Only 50 of the album's 80 tracks could be read
  just now."

Not run: Spotify itself, whose quota for the library's reads lasted until 11:14 that day. That an album's tracks
come a page at a time as its reference says (`GET /albums/{id}/tracks`) rests on that reference. The same walk
passed again, in all three settings, on the build that also holds the two changes below.

**A soundtrack's trailer** (28 December 2026). The owner asked that the page of a soundtrack ("Original
Soundtrack", "Original Motion Picture Soundtrack") show, in the middle part, a picture of its film's trailer and
play it there when pressed: the first trailer or teaser, from its publisher's own channel (Interstellar's from
Warner Bros.). They chose YouTube's Data API, with a key of the site's, and the big picture. What the page does
now is under "A release's page"; how YouTube is asked and what is kept, in `docs/api.md` ("A soundtrack's
trailer").

How titles are read and trailers chosen was checked first on its own (31 checks): fifteen titles (Interstellar,
Dune: Part Two, Arrival, Inception, Spider-Man: Across the Spider-Verse, a title led by "Original Soundtrack", an
"OST", a deluxe edition; and five that aren't a soundtrack's, "The Original Soundtrack" among them), the studios
named by labels and copyright lines, and a search like YouTube's for Interstellar: of a trailer site's upload, a
private teaser, the public teaser, the UK channel's, two later trailers, a featurette, a reaction, a premiere
still to come and an id that isn't one, the public teaser of Warner Bros. Pictures' own channel was chosen; for
a re-release, its own year's trailer; for Dune: Part Two, not the first film's. Then the page was walked against
`next start` with a stand-in for Spotify and one for YouTube's Data API loaded into the server (built and
started with a pretend key), so that `GET /api/trailer` ran; the visitor's library and the artist's picture
were pretended in the browser, and so were YouTube's player and its stills: nothing reached YouTube or Spotify,
and no log held the key. Seven scenarios, 56 checks, passed at 390×844 with touch, at the same with reduced
motion, and at 1440×900, each on a server started anew:

- **Found**: the big picture was the still and had never been anything else, and the frame never changed its
  height; **Trailer** on the last rule; the credit at the frame's foot, clear of the button, linked to the video
  and to YouTube's terms. The server searched once and looked up four candidates once; the page loaded again
  asked YouTube nothing.
- **Played**: with the album playing, **Trailer** paused it, and YouTube's player in its privacy-enhanced mode,
  16:9, was asked with the site's origin as `Referer`; it, **Close** and the credit stood in the middle of what
  the header and the player's plate leave clear, the rules made way, **Close** had the focus, and nothing else
  moved. **Close** brought the rules back and gave the focus to **Trailer**; Escape closed it too. Music started
  again from the plate put it away.
- **None**: a soundtrack whose only trailer was a trailer site's: the artist's picture, no button, no credit,
  nothing looked up. **Slow**: YouTube answering after five seconds: the artist's picture at three, and kept
  when the trailer came; its button came, and pressed, the player and the credit. **Not a soundtrack**: nothing
  asked. **Refused**: YouTube's quota spent: the site answered 502, the artist's picture stayed, the console said
  why, and another film's page then asked YouTube nothing (the server leaves it alone for an hour).

That walk never reached YouTube: there was no key on this machine yet, and its answers were written after its
reference.

**YouTube itself** (28 December 2026). With a key of the owner's in `.env.local`, which only the server read, the
site's own route was asked for the trailers of ten well-known soundtracks, as a signed-in visitor's page asks,
with a stand-in for Spotify; then their pages were walked with YouTube's own stills and its own player. What it
answered, and the counts, are in `docs/api.md` ("What YouTube itself answered"). In short:

- **Nine of the ten got their film's first trailer from its studio's own channel** (Dune from Warner Bros.,
  Oppenheimer from Universal Pictures, Arrival from Paramount Pictures, and so on; Interstellar's teaser from
  "Warner Bros. India", as no main channel of Warner's had it in the search).
- **The tenth got another film's**, and that was put right. "Monster (Original Motion Picture Soundtrack)" names
  no studio, and the rules took a Netflix film of the same name. Now a title must name the film and no other
  (not "Dune: Part Three" for Dune, nor a dubbed cut), a studio the record doesn't name is trusted only by its
  main channel and the record's own years, and a trailer from after those years must say the record's year (so
  the Dune of 1984 doesn't get the 2021 film's). Read again, the same answers give the same nine and none for
  Monster. Asked of YouTube afterwards, The Lion King's soundtrack of 1994 gets no trailer and the one of 2019
  gets Disney's of 2019. 47 checks on those answers pass: the twelve records asked, fifteen made up to try the
  rules (sequels, a film made again, an expanded edition, no studio, no year) and the twenty look-ups. The 31
  checks written before pass too, two of them written anew: a record pressed again later now gets the film's
  first trailer, not an anniversary one's. A video kept to YouTube's signed-in adults is passed over as well,
  since no other site may play it; none of the 34 looked up was one.
- **Two of the nine stills had black bars** above and below the picture (Interstellar's and Guardians of the
  Galaxy's: wide films in a 16:9 still); every smaller, four-by-three still has them. Laid as any picture is,
  Interstellar's bars reached up to 115 px into the 965 px frame at its top and 89 px at its foot as the page
  scrolled. The page now measures a still's bars and keeps them outside the frame.
- **The page, walked** at 390×844 with touch, the same with reduced motion, and 1440×900, six scenarios and 35
  checks each: Interstellar's barred still and a four-by-three one (the film's picture covered the frame at
  every step of the scroll, the frame never changed its height, and the credit named the channel and linked to
  the video); Dune's still with no bars, laid as before; a still that doesn't load (the artist's picture, and
  the button still); Monster (the artist's picture, no button); and **Trailer** pressed on Dune: YouTube's
  player, from `youtube-nocookie.com`, played it in the page within seconds, and **Close** brought the still
  back.
- **The walk with the stand-in for YouTube** (above: a slow answer, a refusal, the music paused and started
  again) passed again on the same build, 56 checks at each of the three settings, with its pretend still
  answered as YouTube's picture host answers (`Access-Control-Allow-Origin: *`), since the page now reads a
  still to measure it.
- **Kept once found.** The trailer's cache was made `use cache: remote` that day ("Rendering notes"), and the
  checks above ran again on that build and passed. The twelve records, asked for twice of `next start` with
  YouTube's kept answers standing in for it: 22 questions left the server the first time (twelve searches, ten
  look-ups) and none the second, each answer then coming in 8 to 13 ms after the first.

Not run: a refusal for a spent quota (the site's handling of it rests on YouTube's reference and the stand-in);
the site on its host, where YouTube answers the search for another country than this machine's, and where the
trailer's cache is the host's shared one; a visitor in
a country a trailer is blocked in (After Yang's is, in fourteen: the page shows its still and its button all the
same, and what YouTube's player says there was not seen); Safari, or a phone in the hand.

**A sign-in asks Spotify again** (28 December 2026). With the day's quota for the library's reads spent, the owner
logged out and in again and was told, as before, "Spotify has asked this shop to wait before it reads your
library again (until Mon 11:14)", and asked that a sign-in work as it normally does. The development server's
log showed why: after the new sign-in, the server answered the library from the wait it had kept, without asking
Spotify. A sign-in that goes through now forgets the waits the server kept, as the tab already did, so the
library is asked of Spotify at once; if Spotify still refuses, the wait is kept again. Checked against `next
start` with the stand-in for Spotify's account service and Web API (13 checks): Spotify made to refuse `GET /me`
with a `Retry-After` of nineteen hours; refused, then refused from the server's memory without asking; still
refused so once Spotify would have answered; then, after a sign-in, asked at once and read. A sign-in while
Spotify still refuses: asked once, refused, and left alone again; a sign-in that fails (a state the browser
wasn't given) forgets nothing. Against Spotify itself it was seen that morning on the development server, in the
owner's own sign-ins: the second asked Spotify at once, where the first's wait was still kept, and Spotify
refused the four reads again, with the same end (11:14:50).

**Whose limit a wait is** (28 December 2026). The owner asked again for that wait to go, taking it for a limit on
requests made without a login, as they had logged in with the account the app is registered with. It is not
the site's to lift. Their log shows Spotify refusing, at both sign-ins, the requests made with the token each had
just brought; the site makes no request to Spotify without one; and Spotify's page on quotas, read again that
day, counts every request of a developer account's apps (`docs/api.md`, "The wait held for the owner's own new
sign-ins"). What changed is what the site says of it. The passing line is now "Spotify limits this shop's
requests, whoever is logged in. Your library is read again after Mon 11:14. You're still logged in." And the
server's log names Spotify's reason for a refusal when it gives one (`[QUOTA_EXCEEDED]`), which tells a spent
quota from a rate limit: until then nothing recorded which of the two a wait was. Checked against `next start`
with the stand-in for Spotify: the two scenarios of the session's walk that show the line ("Staying logged in",
above: asked to wait at load, told so with until when, not asked again before, read again by itself after; and
a word staying its time), 15 checks, passed at 390×844 with touch, at the same with reduced motion, and at
1440×900; on a phone the line takes the four lines it took before, and one at the foot of a wide screen. The
sign-in's 13 checks passed again with a refusal named `QUOTA_EXCEEDED`, and the server's log said so on the
refusal's line and on each "left alone until …" after it; a refusal without a reason is logged as before. Not
run: a real refusal since the change, which only the next spent quota will show.

**A release picked from a row, and a page opened by its address** (28 December 2026). The owner reported that a
release picked under "Also on the shelf" came with no transition, and that a release's page opened by its
address jumped in after the first load. Both were filmed frame by frame before anything was changed (a
production build, 390×844 with touch, the machine's own graphics card). The row's crossing was a flip: the page
dimmed in 0.4 s and nothing was on screen until the next page came. On a production build that is about 0.7 s after
the press. On the dev server, where the owner saw it, it was 5.4 s, 3.7 s of them the server rendering the
page: a blank page for five seconds. And the page that came could stand its disc edge-on for good: a release
next to the one left on the shelf already had a disc on the stage, the turn that a change of place gives a disc
ran against the flip's own, and it finished last, a quarter turn short. The disc at the new page's end had the
same fault when it was the page before's. A page opened by its address did have an entrance, the disc turning
in at its place while the head wrote itself in, over in half a second and easy to miss. Now (Motion, above) a
release picked by its sleeve sends its disc out of the row to the page's head at the press, where it turns
until the page is there; a page opened by its address has its disc come up from the screen's foot; and a flip
puts back whatever of the last page is still on the stage before anything turns in (`restage`). Seen on a
production build with the stand-in for Spotify, on film: the row's crossing to the album next on the shelf and
to a song, and the page opened by its address, at 390×844 with touch; both at 1440×900; and both with reduced
motion, where the page changes at once with its disc in place, the right way up, and nothing flies. After a
crossing the page's end showed its next disc facing, back and forward each turned the right disc in, the album
named in a song's head (a flip) turned its disc in to face, and the album's sleeve among a song's pictures sent
its disc out as a row does. A signed-in visitor's own album, opened by its address with a library that took
5.2 s: nothing on the stage from the wait's end at 4.9 s until the page came at 8.4 s, then the head wrote
itself in and the disc came up. On the dev server, signed out, the disc turned at the head's place through the
wait and landed when the page came. No console errors in any of it. Not run: a library read from Spotify
itself (its quota was spent that morning), Safari, or a phone in the hand.

**Staying logged in, on Spotify itself** (28 December 2026, 11:15 to 11:28). With the owner's leave, on their
account and their development server, in Chrome at 390×844: one song of their library, 6:28 long, played through
a renewal of the page's token and past the end of the token that Spotify's player held. The token had been
renewed an hour before through the site's own route, so that its end was known: 11:24:31 as the server counts
it, a minute later at Spotify. What was written down is the timing and status of each call to the site's routes,
each event of Spotify's player, the song's position every second and what the page showed; no token left the
page.

- **The library was read again.** Loaded at 11:16, after the quota's wait had ended at 11:14:50, the page was
  given a token, read the library (200, in 4.3 s) and said "Logged in".
- **The page renewed its token while the song played**: 4:56 before the server's end, 44 s into the song, and
  the token route, having asked Spotify, answered in 410 ms. The song went on: 114.4 s of it in 114.5 s by the
  clock, never paused, and Spotify's own account of the playback, asked every 15 s, said playing each time.
  Spotify's player asked for no token then, nor at the pause 76 s later.
- **Spotify's player played on past the end of its token.** Started again 45 s before that end, the song went
  through it and on for two minutes more (160.1 s in 160.1 s, never paused) without the player asking for
  anything. It asked for a token when the song was paused, 0.4 s after pausing, and was handed the one the page
  had renewed eight minutes before. No error came from the player.
- **Nothing was said to the visitor**: the header said "Logged in" in each of 668 samples, a second apart, no
  notice and no passing line showed, and each of the 45 calls made from the page to the site's routes (38 of
  them the walk's own, asking how Spotify had the playback) answered 200 or 204.

So what renewing ahead leans on held on the day: Spotify's player plays on with the token it has, and asks for
another when it next has something to say to Spotify. Not seen there: a renewal that fails, and a session that
Spotify ends (watched against the stand-in only; the second can't be made on a real account without removing
the app from it); a track's end, or the next track's start, with the player's token run out; a second tab; a
host with several copies of the server; a browser other than Chrome. (The first three were walked on Spotify
itself later that day, the second as far as it can be with the app left on the account: "Renewals that fail, a
track's end on a token run out, and a session's end, on Spotify itself", below.)

**Whose the words are, at their foot** (28 December 2026). On the production build, with Spotify, its player and
LRCLIB stood in for (the words invented for the test), the walk through a song's words and the sheet around them
was run at 390×844 with touch and at 1440×900, with the light behind the player, a pressed row of the queue and
the demo shelf as well: 112 and 109 checks, all passed; with reduced motion, the words and the demo shelf: 81.

- **Where it stands.** "Words from LRCLIB, not from Spotify" is outside the box the words scroll in, its foot at
  the foot of their place, and the fade at the words' foot doesn't fall on it. On a phone it starts where the
  lines start; on a desktop it is centred under them, as wide as their column.
- **It doesn't move with the words**, to a tenth of a pixel: as they followed the song, when a hand moved them,
  at the last line (lit at its place, about 300 px above the credit on a phone), and with the words put at the
  very end of what scrolls.
- **From one song to the next** (words nobody timed, an instrumental, none found, a failure and its retry,
  another issue's words, a wait LRCLIB asked for) it was said where it was, to a tenth of a pixel, wherever
  there were words, and where there were none it was unseen and its link out of reach, its room kept: the box
  the words scroll in kept its height either way.
- **Nor does a long title move it.** The sheet keeps the room of two lines for every title, and a short one
  stands on the second, by the artist. Two of the walk's titles took two lines; each filled that room, and the
  stage over it (the CD player, or the words and their credit) kept its height. The room costs the stage a line
  for a short title: 24.4 px on a phone, 39.4 px on a desktop.
- What the walk asked of the words before still held: the line being sung kept at 38% of their box, held for
  four seconds by a hand, a press going to its line, nothing of the sheet moving for them.

Not run: Safari, a phone in the hand, LRCLIB or Spotify themselves.

**Renewals that fail, a track's end on a token run out, and a session's end, on Spotify itself** (28 December
2026, 13:57 to 15:13). With the owner's leave, on their account: the built site on a server of this machine's own
(not the owner's development server), Chrome at 390×844 with touch, in their test profile. A preload in that
server sent everything to Spotify as it was, but a renewal of the visitor's token, which did what the walk said
at that moment: went through; was not sent (no answer, as when the account service can't be reached); was sent
with a made-up refresh token and no client id, nothing of the visitor's or the app's, so that Spotify itself
refused the app (`invalid_client`); was answered by Spotify and the answer thrown away; or was sent with a
made-up refresh token in place of the visitor's, for Spotify to turn away (`invalid_grant`). Written down: each
call to the site's routes with its status and timing, what Spotify's account service was sent and answered (never
a token), each event of Spotify's player and each time it asked for a token, the track's position every second,
what the page showed, and when the cookies ran out, by name. There were two walks, each rehearsed in four minutes
beforehand and timed against the end of a token renewed an hour earlier: 14:07:21 and 15:09:09 as the server
counts it, a minute later at Spotify.

- **Renewals failing as the token came due** (a song of 10:11, pressed 5:40 before the server's end). The page
  asked the token route 4:48 before the end, then 5, 10, 20 and 40 s later, then every minute: eight times before
  the end. Six of those renewals got no answer and two were Spotify's own refusal of the app (400
  `invalid_client`, in 291 and 257 ms). Each time the route handed out the token it had, which still worked. The
  song went on: 243.4 s of it in 243.4 s by the clock and, brought back to 0:20 so as to last, 148.4 s in 148.4 s
  through the server's end and through Spotify's end of the token its player held, never paused. Spotify's own
  account of the playback, asked every 15 s until 45 s before the end, said playing each of 20 times.
- **Past the end, with no token to be had.** From the server's end the token route answered 502 (seven times in
  two and a half minutes), and so did a player's route, asked once; the access token's cookie had run out, and
  the refresh token's stayed. Spotify's player played on and asked for nothing. Paused ten seconds after its
  token's end, it paused (0.06 s) and asked for a token 0.6 s after the press; none could be had, and the page
  asked again after 2, 5, 10, 20 and 30 s. Play, pressed 35 s later with still no token to be had, started the
  song again in 0.05 s, and it played on (43.4 s in 43.4 s).
- **The account service answering again**, 2:31 after the server's end: the page's next asking, 17 s later, was
  answered in 334 ms with a new token, which Spotify's player was handed in the same moment. The song went on
  (96.0 s in 97.0 s: its position, as the player gave it, stepped back a second as the token came; it never
  paused).
- **Nothing was said to the visitor**: "Logged in" in the header in each of 738 samples a second apart, no notice
  and no passing line; and no `authentication_error`, no `not_ready` and no other error came from Spotify's
  player.
- **Spotify's own account of the song was a minute off afterwards.** What the player did with no token (the
  pause, the play) reached Spotify's servers only with the new token, and as if done then: asked as the token
  came, Spotify had the song 35 s ahead of the player (the pause unheard of), and from then on 62 s behind it
  (the play taken for that moment's). The page shows its own player's position, which was the true one; another
  of the visitor's devices, following along, would have shown Spotify's.
- **A renewal's answer lost.** With the song paused, one renewal was sent whose answer was thrown away before the
  site had it. Spotify had answered 200 with an hour's token and no refresh token, so the one the browser kept
  stayed good: the page's next renewal, 53 minutes later, was made with it and went through. None of the four
  renewals that Spotify answered for this session that day brought a refresh token.
- **A track's end with the player's token run out** (the second walk: a track of 8:01 on an album of the library,
  pressed 5:40 before the server's end, the album's later tracks queued behind it by the page). The page renewed
  its own token five minutes before the end (294 ms); Spotify's player was not handed it and asked for nothing.
  Fifteen seconds past the server's end the track was brought to 1:45 before its own end, and nothing more was
  pressed. Thirty seconds after Spotify's end of the player's token the page handed the next track to Spotify
  (`POST /api/player/queue`, 200 in 297 ms): half a second after that answer the player asked for a token and was
  handed the renewed one at once, with no request made for it. The track ended 29 s later and the next was named
  in the same moment, playing 0.04 s after (59.5 s past the old token's end): 47.2 s of it in 47.2 s, never
  paused, Spotify's own account agreeing with the player's each time it was asked. Next, pressed then, brought
  the third track in 0.28 s. No error came from the player, and the header said "Logged in" in each of 700
  samples. The rehearsal an hour before, with the player's token good, had gone the same way but for the asking
  (the next track playing 0.03 s after it was named, Next in 0.42 s).
- **The session's end, as Spotify says it.** With the third track playing, renewals were set to reach Spotify
  with a made-up refresh token in place of the visitor's, the access token's cookie was put away as its end
  would, and Next was pressed. The play route, with no token and Spotify refusing the renewal (400
  `invalid_grant`, "Invalid refresh token"), answered 401 and touched nothing; the page asked the token route for
  a fresh token, Spotify refused again, and the route cleared the cookies and answered `null`. The music stopped
  0.7 s after the press; a second after it the header said **Log in**, and the shop said "Your Spotify session
  has ended. Log in again to see your library and to listen." for ten seconds. Half a minute on, no cookie was
  left, the tab's copy of the library was gone, the player and its sheet were put away, and the album's page, the
  visitor's until then, said "This album isn't on the shelves. It may have been taken down, or it belongs to a
  Spotify library that isn't connected in this browser." Spotify's player itself was paused and not disconnected:
  its state could still be read half a minute later. So the tab is left among the visitor's devices until it is
  closed; that much is read from the player's staying connected, since Spotify's list of devices could not be
  asked by then, with no token.

So a renewal that fails costs the visitor nothing while the token lasts, and nothing they are told of after it:
Spotify's player goes on with the track it has, pauses and plays again, with no token at all, and is handed one
within half a minute of the account service answering. With something queued behind it, a track's end is not the
first thing the player has to say to Spotify on a token run out: the hand-over 30 s before it is, and the player
asked then. And Spotify's `invalid_grant`, as it really comes, ends the session the way it was built to.

What was pretended, and what was not seen. "No answer" was a request not sent: a 5xx, a 429 or a timeout of
Spotify's own could not be provoked. The session's end was Spotify turning away a refresh token it had never
given: the owner's sign-in itself was not ended (the app was not removed from their account), so what Spotify
does to a browser's player, and to a token already handed out, when it ends a sign-in was not seen, nor that it
says `invalid_grant` then, which is its page's word for it. No track ended with nothing handed over before it
(the queue's last, a track set to repeat, Spotify's own picks) while the player's token had run out, and no new
track had to start with no token to be had. Not seen either: a renewal that brings another refresh token, a
second tab, a host with several copies of the server, a browser other than Chrome. The walk's last step logged
the test profile out. Asked the same day with requests made up for it, Spotify's account service said
`invalid_grant` of a refresh token it doesn't know even with a client id it doesn't know, and `invalid_client`
only with no client id or a wrong secret (`docs/api.md`, "Spotify's rules this is built to").

**Log out takes the tab out of Spotify's devices, and a login that Spotify ends is asked for again unseen** (29
December 2026). The owner asked that the site disconnect Spotify's player when a visitor logs out (it was only
paused until then, and the tab stayed among the visitor's devices until it was closed: the last bullet of the
entry above), and whether a session that ends could be logged in again in the background. What the site does now
is under "Connecting Spotify" ("Staying logged in") and "The player"; how, and what Spotify's pages say of it
(read that day), is in `docs/api.md`.

Two things had to be found out on Spotify itself first, and each changed what was built (`docs/api.md`,
"Spotify's rules this is built to"). From a browser signed in to Spotify, on an account that allows the app,
Spotify stops every PKCE sign-in at its own page for an **Agree**, and sends one made without PKCE, with the
app's client secret, straight back with a code; but that one it takes only at a redirect address registered to
the port, and answers `error=server_error` at any other. So a session is asked for again with the secret, in a
frame nobody sees, and the secret serves that alone: the sign-in a visitor starts is PKCE as it was, at whatever
port the site runs on. And Spotify's script gives a page one player that plays. The change as first written made
a new player at the log-in that followed a logout, which the stand-in of the walks above allowed, each of its
players being a device of its own; on Spotify itself that player was `ready` with a device Spotify's servers
never listed. So the tab keeps its one player, disconnects it at a logout and connects it again, and the stand-in
for Spotify's player was written anew from Spotify's own script: one frame and one device to a page, a second
player `ready` with an id nobody knows, and a player that says, a moment after it is disconnected, that it holds
nothing.

It was walked against stand-ins loaded into the server of the built site, so that the site's own routes ran,
cookies and all, and nothing reached Spotify: one for its account service, which turns a refresh token away when
told to, as Spotify ends a session, and notes of each request whether it came with the secret or with a PKCE
verifier; and one for its sign-in, answering the browser as Spotify was seen to (straight back with a code; an
error at the address, as for a port not registered) or in the ways that were left to pretend (its own page, or
its log-in page, neither of which a frame may show; no answer at all; a code that the account service then
refuses).

The routes by themselves, asked by a script with no browser (50 checks with a secret set, 13 without). With a
refresh token that Spotify turns away, the token route answered 200 and `null` with `again`, cleared the
session's cookies and set the leave to ask again, a cookie of two minutes for `/api/auth`; with nobody logged in
at all it gave none, nor did another route that found the session over (401, the cookies left alone). `GET
/api/auth/login?quiet=1` answered 403 `NOT_AGAIN` without the leave, with a leave that said something else, and
from another site or another origin even with it; with it, from the site's own page, it sent the frame to Spotify
with no PKCE challenge and no `show_dialog`, kept the state in a cookie with no verifier, and used the leave up.
The callback then answered 200 with nothing in it, exchanged the code once with the app's secret, and set the
refresh token's cookie for 400 days, marked as given to the secret; that session was renewed with the secret, and
a PKCE session on the same site as it had been given, with the app's id and no secret. **Log in** on a site with
a secret was PKCE as ever: the same parts in the same order, a verifier in the cookie, the code exchanged with
it, back at the page it was pressed on, and Cancel on Spotify's page still `?spotify=denied`. A sign-in unseen
that came to nothing (a code the account service refuses, Spotify's `error=server_error`, no code at all, the
account service down) ended in an empty 200 and no session, the server's log saying Spotify's word for it once,
and an error that was no plain word kept out of the log. Once Spotify had turned the secret itself away at an
exchange (`invalid_client`), a session's end gave no more leave and a leave given before was not taken, while
**Log in** went on working. The secret was in nothing the browser was sent. Without a secret, a session's end
gave no leave and `?quiet=1` was refused even with one; **Log in** and its renewals were as they had been, the
refresh token's cookie now for 400 days; and what had been made with a secret the site no longer has was ended by
the token route with nothing asked of the account service, a sign-in begun with the secret and come back to a
site without one saying `?spotify=failed`, nothing exchanged.

The page, at 390×844 with touch, the same with reduced motion, and at 1440×900 (with a secret set, 13 scenarios
and 109 checks at each; without one, 4 scenarios and 36 checks):

- **Sent straight back.** With a record playing, the stand-in was told to turn the session's refresh token away,
  and another record was pressed. The play route answered 401; the token route, asked for a fresh token, `null`
  with `again`; a frame with no size, hidden, went to the site's sign-in and on to Spotify's with no challenge,
  came back to the callback (200), and was taken away; and the token route, asked again, handed out the new
  session's token, 0.09 to 0.18 s after the old one's end. The press was made again and taken, and the pressed
  record played on the same player, none made and none disconnected. The header never said **Log in**, nothing
  was said by the shop or in the sheet, nothing on the page moved, the library was read again, once, the cookies
  held the new session, and no frame, leave or state was left. The console had three lines: the refused press
  (401), the page's own `[api] Spotify has ended the session: it is asked for again, unseen`, and Chrome's
  refusal to show the callback in a frame.
- **Found by the page's own renewal**, with nothing pressed: the stand-in's token of seven minutes came due a
  minute into a song, the renewal found the session ended, and it was made anew in the frame. The song never
  stopped and the header never said **Log in** (317 to 320 looks); Spotify's player, asking for a token then, was
  handed the new session's; and that session was renewed in its turn by the page's timer, with the secret.
- **Where Spotify would have something to ask**: its own page for an **Agree**, or its log-in page for a visitor
  who is no longer signed in to it. Nothing came back and the callback was not asked; the token route, asked
  again, said that nobody is logged in, with no leave this time; 0.2 to 0.4 s after the session's end the header
  said **Log in** and the shop "Your Spotify session has ended. Log in again to see your library and to listen.";
  the player was put away and Spotify's player disconnected, the tab no longer a device; the cookies and the
  tab's copy of the library were gone; and **Log in** led to the sign-in and back to the page. Spotify's sign-in
  was asked once: there is no second try.
- **No answer from Spotify's sign-in**: the frame was given eight seconds, the header saying "Logged in" and the
  music playing meanwhile, and the session then ended as above. **A code the account service refused**, and **an
  error at the address** (the port not registered): the callback answered 200 in the frame, no session was made,
  and the session ended as above; for the error, the server's log said `[api] Spotify would not sign the visitor
  in again unseen: server_error`.
- **Two tabs**: the second stayed logged in and never said **Log in**, made no frame of its own (Spotify's
  sign-in was asked once in all), and each tab read its library again, once; the first tab's record played on.
  **Somebody else signed in to Spotify by then**: the header named them, and the shelves and the tab's copy of
  the library became theirs, with nothing said. **A session that had itself been made with the secret** ended and
  was made anew in the same way.
- **Log out**, with a record playing: the header said **Log in**, the player was put away, and Spotify's player
  was disconnected and kept (one made, one disconnected, no device left). The site forgot the session (204);
  nobody was asked again (no frame, no sign-in, no leave, no cookie left); nothing was said, and the console had
  no error. **Log in** then went to Spotify in the tab with a PKCE challenge, with a secret set as without, and
  its code was exchanged with the verifier; back at the page the shop said "Logged in with Spotify.", the page,
  loaded anew, had a player of its own, and a record played.
- **Logged out in another tab, and in again there**: this tab said **Log in** by itself and its player was
  disconnected, as the other tab's was. What the player said as it let go, that it holds nothing (four states),
  was not taken for the music having moved: Spotify was asked nothing, and nothing was said. Logged in again in
  the other tab, this one said "Logged in" by itself and connected the player it had, as the same device (one
  made, two connects, one disconnect); a record played on it at the first asking (204, no 404); and **Log out**,
  pressed here, disconnected it again.
- **Logged out while the player was still connecting**: it was disconnected and not replaced, whoever waited for
  it was told that nobody is logged in (the console said once that the player could not be readied ahead of a
  tap), and the `ready` that came late was not taken for a player connected. Logged in again from another tab,
  the page connected the player it had kept, and a record played at the first asking.
- **With no client secret set**, a session's end was as it had been, the header saying **Log in** and the shop
  that the session has ended, with no frame made and Spotify's sign-in not asked; Spotify's player was
  disconnected, as above. The three walks of a logout went as with a secret.

The walks of the entries above ran on the same build, on the stand-in for Spotify's player that they were written
with, whose every player is a device of its own: the session's (107 checks at each of the three settings, and its
routes'), the sign-in's and the empty library's (at each of the three, against the pretend Spotify for sign-ins:
15 for the empty library), and at a phone's size the page left idle (50), the signed-out shelf (29), the queue's
(125), the devices' (277, and its 272 at 1440×900) and the sheet's. All of their checks passed but three, which
no longer hold and were left as they are: the two that expect the refresh token's cookie to last 180 days, one
among the session's routes (43 of its 44 passed) and one in the sign-in's walk (26 of 27 at each setting); and
one of the sheet's (138 of 139), that two of its made-up titles take two lines, which turned out to hang on the
four letters the walk draws for them each time (drawn as on 28 December, both did, and the scenario passed, 29 of
29). The typecheck, the lint and the build (293 pages) passed.

**On Spotify itself** (00:00 to 01:37, and 03:28 to 03:30), on the owner's account in their test profile,
headless Chrome at 390×844 with touch, muted; nothing was typed or pressed on a page of Spotify's, and no token,
cookie, code or state was read. Five probes of its sign-in gave the two rules above (`docs/api.md` has what each
was sent and answered). Then three walks on the owner's development server, at the address its Spotify app has
registered, a session ended each time as the day before: a made-up refresh token put in the browser's cookie,
which Spotify turned away (`invalid_grant`). The first ran on the change as first written, and is how the second
player's fault was found; the second on the player as it is; the third on all of it as it is (`docs/api.md`,
"Seen on Spotify itself on 29 December"):

- **Logged in unseen as a page loads** (each walk): 0.50 to 0.64 s from the token route's `null` to the new
  session's token, of which Spotify's own answer took 0.23 to 0.25 s; the refresh token's cookie was set for 400
  days, and the header named the visitor once the library had been read, as at any load.
- **A session ended under the music**, found by a press of Next (the first and third walks): 0.68 and 0.53 s from
  the session's end to the new token, 1.9 and 1.6 s from the press to the play taken; in 55 looks over 14 s each
  time the header never said **Log in**, the player was never silent and nothing was said; the next track played
  on the same player and device.
- **Log out**, twice with nothing playing and twice under the music (the second and third walks): `disconnect()`
  0.4 to 0.6 s after the press; its frame asked Spotify to delete the device (204), and the player said that it
  holds nothing, 1.1 s after the press at the latest; no cookie was left, nothing was said, and Spotify's sign-in
  was not asked. Five and twenty seconds after one of them, Spotify's list of devices, asked with another
  session's token from a page with none of the site's code, did not have the tab.
- **Logged in again without loading the page** (the second and third walks: the page was told of a log-in
  elsewhere, as a second tab's would tell it): the same player was connected and was the same device, `ready`
  0.34 s after its token, one player made in the page in all; Spotify's list had it within three seconds, and in
  the second walk the shelf's Play played on it at the first asking.

Not run. Any browser but Chrome: Safari, Firefox and Brave keep a site's cookies out of another site's frames as
they come, by their makers' accounts, so the frame there should find nobody signed in to Spotify and the session
end as it did before; that was walked against the stand-in's log-in page only. On Spotify itself: a visitor who
has signed out of Spotify or removed the app (what its page does in a frame was seen for a PKCE sign-in only:
refused, by `x-frame-options: deny`); another account signed in by then; a second tab open as the session ends;
the deployed site, over https at its registered address; and a session that Spotify itself ends, which can't be
made without removing the app or waiting six months. Nor is it known that a session made unseen has six months of
its own: Spotify's page counts them "from when the user authorizes your app", and doesn't say whether a sign-in
it sends straight back is one. If it isn't, such a session would be ended at its first renewal and asked for
again, an hour on each time, with the library read again. Three older recoveries of the player (one that drops
and does not come back in eight seconds, one that is refused or refuses its token, one whose device Spotify no
longer knows) still made a second player in the page, and were not mended then (they were later that day: the
next entry): by what was seen that night such a player is named a device that Spotify's servers don't have, so
that nothing can be played on it until the page is loaded anew (`docs/api.md`, "The tab's player, over time";
Spotify's refusal of such a play was not itself seen).

**The tab's one player is connected again, and never replaced** (29 December 2026). The owner asked for the three
recoveries of the entry above to be mended. Each let the tab's player go and made another, which on Spotify
itself is a device its servers don't have: a player that drops and says nothing for eight seconds, one that can't
connect or is refused, and one whose device Spotify no longer knows. Now the page keeps its one player whatever
becomes of it: where it let it go, it disconnects it and keeps it, and the next press, or **Try again**, connects
it again; one that says nothing is disconnected and asked once more before the sheet says so. What the page does
is under "The player"; why, in `docs/api.md` ("The tab's player, over time").

What Spotify's player does as it connects, disconnects, drops or is refused was read that day in its script, as
text, since the reference says none of it (`docs/api.md`, "Spotify's rules this is built to", "What Spotify's
script does"). Two things it showed changed what was built. Asked to connect while its connection is up, a player
answers yes and does nothing more, so one that says nothing is disconnected before it is asked again: connecting
from nothing registers its device anew. And it waits without end for a token it has asked for, which holds up its
connecting and its disconnecting alike, so every asking is answered, late if need be, and one that comes while
nobody is signed in is answered with the token of whoever logs in next in that page.

The stand-in for Spotify's player that the walks had used gave each player a device of its own, which is how the
three faults went unseen. A new one does what the script was read to do: one asking for a token at a time and
none given up, the same token refused once, a connection made only from nothing, the device registered at each
and deleted at each disconnect, which needs a token, and a drop that loses the device and a return that says
`ready` at once. A new walk against it (14 scenarios, each in a page of its own, nothing sent to Spotify) passed
at 390×844 with touch, the same with reduced motion, and at 1440×900, twice at a phone's size; in each scenario
the page made one `Spotify.Player`, and nothing it said carried Spotify's own words. At a phone's size:

- **As before.** Ahead of a tap the tab was a device; a record played, paused, resumed with no new start, and
  another played on the same device, the player connected once. A connection that Spotify's script made again by
  itself was used as it was, with nothing asked of the player.
- **A drop.** Play pressed offline, and online again 1.5 s later: `ready` came before the device was registered
  again, so the play route answered 404 once and 204 at the retry 0.9 s later, with nothing said. Kept offline,
  the player said nothing for 8 s and was disconnected and asked once more; online again meanwhile, the record
  played 12.2 s after the press. With a connection up behind the page's back (asked to connect, the player
  answered yes and said nothing), it was disconnected after 8 s, connected from nothing, and played 9.7 s after
  the press.
- **A player that never answers.** After both waits (29.2 s) the sheet said "Spotify's player did not answer."
  with **Try again** and **Open in Spotify**, and the tab was no device; once the stand-in registered devices
  again, **Try again** played.
- **A device Spotify had lost**: 404 twice, the sheet said "Spotify lost sight of this tab. Press play again.",
  and the player was disconnected; the next press, and in another scenario **Try again** after a record had
  played, connected the same player, registered anew under the same id, and played on it.
- **Refused.** For the account's plan: the Premium words, with nothing started; pressed again, the same words
  0.64 s later; once the account had Premium, the next press played, with no reload. With the owner's-Premium
  words, those. A browser that can't run the player: its words at the first press (0.47 s) and at the second
  (0.09 s), the player not asked again. A player that couldn't connect: nothing said ahead of a tap, "Spotify's
  player could not connect." at the press, with **Try again**, which played once the stand-in took tokens again.
  A token refused while the visitor was still logged in: "Spotify's player lost its connection. Press play to go
  on." with **Try again**, the player disconnected; **Try again** connected the same player, and it played.
- **A session's end with the player's own token run out**: disconnecting, the stand-in asked for a token to
  delete the device, which could not be had, and listed the tab meanwhile; logged in again in the page, it was
  handed the new session's token, finished, and the same player was connected again and played.

Against the player's code as it was before this change, the same walk at a phone's size failed 25 of its 64
checks, in 11 of its 14 scenarios: each of those made two to four players, and none played again. The other three
(a plain play, a connection Spotify's script made again by itself, a quick drop and return) passed, the change
leaving them alone.

The older walks ran again on the same build: that of a session asked for again unseen and of **Log out** (109
checks at each of the three settings with a secret, 36 without; its routes' 50 and 13), and at a phone's size the
session's (107, and its routes' 43 of 44), the sign-in's (26 of 27), the page left idle (40: three of its
scenarios expect what the code did before, a new player or one let go at each refusal, and were left out, the new
walk having them), the signed-out shelf (29), the queue's (125), the devices' (277) and the sheet's (140). The
session's walk now expects in one scenario the same player connected again, where it expected a new one. All
passed but the two checks that expect the refresh token's cookie to last 180 days, one among the session's routes
and one in the sign-in's walk, as before this change. The typecheck, the lint and the build (293 pages) passed.

**On Spotify itself** (12:30 to 12:41, on the owner's account in their test profile, headless Chrome at 390×844
with touch, muted; logged in unseen at each walk's start and out at its end; nothing typed or pressed on a page
of Spotify's, no token, cookie, code or state read). The walk played a track of the library, paused it, told
Spotify's frame alone that it was offline and then online, and made up, in the page, the play route's 404 for the
next two starts, so that the page put its player away for real (nothing was sent for those two). A first try, at
11:33, found the account playing on the owner's own development page and left it alone. The second ran into a
fault of the walk's, which left the frame offline; the third ran as meant (`docs/api.md`, "The tab's player, over
time", "Seen on Spotify itself"):

- **A device Spotify no longer knows** (the third walk). The page disconnected its player, whose frame deleted
  the device (204) 0.38 s later; **Try again**, 1.3 s after that, connected the same player with the token it
  had, asked for twice, 0.56 s apart, as the script has it; the device was registered anew and `ready` with the
  same id 1.2 s after `connect()`, and the record played 3.8 s after the press, on the device Spotify then listed
  as active. One player was made in the page. **Log out** then: `disconnect()` 0.69 s after the press, the device
  deleted (204), and the player held nothing at 1.29 s.
- **Online again** (the third walk): `ready` 26 ms after the frame was online, and the device registered anew by
  the frame itself 0.37 s after. **Offline** could not be made there: Chrome's offline, told to the frame alone,
  made its `navigator.onLine` false but gave it no `offline` event, and it said nothing.
- **A connect that goes through after a disconnect** (the second walk, by its fault): with the frame left
  offline, the two connects of **Try again** waited, and the page said after both waits that the player did not
  answer, as it should; brought back online at the walk's end, the frame went through with both, connecting and
  registering the device, and the disconnect of the **Log out** that came meanwhile did nothing (no `DELETE`).
  The tab was closed 2.5 s later.

What it cost the account: three sessions made unseen, three reads of the library, and some 20 s of its music
played with the sound off. In the third walk the console had only the page's line for the session asked for again
unseen and Chrome's refusal to show the callback in a frame.

Not mended then, and both so before this change (they were later that day: the next entry): a **Log out**, or a
session's end, once the player's own token has run out (a tab left an hour or more with nothing played): its
frame asks for a token to delete the device, none can be had, and the tab stays among the visitor's devices until
somebody logs in again in that page, or it is closed (read in the script, walked against the stand-in, not seen
on Spotify); and a connection made behind the page's back, as in the second walk, which costs the next press 8 s
more and leaves the tab among the visitor's devices after a **Log out**, until it is closed (`docs/api.md`, "The
tab's player, over time"). Not run: a drop of the network itself on Spotify (above); a refusal for the account's
plan, a browser that can't run the player, and a token refused, on Spotify itself; and any browser but Chrome.

**The player let go of in its last two corners** (29 December 2026, afternoon). The entry before left two ways
for the tab to stay among the visitor's Spotify devices after the page had let its player go. A `connect()` that
Spotify's script has under way goes through whatever comes after it, and a `disconnect()` made meanwhile leaves
the script nothing to disconnect later: the page now never disconnects its player while a `connect()` of its own
is under way, and disconnects it once the last of them has answered, if it still holds it put away. And a player
whose own token has run out (after an hour) asks for a token to delete the device as it is disconnected, which a
session that is over could not give: the page now keeps the token it held when the session ended for a minute, in
memory and for the player alone, and hands it over. What the page does is under "The player"; why, in
`docs/api.md` ("The tab's player, over time").

The stand-in for Spotify's player changed in one thing: its `connect()` now answers once the device its
connection led to is registered, with `ready`, as Spotify's did at 12:32 that day (a misreading, put right that
night: the next entry). It used to answer before registering, which left no time between a connection's token and
its answer for a **Log out** to come. Against my own `next start` of the site, with a pretend Spotify, the walk
of the player's recoveries ran with six new scenarios (19 in all, one of the new in place of the older one that
had shown a corner), at a phone's size (390×844, touch), at that size with reduced motion, and at 1440×900, and
all its 102 checks passed at each:

- **A press while offline, given up on** after both waits (28 s): the sheet said that the player did not answer,
  and the page had not disconnected the player, its two connects being under way. Online again, both went through
  and registered the device, and the page disconnected the player once they had answered: the device was taken
  off the list. **Try again** then played 0.8 to 0.9 s after it was pressed, connecting from nothing, where it
  used to take 8 s more.
- **The same, with Log out while those connects registered the device** (as on Spotify at 12:32): once they had
  answered, the player was disconnected, and the tab was no device after the **Log out**.
- **Log out while a press waited to be online**, online again a moment later: the connect asked for a token, was
  handed the session's last, went through, and was disconnected at once. Nothing was asked of the site after the
  logout.
- **Log out once the player's own token had run out**, nothing played: disconnecting, the player asked for a
  token, was handed the session's last, and took the tab off the list.
- **A session's end in another tab** with a record playing and the player's token run out (the scenario that
  showed the corner before): the tab was taken off the list at once; logged in again, the same player connected
  and played.
- **The same Log out, online again only after a minute**: the session's last token was no longer handed, and the
  connect waited for a token and registered nothing. Logged in again, it was handed the new session's token, and
  the same player connected and played 0.1 to 0.2 s after the press.
- **A drop that outlasts the first wait**, an older scenario, now has its disconnect held back while its connect
  is under way; the player being wanted again by the time that answered, it was never made.

At 1440×900 the first run failed one check by a fault of the walk's own: it looked for the second record's start
while the first still played, before that press had been answered. Mended to wait for the start, the walk passed
there in full, and that scenario alone three times more.

Against the code as it was before this change (`3c4a936`), the same walk at a phone's size failed 10 of its
checks, in 7 of its 19 scenarios: the six new ones, and the drop that outlasts the first wait, whose disconnect
the page made at once, its connect under way. Connects that went through after the page had disconnected its
player left the tab among the visitor's devices, after a **Log out** too; a player whose token had run out asked
for one to delete the device, was handed none, and stayed listed; and a connect left waiting at a **Log out** was
owed a token until somebody logged in again, whose press then played 6.5 s after it was made. The other twelve
passed.

The older walks ran again, on a build of the same code: that of a session asked for again unseen and of **Log
out** (109 checks at each of the three settings with a secret, 36 without; its routes' 50 and 13), and at a
phone's size the session's (107, and its routes' 43 of 44), the sign-in's (26 of 27), the page left idle (40,
without the three scenarios the entry before left out), the signed-out shelf (29), the queue's (125), the
devices' (277) and the sheet's (140). All passed but the two checks that expect the refresh token's cookie to
last 180 days, as before this change, and one at 1440×900 in the walk of a session asked for again unseen: there
the page's layout shifted once (by 0.0084), 0.6 s after the session's end and 0.27 s after the new session's
token; what moved was not recorded. That walk had passed at that size in both its earlier runs, and the scenario,
run four times more at that size recording what moved, saw nothing move after the page's opening. It takes
neither path changed here: the player connected once and was never disconnected, and the session never ended in
the page's eyes. It is left open (found the next morning, two entries on: "Recently played" making room). The
typecheck, the lint and the build (293 pages) passed.

Not run: either corner on Spotify itself. A frame's own token can't be made to run out there short of an hour's
wait, and the connects that go through late were seen there only before this change (12:32), not with the page
holding its disconnect back. Nor any browser but Chrome. The second was run there that night, and did not hold:
the next entry.

**A late connection let go of once its device is registered** (29 December 2026, night). Run on Spotify itself
(below), the entry before's mend of a connection made behind the page's back did not hold. Spotify's `connect()`
answers once its connection is up, and only then registers the device, 0.1 s later; the page disconnected at the
answer, which did not stop the registration, and the tab stayed among the visitor's devices, after a **Log out**
too. The page now takes a `connect()` answered yes to be under way until its device is registered, which `ready`
says (or a refusal of the account, which the registration gives in its place), or for 5 s when neither comes,
and makes the disconnect it held back then. What the page does is under "The player"; why, in `docs/api.md`
("What Spotify's script does", "The tab's player, over time").

The stand-in for Spotify's player was put right: its `connect()` answers once its connection is up again, and it
registers the device 0.1 s after; a registration that a disconnect came during goes on, says `ready`, and is
never deleted, as on Spotify. The afternoon's answered with `ready`, after the walk of 12:32, where the page,
busy with the **Log out**, took both at once: against it the afternoon's mend passed. Against my own `next start`
of the site, with a pretend Spotify, the walk of the player's recoveries ran with two new scenarios made as on
Spotify at 22:52 (21 in all), at a phone's size (390×844, touch), at that size with reduced motion, and at
1440×900, and all its 113 checks passed at each:

- **Put away, then offline with no word**, and **Try again** given up on after both waits: online again, both
  connects went through, the page disconnected the player at their device's `ready`, and the device was taken
  off the list. **Try again** then played 0.84 to 0.87 s after it was pressed, on the same device.
- **The same, with Log out while the connect waited**: online again, the connect was handed the session's last
  token, went through, and was disconnected at its device's `ready`; the tab was no device after the **Log
  out**, and nothing was asked of the site after it.

The first run at a phone's size failed one check, in a scenario of the afternoon's: a player refused for the
account's plan, pressed again, said so 9.7 s after the press where it should at once. The refusal comes from the
device's registration, in place of its `ready`, so the disconnect it called for was held back the full 5 s; the
press came meanwhile, found the player still connected, and waited 8 s for a `ready` that a connection already up
never says. A refusal now ends the wait as `ready` does: pressed again, the words came 0.69 to 0.84 s after the
press, and the walk passed in full. At 1440×900 the first run failed one check by a fault of the walk's own: it
keeps a start once it has read its answer, which can be after the page has said what that meant, and it looked
for the second 404 as the notice came. Mended to wait for it, the walk passed there in full.

Against the afternoon's code (`7bda29c`), the same walk at a phone's size failed 7 of its checks, in 6 of its 21
scenarios: the five that a late connection takes (the two new, the press given up on offline, with a **Log out**
or without, and the **Log out** while a press waited to be online), each broken off as it waited for the device
to be taken off the list, which never came, as on Spotify at 22:51 (one after a check of its own timing had
failed too); and the same fault of the walk's as at 1440×900. The other fifteen passed.

The older walks ran again, on a build of the same code: that of a session asked for again unseen and of **Log
out** (109 checks at each of the three settings with a secret, 36 without; its routes' 50 and 13), and at a
phone's size the session's (107, and its routes' 43 of 44), the sign-in's (26 of 27), the page left idle (40),
the signed-out shelf (29), the queue's (125), the devices' (277) and the sheet's (140). All passed but the two
checks that expect the refresh token's cookie to last 180 days, as before, and three others. One scenario of the
first walk, a **Log out** while the player was still connecting, expected the disconnect 1.2 s after it: the page
now holds it back until the connect is through, and that stand-in's registration, made to take a minute, ends
only at a disconnect, so the disconnect came 5 s after the connect's answer. Where the page opens in less than
that (with reduced motion, with a secret and without) it came 1.7 s after the **Log out**, and the check failed.
It now waits for the disconnect and checks that it came within those 5 s: it passed at all six settings (0.43 to
0.57 s after the **Log out**, and 1.66 and 1.75 s with reduced motion). And once at a phone's size with a secret,
in the scenario of a session that Spotify ends under a press (`back`), the page's layout shifted, by 0.0298,
0.24 s after the new session's token, as it had at 1440×900 in the afternoon (the entry before). Run six times
more at that size, recording what moved, it saw nothing move after the page's opening. The scenario takes no path
changed here: the player connected once and was never disconnected. It was left open, and found the next morning
(the next entry). The typecheck, the lint and the build (293 pages) passed.

**On Spotify itself** (22:51 to 22:53 on the afternoon's code, 23:24 to 23:26 on this one: the owner's account
in their test profile, headless Chrome at 390×844 with touch, muted; logged in unseen at each walk's start and
out at its end; nothing typed or pressed on a page of Spotify's, no token, cookie, code or state read). The walk
played a track of the library, made up in the page the play route's 404 for the next two starts, so that the
page put its player away for real, told Spotify's frame alone that it was offline, pressed **Try again**, and
brought the frame online again once the page had given up (28 s); then did the same with a **Log out** while the
connect waited, online again 2 s after it (`docs/api.md`, "The tab's player, over time", "Seen on Spotify itself
that night"):

- **On the afternoon's code**: online again, the two connects answered yes 1.04 s after, and the page
  disconnected 1 ms after the answers; the frame asked to register the device all the same, said `ready` with
  its 200, 0.10 s after the answers, and deleted nothing: the tab was still among the account's devices. After
  the **Log out** the same, the disconnect 0 ms after the answer. **Try again** played 5.0 s after it was
  pressed.
- **On this code**: the two connects answered yes 1.07 s after, the frame asked to register the device 4 ms
  later and said `ready` with its 200, 0.12 s after the answers; the page disconnected 1 ms after `ready`, and
  the frame deleted the device (204): the tab was no longer listed. **Try again** played 3.8 s after it was
  pressed, on the same device, with the page's one player. After the **Log out**, the connect was handed the
  session's last token, twice, and its device was registered and deleted (204) the same way, the disconnect
  0.11 s after the answer; the page asked the site for nothing but the logout.

What it cost the account: two sessions made unseen, two reads of the library, and under a minute of its music
played with the sound off. The console had the page's own lines (the session asked for again unseen, the player
that said nothing when asked to connect, the one connected after it was put away) and Chrome's refusal to show
the callback in a frame.

Not run: a frame whose own token has run out, on Spotify itself (it takes an hour's wait); a refusal for the
account's plan there; and any browser but Chrome.

**"Recently played" moves no card to make room** (30 December 2026). The layout shift that the walk of a session
Spotify ends under a press (`back`) saw twice, left open in the two entries before, was "Recently played" making
room. A song that begins goes in front of that row, and every card already in it moved along by one: 145 px on a
phone, 185 px at 1440×900. The walk presses a record of "Recently added", the row under it, so the row was in
sight. It moved at every such press, but Chrome leaves out of its count what moves within half a second of a
tap, and so did the walk: the row moved inside that time unless the session took longer to be made anew, as in
those two runs (0.63 and 0.31 s from its end to the new token; 0.07 to 0.2 s in the other runs but one, which
stalled for 1.7 s and passed, what moved in it not recorded). The reruns that recorded what moved kept only what
Chrome counts, and so saw nothing.

The row's cards are now keyed by their place in it, not by song: a song that begins goes in front by changing
what the cards show (one new to the row adds a card at its end), and no card moves.

Against my own `next start` of the site, with a pretend Spotify, the walk ran recording every shift, those
Chrome leaves out after a tap too, with what moved, the taps, and the row's cards as they changed:

- **On the code before**: at speed, the row's first card, with its sleeve and its disc, moved along as the
  pressed record began, 0.29 and 0.30 s after the tap at a phone's size (390×844, touch) and 0.39 s at
  1440×900: not counted. With the pretend account service made to take 0.6 s over each request, the new token
  came 0.75 to 0.80 s after the session's end, the row moved 2.2 to 2.3 s after the tap, and the walk failed:
  by 0.0298 at a phone's size (both runs) and by 0.0084 at 1440×900, the two values seen before.
- **On this code**, in nine runs (at a phone's size, at that size with reduced motion, and at 1440×900, slow and
  at speed), nothing moved as the pressed record began, counted or not, and the walk passed. In the five that
  noted it, the row's first card was the song begun, shown as playing, and the second the one before it.

The older walks ran again, on a build of this code: that of a session asked for again unseen and of **Log out**
(110 checks at each of the three settings with a secret, 37 without), and at a phone's size the player's
recoveries (113), the session's (107), the sign-in's (26 of 27), the page left idle (40), the signed-out shelf
(29), the queue's (125), the devices' (277) and the sheet's (140). All passed but the check that expects the
refresh token's cookie to last 180 days, as before.

Recording every shift found two more in the same walk, at its first press, older than this change and left out
of Chrome's count, as they come within a tenth of a second of the tap. **Play** turning to **Pause** widens the
shelf's buttons, by 13 px on a phone and by 20 px at 1440×900: on a phone the hint beside them then takes two
lines, as the stylesheet means it to, and its first line goes up 10 px; at 1440×900 the queue's button moves
20 px to the left. And at 1440×900 the first record played fills "Continue listening", which grows by 67 px
and takes the rows under it down. Not changed here, but in the next entry, as the owner chose: keeping them
still changes the page when nothing plays (on a phone the hint on two lines at all times; room kept in
"Continue listening" for a record it doesn't have).

The typecheck, the lint and the build (293 pages) passed. Not run: anything on Spotify itself (how the row is
laid out is the page's alone), and any browser but Chrome.

**The shelf's Play and the highlights keep their room** (30 December 2026). The two shifts the entry before left
open, mended as the owner chose:

- **The shelf's button** holds **Play** and **Pause** in one place, the word not said unseen (each with its
  roll-over), so it is as wide as **Pause** whichever it says: the hint and the queue's button beside it stay
  where they are as one turns to the other. On a phone the hint takes its two lines at all times (the button is
  62 px wide there where **Play** alone was 49, and 93 px at 1440×900 where it was 73).
- **The highlights**, with nothing in them yet, keep the room of what they will hold, unseen under their words:
  "Continue listening" a record's (its disc, a title of two lines, the artist, the bar, the button), "Recently
  played" a row of one card. The first song played takes that room, and the rows under them stay where they
  are. A record's title has room for two lines, a short one on the second (as in the player's sheet), and every
  card has room for a title of two lines and two lines under it, so neither block changes height with what it
  shows. The cost is before anything is played: the two blocks are 77 and 191 px taller than their words on a
  phone, and 86 and 227 px at 1440×900.

Found on the way, in the same moment, and mended with it: the count beside "Recently played" going from "—" to
"01" grew 2 px leftwards (it now has two digits' room, and the dash and the number are two things, not one text
that grows); React turned the room's box into the row's instead of replacing it (a `div` both, in one place),
which Chrome counted as a move though nothing was seen to move (they are keyed apart); and on a phone the room's
line for the artist, without words, was 0.03 px shorter than a line with words (`1lh` rounds down; it now holds
a space).

Against my own `next start` of the site:

- **A new probe**, signed out on the demo shelf (its synthesiser playing, nothing asked of another host), at a
  phone's size (390×844, touch), at that size with reduced motion, and at 1440×900, recorded every shift (those
  Chrome leaves out after a tap too) while it pressed the shelf's **Play**, pressed it again, and pressed a
  record of "Recently added" with the highlights in sight. Nothing moved from the page's opening to the last
  press. The foot's three boxes and the blocks' heights and places held to a hundredth of a pixel, the count's
  box too, and a long title and a short one left a record and a card as tall.
- **The walk of a session Spotify ends under a press** (`back`), signed in on a pretend Spotify, recording every
  shift, in seven runs (at a phone's size slow and at speed, with reduced motion, and at 1440×900 slow and at
  speed): all passed, and nothing in the shelf's foot or the highlights moved at any time. On the code before,
  the same walk had recorded both shifts at its first press.
- **The older walks**: that of a session asked for again unseen and of **Log out** (110 checks at each of the
  three settings with a secret, 37 without), and at a phone's size the player's recoveries (113), the session's
  (107), the page left idle (40), the signed-out shelf (29), the sign-in's (26 of 27), the queue's (125), the
  devices' (277) and the sheet's (140). All passed but the check that expects the refresh token's cookie to last
  180 days, as before.

Left as it is here, and mended in the next entry as the owner chose: a thing's own words changing in place. A
record's title going from one line to two moves its first line up (the words stand on the second); inside a
card, the artist's line stands under the title, a line lower under a title of two, so in "Recently played",
where a song that begins changes what each card says, that line moves with it. Chrome counts both (0.0013
together on a phone, a long title against a short one). Keeping them still means changing how every card
looks: a title's two lines kept under a short one, or titles of one line.

The typecheck, the lint and the build (293 pages) passed. Not run: anything on Spotify itself (the layout is the
page's own), and any browser but Chrome.

**Titles' lines and every Play button stay in place** (30 December 2026). What the entry before left, mended as
the owner chose, with the other buttons whose words change:

- **Buttons whose words take turns** lay all of them in one place, those not said unseen (`OneOf` in
  `components/ui/Button.tsx`, which the shelf's **Play** now uses too): a release's head says **Play album**
  (or **Play song**) and **Pause** at one width, so **Spotify** beside it stays put; the artist's picture says
  **Listen** and **Pause** at one width, so **Trailer** stays put; "Continue listening" is as wide saying
  **Resume**, **Play** or **Pause**. The player's own controls were already icons of one size.
- **Titles**: a record's title in "Continue listening" starts on the first of its two lines (a short one leaves
  the second empty), and a card's title has two lines of room, so neither the title's first line nor the lines
  under it move when a title of one line gives way to one of two. On a phone a card with a short title shows a
  line's gap between the title and the artist.

Against my own `next start` of the site, the probes ran first on the code before and failed where they should:
"Continue listening"'s button 62 px wide saying **Pause** and 49 saying **Play** on a phone (93 and 73 at
1440×900), a long title against a short one moving the record's first line and a card's lines (two shifts),
and at 1440×900 the head's button shrinking from 179 px to 93 as it turned to **Pause**, **Spotify**'s place
with it (a shift Chrome left out after the click). On this code, at a phone's size (390×844, touch), with
reduced motion, and at 1440×900:

- **The home page's probe** (signed out, the demo shelf, every shift recorded, counted or not): nothing moved
  from the page's opening to the last press, a long title and a short one moved nothing, and "Continue
  listening"'s button was as wide saying **Pause** as **Play**.
- **A release's page**: its record played from the head (on a phone, whose head hides its buttons, from
  **Listen**) and paused from **Listen**; both buttons and their neighbours kept their boxes to the hundredth
  of a pixel, and nothing moved.
- **The walk of a session Spotify ends under a press** (`back`, slow, at a phone's size and at 1440×900): passed,
  and nothing in the shelf's foot or the highlights moved at any time.
- **The older walks**: the session asked for again unseen and **Log out** (110 at each of three settings with a
  secret, 37 without), the player's recoveries (113), the session's (107), the page left idle (40), the
  sign-in's (26 of 27, the 180-day cookie check as before), the queue's (125), the devices' (277) and the
  sheet's (140). The signed-out shelf's walk read **Listen**'s whole text, which now holds the unseen **Pause**
  too, and failed twice on that; read as the word said (a copy of it), it passed, 29 of 29 at a phone's size
  and at 1440×900. Screen readers hear the button's own label, which says one thing.

The typecheck, the lint and the build (293 pages) passed. Not run: anything on Spotify itself, a trailer's button
beside **Listen** (the pretend site has no YouTube; its box is **Listen**'s neighbour, and **Listen** kept
its own), and any browser but Chrome.

**The sheet's title starts on its first line** (30 December 2026). The player's sheet still keeps two lines for
every title, but a short one now starts on the first and leaves the second empty, as in "Continue listening"
and the cards, so neither the title's first line nor the artist under it moves between songs. On a wide screen
the two were centred in boxes as wide as their words, which moved sideways as the words changed width: they
are now centred in boxes as wide as the column (which looks the same), and their words are keyed by what they
say, so a song's come in new rather than one centred text growing or shrinking in place, which Chrome counts.

A new probe (signed out on the demo shelf: the sheet opened over a record, a long title and a short one put in
as React puts a new song's, then **Next**, every shift recorded) failed on the code before: the first line moved
24 px on a phone and 39 px at 1440×900, where the title's box also moved sideways (three shifts). On this code
it passed at a phone's size (390×844, touch), with reduced motion, and at 1440×900: the first line and the artist
stayed to the hundredth of a pixel, and nothing moved. The walks that use the sheet passed: the player's
recoveries (113), the session's (107), the queue's (125), the devices' (277), and the sheet's at a phone's size
(140) and at 1440×900 (136), in a copy that expects a short title on the first line. Its first run at a phone's
size failed only its check that two of its titles take two lines: under that run's random tag one fitted on
one line (the pitfall met before); run again, all 140 passed.

The typecheck, the lint and the build (293 pages) passed. Not run: anything on Spotify itself, and any browser
but Chrome.

**The layout checks on Spotify itself** (30 December 2026). The checks of the three entries above, run on the
owner's account (the test profile logged in unseen on a `next start` of the build at port 3001, headless Chrome,
sound muted): the shelf's **Play** and **Pause**, two more records from "Recently added", the second pressed
after the session was ended (refused, asked for again unseen, played), the sheet's **Next** and **Back**, and a
release's **Play** and **Listen**, every shift recorded. At a phone's size "Continue listening" grew 16 px as a
record by three artists began, and shrank back with the next, moving everything under it: the time beside the
artists ("0:02 / 6:50") shrank to make room for them and broke onto a second line. Set into the block one by
one, 24 of the library's 344 records made it 16 or 32 px taller; the demo's names are all short. Now the time
keeps its one line and its width, and long artists are cut short. On this code all passed at a phone's size
(390×844, touch) and with reduced motion; at 1440×900 all but one: on **Next** the sheet's "Next in queue" loses
the track that begins, and the rows under it rise by one (Back puts it back): left here, mended in the next
entry. Also recorded, at the page's load: the visitor's name taking the place of "Spotify" in the header (Chrome
counts a shift of 0.0001; mended below), and the preloader's cells moving as its intro plays (0.0001; mended
below). The
typecheck, the lint and the build (293 pages) passed. Not run: any browser but Chrome.

**The sheet's queue holds still** (30 December 2026). "Next in queue" was a list of albums, each a list of its
tracks, every row known by its track: as a track began, its row went, and the rows under it rose by one; with
several albums queued, all those after the first rose with it (on Spotify itself, three albums queued: two shifts
at 1440×900, on **Next** and on **Back**). It is now one list of lines, an album's name and its tracks' lines
after it, kept by their place: a track that begins takes its words out of the list, not its line, and each line
says what follows it where it stood. A line's number and time come in new when they change (centred and
right-aligned words that change width in place count as a move). The list keeps the tallest room it has had
while the sheet is open, so its foot, and Spotify's picks under it, stay put as its last lines go; opened again,
the room is measured anew. A new probe (signed out on the demo shelf: an album of 24 tracks played from its page,
the queue in sight, **Next**, **Next**, **Back**, every shift recorded) failed on the code before at a phone's
size and at 1440×900: the list's foot rose 48 px at each **Next**. On this code it passed at a phone's size
(390×844, touch) and at 1440×900, each with reduced motion too: nothing moved, the foot stayed, and the sheet
opened again had a room as tall as its list. On Spotify itself, the walk of the entry above passed at 1440×900
with three albums queued: nothing moved. The walks that read the queue were given copies that read the new
list: the queue's (125 at a phone's size, 125 at 1440×900) and the long album's (55 at each). The player's
recoveries (113), the session's (107), the devices' (277) and the sheet's (140 at a phone's size, 136 at
1440×900) passed; the sheet's at a phone's size failed once at first on its check that two of its titles take
two lines (the random tag again), and passed when run again. The typecheck, the lint and the build (293 pages)
passed. Not run: a screen reader (an album's tracks are no longer a list of their own under its name), and any
browser but Chrome.

**The header's name holds still** (31 December 2026). The account's words are right-aligned: as the visitor's
name took the place of "Spotify", the new words of another width moved in place, and Chrome counted a shift of
0.0001 at the page's load on Spotify itself, at a phone's size. The name and the note under it are now each
known by what they say, so new words come in as new text. On Spotify itself, the walk of the entries above at a
phone's size (390×844, touch) passed with no shift at all, at the load or after. The typecheck, the lint and the
build (293 pages) passed. Not run: the walk at 1440×900 or with reduced motion, and any browser but Chrome.

**The first load's count holds still** (31 December 2026). The count is a centred row of cells, and each one
opened and folded by its width, so on every frame the cells beside it moved as laid out. Most frames moved them
less than Chrome's 3 px and were not counted; a late frame moved them more (0.0001 at the load on Spotify
itself, at 1440×900). Each cell now keeps its full width in the row: its mask is a clip, and the cells close up
beside it by a slide. A new probe (signed out on the demo shelf, the first load, every cell's place as laid out
and as drawn on every frame, and every shift) failed on the code before in 3 runs of 3 at a phone's size
(390×844, touch) and at 1440×900: every cell moved as laid out, and Chrome counted 3 to 14 shifts of the count
in each load. On this code it passed in 3 runs of 3 at each: no cell moved as laid out, no shift at all, and the
cells drawn stood edge to edge as before (stills of the count, the mark and the figures, look right). On Spotify
itself, the walk of the entries above passed at 1440×900 with no shift at all, the header's name included. The
typecheck, the lint and the build (293 pages) passed. Reduced motion has no count, so nothing there changed.
Not run: any browser but Chrome.

**Pause holds on Spotify** (31 December 2026). The walk of the layout entries above, with reduced motion,
stopped at a phone's size and at 1440×900: it presses **Pause** 1.5 s after **Play**, and Spotify's player took
1.3 to 2.6 s to start the track. Pressed 0.4 s after **Play** on purpose, the pause was refused ("no list was
loaded"), the sheet opened with a notice and said **Play**, and a second later the track played all the same;
pressed as the track came on, it was taken without a word and the track played on. Now the track is shown
paused at once and Spotify's player is told until it says it is paused (above). On Spotify itself, **Pause**
pressed 0.05, 0.4, 1, 1.5 and 2.5 s after **Play** ended paused each time, with no sheet and no notice;
**Play** pressed 0.3 s after such a **Pause** ended playing; the layout walk with reduced motion passed at a
phone's size and at 1440×900 (24 checks each, no shift at all; at 1440×900 the second run, the first having
missed its own count of the replayed press once). Against the pretend Spotify, the player's recoveries (113),
the session's (107), the queue's (125 at a phone's size, 125 at 1440×900), the devices' (277), the sheet's
(140, 136) and the long album's (55, 55) passed. The typecheck, the lint and the build (293 pages) passed. Not
run: a pause on another device that is followed (told once, as before), and any browser but Chrome.

**The sheet's queue to a screen reader** (31 December 2026). Chrome's accessibility tree of the sheet's "Queue"
region (what a screen reader is given; no screen reader was run), on the demo shelf: an album's first track
played from its page and one song of another album added at the queue's end. Before the queue was made one list
(the old markup rebuilt in the page), "Next in queue" was a list of 2: the album's line, holding a list named
for the album with its tracks "1 of 23" to "23 of 23", and the song. As one list it was a list of 25, the
album's line and then its tracks as "2 of 25" to "24 of 25", and nothing tied a track to its album: the song
from the other album read as the album's tracks did. Now each of an album's tracks says it: "Play", its title
and artists, then "1 of 23 from" and the album's name (before "plays in its turn" where Spotify plays it in its
turn); a track on its own says what it said. The same at a phone's size and at 1440×900. The queue's probe
(Next, Next, Back, every shift recorded) passed at both. The typecheck, the lint and the build (293 pages)
passed. Against the pretend Spotify (its copy built again the same day), the player's recoveries (113), the
session's (107), the queue's (125 at a phone's size, 125 at 1440×900), the devices' (277), the sheet's (140,
136) and the long album's (55, 55) passed. Not run: a screen reader.

**What needs an app's credentials and a Premium account has been seen only in part.** On 25 December 2026 the
app's owner signed in for real on the
development server: their library was read, and for one of its albums Spotify accepted the command to play
(`PUT /api/player/play` 204), the queue was read and repeat was set twice, as the server's log shows. Nothing of
that was heard or watched here. With a real app whose owner had no Premium (25 December 2026), Spotify granted
the app's token and refused every read with 403; the site served the demo shelf and its log quoted Spotify's
reason. Spotify answered from 14:25 that day, about two hours after the owner subscribed. Later that day the
owner reported that, logged in, their own albums and songs were on the shelves and played. On 27 December 2026
Spotify's player was watched from this site on the owner's account, in fifteen walks ("One queue, and Spotify
itself watched", above; `docs/api.md`, "Seen on 27 December 2026"): this tab's own player, in Chrome, on one
account. A second device, music begun in another of the visitor's apps and Spotify's own picks after a queue have
not been seen on Spotify itself. Of "Staying logged in", seen there on 28 December 2026 (the two entries on
Spotify itself, above): a token renewed ahead of its end while a song plays, renewals that fail, a track's end
after the player's token had run out, and a session ended on Spotify's refusal of a refresh token that was made
up for it. A sign-in that Spotify itself ends, the app removed from the account, has been watched against a
stand-in for its account service only. On 29 December 2026 a session ended in that made-up way was asked for
again unseen and made anew, under music too, and a logout took the tab out of the account's devices ("Log out
takes the tab out of Spotify's devices", above): in Chrome, on one account, on the development server at the
address the app has registered. No other browser, no visitor signed out of Spotify by then, and not the
deployed site.
