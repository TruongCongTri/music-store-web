# Spotify's API, as the web uses it

What music-store-web reads from Spotify, how it calls it, what it caches, how a visitor signs in, and how a
song is started. The paths are in `lib/api/endpoints.ts` and the shapes in `lib/api/contracts.ts`. This
document and those two files describe the same contract.

## Status: the shop's shelf is the stand-in's; Spotify is asked only for a visitor who has logged in

The shop's own shelf is the stand-in's, whatever is configured, and nothing about it leaves the process. A read
without a visitor's token goes to the placeholder base URL `mock://spotify/v1` (`apiBaseFor` in
`lib/api/endpoints.ts`), and `lib/mock-api` answers the same paths with the records of Ryuichi Sakamoto and Yellow
Magic Orchestra: 197 albums, 65 songs and 46 artists (`catalogue.json`, see "The stand-in's records"), in
their own sleeves (files under `public/covers`, listed in `covers.json`; a record that has none gets a cover
drawn as SVG by `art.ts`, served by `GET /api/art/{id}`). Its artists have no pictures. It takes and gives real
`Request`s and `Response`s, with Spotify's status codes and error body. Its ids start with `demo-` and its
addresses with `demo:`; the player gives those to a synthesiser instead of Spotify.

Spotify itself is called only with a visitor's own token, once they have logged in: their library, what they
played, the artists of their records, and the commands to its player. For that, set these where the web is
built and run (`.env.example`):

```sh
SPOTIFY_CLIENT_ID=…            # visitors can log in: their library becomes the shelves
NEXT_PUBLIC_SITE_URL=https://shop.example   # where the sign-in comes back to
```

| What is set | The shop's own shelf | Visitors |
| --- | --- | --- |
| Nothing | The stand-in | Can't log in. The synthesiser plays. |
| The client id | The stand-in | Can log in. A logged-in visitor's library replaces the shelf; Premium accounts play. The stand-in's records play without logging in. |

**The shop's shelf is not read from Spotify, by choice** (26 December 2026). Until then, given the app's client
secret and a shelf (`SPOTIFY_CLIENT_SECRET`, `SPOTIFY_SHELF_ARTISTS`, `…_ALBUMS`, `…_TRACKS`, `SPOTIFY_MARKET`),
the server read it from Spotify with the app's own token (the client-credentials grant), kept Spotify's answers
on disk, and served the stand-in's shelf when a read failed. That day the development server's log showed the
read refused on every page it made: with 429, and then with 401 ("Missing/invalid/expired access token") to the
app's own token. It was taken out at the owner's request, on the understanding that such reads need a visitor's
login. Spotify's own pages, read that day, say otherwise ("Spotify's rules this is built to", the last list):
an app may read album, artist and track metadata with its own token, no user involved. Git history keeps what was taken out (commit `e4dbcf8`), should
the shelf be read from Spotify again; the settings it used are read by nothing now.

### The stand-in's records

`lib/mock-api/catalogue.json` is a snapshot, made on 24 December 2026, of what two sources say about two
discographies: the lists of records on English Wikipedia's discography pages for Ryuichi Sakamoto and for
Yellow Magic Orchestra (titles, dates, labels), and MusicBrainz for each record's tracks and their lengths (one
edition to a record). The README's "The demo shelf" says what is on it, what is not, and what on it is not
real (the sound, the day a record was "added", the cover of a record whose sleeve wasn't to be had). Neither
source is called by the site, at build or after. The file was put together once, by scripts that are not part
of this repository: nothing here makes it again, and a later record has to be added to it by hand.

| In the file | Answers |
| --- | --- |
| `artists[]`: `{ id, name }` | `GET /artists/{id}`, with no `images`: the stand-in has no pictures of artists. |
| `albums[]`: `{ id, title, artists, date, label, type, discs?, tracks: [{ t, s }] }` (a title and seconds to a track) | `GET /albums/{id}`: `total_tracks` counts every track and `tracks.items` holds the first 50, the way Spotify answers with one page of an album's tracks; `GET /albums/{id}/tracks?limit=&offset=` answers for the rest, 50 to a page at most. `type` is Spotify's `album_type` (an EP is a `single`). `discs` is on the 33 records of more than one disc: how many tracks each disc holds, from which a track gets its `disc_number` and its `track_number`, which starts again on each disc. |
| `songs[]`: `{ id, title, artists, date, label, seconds, album, track }` | `GET /tracks/{id}`. `album` and `track` say which album track it is, counting from 0 (`""` and `0` for a song that stands alone); the album it answers with carries the single's own date. |

Ids are made from the names: `demo-ar-…` for an artist, `demo-al-…` for an album, `demo-so-…` for a song, and
`demo-tr-<album>-<n>` for an album's track that isn't one of the songs (one that is has the song's id, so the
album's list and the songs' shelf play the same thing). The day a release was "added" is not in the file:
`seeds.ts` makes one from the id.

What the snapshot's sources were not read for, the stand-in doesn't answer with: an album has no `copyrights`
and no `external_ids`, a track no `external_ids`, no `explicit` and no `is_playable`, and nothing has
`restrictions`. A release's page then leaves those rows out; nothing is made up to fill them. The discs are
those of the edition of each record the snapshot took its tracks from (MusicBrainz's media, without the video
discs some editions add).

**The sleeves** are files, not part of that snapshot: `public/covers/album/<name>.webp` and
`public/covers/song/<name>.webp` (640 px at most), each with a small `<name>-s.webp` (320 px), where `<name>`
is the record's id without its `demo-al-` or `demo-so-`. `lib/mock-api/covers.json` says which records have
one and how large it is: `{ "albums": { "<name>": [width, height, small width, small height] }, "songs": … }`.
From it the stand-in fills an album's `images` the way Spotify does, largest first; a song's album carries the
single's own sleeve, failing that the sleeve of the album the song is a track of, failing that the drawn cover
(`/api/art/{id}`), which is also what an album without a sleeve gets. 174 of the 197 albums and 29 of the 65
songs have a sleeve of their own. They are scans from the [Cover Art Archive](https://coverartarchive.org/),
found by each record's release group on MusicBrainz, fetched once on 24 December 2026 and written again as
WebP; the site calls the archive for nothing. The README's "The sleeves" says which records have none.

## Spotify's rules this is built to

Checked against Spotify's documentation on 23 December 2026:

- **Redirect URIs** must be `https`, or a loopback address written as an IP: `http://127.0.0.1:<port>/…`.
  `http://localhost` is refused. The URI sent must match a registered one exactly. So in development the site
  is opened at `http://127.0.0.1:3000`; `GET /api/auth/login` moves a visitor who came by `localhost` over to it
  first, so the cookies set at the start of the sign-in are the ones its end finds.
- **The Web Playback SDK plays only for Premium accounts.** It needs the scopes `streaming`,
  `user-read-email` and `user-read-private`.
- **`GET /me` no longer says whether an account is Premium** (the `product` field went in February 2026). The
  site learns it when the player starts: the SDK reports an account error, or `PUT /me/player/play` answers
  403, and the visitor is told (`PREMIUM_REQUIRED`). A 403 whose words say that the app's owner has no Premium
  (seen on 25 December 2026, below) is the app's, not the visitor's plan, and is told as such
  (`OWNER_PREMIUM_REQUIRED`).
- **An app in development mode** (the Personal tier since December 2026: see below) signs in only the accounts
  listed under its "User Management". What an account that isn't listed gets, Spotify's pages don't say (read 25
  December 2026). The site takes a 403 to `GET /me` with a visitor's token for Spotify refusing the account:
  `GET /api/me/library` clears their cookies and answers 403 `SPOTIFY_ACCOUNT_REFUSED`, and the page says that
  only accounts the shop's owner has added can log in for now. Not when the 403 says that the app's owner has no
  Premium: the visitor then stays logged in (`OWNER_PREMIUM_REQUIRED`, below).
- **Commercial use** of the SDK needs Spotify's written approval.
- **Covers and artists' pictures** come from Spotify's image servers, which allow cross-origin reads, so the 3D
  stage can print them on the discs.

Read again on 24 December 2026, for `GET /albums/{id}`:

- **An album is answered with one page of its tracks** (`tracks`, a paging object) and with how many it has
  (`total_tracks`). The reference doesn't say how long that page is; a page of `GET /albums/{id}/tracks` is 50
  at most (20 unless asked), and takes `market`, `limit` and `offset`. For the shop's shelf the site asks for
  the rest that way, from where the first page stopped, up to 500 tracks of one album. An album from a
  visitor's library is shown with the page it came with: its list says "The first 50 of 93 tracks", and shows
  no runtime, which could only be added up from all of them.
- **`label` is marked deprecated** on the album object (so are `external_ids` and `available_markets`), and is
  still answered. A release's page names the label when there is one and leaves the credit out when there
  isn't.

Read on 24 December 2026 (the reference's pages for an album, an album's tracks, a track and an artist, and
the changelog), for what a release's page can say:

- **An album** carries, beside what the site already read: `copyrights` (a list of `{ text, type }`, `C` for the
  copyright and `P` for the sound recording's), `external_ids` (`upc`, `ean`, `isrc`; marked deprecated, taken
  away in February 2026 and given back in March), `restrictions.reason` when it can't be played (the reference
  names `market`, `product`, `explicit`, `age_verification_required` and `payment_required`), and
  `release_date_precision` (`year`, `month` or `day`: `release_date` is as long as that). It has no `genres`
  and no `popularity` any more.
- **An album's track** (in `tracks.items`, and from `GET /albums/{id}/tracks`) carries `disc_number`,
  `track_number` (its place on that disc), `explicit`, `duration_ms`, its `artists`, and, where a market is
  named, `is_playable`, with `restrictions.reason` when it isn't. It has no `external_ids`: a recording's code
  comes only with the track read by itself.
- **A track** (`GET /tracks/{id}`, and a visitor's saved and played tracks) carries the same and
  `external_ids.isrc`. Its `album` is a short one: type, `total_tracks`, date, pictures and artists, without
  the album's `copyrights`, `external_ids` or `label`. No `popularity`, no `preview_url`.
- **An artist** is `id`, `name`, `images`, `uri` and `external_urls`, nothing more: `followers`, `genres` and
  `popularity` went in February 2026.
- **What the Web API doesn't have at all**, though Spotify's own pages show it: how often a track was played,
  an artist's monthly listeners, the credits of a recording (who wrote, produced, played), lyrics, and what an
  artist says of themselves. A release's page here has no row for any of them.
- Given back to Personal-tier apps in December 2026 and not used here: `available_markets` on an album and a
  track, and `album_group` in an artist's list.

Read on 24 December 2026 (the reference, the changelog and the pages on access and on design), for a shelf of
whole artists and for what an app may do:

- **`GET /artists/{id}/albums`** takes `include_groups` (`album`, `single`, `appears_on`, `compilation`),
  `market`, `offset` and `limit`, which is **10 at most** (5 unless asked). Its items are albums without their
  tracks or their label. The site read it for a shelf of whole artists (`album,single,compilation`, ten at a
  time) until 26 December 2026, and no longer calls it (see "Status").
- **A market must be named** with an app's own token, which has no account behind it whose country Spotify
  could go by: the reference says that with neither, what is asked for "is considered unavailable for the
  client". The shop's shelf was read with one (`SPOTIFY_MARKET`) while it came from Spotify. What a signed-in
  visitor can play is decided by their own account's country.
- **Several albums in one request** (`GET /albums?ids=`, 20 at most) went in February 2026 with the other
  several-at-once endpoints, and came back in December 2026 for apps on the Personal tier only. The site used
  it for a shelf of whole artists until 26 December 2026, and no longer calls it.
- **Also gone since February 2026**, and not used here: an artist's top tracks, the browse lists, other users'
  profiles. A search answers ten items at most. The changelog also took `label` off the album in February and
  gave it back to Personal-tier apps in December; the site never counts on it (above).
- **Tiers.** What was development mode is the **Personal tier**: the app's owner, who needs Spotify Premium,
  and up to five more accounts added under "User Management" can sign in. What was extended quota is the
  **Business tier**, for registered businesses, on application. Since July 2026 a developer has 25 client ids
  at most, and Personal-tier apps have request quotas, counted for the developer account (all its apps
  together), by bucket of endpoints, and an item at a time where a request asks for several by id. A refusal
  for those is a 429 whose body says `reason: QUOTA_EXCEEDED`, with a `Retry-After`; Spotify asks that it not
  be retried, and that those endpoints be left alone until then. The site does so (see "How the web calls the
  API").
- **What Spotify says may be cached, not kept** (Developer Terms, last updated 8 December 2026, IV.3): no
  persistent copies or databases of its content, nothing stored indefinitely, and only the temporary caching of
  metadata and cover art that performance needs; what is shown should be the most up to date there is. Since
  26 December 2026 the server keeps nothing Spotify says (see "The cache"): only a visitor's browser keeps an
  artist of their library, for an hour. No audio and no picture is copied at all (covers are shown from
  Spotify's own image servers). Read again on 25 December 2026: the terms name no number of days.
- **How Spotify's content is to be shown** (the Developer Policy, in the version that takes effect on 7 January
  2027, and the design guidelines, which the terms make part of the agreement): metadata and cover art must
  link back to the album, track or artist on Spotify, and
  be credited to Spotify with its logo; cover art is to be kept "in its original form", not cropped, not
  animated, distorted or blurred, with nothing set over it, its corners rounded (4 px, or 8 px on large
  screens). **The site does the first and not the rest**: every release and artist from Spotify links back
  ("Spotify", "Artist", "Open in Spotify"), but there is no Spotify logo, a cover is printed on a round disc
  that turns, and the artist's picture (failing one, the cover) stands dimmed under the artist's name. That is
  for whoever takes this beyond a personal project to settle with Spotify, at the latest when applying for the
  Business tier, along with the approval commercial use needs (the terms license apps "for private personal
  use by you or your end users").
Read on 24 December 2026 (the reference's pages for the player's commands and for the Web Playback SDK, and
the changelog), for a player that goes on and back, shuffles, repeats and queues the way Spotify's own does:

- **`POST /me/player/queue`** puts one track at the end of the queue: `uri` is required and `device_id`
  optional, both in the address; the scope is `user-modify-playback-state`, and Spotify obeys for Premium
  accounts only. It answers 204. The reference warns that "the order of execution is not guaranteed when you
  use this API with other Player API endpoints": the site therefore sends one command at a time, never several
  at once, and reads the queue back only 0.7 s after a command.
- **Nothing takes a track out of the queue, moves it or empties it.** Read again on 26 December 2026 (the
  reference's pages for the queue, for starting playback and for skipping to the next track): still nothing.
  Developers have asked for it on Spotify's forum since 2020; a reply there in Spotify's name says it isn't
  planned, and the way round offered is to skip until the queue is empty. So the site keeps the visitor's queue
  itself and gives Spotify one track of it at a time ("Playing", below).
- **`GET /me/player/queue`** (scope `user-read-playback-state`) answers `currently_playing` and `queue`: what
  was queued, then the rest of what is played from, with nothing to say where the one ends and the other
  begins, and no word of how many it lists. Developers report on the forum (read on 26 December 2026) that it
  lists about twenty at most, that it may fill out a short list by starting it over, and that it has at times
  listed only a couple.
- **Spotify plays its queue first**: `POST /me/player/next` "skips to next track in the user's queue". What a
  new `PUT /me/player/play` does to the queue its page doesn't say, nor what plays once what was asked for is
  over (both read again on 27 December 2026); reports differ, one on the forum, unanswered, saying a play empties
  the queue. The site counts on neither. Spotify's apps go on, once what is played from is over, with picks of
  their own (autoplay, a setting of the visitor's), and the owner's report of 27 December 2026 fits its player in
  the browser doing the same: after another song was chosen while the queue played, the queue's songs gave way
  to tracks nobody had asked for. Nothing in what `GET /me/player/queue` answers (tracks and episodes, read the
  same day) says where a track comes from, so such picks look like the rest ("Playing", below, for what the page
  does about it).
- **`PUT /me/player/shuffle`** takes `state` (`true` or `false`) and **`PUT /me/player/repeat`** takes `state`
  (`track`, `context` or `off`), in the address, each with an optional `device_id`; both need
  `user-modify-playback-state` and Premium.
- **Going on and back** have endpoints as well (`POST /me/player/next` and `/previous`, `PUT /me/player/pause`).
  The site calls none of them: the SDK's own player in the page does the same (`nextTrack`, `previousTrack`,
  `togglePlay`, `seek`, `setVolume`) with no request to this site's server.
- **What the SDK's player says of itself** (`WebPlaybackState`): the track that is on, whether it is paused and
  where it is, `shuffle`, `repeat_mode` (0 nothing, 1 what it plays from, 2 the track), what it won't do just
  now (`disallows`), and the tracks either side of the one that is on (`track_window`; of those to come it
  gives a couple, and says their "number can vary"). The page shows that, and reads the whole queue from
  `GET /me/player/queue` while the sheet that lists it is open, and to check what Spotify holds of the queue.
- **The changelog** leaves the player's endpoints alone: none of them is among those taken away in February
  2026.

- **The two artists of the stand-in's shelf on Spotify**, found through MusicBrainz's links and confirmed with
  Spotify's oEmbed (`https://open.spotify.com/oembed?url=…`, which needs no token): Ryuichi Sakamoto
  `1tcgfoMTT1szjUeaikxRjA`, Yellow Magic Orchestra `2JIf5JxI3ypOSfrfNIIMQE`. MusicBrainz links a second page for
  each (坂本龍一 `4C0yfMT8lQoOqIQJ1sY1KW`, Y.M.O. `4a57NWQ2gDab8cSx2yDONf`).

Read again on 25 December 2026 (the guides to apps, to getting started, to redirect URIs, to access tiers and to
the authorization-code flow with PKCE, and the Web Playback SDK's page), for the README's steps to make an app:

- **Making an app**: the dashboard's **Create app** asks for a name, a description and at least one redirect
  URI, and for the Developer Terms of Service and the Design Guidelines to be accepted. The app's page then
  shows its client id, and **View client secret** its secret; **Rotate client secret** replaces it. The guides
  say the secret is to be kept safe, never committed and never put in front-end code (since 26 December 2026
  the site uses no secret: the sign-in is PKCE). These pages don't
  mention choosing which APIs an app uses; the README says to tick Web API and Web Playback SDK if the form
  asks.
- **An app's owner needs Premium** to use the Web API. The Web Playback SDK plays only for Premium accounts
  (not the kinds of Premium that are for phones only), and is not for commercial projects without Spotify's
  written approval.
- **Redirect URIs**: as above, and in a PKCE request Spotify accepts any port of a loopback address, as long as
  the path matches a registered loopback URI. Otherwise the match is exact, port and trailing slash included.
  The dashboard doesn't take a loopback address without its port; that and `localhost` get "This redirect URI
  is not secure" (the message as Spotify's forum reports it, and as it was seen here).
- **Tiers**: a new app is on the Personal tier, its owner and up to five users added under User Management; a
  developer account can make up to 25 apps; the Business tier, for every Spotify user, needs a registered
  business, its verification and Spotify's approval.
- **PKCE**: the code is exchanged with the verifier and the client id, without the secret and without an
  `Authorization` header, which is what `lib/spotify/session.ts` sends.
- **Quotas and rate limits** (the "Quotas & Rate Limits" page, the access tiers, and the changelogs of July and
  December 2026): a rate limit counts the requests of a short while and a sudden burst can meet it; it is
  answered 429 with a `Retry-After`, to be waited out, with three to five tries at most. A Personal-tier quota
  counts the requests of all the developer account's apps, by bucket of endpoints, one unit per item where
  several are asked for by id; it is answered 429 with `reason: QUOTA_EXCEEDED` and a `Retry-After` that "can
  be much longer": stop asking those endpoints, don't retry, and wait until it has passed. Spotify publishes
  neither the window, the buckets nor how big the quota is, and advises caching rather than asking again.

Seen on 25 December 2026, with a real app:

- **While its owner had no Premium, the account service granted the app's own token** (the client-credentials
  grant answers 200), **and then the Web API refused every call**, an artist and an artist's records alike:
  403, with no content type and a line of plain text instead of the JSON error: "Active premium subscription
  required for the owner of the app. When the subscription status changes, it can take a few hours before
  requests are allowed again." The site keeps that line as the failure's detail, so the log quotes it.
- **Not tried with a visitor's token.** Spotify's line speaks of the app's requests, so a visitor who logs in
  meanwhile is expected to be refused too. Since 26 December 2026 the site knows that 403 by its words (as that
  line of plain text, or in Spotify's JSON error) and gives it the code `OWNER_PREMIUM_REQUIRED`: `GET /me`
  refused so leaves the visitor logged in, with the shop's shelves and a word that Spotify isn't letting the
  shop show their library yet; a command refused so says that Spotify isn't letting the shop play yet. Before,
  they were logged out as an account the app doesn't let in is (`SPOTIFY_ACCOUNT_REFUSED`, above), and a press
  of play said their account wasn't Premium.
- **Spotify judges a redirect address only once someone has signed in.** `/authorize` sends every address on
  to its login (303), `localhost` and a path never registered alike, and `/api/token` refuses a made-up code
  ("Invalid authorization code") before it looks at the address. So which addresses an app takes, and the
  any-port rule above, can only be tried by signing in; neither has been yet.
- **The refusal for want of Premium ended** between 14:23 and 14:25, about two hours after the owner
  subscribed. Then the token, both artists, their lists of records (133 and 30 in VN, ten to a page), an album
  whole with every field the site reads, and three albums at once all answered.
- **A build then spent the day's quota.** In seven processes, each reading the shelf for itself, it asked 198
  times: 84 for the lists, 87 for twenty albums at a time (39 answered; 48 refused, sixteen requests tried
  three times), 20 for later tracks, 7 for tokens. Spotify then refused albums, an album by id and an artist
  by id with 429, `{"error":{"status":429,"message":"Too many requests","reason":"QUOTA_EXCEEDED"}}` and
  `Retry-After: 86213`, a day from about when the build began, the same end each time it was asked; an
  artist's list of records still answered. The site retried each refusal twice and served the stand-in's
  shelf. Since then it leaves such a refusal alone; since 26 December 2026 it reads no shelf from Spotify.

Read on 26 December 2026 (Spotify's post of 6 February 2026, "Update on Developer Access and Platform
Security", the February 2026 changelog and the Web Playback SDK's reference), after Spotify refused to play for
a second app for about half an hour once it was made (the owner's report), and the player said "Cannot perform
operation; no list was loaded." after the page had sat open unused:

- **The Premium rule is in the post only**: "Development Mode use will require a Spotify Premium account", for
  Development Mode client ids made from 11 February 2026 and for older ones from 9 March. The post doesn't say
  "owner", how long a new subscription takes to count, or what error an app gets; it links to no migration
  guide, and the changelog doesn't state the rule. The owner's part, and the wait of "a few hours", are only in
  Spotify's 403 itself (seen on 25 December 2026, above).
- **`getCurrentState()`** "will return either a WebPlaybackState object or null depending on if the user is
  successfully connected"; the reference's example takes null for "not playing music through the Web Playback
  SDK". **`not_ready`** is "typically due to no internet connection"; the reference doesn't say whether a
  player connects again by itself, whether `ready` then comes again, or with which device id. **`playback_error`**
  is "when loading and/or playing back a track failed"; **`disconnect()`** "closes the current session" with
  Spotify.
- **"Cannot perform operation; no list was loaded."** is not in the reference. It is what the SDK's player said
  in this site's tab when told to resume after the page had sat unused, while a reload played at once: the
  player no longer held what it had played. What the site does about it is under "Playing".

Read on 26 December 2026 (the Client Credentials tutorial, the December 2026 changelog and the page on the
access tiers), when the shop's shelf stopped being read from Spotify (see "Status"):

- **An app may read the catalogue without a visitor.** The tutorial: with the client-credentials grant "your
  app authenticates as itself with its Client ID and Client Secret, with no user involved", and it "can only
  call endpoints that don't access user information, such as search and artist, album and track metadata".
- **The December 2026 changelog** renames development mode the Personal tier and gives Personal-tier apps the
  reads of several albums, artists or tracks at once back; it says nothing of the client-credentials grant.
- **The access tiers**: the Personal tier is "the app owner and up to five other Spotify users you add in User
  Management", and "the app owner needs Spotify Premium". Nothing there of an app's own token either.
- **None of them names the 401** the development server's reads with the app's own token were answered with
  that day ("Missing/invalid/expired access token"). The shelf is the stand-in's by the site's choice, not by a
  rule of Spotify's that these pages state.

## How the web calls the API

- **Only from its server** (`lib/api/http.ts`), with one exception Spotify imposes: its player runs in the
  browser and asks for an access token there (see "Playing").
- **Only with a visitor's token**, for what is theirs: since 26 December 2026 the app has no token of its own
  (see "Status"). A read without a token goes to the stand-in (`apiBaseFor` in `lib/api/endpoints.ts`), never
  to Spotify.
- **Timeout and retries.** Each try times out after 10 s (`SPOTIFY_API_TIMEOUT_MS`). A `GET` that gets no
  answer, a timeout, 408, 429 or a 5xx is tried twice more, waiting exponentially with full jitter (300 ms base,
  4 s cap) or as `Retry-After` asks (at most 8 s). Other 4xx are not retried. A 429 also leaves its kind of
  request alone (its path, an id in it standing for any) for as long as `Retry-After` asks, in every call of
  the process: a call that comes meanwhile waits out a wait of 8 s or less, and fails at once without asking
  when it is longer. A 429 for a spent quota (`QUOTA_EXCEEDED`), or one asking for more than 8 s, is not tried
  again (`lib/api/http.ts`). A command to the player (the `PUT`
  that starts playback, shuffle, repeat, a track for the queue) is never tried twice: a second "play" would
  restart the song, and a second "queue" would queue it again.
- **A try's time limit is handed to `fetch` beside the address** (`fetch(url, { signal })`), never inside a
  `Request`. While a page is drawn, Next.js gives equal `GET`s one shared answer, a refusal included, unless
  the call carries a signal of its own that way; a second try would otherwise be handed the very failure it is
  retrying.
- **Nothing is left to Next.js's fetch cache**: every request to Spotify is `cache: "no-store"`, since what a
  visitor's token reads is theirs alone. (While builds read the shop's shelf from Spotify, Next.js also wrote
  each answer to `.next/cache/fetch-cache`, under a key with the token in it, which nothing read or deleted
  again.)
- **Lists are read page by page**: `?limit=50&offset=…`, at most 4 pages (200 items) of a library. Past that
  the rest is left out: a library of thousands is not a shelf. An album of the shop's shelf that came with
  fewer tracks than it has is asked for the rest fifty at a time (`wholeAlbum` in `lib/data/catalog.ts`), one
  page after another, up to 500 tracks; if a page can't be read the album keeps what it has, the log says how
  many, and its page says "The first 50 of 93 tracks".
- **The shop's shelf is read from the stand-in all at once** (`getCatalog` in `lib/data/catalog.ts`): it is
  in the process, and nothing rate-limits it.
- **Logs.** Failures are logged as `[api] <title> (<status>) — <METHOD path>: <what Spotify said>`, without the
  query string. What Spotify said is its error's message, or a refusal's line of plain text (300 characters at
  most; a page of HTML is left out). A missing item (404) and a signed-out visitor (401) are ordinary and not
  logged. A refusal that leaves its kind of request alone for longer than a retry waits says until when
  (`; GET /albums is left alone until <ISO time>`); the calls it stops meanwhile fail with "left alone until
  …, as Spotify asked" and are not logged there. A command that Spotify refuses with 403 or 429 is
  logged by the route that sent it (`[api] playback could not be started: Forbidden (403) — PUT
  /me/player/play: …`): a command is sent once, and the visitor is told only the gist.

## Endpoints read from Spotify

Base URL `https://api.spotify.com/v1`.

| Call | Token | Scope | Used for | Kept |
| --- | --- | --- | --- | --- |
| `GET /artists/{id}` | visitor | none | The singer's or band's name and picture on the page of a release from the visitor's library | only in the visitor's browser, 1 h |
| `GET /me` | visitor | `user-read-private` | The visitor's name, in the header's account (the picture is read, not shown). A 403 here logs them out (`SPOTIFY_ACCOUNT_REFUSED`) | never |
| `GET /me/albums` | visitor | `user-library-read` | The albums' shelf, with `added_at` for "Recent" | never |
| `GET /me/tracks` | visitor | `user-library-read` | The songs' shelf, with `added_at` | never |
| `GET /me/player/recently-played?limit=50` | visitor | `user-read-recently-played` | "Recently played" (each song once, its latest play; 24 kept) | never |
| `GET /me/player` | visitor | `user-read-playback-state` | "Continue listening": the song and how far in. 204 when nothing is playing | never |
| `PUT /me/player/play?device_id=…` | visitor | `user-modify-playback-state` | Starts a release on the browser's player | not applicable |
| `POST /me/player/queue?uri=…&device_id=…` | visitor | `user-modify-playback-state` | Puts one track at the end of the queue of the browser's player | not applicable |
| `GET /me/player/queue` | visitor | `user-read-playback-state` | What that player will go on to, for the sheet's list | never |
| `PUT /me/player/shuffle?state=…&device_id=…` | visitor | `user-modify-playback-state` | Shuffles what it plays from, or puts it back in order | not applicable |
| `PUT /me/player/repeat?state=…&device_id=…` | visitor | `user-modify-playback-state` | What it repeats: `track`, `context` or `off` | not applicable |

Accounts service, `https://accounts.spotify.com`: `GET /authorize` (the sign-in page) and `POST /api/token`
(a code or a refresh token for tokens).

The stand-in answers `GET /albums/{id}`, `GET /albums/{id}/tracks?limit=&offset=`, `GET /tracks/{id}` and
`GET /artists/{id}` for the shop's shelf, at `mock://spotify/v1`; Spotify is not asked for them.

A part of a library that fails on its own (a scope the visitor didn't grant, a rate limit) is left out and
logged; the rest is still served. A token Spotify no longer takes fails the whole read, and the visitor is
signed out here too.

### What is made of the answers

`lib/spotify/map.ts` turns Spotify's shapes into the shop's (`lib/music/types.ts`); nothing outside `lib/api`
and `lib/spotify` reads Spotify's shapes.

- A **release** is an album or a song: id, title, artists, release date and year, the largest cover and a small
  one, length, tracks, discs, label, copyright lines, a barcode or a recording code, whether Spotify plays it,
  when it was added, its page here and its page on Spotify.
- A **track** is its id and address, title, artists and length, the disc it is on and its place there
  (`disc_number`, `track_number`), whether it carries an advisory (`explicit`), and whether Spotify plays it:
  not when `is_playable` is false (said only where a market is named) or it has a `restrictions.reason`; a
  track nothing is said of is taken to play.
- **Copyright lines** (`copyrights`) lose the sign they may or may not open with ("(C) 2019 …", "℗ 2019 …",
  "2019 …"): a release's page writes © or ℗ from the line's `type`. The same line twice is said once, and a
  line over 300 characters is not taken for one.
- **Codes**: an album's `barcode` is its `external_ids.upc`, failing that its `ean`; a song's `isrc` is its
  track's `external_ids.isrc`. Only letters, digits and hyphens are taken (4 to 32 of them).
- **`restricted`** is Spotify's reason a release can't be played (an album's or a track's
  `restrictions.reason`; `market` for a track that is only said not to play), or null. A release's page says
  it in its own words, and the player doesn't ask Spotify for it.
- An album's **discs** are counted from its tracks, so only an album that came whole has a count.
- Its **name** (`slug`) is what its page's address calls it. `map.ts` gives it its id; the shop's shelf gives
  each of its releases a name (`lib/music/slug.ts`: a stand-in record's id without its prefix; the README's
  "The pages"), and a release from a visitor's library keeps its id.
- An **album's tracks** are those that came with it (all of them on the shop's shelf, see "How the web calls
  the API"), and its **length** is their sum. An album with more tracks than came (`total_tracks` against the
  items) has no length and no count of discs: `durationMs` and `discs` are 0, and nothing shows either.
- A **song's cover** is its album's (a single's own, when it is one). A song read by itself (the stand-in's,
  a visitor's saved songs) knows its album's name and how many tracks that has, its own place on it and its
  recording code, and not the album's label, copyright lines or barcode, which Spotify sends only with the
  album.
- An **artist** is a name and the largest picture, or none.

## This site's routes

What the browser calls (`SITE_API` in `lib/api/endpoints.ts`, used through `lib/api/browser.ts`). Answers are
`{ "data": … }`. Errors are RFC 9457 problem documents (`application/problem+json`):
`{ type, title, status, detail?, code? }`.

| Route | Answers | Errors (`code`) | Cache |
| --- | --- | --- | --- |
| `GET /api/auth/login?returnTo=/path` | 307 to Spotify's sign-in | 503 `SPOTIFY_NOT_CONFIGURED` | none |
| `GET /api/auth/callback?code=&state=` | 307 back to `returnTo` with `?spotify=connected`, `denied` or `failed` | (said in `?spotify=`) | none |
| `POST /api/auth/logout` | 204 | 403 `CROSS_SITE` | `no-store` |
| `GET /api/auth/token` | `{ accessToken, expiresAt }` | 401 `SIGNED_OUT`, 403 `CROSS_SITE`, 502 `SPOTIFY_UNAVAILABLE` | `no-store` |
| `GET /api/me/library` | `Library`: `{ connected, profile, albums, songs, recent, resume }`. Signed out: `connected: false` and empty lists, with a 200 | 403 `SPOTIFY_ACCOUNT_REFUSED` (Spotify refused the account; its cookies are cleared), 403 `OWNER_PREMIUM_REQUIRED` (Spotify refuses the app itself until it sees its owner's Premium; the visitor stays signed in), 502 `SPOTIFY_UNAVAILABLE` | `private, no-store` |
| `GET /api/albums/{id}` | `Release`: an album of the shop's shelf, with its tracks and its copyright lines | 400 `BAD_ALBUM_ID`, 404 `ALBUM_NOT_FOUND`, 502 `SHELF_UNAVAILABLE` | public 1 h (shared caches 1 day) |
| `GET /api/artists/{id}` | `Artist`: `{ id, name, image, externalUrl }` | 400 `BAD_ARTIST_ID`, 401 `SIGNED_OUT` (an artist not of the stand-in's, asked without a visitor), 404 `ARTIST_NOT_FOUND`, 502 `SPOTIFY_UNAVAILABLE` | public 1 h (shared caches 1 day) for the stand-in's; `private` 1 h with the visitor's |
| `PUT /api/player/play` | 204 | 400 `BAD_BODY` / `BAD_PLAY_REQUEST`, 401 `SIGNED_OUT`, 403 `OWNER_PREMIUM_REQUIRED` / `PREMIUM_REQUIRED` / `CROSS_SITE`, 404 `NO_DEVICE`, 429 `RATE_LIMITED`, 502 | `no-store` |
| `POST /api/player/queue` | `QueueAdded`: `{ added }`, how many of the tracks Spotify took | 400 `BAD_BODY` / `BAD_QUEUE_REQUEST`, 401 `SIGNED_OUT`, 403 `OWNER_PREMIUM_REQUIRED` / `PREMIUM_REQUIRED` / `CROSS_SITE`, 404 `NO_DEVICE`, 429 `RATE_LIMITED`, 502 `SPOTIFY_UNAVAILABLE` | `private, no-store` |
| `GET /api/player/queue` | `QueuedTrack[]`: `{ uri, title, artists, cover, durationMs }`, thirty at most | 401 `SIGNED_OUT`, 403 `OWNER_PREMIUM_REQUIRED` / `PREMIUM_REQUIRED`, 404 `NO_DEVICE`, 429 `RATE_LIMITED`, 502 `SPOTIFY_UNAVAILABLE` | `private, no-store` |
| `PUT /api/player/shuffle` | 204 | 400 `BAD_BODY` / `BAD_SHUFFLE_REQUEST`, then as `play` | `no-store` |
| `PUT /api/player/repeat` | 204 | 400 `BAD_BODY` / `BAD_REPEAT_REQUEST`, then as `play` | `no-store` |
| `GET /api/art/{id}` | The cover drawn for a stand-in record that has no sleeve, `image/svg+xml` | 404 `ART_NOT_FOUND` | `immutable`, a year |

Beside the routes, two things the browser asks this site for by address. **The stand-in's sleeves** are files:
`/covers/album/<name>.webp`, `/covers/song/<name>.webp` and their small `-s.webp`, served with
`Cache-Control: public, max-age=86400, stale-while-revalidate=604800` (`headers` in `next.config.ts`; a file
under `public` is otherwise served to be asked for again every time). **A release's page** goes by the
release's name, `/album/<name>` or `/song/<name>` (`Release.slug`, `Release.href`); the routes above go by
ids. A page's address made of an id still answers, with the name as its canonical link.

`GET /api/albums/{id}` exists because every page carries the whole of the shop's shelf, and carries it without
the albums' tracks and copyright lines (`shelfForPage` in `lib/data/catalog.ts`): the demo shelf alone has some
3,000 tracks. The browser asks for an album's when its page is opened or it is played (`fetchAlbum` in
`lib/api/browser.ts`, once an album for a visit); the answer is all of the album's tracks, however many
(*Ryuichi Sakamoto Collection* has 125). The route reads the same cached shelf the pages are made from, calls Spotify for
nothing of its own, and knows only the shop's albums: one from a visitor's library comes with its tracks in
`GET /api/me/library`, as before. The id is checked against a pattern (letters, digits, `_` and `-`, at most
64) before it is looked up; an album's name, where it fits that pattern, finds it too.

`GET /api/artists/{id}` answers the stand-in's artists (`demo-…`) for anyone, from the server's cache. Any
other id, an artist of a visitor's own library, is read with that visitor's token, never cached on the server,
and asked without one it is refused (401) before Spotify is asked. So asking for ids at random, without
logging in, spends nothing of the app's quota. What a signed-in visitor asks for is still the app's request to
Spotify and is expected to count towards it, but only an account the app lets in can ask, and their browser
keeps each answer for an hour.

`PUT /api/player/play` takes `{ deviceId, contextUri?, offset?, uris?, positionMs? }`: a device, and either a
context (`spotify:album:…`, with the track to start at) or up to 50 track addresses. Every field is checked
against a pattern before anything is sent to Spotify.

The player's other commands go the same way (`lib/spotify/command.ts`): the body is checked against patterns,
the command is sent with the visitor's token, and Spotify's refusals are said in the same codes as `play`'s.
`POST /api/player/queue` takes `{ deviceId, uris }`, 1 to 30 track addresses (`spotify:track:…`), and sends them
to Spotify one after another, in their order. If Spotify refuses one part-way, those before it stay queued and
the answer counts them; only a refusal of the first is an error. The page sends one track at a time, since it
keeps the queue itself ("Playing", below). `PUT /api/player/shuffle` takes
`{ deviceId, state }` with `state` true or false, and `PUT /api/player/repeat` takes `{ deviceId, state }` with
`state` one of `track`, `context` and `off`. `GET /api/player/queue` takes nothing: it lists what Spotify says
is to come, leaving out what is not a whole track (an episode), and is one visitor's own, never cached.

Routes that change something or hand out a token (`logout`, `token`, `play`, `shuffle`, `repeat`, and `queue`
when it is added to) refuse requests that didn't come from this site's own pages (`Sec-Fetch-Site`, or the
`Origin` in browsers that don't send it).

## Signing in

The authorization-code flow with PKCE (`lib/spotify/session.ts`). No client secret is involved.

1. `GET /api/auth/login?returnTo=/songs` makes a verifier, its S256 challenge and a state, keeps them in an
   `httpOnly` cookie for ten minutes (`mc_pkce`, path `/api/auth`), and redirects to Spotify with the scopes
   below. `returnTo` must be a path on this site; anything else becomes `/`. The header's **Log in**, and the
   **Log in to listen** of the player's sheet, send the page they are on.
2. Spotify sends the visitor back to `GET /api/auth/callback`. The state must be the cookie's. The code and the
   verifier are exchanged for tokens.
3. The tokens are kept in `httpOnly`, `SameSite=Lax` cookies (`Secure` over https): the access token until a
   minute before it expires (`mc_at`), the refresh token for 60 days (`mc_rt`).
4. The visitor lands on the page they came from with `?spotify=connected` (or `denied`, `failed`). The page
   removes the parameter from the address and says how it went in a toast: for `connected`, once their library
   has answered, since only that says whether Spotify let the account in.

Scopes asked for: `streaming`, `user-read-email`, `user-read-private`, `user-library-read`,
`user-read-recently-played`, `user-read-playback-state`, `user-modify-playback-state`.

An access token that has run out is refreshed on the next request that needs it; requests arriving together
share one refresh. A refresh token Spotify no longer accepts (the visitor removed the app) clears the cookies.
**Log out** in the header forgets the cookies; the app stays allowed on the visitor's Spotify account until
they remove it there.

**Logging in to listen.** The browser knows whether the visitor is logged in from `GET /api/me/library`
(`connected`). The records Spotify plays (their address isn't `demo:`) are a logged-in visitor's own, so one who
isn't logged in is shown none, and no record asks them to log in. The player answers one of Spotify's records
with `SIGNED_OUT` (below) when no one is logged in, as it does when a login lapses, and its sheet then offers
**Log in to listen**. Nothing about this is asked of Spotify. A 403 `OWNER_PREMIUM_REQUIRED` counts as logged
in, with nothing of the visitor's own to show.

The redirect URI is `NEXT_PUBLIC_SITE_URL` + `/api/auth/callback` when that is set; otherwise the address the
visitor's browser used (`lib/api/origin.ts`: the `Host` it asked for, or what a proxy forwards). A route handler's
own `request.url` is not that address: under `next start` and `next dev` it names the server (`localhost`)
whatever the browser asked for.

## Playing

1. Once the visitor is signed in, Spotify's script (`https://sdk.scdn.co/spotify-player.js`) is loaded and a
   player named after the site ("my collection") is made, so that the first press is quick. It asks for a token
   whenever it needs one; the page gets it from `GET /api/auth/token`. If that fails (no Premium, a browser
   without encrypted media, the script blocked), the browser's console says why (`[player] Spotify's player
   could not be readied ahead of a tap: …`); a press tries again, and the sheet says what is wrong.
2. The visitor presses play. Inside that tap the player is unlocked (browsers start sound only from a gesture).
3. When the player is ready it has a device id. The page sends `PUT /api/player/play` with it: an album as
   `contextUri` and the track's place, a song as `uris` (the song, and after it the other tracks of its single
   that Spotify plays, when it came with them).
4. From then on the SDK reports what is playing, and the page follows: the plate of what is playing, the
   sheet's timeline, the CD player's little screen, the turning disc. Pause, seek and volume go to the SDK
   directly, and so do on and back (`nextTrack`, `previousTrack`; back, past a track's first three seconds, is a
   seek to its start). So does resume, when the SDK still holds what it played (below).

**The tab's player, over time** (`lib/player/spotifyEngine.ts`). A tab has one player while it is open, so the
visitor's devices list it once:

- **Before a resume, the SDK is asked what it holds** (`getCurrentState`, given 1.5 s). After a while unused, or
  once playing has moved to another device (which the SDK says with a null state), it may hold nothing, and a
  resume would end in "no list was loaded": the record is then started again from where it was, through
  `PUT /api/player/play` (step 3). If the SDK says it holds the record and the resume fails all the same, the
  sheet says "Spotify had let go of this in the meantime. Press play to start it again.", and that press starts
  it again. On, back and a seek with nothing loaded fail with the same words.
- **A player that drops** (`not_ready`) is asked on the next press to connect again, and its `ready` is waited
  for, 8 s at most; one that comes back by itself is used as it is. Failing that it is disconnected and a new
  one is made (20 s for its first `ready`, as when the page made the first).
- **A device Spotify no longer knows** (the play route's 404, twice): the player is disconnected, the sheet says
  "Spotify lost sight of this tab. Press play again.", and that press makes a new one.
- **A player refused** (an account, authentication or initialization error) or one that can't connect is
  disconnected too.
- **Spotify's own words** (the SDK's messages) go to the browser's console, `[player]`; the visitor is told in
  the site's.

**The order of play is Spotify's own; the queue is the page's.** An album plays as a context, so Spotify runs on
through it, shuffles it and repeats it by its own rules, and the page shows what its player says of itself.
Spotify's queue can be added to but not taken from, so the page keeps the visitor's queue itself
(`lib/player/sequence.ts`, `Queued`) and gives Spotify only its first track: taking a track or an album out,
or clearing the queue, needs nothing of Spotify. Three things are asked of Spotify through this site's routes,
each with the device's id:

- **Shuffle and repeat** (`PUT /api/player/shuffle`, `PUT /api/player/repeat`; the sheet's repeat goes round
  nothing, everything, this track, which Spotify calls `off`, `context` and `track`). What was asked is shown at
  once and held for 1.5 s, by when the player's own word has caught up; refused, it is put back and a word says
  so.
- **The queue** (`POST /api/player/queue`, one track a request). A press queues one track, or all of a
  release's tracks that play, at the end of the queue or, as the visitor chooses, to play next, before the rest
  of it; the sheet lists a press of several under the release's name, numbered, with a cross for the whole and
  one for each track. Into an empty queue, the press's first track goes to Spotify at once and the press is
  answered ("Added to the queue.", "5 tracks added to the queue.", "Plays next.", "5 tracks play next.") when
  Spotify has taken it; refused, the press is taken back and a word says why. When the track Spotify has comes
  on, it leaves the queue and the next is given. A press to play next, put before the track Spotify has, has its
  own first given at once: the one Spotify had is passed over when it comes on (below), and given again in its
  turn. The visitor's other Spotify apps therefore see only that one track of the queue,
  and with the tab shut the rest of it doesn't play. The release of each queued track is remembered (the last
  400), so that when one comes on its title, its cover and the disc that goes into the CD player are the right
  ones. With nothing on, queueing plays.
- **A track taken out that Spotify already has** (the queue's first, one queued in another of the visitor's
  Spotify apps, or what Spotify was given before **Eject**) is passed over when it comes on. The sound goes (the
  SDK's `setVolume(0)`, from 0.25 s before the end of the track before it when the SDK names it as next), the
  SDK's `nextTrack` moves on, and the sound comes back when the next track is on (after 1.5 s at most). It is
  never shown. **Next** onto it goes past it silently too, and **Back** that comes to it within 3 s goes back
  past it.
- **What is to come** (`GET /api/player/queue`) is read when the sheet opens, when another track comes on, and
  0.7 s after a track is queued or shuffle is changed, while the sheet, which lists it, is open. Open or not, it
  is also read, to check, when anything but the queue's first comes on while Spotify holds a track of the queue
  (the track a new play asked for, or one Spotify went on to by itself). Spotify's list draws no line between
  what was queued and the rest: the page finds where the rest of the album begins (its tracks after the one it is
  at, up to four in a row), or, while shuffled, the first of the album's tracks after what the page put there
  (what leads the list and is none of the album's counts as queued only if some of the album comes after it). A
  list that starts over part-way is cut there. What stands before that point was queued: what Spotify was given,
  and what another of the visitor's apps queued, listed as it will play, with a cross. With nothing of an album
  to come (a song, or an album's last track), the page can't tell where the queue ends: only what it put there
  counts as queued, and the rest is Spotify's own picks. The sheet lists none of those, nor anything else of
  Spotify's list that isn't of the album: under what is to come it says "Then Spotify's own picks.".
- **A check** counts what Spotify was given (the queue's first, and what was taken out) against the queued part
  of its list, or the whole list where that can't be told, each track listed answering for one copy given. When
  one is missing from two reads in a row, made at least 1.4 s after it was given or taken out, what was taken out
  has gone by and is forgotten, and the queue's first is given again (a new play may have emptied Spotify's
  queue, as seemed to happen in the owner's report of 27 December 2026), each track once in a play at most, so
  that a list that never shows it can't have it given over and over. Were Spotify's list to leave out a track it
  holds, twice in a row, that track would play twice: not seen, and not known to happen. Until a read, the sheet
  shows the rest of the album as the page knows it, or, shuffled, the couple of tracks the SDK names. **Next**
  waits up to 2 s for the queue's first to reach Spotify, so as to go to it.
- **A track the page didn't ask for** (queued in another app, or Spotify's own choice once the album is over) is
  shown as itself, from what the SDK says of it: its title, artists, cover and album, "Playing from Spotify",
  and its page only if it is one of the visitor's songs.
- A track of the list can be gone straight to only if it is one of what is being played from (the album is then
  asked for again from that track): Spotify has no "go to this place in the queue", so a queued row doesn't play.

Spotify's tracks and the stand-in's each have an order of their own and cannot share a queue. The stand-in's
(`lib/player/sequence.ts`) is kept in the page and goes by the same rules: what is queued plays first and the
album then goes on from where it was, shuffle and repeat work as above, and any row, queued or not, goes
straight to its track. **Eject** (the plate's cross, or the sheet's foot) puts the page's player away and drops
the queue. The stand-in's music stops. Spotify's player is paused and nothing more is asked of it. The one track
it was given stays in its queue, since nothing empties one: it is passed over if it comes on in this tab, and
plays if the visitor goes on in another of their apps.

What can go wrong, and what the visitor is told (`PlayerErrorCode` in `lib/player/types.ts`):

| Code | When | The sheet offers |
| --- | --- | --- |
| `SIGNED_OUT` | No session, or it ran out | Log in to listen (the sign-in, back to the page it was pressed on) |
| `PREMIUM_REQUIRED` | The account isn't Premium | (the link below) |
| `OWNER_PREMIUM_REQUIRED` | Spotify refuses the app itself until it sees its owner's Premium: a command's 403 says so (or the SDK's account error, should its words say so) | (the link below) |
| `UNSUPPORTED` | The browser can't run the player (no encrypted media, the script blocked) | (the link below) |
| `NO_DEVICE` | The player wasn't ready when asked, or Spotify no longer knows it (it is then replaced) | Try again |
| `RATE_LIMITED` | Spotify asks to slow down (a spent quota comes the same way: the server's log says which) | Try again |
| `BLOCKED` | The browser held the sound back | Try again |
| `UNAVAILABLE` | Spotify has said it won't play the release (`restricted`) or any of its tracks from the one asked for. Nothing is sent to Spotify | (the link below) |
| `FAILED` | Anything else, such as Spotify's player having let go of what it played (above) | Try again |

Whatever the error, a release that is Spotify's also gets "Open in Spotify" there.

The stand-in's records are played by the synthesiser, whoever presses play. A signed-in visitor still has them
wherever their library has nothing of that kind (no saved albums, no liked songs); the first one they play says
so for six seconds: "A demo record, so a synthesiser plays it. What you save
in Spotify plays here through Spotify."

A command to the order of play that fails (shuffle, repeat, a track for the queue) is another matter: the music
goes on, the sheet is not opened, and a word says so for a moment: the same words as above for a session that
ran out, an account that isn't Premium, an owner whose Premium Spotify hasn't seen, a player that wasn't ready
or a request to slow down, and otherwise
what couldn't be done ("Spotify couldn't queue that. Try again in a moment."). Spotify's list that can't be
read is only logged (`[player]`): the sheet goes on showing the queue and what the SDK says comes next. A queued
track that Spotify refuses when its turn comes to be given is logged too, and offered again when another track
comes on or **Next** is pressed.

A track Spotify has said it won't play (`playable` false) is listed on its release's page and can't be pressed;
asked to start on one (**Play album** on an album whose first track is such), the player starts on the first
after it that plays.

Listening is also noted in the browser (`lib/player/history.ts`, `localStorage`): the last 24 tracks played
here and where the visitor left off. That is what the highlights show without an account, and what puts a song
played a moment ago at the head of "Recently played" before Spotify's own record has caught up.

## The cache

Only what is the same for every visitor is cached (`lib/data/*`, profiles in `next.config.ts`), and since 26
December 2026 that is only the stand-in's, which Spotify is asked nothing for:

| Profile | Refreshed | Kept at most | What |
| --- | --- | --- | --- |
| `catalog` | hourly | a day | Each album and song of the shop's shelf (tags `shelf`, `album:<id>`, `track:<id>`) |
| `artists` | daily | a week | Each of the stand-in's artists (tag `artist:<id>`) |

A refresh runs behind the reader, who gets the copy the server has. A visitor's library, their listens, the
artists of their records and their tokens are read on every request and never stored on the server. There is
no webhook: Spotify has none.

The cached functions are `use cache`: each instance of the server keeps its own copy, in memory. Next.js's guide
to `use cache: remote` keeps a remote cache for rate-limited or costly sources, and advises against one where
the work is already fast and local, as reading the stand-in is. A build reads the shop's shelf from the stand-in,
then prerenders `/`, `/songs` and every release's page from it, in as many processes as Next.js chooses: reading
it costs nothing, so a build no longer keeps to one.

Until 26 December 2026, while the shelf could be read from Spotify, these functions were `use cache: remote`
(one copy for all of a host's instances), Spotify's answers were also kept on disk (`.next/cache/spotify`, which
stood in while Spotify couldn't be asked), and a build drew its pages in one process (`experimental.cpus: 1`)
so as to read the shelf once: in seven processes a build had spent the app's day's quota. Git history has the
measurements (commit `e4dbcf8`). A `.next/cache/spotify` left by then is read by nothing and can be deleted.

To expire something at once, call `revalidateTag` with one of the tags above from a script or a deploy hook.
