# Spotify's API, as the web uses it

What music-store-web reads from Spotify, how it calls it, what it caches, how a visitor signs in, and how a
song is started; and the one thing it reads from somewhere else, a song's words. The paths are in
`lib/api/endpoints.ts` and the shapes in `lib/api/contracts.ts`. This document and those two files describe
the same contract.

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
SPOTIFY_CLIENT_SECRET=…        # optional: a session that Spotify ends is asked for again, unseen
NEXT_PUBLIC_SITE_URL=https://shop.example   # where the sign-in comes back to
```

| What is set | The shop's own shelf | Visitors |
| --- | --- | --- |
| Nothing | The stand-in | Can't log in. The synthesiser plays. |
| The client id | The stand-in | Can log in. A logged-in visitor's library replaces the shelf; Premium accounts play. The stand-in's records play without logging in. |
| The client id and the client secret | The stand-in | The same; and when Spotify ends a visitor's session (after six months, by its pages), the site asks for another without them ("Staying logged in"). The secret stays on the server, and the sign-in a visitor starts doesn't use it. |

**The shop's shelf is not read from Spotify, by choice** (26 December 2026). Until then, given the app's client
secret and a shelf (`SPOTIFY_CLIENT_SECRET`, `SPOTIFY_SHELF_ARTISTS`, `…_ALBUMS`, `…_TRACKS`, `SPOTIFY_MARKET`),
the server read it from Spotify with the app's own token (the client-credentials grant), kept Spotify's answers
on disk, and served the stand-in's shelf when a read failed. That day the development server's log showed the
read refused on every page it made: with 429, and then with 401 ("Missing/invalid/expired access token") to the
app's own token. It was taken out at the owner's request, on the understanding that such reads need a visitor's
login. Spotify's own pages, read that day, say otherwise ("Spotify's rules this is built to", the last list):
an app may read album, artist and track metadata with its own token, no user involved. Git history keeps what was taken out (commit `e4dbcf8`), should
the shelf be read from Spotify again. Of the settings it used, the shelf's are read by nothing now; the client
secret is read again since 29 December 2026, for one thing only: to ask again for a session that Spotify has
ended ("Staying logged in").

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

**What else there is to see of a record** (27 December 2026): for 56 of them (51 albums and 5 songs), scans of
the back, the disc, the booklet and the like, from the same archive: 111 in all, four to a record at most, as
`public/covers/more/album/<name>-<n>.webp` and `public/covers/more/song/<name>-<n>.webp` (640 px at most).
`covers.json` lists them under `more`: `{ "albums": { "<name>": [[what, width, height], …] }, "songs": … }`, in
the order of the files' numbers, `what` being `back`, `disc`, `booklet`, `obi`, `tray`, `liner`, `poster` or
`panel`. They are no part of what the stand-in answers as Spotify, whose album has one picture, its cover:
`standInPictures` (`lib/mock-api/index.ts`) hands them to `lib/data/catalog.ts`, which puts them on the
release (`pictures`), and a release's page shows them after its cover. They were taken from the archive's
listings of each record's releases and fetched once, on 27 December 2026, then written again as WebP; a scan
under 300 px on its shorter side, or more than 2.4 times as long as it is wide (a spine, a strip), was left
out. The site calls the archive for none of this either.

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
  visitor's library comes with the page `GET /me/albums` gives it (fifty tracks); until 28 December 2026 its
  list stopped there ("The first 50 of 93 tracks"), and since then the rest are read as they are wanted ("A
  long album of the visitor's", under the site's routes). It shows no runtime, which could only be added up
  from all of them.
- **`label` is marked deprecated** on the album object (so are `external_ids` and `available_markets`), and is
  still answered. A release's page names the label when there is one and leaves the credit out when there
  isn't.

Read again on 28 December 2026, for a long album of the visitor's (the reference's pages "Get Album Tracks" and
"Get Album"; neither carries a notice, and the changelog was not opened):

- **`GET /albums/{id}/tracks`** takes `market`, `limit` (20 unless asked; 1 to 50) and `offset` (0 unless asked),
  and answers a paging object (`href`, `items`, `limit`, `next`, `offset`, `previous`, `total`). With a visitor's
  token, "the country associated with the user account will take priority" over a `market`; the site names
  none, as for the library, so `is_playable` is not said and a track is taken to play. An item carries
  `disc_number`, `track_number`, `duration_ms`, `explicit`, `artists`, `is_local`, and `is_playable` and
  `restrictions` where a market is named; its `available_markets` is marked deprecated.
- **The album object** still marks `label` and `external_ids` deprecated (both still answered), and
  `available_markets`; `copyrights`, `release_date` and `release_date_precision` are not.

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
  artist of their library, for an hour, and since 27 December 2026 their library itself, in the tab it was
  read in, for a day at most. No audio and no picture is copied at all (covers are shown from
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
  listed only a couple. What it listed for a track asked for by itself is under "Seen on 27 December 2026",
  below.
- **Spotify plays its queue first**: `POST /me/player/next` "skips to next track in the user's queue". What a
  new `PUT /me/player/play` does to the queue its page doesn't say, nor what plays once what was asked for is
  over (both read again on 27 December 2026); reports differ, one on the forum, unanswered, saying a play empties
  the queue. The site counts on neither. Spotify's apps go on, once what is played from is over, with picks of
  their own (autoplay, a setting of the visitor's), and the owner's report of 27 December 2026 fits its player in
  the browser doing the same: after another song was chosen while the queue played, the queue's songs gave way
  to tracks nobody had asked for. Nothing in what `GET /me/player/queue` answers (tracks and episodes, read the
  same day) says where a track comes from, so such picks look like the rest ("Playing", below, for what the page
  does about it). What its player did with a play command, with its queue and at the end of what it was asked
  for was then watched: "Seen on 27 December 2026", below.
- **`PUT /me/player/shuffle`** takes `state` (`true` or `false`) and **`PUT /me/player/repeat`** takes `state`
  (`track`, `context` or `off`), in the address, each with an optional `device_id`; both need
  `user-modify-playback-state` and Premium.
- **Going on and back** have endpoints as well (`POST /me/player/next` and `/previous`, `PUT /me/player/pause`).
  For music that plays in the tab the site calls none of them: the SDK's own player in the page does the same
  (`nextTrack`, `previousTrack`, `pause`, `resume`, `seek`, `setVolume`) with no request to this site's server.
  Since 27 December 2026 it calls them for music it has moved to another of the visitor's devices, which the
  SDK can't reach ("Playing", "On another device").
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
  say the secret is to be kept safe, never committed and never put in front-end code (from 26 December 2026
  the site used no secret, the sign-in being PKCE; since the 29th it uses one where it is given one, on the
  server, and only to ask again for a session that Spotify has ended). These pages don't mention choosing
  which APIs an app uses; the README says to tick Web API and Web Playback SDK if the form asks.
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
  `Authorization` header, which is what `lib/spotify/session.ts` sends for every sign-in a visitor starts.
- **Quotas and rate limits** (the "Quotas & Rate Limits" page, the access tiers, and the changelogs of July and
  December 2026): a rate limit counts the requests of a short while and a sudden burst can meet it; it is
  answered 429 with a `Retry-After`, to be waited out, with three to five tries at most. A Personal-tier quota
  counts the requests of all the developer account's apps, by bucket of endpoints, one unit per item where
  several are asked for by id; it is answered 429 with `reason: QUOTA_EXCEEDED` and a `Retry-After` that "can
  be much longer": stop asking those endpoints, don't retry, and wait until it has passed. Spotify publishes
  neither the window, the buckets nor how big the quota is, and advises caching rather than asking again.
  Read again on 28 December 2026, when the owner took a wait for a limit on requests made without a login:
  unchanged. "Personal apps are subject to a quota system that limits the total number of requests made across
  all apps belonging to a single developer account"; "A 429 response without a reason field means you hit a
  rate limit". Nothing on the page sets apart the requests made with a signed-in user's token, or the app
  owner's: they are what is counted.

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
  any-port rule above, can only be tried by signing in. On 29 December 2026 a port that isn't registered was
  tried from a browser signed in to Spotify, for a sign-in made without PKCE: refused (the list of that day,
  below). The any-port rule for a PKCE sign-in has still not been tried.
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
  player no longer held what it had played. What the site does about it is under "Playing". It said the same,
  seen on 31 December 2026, to a pause told while a track asked for through `PUT /api/player/play` was still on
  its way, and the track then played all the same; a pause told as that track came on (its first state that
  plays and has loaded) was taken without a word and did nothing.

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

Read on 27 December 2026 (the Web Playback SDK's reference; the reference's pages for each of the player's
fifteen endpoints; the pages on scopes, on API calls and on rate limits; the changelogs of February, March, May,
July and December 2026), for everything Spotify's player offers a Premium account, and what of it the site
uses:

- **The SDK's player** is made with `name`, `getOAuthToken`, `volume` and `enableMediaSession`, and has
  `connect`, `disconnect`, `addListener` (`on`), `removeListener`, `getCurrentState`, `setName`, `getVolume`,
  `setVolume`, `pause`, `resume`, `togglePlay`, `seek`, `previousTrack`, `nextTrack` and `activateElement`. It
  has nothing to start a given record with, to queue a track, or to move the music to another device: those
  are the Web API's. Its events are `ready`, `not_ready`, `player_state_changed` (which "may be also executed
  in random intervals"), `autoplay_failed` and four errors (initialization, authentication, account, playback).
- **What its state says** (`WebPlaybackState`): `context` (the address of what it plays from, and
  `metadata`), `disallows` (`pausing`, `peeking_next`, `peeking_prev`, `resuming`, `seeking`, `skipping_next`,
  `skipping_prev`), `paused`, `position`, `repeat_mode`, `shuffle` and `track_window`. A track there has `uri`,
  `id`, `type` (`track`, `episode` or `ad`), `media_type`, `name`, `is_playable`, `album` and `artists`.
- **On an iPhone the volume is not a page's to set**: the reference says that it can't be set from JavaScript
  there, and that reading it always gives 1.
- **The Web API's player has fifteen endpoints**, none of them taken away by any of those changelogs. Five
  read: `GET /me/player` (what plays, and where), `GET /me/player/devices`, `GET /me/player/currently-playing`,
  `GET /me/player/recently-played` and `GET /me/player/queue`. Ten command: `PUT /me/player` (move the music
  to a device), `PUT /me/player/play` (start something; with no body, go on with what was on), `PUT
  /me/player/pause`, `POST /me/player/next`, `POST /me/player/previous`, `PUT /me/player/seek?position_ms=`,
  `PUT /me/player/repeat?state=`, `PUT /me/player/volume?volume_percent=`, `PUT /me/player/shuffle?state=` and
  `POST /me/player/queue?uri=`. Every command is for Premium accounts, needs `user-modify-playback-state`,
  takes an optional `device_id`, and answers 204, 401, 403 or 429.
- **`GET /me/player`** takes `market` and `additional_types` (the kinds of item the client takes besides a
  track: `episode`), and answers `device`, `repeat_state`, `shuffle_state`, `smart_shuffle`, `context`,
  `timestamp`, `progress_ms`, `is_playing`, `item`, `currently_playing_type` (`track`, `episode`, `ad` or
  `unknown`) and `actions.disallows`, whose names are `interrupting_playback`, `pausing`, `resuming`, `seeking`,
  `skipping_next`, `skipping_prev`, `toggling_repeat_context`, `toggling_shuffle`, `toggling_repeat_track` and
  `transferring_playback`. The reference doesn't say what each keeps from, beyond its name.
- **`PUT /me/player`** takes `device_ids`, a list of exactly one device, and `play` (true: it plays there;
  false or left out: it stays as it was, playing or paused).
- **A device** (`GET /me/player/devices`) is `id` (which may be null), `is_active`, `is_private_session`,
  `is_restricted` (it takes no Web API commands), `name`, `type` (a computer, a smartphone, a speaker…),
  `volume_percent` (which may be null) and `supports_volume`.
- **No scope beyond those already asked for**: the reads need `user-read-playback-state` (the queue, the
  devices, what plays) or `user-read-recently-played`, and every command `user-modify-playback-state`.
- **What a refusal says** (the page on API calls): 403 is "Valid token, but it lacks the required scope, or the
  action isn't allowed."; 404, "The resource doesn't exist. Verify the ID or URI."; 429, "You've hit a rate
  limit or quota restriction." The body is `{ "error": { "status", "message" } }`, and "Some error responses
  include a `reason` field with a machine-readable code (e.g. `QUOTA_EXCEEDED`)". "The `message` and
  `error_description` text can change, so use them for logs, not for decisions." The reasons a player's command
  can be refused with are listed nowhere any more, and nothing says what a command answers when the account
  has no active device. Skipping on or back "can run twice if the first attempt reached Spotify, so don't retry
  them automatically."
- **Not there at all**: nothing turns smart shuffle on or off (`smart_shuffle` is only read), and nothing in
  the player saves the track that is on (that is the library's, `PUT /me/library`, under a scope the site
  doesn't ask for, `user-library-modify`). Nor does anything stop the player after a track or once what it was
  given is over, or turn its autoplay on or off: the SDK's reference and the page for `PUT /me/player/play`
  (whose body takes `context_uri`, `uris`, `offset` and `position_ms`, and nothing else) were read again for
  that the same day, and neither says what the player does when what it was given is over. So where the
  visitor wants nothing played after the queue, the page stops the player itself ("Playing", below).

What the site does with each of these is under "Playing"; what it leaves alone, and why, under "What of
Spotify's player the site doesn't use" there.

Seen on 27 December 2026 (not read: Spotify's player itself, watched from this site on the owner's Premium
account, the tab's own player in Chrome being the device, the sound off; fifteen walks of a few minutes, some
made twice, each noting every word of the SDK's player beside every request the page made). Its reference says
none of this, so any of it may change without notice; the site is built to it all the same, and falls back on
asking for a track outright wherever Spotify does otherwise ("Playing", below):

- **A track asked for by its own address** (`PUT /me/player/play` with `uris`) **stops at its end.** The
  player then says the same track, paused, at 0, and plays nothing more: no pick of its own followed in any run
  (whether the account has Autoplay on was not looked up). What it plays from is named by an address of
  Spotify's own making, `spotify:webapi:…`, not the album's.
- **Its queue plays first, and then it goes back.** A track added with `POST /me/player/queue` comes on at
  the end of the one that is on, with no gap; each further one likewise, each added while the one before it
  played. After the last of them the player goes back to the track it was last asked for by address, paused at
  its start.
- **A track added in the last second misses that end.** Answered 0.66 s before the end of the track that was
  on, the track did not come on: the player stopped as it does with nothing queued. The track stayed in its
  queue, and came on at the next end.
- **Every playing of a track has a name of its own**, `playback_id`, which the SDK's state carries and its
  reference doesn't list: another for each start of a track, for the same track begun again, and for the stop
  at its end. The page tells by it that a track has come on again (`lib/player/spotifyEngine.ts`).
- **The player names a queued track at once; the list is seconds behind.** The SDK's `next_tracks` named an
  added track 0.3 to 0.4 s after the request was answered, and `GET /me/player/queue` listed it 2 to 5 s
  later. With nothing queued `next_tracks` is empty. The list is what is queued and then the track last asked
  for by address, over and over, ten entries in all (that track ten times with nothing queued), also while a
  track from the queue is on.
- **A play command keeps the queue.** What was queued before another `PUT /me/player/play` came on after the
  track then asked for.
- **Told to skip as a track comes on, the player stays where it is.** The first word of a track that has come
  on by itself says it is loading; `nextTrack` sent then did nothing, and the track played. Sent while a track
  plays, it goes on to the queue's first. `previousTrack`, from a track the queue fed, goes back to the track
  last asked for by address, not to what played before.
- **Shuffle and repeat are taken, though there is one track to apply them to.** `PUT /me/player/shuffle` and
  `PUT /me/player/repeat?state=track` answered 204 and the SDK said so (`shuffle`; `repeat_mode` 2). Set to
  repeat, the track begins again at its end under a new `playback_id`, and `next_tracks` names that same
  track.
- **What it won't do** (`disallows`) always held three names the reference doesn't list
  (`setting_playback_speed`, `setting_modes`, `signals`), `seeking` while a track loads, and `skipping_prev`
  at the track asked for.
- **After a seek the music stood for about 5 s** at the place it was sent to before it went on (in this
  browser, on this line): the player's word, not a clock started at the seek, says where a track is.
- **Not seen**, because one account in one browser can't show it: the music on another of the visitor's
  devices, music begun in another app while the page had a queue, and Spotify's own picks after a queue. The
  stand-in pretends those (`README.md`, "Checks").
- **The day's reads of the library then met a quota.** At 16:05 (+07:00) `GET /me`, `GET /me/albums`,
  `GET /me/tracks` and `GET /me/player/recently-played` were each refused at the first try, 429 "Too many
  requests", with a `Retry-After` of about nineteen hours and the same end for all four: 04:14:49 UTC on the
  28th, a day after 11:14:49 that morning (the walks began at 11:27). The read just before it had been answered
  whole. The site's log says the wait, not whether Spotify named the refusal `QUOTA_EXCEEDED`. The player's
  endpoints went on answering (`POST` and `GET /me/player/queue`, for the owner's listening in another window),
  as a quota counted by bucket of endpoints would have it. What had been asked since that morning: by the
  walks, some fifty reads of the library, each of up to eleven requests (`GET /me`, the playback state, the
  last listens, and at most four pages each of albums and of songs), a page loaded on the development server
  reading it twice, as React runs an effect twice there; and, not counted, the owner's own page loads and
  listening, and the reads of a page left open while the player's code was edited (Next.js's Fast Refresh runs
  again the effects of what it refreshes, the one that reads the library among them; its documentation says
  so, and it was not watched here). Until that time the site leaves the four alone ("How the web calls the
  API", below). A page loaded meanwhile showed a visitor the shop's shelves and **Log in**, as it then did
  whenever their library couldn't be read, though their session was kept. Since later that day it shows them
  logged in, says that Spotify has asked the shop to wait and until when, and reads the library again by itself
  once the wait is over ("Signing in", "Staying logged in").
- **The wait held for the owner's own new sign-ins** (28 December 2026, the development server's log). Twice
  that morning the owner, whose account the app is registered with, signed in anew, and each time the library
  was asked of Spotify at once with the token that sign-in had just brought (the second time because a sign-in
  now forgets the waits the server kept: "How the web calls the API"). `GET /me`, `GET /me/tracks`,
  `GET /me/albums` and `GET /me/player/recently-played` were each refused at the first try, 429 "Too many
  requests", with the same end as the day before (04:14:49 to 04:14:50 UTC). So the wait is no matter of being
  logged in, nor of who is: every request the site makes to Spotify carries a signed-in visitor's token, and
  those are what Spotify counts, for the developer account. The log's line did not yet say whether Spotify
  named the refusal `QUOTA_EXCEEDED`; since that day it does (below).

Read on 27 December 2026 (the reference's pages for an album, a track and an artist; the Developer Policy,
"Effective as of 7 January, 2027", and the Developer Terms, "Last Updated: December 8, 2026"; the page on design
and branding; Spotify's guidelines for artists' Canvas; three threads of its developers' forum), for what else
of a song Spotify has to show, and whether an app may have it:

- **A record has one picture, and a track none.** An album's `images` are "The cover art for the album in
  various sizes, widest first."; a track has no picture of its own, only its album's; an artist's are "Images
  of the artist in various sizes, widest first." There is no back cover, no booklet, no gallery, nothing
  promotional and nothing that moves. So of a record from Spotify a release's page shows its cover, whole, and
  the picture of each artist it credits (four at most, `GET /artists/{id}`), each leading to that record or
  artist on Spotify, as the policy asks of content shown ("must be accompanied by a link back to the applicable
  album, content or playlist on the Spotify Service").
- **A song's moving picture is not an app's to show.** What Spotify's own apps show behind a song is its
  "Canvas": to artists, "an 8-second visual loop that shows in a vertical format to fill the screen", which
  "appears in the Now Playing View instead of your album artwork". Neither the Web API nor the SDK has it. On
  the forum: "Although some websites offer to display and download canvas videos, Spotify Web API does not
  offer this feature."; and, from Spotify: "It's not something that we have available through the API today
  but I will share your idea with other folks on the API team." The sites that do show it call an endpoint of
  Spotify's own apps with a token taken from its web player. The site does not: the terms forbid
  "reverse-engineering" the platform, and the policy says "Do not "crawl" or "scrape", whether manually or by
  automated means".
- **A cover is to be left as it is.** The design page: "Don't crop the artwork in any way."; "Don't overlay
  images or text on top of the artwork. Don't cover the artwork with playback controls."; "Artwork must be kept
  in its original form. Don't animate or distort it in any way. This includes applying overlays and blurring.";
  and, for what goes behind it, "Extract artwork color for background" ("If not possible, use Spotify color
  #191414."). So behind the player the sheet has a light of the cover's colours and nothing of the cover
  itself ("Playing", "The light behind the player"), and a release's page shows the cover whole. The shop's
  own idea, a cover printed on a disc that turns, crops it to a circle and moves it: that is older than this
  reading and at odds with those lines, and is the owner's to weigh.
- **Spotify gives an app no lyrics.** On the forum, from Spotify: "Unfortunately we do not have a public API
  offering access to lyrics." What the site shows instead, and what Spotify's rules say of doing so, is under
  "A song's words".

Read on 27 December 2026 (the pages "Refresh Tokens" and on the authorization-code flow with PKCE, and the Web
Playback SDK's reference again), and on the 28th (the page on the authorization-code flow without PKCE, and the
headers Spotify's own login page is served with; none of the pages shows when it was last changed), for how
long a visitor stays logged in, and what ends it:

- **An access token lasts an hour; a refresh token, six months.** "Access tokens expire after 1 hour."
  "Refresh tokens for apps registered in the Developer Dashboard last 6 months (180 days), counted from when the
  user authorizes your app." "Refreshing the access token doesn't extend that lifetime." A refresh token also
  stops working when "the user removes your app's access from their Spotify account". So every six months at
  the latest a visitor goes through Spotify's sign-in again, and nothing an app does puts that off (since 29
  December 2026 the site goes through it for them, unseen, where that can be done: the next list).
- **A renewal** is a form `POST` to the account service's `/api/token` with `grant_type=refresh_token`, the
  refresh token and the client id: "Don't send a Client Secret." "A successful refresh returns the same fields
  as the original token response." "The `refresh_token` field is not always included." "If it isn't, keep using
  the refresh token you have"; "If it is, store the new refresh token and use it next time, because the old one
  stops working."
- **When to renew**: "Save the time the token expires and refresh shortly before it." "If a request still
  returns `401 Unauthorized`, refresh the token and retry the request once."; and if that is refused too, "ask
  the user to authorize your app again."
- **What a renewal's failure means.** `invalid_grant`: the refresh token is no good, which is also said of one
  that "has already been replaced by a new one". "Retrying the same request won't help. Delete the stored tokens
  and send the user through authorization again." Anything else is not about the visitor: "A network error, a
  timeout, a `429` or a `5xx` ... the refresh token may still be valid. Keep the stored tokens and try again
  later."; and `invalid_client` "means the token endpoint rejected your app, not the user."
- **What the account service itself answered**, asked on 28 December 2026 with requests made up for it
  (nothing of a visitor's in them, and of the app's only its client id, where that is said). A refresh grant
  with a made-up refresh token and no client id: 400 `invalid_client`. The same with a client id it doesn't
  know: 400 `invalid_grant`, "Invalid refresh token"; and with the app's own client id, the same words. With a
  made-up id and secret in a Basic header: 400 `invalid_client`, "Invalid client secret". With no refresh
  token: 400 `invalid_request`, "refresh_token must be supplied". With a grant type it doesn't have: 400
  `unsupported_grant_type`. So a refresh token that Spotify can't place is "no good" whoever presents it, and
  what it calls the app's fault is a client id left out, or a wrong secret. And each of the app's own four
  renewals that day was answered with an access token for 3600 s and no `refresh_token` field.
- **The SDK and its token**: `getOAuthToken` "will be called every time you run Spotify.Player#connect or when
  a user's access token has expired" (a token's life being a "maximum of 60 minutes"); `authentication_error` is
  "Emitted when the `Spotify.Player` fails to instantiate a valid Spotify connection from the access token
  provided to `getOAuthToken`."
- **Signing in again unseen is in none of the pages, and Spotify does it all the same** (until 29 December
  2026 this said that there was no such thing). Neither page on the flows has a parameter or a way to
  authorize without the visitor's browser going to Spotify (no `prompt=none`, no frame); what they offer for
  it is the refresh token ("Use the refresh token to get a new one without asking the user to log in again.").
  Spotify's login page, asked for with no account and no app named, came with `x-frame-options: deny`: it
  can't be put in a frame of this site's. What the page on the flow without PKCE does say, of `show_dialog`:
  "If `false` (default), a user who has already approved the app may be redirected straight to your
  `redirect_uri`." The PKCE page lists no such parameter, and the site sends none. What Spotify did with each
  flow on 29 December 2026 is in the next list: it stops every PKCE sign-in at its own page, and sends one
  made without PKCE straight back, in a frame too, since what the frame is given then is a redirect and no
  page of Spotify's.
- **Not said anywhere read**: whether an access token still works once a renewal has brought another (the site
  takes it that it does, until its own end; it did each time it was watched); what the SDK's player does with
  its music while it waits to be handed a token (watched too: it plays on, and pauses and plays again); and
  whether it connects again by itself after an authentication error (not seen: none has come). What was
  watched is under "Staying logged in", "Seen on Spotify itself".

Read on 29 December 2026 (the pages on the authorization-code flow without PKCE, "Refresh Tokens" and on
redirect URIs, none of which shows when it was last changed; and Spotify's player as it is served,
`https://sdk.scdn.co/spotify-player.js` and the script of the frame it makes,
`https://sdk.scdn.co/embedded/index.js`), and seen that day on Spotify itself (the owner's account in their
test profile, Chrome, nothing typed or pressed on a page of Spotify's), for asking again, unseen, for a
session that Spotify has ended, and for what becomes of a tab's player:

- **The flow without PKCE is for a server that has the app's secret.** "Use it for apps with a server that can
  keep the Client Secret private." The code is exchanged with an `Authorization` header, "the word `Basic`, a
  space, and the Base64 encoding of `client_id:client_secret`", and "Keep the Client Secret on your server.
  Never send this request from a browser or mobile app." A refresh token given that way is renewed that way
  ("The request fails without the secret."), and one given to a PKCE sign-in as before ("Don't send a Client
  Secret. Add `client_id` to the body instead."). Six months and `invalid_grant` are the same for both.
- **Without PKCE, a redirect address must be registered to the port.** "The redirect URI you provide in the
  authorization request must exactly match one of the redirect URIs registered in your app settings. The only
  exception is the port of a loopback address in a PKCE request"; "Other redirect URIs, and Authorization Code
  requests without PKCE, must match exactly, including the port."; "If your app gets a different port each
  time it starts, use the PKCE flow."
- **A PKCE sign-in always stops at Spotify's page** (seen at 00:00 and 00:02). From a browser signed in to
  Spotify, on an account that had allowed the app with the same permissions the day before, `/authorize` with
  a challenge answered with its own page ("Authorize - Spotify", with "Not you?", an Agree and a Cancel), and
  stood there; in a frame, that page was blocked.
- **The same sign-in without a challenge comes straight back** (seen at 00:04, and twelve times in all that
  night). `/authorize` answered 303 to the site's callback with a code and the state, in 0.1 to 0.4 s, in a
  tab and in a hidden frame of the site's page alike. The account had only ever allowed the app through PKCE
  sign-ins: what Spotify keeps is that the account allows the app, not by which flow it said so. With
  `show_dialog=true` it stopped at its page instead (01:37).
- **Only at a registered port** (seen at 01:36). With the port of the redirect address changed to one the app
  has not registered (two were tried), the same request was answered 303 to that address with
  `error=server_error` and no code; with the site's own port, a code. So Spotify does what its page says, and
  says it as an error at the address, not on a page of its own. With `show_dialog=true` its page stood for an
  unregistered port too; what a press of Agree brings there was not tried.
- **Such a code is exchanged with the secret, and the session it makes is renewed with it** (seen at 00:55,
  01:25 and 03:28: "Seen on Spotify itself on 29 December", under "Staying logged in"). A made-up refresh
  token presented with the secret is answered `invalid_grant`, as one presented without.
- **Spotify's sign-in may not be framed, and a redirect asks no frame's leave.** `/authorize`'s page comes
  with `x-frame-options: deny`; its 303 is followed by a frame before anything is shown. What comes back then
  is this site's own callback, which the site forbids in a frame as it does every page of its own
  (`next.config.ts`): Chrome blocks the answer (which is empty), keeps the cookies it set, tells the page that
  the frame has loaded, and writes one line of error in the console.
- **Whether Spotify is given its cookies inside a frame of this site's is the browser's to say** (their
  makers' pages, read on 29 December 2026). Chrome gives them as it comes, and not in an Incognito window ("By
  default, third-party cookies are blocked in Incognito mode.", Chrome's help; Google wrote on 22 April 2025
  that it would "maintain our current approach to offering users third-party cookie choice in Chrome"). Safari
  doesn't ("Cookies for cross-site resources are now blocked by default across the board.", WebKit, 24 March
  2020). Firefox keeps them apart for each site they are met on (Total Cookie Protection, "a default feature
  for all Firefox desktop users worldwide": "a separate “cookie jar” for each website you visit"; Mozilla, 14
  June 2022). Brave "blocks both third-party cookies and third-party storage (e.g. storage in iframes) by
  default" (its page on Shields). In those the frame finds nobody signed in to Spotify, Spotify answers with a
  page of its own, and the session ends as it did before. Only Chrome as it comes was tried.
- **One player to a page** (read in Spotify's script, and seen at 00:56). The script makes one hidden frame
  for a page and one listener for what that frame says. Each `new Spotify.Player` takes the listener for
  itself, so only the newest player hears anything (an older one's `connect()` and `getCurrentState()` never
  answer), and all of them speak to the one frame. In the frame, the connection to Spotify and the device are
  made once, for the first player; a later player is given an id all the same, which the frame says at its
  `ready`, and which Spotify's servers were never told. Seen: a second player made in a page was `ready` with
  an id that Spotify's list of devices never had (asked 19, 25 and 40 s later), while the first player's
  device, disconnected at the logout, was registered again and listed. `disconnect()` on the one player, then
  `connect()` on it again, brings the same device back (seen at 01:25 and 03:29). The reference says none of
  this.
- **`disconnect()` takes the tab out of the account's devices** (seen at 01:25, 01:26 and 03:29). The frame
  asked Spotify to delete the device (`DELETE …/track-playback/v1/devices/{id}`, 204), the player said 0.15 to
  0.5 s after the call that it holds nothing, and Spotify's list of devices (`GET /me/player/devices`), asked
  with another session's token 5 and 20 s after, no longer had it. Music playing in the tab was over about a
  second after **Log out** was pressed (the player held nothing 0.9 and 1.1 s after it).

**What Spotify's script does** as its player connects and disconnects, read later that day in the same two
scripts (the player's version 1.10.0), to mend the player's recoveries ("Playing", "The tab's player, over
time"). None of it is in the reference, and none of it was seen on Spotify itself but where said:

- **A token it asks for is waited for without end.** The frame asks the page for one through the player's
  `getOAuthToken`, one asking at a time, and gives none up: until the page hands one over, the player can
  neither connect nor finish disconnecting, since deleting the device is a request that needs a token. A token
  the same as the last is refused once ("Token provider returned the same token twice.") and taken at the next
  asking, so a player connected again with the token it had asks for it twice, half a second apart (seen at
  12:40: 0.56 s apart); an empty one is refused. A token is taken to last 3540 s, by the frame's own clock.
- **`connect()` makes a connection only from nothing.** On a player whose connection is up it answers yes and
  does nothing that counts: the frame opens a second socket to Spotify without closing the first, takes no new
  connection from it, registers nothing and says no `ready`. After `disconnect()` it makes the connection
  anew, and the device is registered at the new connection, under the same id, before `ready` comes (seen with
  a new session's token: "One player to a page"; and at 12:40 with the same token: the device registered 1.1 s
  after `connect()`, and `ready` with the same id 0.1 s after that).
- **`disconnect()` deletes the device, then closes the connection**, and does nothing unless `connect()` was
  the page's last word. A registration that comes while the device is being deleted is skipped; and if the
  deletion fails for want of a token, the frame goes on taking the device for one being deleted, and registers
  it no more for as long as the page is open.
- **Offline, the frame says `not_ready` and drops the connection** without a word to Spotify; online again it
  says `ready` at once, whatever the connection's state, and connects again by itself if `connect()` was the
  page's last word (seen at 12:40: `ready` 26 ms after the frame was online again, the device registered anew
  0.37 s after, and `ready` once more). A `connect()` called offline waits for the browser to be online. The
  offline side was not seen: Chrome's offline, set by its developer tools for the frame alone, made the
  frame's `navigator.onLine` false but gave it no `offline` event, and it said nothing.
- **A `connect()` that waits goes through, whatever came after it.** One waiting for the browser to be online,
  or under way, makes the connection even if `disconnect()` came meanwhile; and that `disconnect()` cleared
  what `connect()` had set, so a `disconnect()` after it does nothing. The frame is then connected, and its
  device registered, while the page holds its player disconnected. Seen at 12:32, by accident (a walk left
  the frame offline): two connects had waited; online again, both went through, and the `disconnect()` of a
  **Log out** that came between them did nothing, with no `DELETE`, the device registered until the tab was
  closed 2.5 s later.
- **`connect()` answers before the device is registered** (seen at 22:52 that day and at 23:25, the page idle:
  "The tab's player, over time"). The frame answers once its connection is up and authenticated (its
  `_onConnect`: the transport's `connect()`, then `authenticate()`, then the answer), sends `POST …/devices` 0
  to 4 ms later, and says `ready` with that request's 200, 0.10 to 0.12 s after the answer. A `disconnect()`
  in between clears what `connect()` had set and doesn't stop the registration: the device is registered all
  the same, `ready` is said, and the device is never deleted. One made after `ready` deletes it. At 12:32 the
  page, busy with the **Log out**, took both answers and `ready` together, a second after the registration's
  200, which was first read as `connect()` answering once its device was registered: it doesn't.
- **Its three errors.** An account error comes from the device's registration (403 `PREMIUM_REQUIRED`), or
  from the account's state when it plays advertisements, so it is said again at each connection made from
  nothing. An initialization error is said once a page, as the frame sets up its sound, and never again. An
  authentication error comes once three tries of a token on the connection have failed (with a token the same
  as before, the first is the frame's own refusal), and that `connect()` then answers no.

What the site does with this is under "Signing in", "Staying logged in" and, for the player, "Playing".

## How the web calls the API

- **Only from its server** (`lib/api/http.ts`), with one exception Spotify imposes: its player runs in the
  browser and asks for an access token there (see "Playing").
- **Only with a visitor's token**, for what is theirs: since 26 December 2026 the app has no token of its own
  (see "Status"). A read without a token goes to the stand-in (`apiBaseFor` in `lib/api/endpoints.ts`), never
  to Spotify.
- **A visitor's token that Spotify refuses (401) is renewed, and the call made once more** (`asVisitor` in
  `lib/spotify/session.ts`), as Spotify's page on refresh tokens asks. That goes for a command too: refused
  for its token it was not carried out, so sending it again is not sending it twice. Refused again, with a
  token Spotify has only just given, the call fails as Spotify not answering (502) and not as a sign-out: what
  ends a session is under "Signing in".
- **Timeout and retries.** Each try times out after 10 s (`SPOTIFY_API_TIMEOUT_MS`). A `GET` that gets no
  answer, a timeout, 408, 429 or a 5xx is tried twice more, waiting exponentially with full jitter (300 ms base,
  4 s cap) or as `Retry-After` asks (at most 8 s). Other 4xx are not retried. A 429 also leaves its kind of
  request alone (its path, an id in it standing for any) for as long as `Retry-After` asks, in every call of
  the process: a call that comes meanwhile waits out a wait of 8 s or less, and fails at once without asking
  when it is longer. A 429 for a spent quota (`QUOTA_EXCEEDED`), or one asking for more than 8 s, is not tried
  again (`lib/api/http.ts`). A sign-in that goes through forgets every such wait (since 28 December 2026): the
  library is then asked of Spotify at once, and a wait that still holds is answered again (with the same end,
  as Spotify gave each time on 25 December) and kept again. A command to the player (the `PUT`
  that starts playback, shuffle, repeat, a track for the queue, and those for a device the page follows: pause,
  go on, next, back, seek, volume, the move itself) is never tried twice: a second "play" would restart the
  song, a second "queue" would queue it again, and a second "next" would skip a track, as Spotify's own page
  on API calls warns.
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
  logged. A session's end is: `[api] Spotify no longer takes the visitor's refresh token, who is signed out: …`,
  with what Spotify said of it; and so is a renewal that could not be made (`[api] the visitor's token could
  not be renewed: …`, or `… could not be renewed ahead of its end, and is used as it is: …` while the token
  still works). None of these lines holds a token. A refusal that leaves its kind of request alone for longer
  than a retry waits says until when
  (`; GET /albums is left alone until <ISO time>`); the calls it stops meanwhile fail with "left alone until
  …, as Spotify asked" and are not logged there. Since 28 December 2026 both name Spotify's reason for the
  refusal when it gave one, in square brackets after what it said (`… Too many requests [QUOTA_EXCEEDED]
  (attempt 1); …`): a spent quota, where a 429 without a reason is a rate limit. A command that Spotify refuses
  with 403 or 429 is logged by the route that sent it (`[api] playback could not be started: Forbidden (403) — PUT
  /me/player/play: …`): a command is sent once, and the visitor is told only the gist.

## Endpoints read from Spotify

Base URL `https://api.spotify.com/v1`.

| Call | Token | Scope | Used for | Kept |
| --- | --- | --- | --- | --- |
| `GET /artists/{id}` | visitor | none | The singer's or band's name and picture on the page of a release from the visitor's library; and, among that page's pictures, each artist the release credits (four at most) | only in the visitor's browser, 1 h |
| `GET /me` | visitor | `user-read-private` | The visitor's name, in the header's account (the picture is read, not shown). A 403 here logs them out (`SPOTIFY_ACCOUNT_REFUSED`) | only in the visitor's tab, a day at most ("The cache") |
| `GET /me/albums` | visitor | `user-library-read` | The albums' shelf, with `added_at` for "Recent" | as `GET /me` |
| `GET /albums/{id}/tracks?limit=50&offset=…` | visitor | none | A long album's tracks past the fifty `GET /me/albums` gave it: a page as its list is scrolled near them, or all of them before it is played or queued whole | only in the visitor's tab, for the page's life |
| `GET /me/tracks` | visitor | `user-library-read` | The songs' shelf, with `added_at` | as `GET /me` |
| `GET /me/player/recently-played?limit=50` | visitor | `user-read-recently-played` | "Recently played" (each song once, its latest play; 24 kept) | as `GET /me` |
| `GET /me/player` | visitor | `user-read-playback-state` | "Continue listening": the song and how far in. 204 when nothing is playing | as `GET /me` |
| `GET /me/player?additional_types=episode` | visitor | `user-read-playback-state` | What the account is playing and on which device, while the page follows another device, and to find where the music went when the tab's player let go | never |
| `GET /me/player/devices` | visitor | `user-read-playback-state` | The visitor's devices that are open, for the sheet's choice of where it plays | never |
| `PUT /me/player` (body `{ device_ids: [one], play? }`) | visitor | `user-modify-playback-state` | Moves what is playing to one of those devices, or back to the tab | not applicable |
| `PUT /me/player/play?device_id=…` | visitor | `user-modify-playback-state` | Starts a release on the device named: the browser's player, or the device the page follows. With no body, goes on with what that device had paused | not applicable |
| `PUT /me/player/pause?device_id=…` | visitor | `user-modify-playback-state` | Pauses the device the page follows | not applicable |
| `POST /me/player/next?device_id=…`, `POST /me/player/previous?device_id=…` | visitor | `user-modify-playback-state` | On and back, on the device the page follows | not applicable |
| `PUT /me/player/seek?position_ms=…&device_id=…` | visitor | `user-modify-playback-state` | To a place in the track, there | not applicable |
| `PUT /me/player/volume?volume_percent=…&device_id=…` | visitor | `user-modify-playback-state` | How loud that device is | not applicable |
| `POST /me/player/queue?uri=…&device_id=…` | visitor | `user-modify-playback-state` | Puts one track at the end of the queue of the device named | not applicable |
| `GET /me/player/queue` | visitor | `user-read-playback-state` | What the account's player will go on to, for the sheet's list | never |
| `PUT /me/player/shuffle?state=…&device_id=…` | visitor | `user-modify-playback-state` | Shuffles what it plays from, or puts it back in order | not applicable |
| `PUT /me/player/repeat?state=…&device_id=…` | visitor | `user-modify-playback-state` | What it repeats: `track`, `context` or `off` | not applicable |

Accounts service, `https://accounts.spotify.com`: `GET /authorize` (the sign-in page) and `POST /api/token`
(a code or a refresh token for tokens).

The stand-in answers `GET /albums/{id}`, `GET /albums/{id}/tracks?limit=&offset=`, `GET /tracks/{id}` and
`GET /artists/{id}` for the shop's shelf, at `mock://spotify/v1`; Spotify is not asked for them.

"Kept" is where an answer outlives its request; the server keeps none of a visitor's.

A part of a library that fails on its own (a scope the visitor didn't grant, a rate limit) is left out and
logged; the rest is still served. One that Spotify may well give the next time (no answer, a rate limit, a
fault of its own; not a scope that wasn't granted, a 403) is named in the answer's `leftOut`, so that the page
doesn't take it for an empty shelf and keeps the part it has. `GET /me` failing fails the whole read, and that
says nothing of the session: the visitor stays logged in ("Signing in", "Staying logged in").

### What is made of the answers

`lib/spotify/map.ts` turns Spotify's shapes into the shop's (`lib/music/types.ts`); nothing outside `lib/api`
and `lib/spotify` reads Spotify's shapes.

- A **release** is an album or a song: id, title, artists, release date and year, the largest cover and a small
  one, length, tracks, discs, label, copyright lines, a barcode or a recording code, whether Spotify plays it,
  when it was added, its page here and its page on Spotify. Its other **pictures** (`pictures`: an address,
  what it shows, a width and a height) are always empty when it is made from Spotify's answer, which has one
  picture of a record; the shop's shelf fills them in for the stand-in's records that have any ("The stand-in's
  records").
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
- A **device** (`DeviceInfo`) is its id, name and type, whether it is the active one, whether Spotify lets
  another app command it (`restricted`), and its volume (`volumePercent`, null when Spotify gives none;
  `supportsVolume`, taken to be true unless Spotify says false). A name is cut to 60 characters; an id that
  isn't letters, digits, `_` and `-` (128 at most) is dropped, and the device is then listed but can't be
  chosen; a device without a name is left out; one id is listed once; twenty at most.
- **What the account is playing** (`PlaybackInfo`) is the device, whether it plays and where in the track,
  shuffle and repeat, the address of what it plays from (`contextUri`, only when it is shaped as one), what
  kind of thing is on (`track`, `episode`, `ad`, anything else `unknown`), the item (a track as above, by the
  address it was asked for when Spotify plays another pressing of it; a podcast's episode with its show for
  artist and album; null for anything else), and the names of what Spotify won't do just now (`disallows`:
  those marked true, kept by Spotify's own names where they are plain words). An empty answer is null: nothing
  is playing anywhere.

`lib/lyrics/map.ts` does the same for the one answer that isn't Spotify's, LRCLIB's ("A song's words"): a
song's words become `Lyrics`, and what isn't the text it should be is dropped.

## This site's routes

What the browser calls (`SITE_API` in `lib/api/endpoints.ts`, used through `lib/api/browser.ts`). Answers are
`{ "data": … }`. Errors are RFC 9457 problem documents (`application/problem+json`):
`{ type, title, status, detail?, code? }`.

| Route | Answers | Errors (`code`) | Cache |
| --- | --- | --- | --- |
| `GET /api/auth/login?returnTo=/path` | 307 to Spotify's sign-in, with a PKCE challenge | 503 `SPOTIFY_NOT_CONFIGURED` | none |
| `GET /api/auth/login?quiet=1` | 307 to Spotify's sign-in, made with the app's secret and no PKCE challenge: the sign-in started unseen, in a frame of a page whose session Spotify has just ended ("Staying logged in") | 403 `NOT_AGAIN` (the token route gave this browser no leave, or the leave is used up; the site has no client secret; the request is another site's), 503 `SPOTIFY_NOT_CONFIGURED` | none |
| `GET /api/auth/callback?code=&state=` | 307 back to `returnTo` with `?spotify=connected`, `denied` or `failed`. For a sign-in started unseen: an empty 200, whatever came of it, which `GET /api/auth/token` then says | (said in `?spotify=`) | none (`no-store` for the 200) |
| `POST /api/auth/logout` | 204 | 403 `CROSS_SITE` | `no-store` |
| `GET /api/auth/token` | `SessionAnswer`: `{ data, again? }`. `data` is a `SessionToken`, `{ accessToken, expiresAt, lastsMs }`, renewed first when it has under six minutes left; `null` when nobody is signed in, with a 200. `?fresh=1` renews it whatever it has left. `again: true`, beside a `null`: Spotify has just ended the session, and the page may ask for another unseen, once (`GET /api/auth/login?quiet=1`) | 403 `CROSS_SITE`, 502 `SPOTIFY_UNAVAILABLE` (the token has run out and can't be renewed just now; with `Retry-After` when Spotify gave one) | `no-store` |
| `GET /api/me/library` | `Library`: `{ connected, profile, albums, songs, recent, resume, leftOut? }`. Signed out: `connected: false` and empty lists, with a 200 (the cookies are left as they are) | 403 `SPOTIFY_ACCOUNT_REFUSED` (Spotify refused the account; its cookies are cleared), 403 `OWNER_PREMIUM_REQUIRED` (Spotify refuses the app itself until it sees its owner's Premium; the visitor stays signed in), 429 `RATE_LIMITED` (Spotify asks to be left alone, `Retry-After` saying for how long) and 502 `SPOTIFY_UNAVAILABLE` (it doesn't answer): the visitor stays signed in through both | `private, no-store` |
| `GET /api/me/albums/{id}/tracks?offset=` | `TracksPage`: `{ tracks, next }`, fifty of an album's tracks at most from `offset` (0 to 499), and where the next page starts (`null`: there are no more) | 400 `BAD_ALBUM_ID` / `BAD_OFFSET`, 401 `SIGNED_OUT`, 404 `ALBUM_NOT_FOUND`, 429 `RATE_LIMITED` (with `Retry-After`), 502 `SPOTIFY_UNAVAILABLE` | `private, no-store` |
| `GET /api/albums/{id}` | `Release`: an album of the shop's shelf, with its tracks and its copyright lines | 400 `BAD_ALBUM_ID`, 404 `ALBUM_NOT_FOUND`, 502 `SHELF_UNAVAILABLE` | public 1 h (shared caches 1 day) |
| `GET /api/artists/{id}` | `Artist`: `{ id, name, image, externalUrl }` | 400 `BAD_ARTIST_ID`, 401 `SIGNED_OUT` (an artist not of the stand-in's, asked without a visitor), 404 `ARTIST_NOT_FOUND`, 502 `SPOTIFY_UNAVAILABLE` | public 1 h (shared caches 1 day) for the stand-in's; `private` 1 h with the visitor's |
| `GET /api/lyrics?title=&artist=&album=&durationMs=` | `Lyrics`: `{ kind: "synced", lines: [{ atMs, text }] }`, `{ kind: "plain", lines: [text] }` or `{ kind: "instrumental" }` ("A song's words") | 400 `BAD_LYRICS_REQUEST`, 401 `SIGNED_OUT`, 404 `LYRICS_NOT_FOUND` (LRCLIB has none) / `LYRICS_OFF` (`LYRICS=off`), 502 `LYRICS_UNAVAILABLE` / `SPOTIFY_UNAVAILABLE` (the visitor's token has run out and can't be renewed just now) | `private` 1 h |
| `GET /api/trailer?title=&label=&rights=&year=` | `Trailer \| null`: `{ videoId, title, channel, publishedAt, still: { url, width, height } }`, the film's trailer from its studio's channel on YouTube, or `null` (not a soundtrack's title, or no studio's channel has one: "A soundtrack's trailer"). `rights` once per copyright line, four at most | 400 `BAD_TRAILER_REQUEST`, 401 `SIGNED_OUT`, 404 `TRAILERS_OFF` (no `YOUTUBE_API_KEY`), 502 `TRAILER_UNAVAILABLE` / `SPOTIFY_UNAVAILABLE` | `private` 1 h |
| `PUT /api/player/play` | 204 | 400 `BAD_BODY` / `BAD_PLAY_REQUEST`, 401 `SIGNED_OUT`, 403 `OWNER_PREMIUM_REQUIRED` / `PREMIUM_REQUIRED` / `NOT_ALLOWED` / `CROSS_SITE`, 404 `NO_DEVICE`, 429 `RATE_LIMITED`, 502 | `no-store` |
| `POST /api/player/queue` | `QueueAdded`: `{ added }`, how many of the tracks Spotify took | 400 `BAD_BODY` / `BAD_QUEUE_REQUEST`, 401 `SIGNED_OUT`, 403 `OWNER_PREMIUM_REQUIRED` / `PREMIUM_REQUIRED` / `CROSS_SITE`, 404 `NO_DEVICE`, 429 `RATE_LIMITED`, 502 `SPOTIFY_UNAVAILABLE` | `private, no-store` |
| `GET /api/player/queue` | `QueuedTrack[]`: `{ uri, title, artists, cover, durationMs }`, thirty at most | 401 `SIGNED_OUT`, 403 `OWNER_PREMIUM_REQUIRED` / `PREMIUM_REQUIRED`, 404 `NO_DEVICE`, 429 `RATE_LIMITED`, 502 `SPOTIFY_UNAVAILABLE` | `private, no-store` |
| `PUT /api/player/shuffle` | 204 | 400 `BAD_BODY` / `BAD_SHUFFLE_REQUEST`, then as `play` | `no-store` |
| `PUT /api/player/repeat` | 204 | 400 `BAD_BODY` / `BAD_REPEAT_REQUEST`, then as `play` | `no-store` |
| `GET /api/player/state` | `PlaybackInfo` (`{ device, playing, progressMs, shuffle, repeat, contextUri, kind, item, disallows }`), or `null` when nothing is playing anywhere | as the queue's `GET` | `private, no-store` |
| `GET /api/player/devices` | `DeviceInfo[]`: `{ id, name, type, active, restricted, volumePercent, supportsVolume }`, twenty at most | as the queue's `GET` | `private, no-store` |
| `PUT /api/player/transfer` | 204 | 400 `BAD_BODY` / `BAD_TRANSFER_REQUEST`, then as `play` | `no-store` |
| `PUT /api/player/pause`, `PUT /api/player/resume`, `POST /api/player/next`, `POST /api/player/previous` | 204 | 400 `BAD_BODY` / `BAD_DEVICE_REQUEST`, then as `play` | `no-store` |
| `PUT /api/player/seek` | 204 | 400 `BAD_BODY` / `BAD_SEEK_REQUEST`, then as `play` | `no-store` |
| `PUT /api/player/volume` | 204 | 400 `BAD_BODY` / `BAD_VOLUME_REQUEST`, then as `play` | `no-store` |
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
nothing of its own, and knows only the shop's albums: one from a visitor's library comes with its first fifty
tracks in `GET /api/me/library`, and the rest from the route below. The id is checked against a pattern
(letters, digits, `_` and `-`, at most 64) before it is looked up; an album's name, where it fits that pattern,
finds it too.

**A long album of the visitor's** (since 28 December 2026). `GET /me/albums` gives each saved album with its first
fifty tracks and `total_tracks`. `GET /api/me/albums/{id}/tracks` reads the rest with the visitor's token, never
cached on the server, fifty to a request (`readAlbumTracks` in `lib/data/library.ts`; the id must be letters and
digits, at most 64, and `offset` a whole number under 500), and only when they are wanted: when the album's list
is scrolled to within two screens of the first track still to read, or, all of them, before the album is played
or queued whole (`lib/api/albumTracks.ts`, which keeps what was read for the page's life, the same for the list
and the player). Reading every long album of a library when it loads would spend a request on each, opened or
not, against the limits that a day of reads has met before ("The day's reads of the library then met a quota");
this way a request is spent on each fifty tracks a visitor scrolls to or plays. Up to 500 tracks are listed, as for
the shop's shelf. A track that can't be listed (`is_local`) is left out, and the next page then starts where
Spotify's count says, so nothing is skipped; a track listed twice is listed once. A page that can't be read is
asked for again only when the visitor presses the row that says so; a press of play then plays the tracks there
are, and the player says how many of the album's those are.

`GET /api/artists/{id}` answers the stand-in's artists (`demo-…`) for anyone, from the server's cache. Any
other id, an artist of a visitor's own library, is read with that visitor's token, never cached on the server,
and asked without one it is refused (401) before Spotify is asked. So asking for ids at random, without
logging in, spends nothing of the app's quota. What a signed-in visitor asks for is still the app's request to
Spotify and is expected to count towards it, but only an account the app lets in can ask, and their browser
keeps each answer for an hour.

`PUT /api/player/play` takes `{ deviceId, contextUri?, offset?, uris?, positionMs? }`: a device, and either a
context (`spotify:album:…`, with the track to start at) or up to 50 track addresses. Every field is checked
against a pattern before anything is sent to Spotify. Since 27 December 2026 the page itself sends one track's
address and nothing else ("Playing", below).

The player's other commands go the same way (`lib/spotify/command.ts`): the body is checked against patterns,
the command is sent with the visitor's token, and Spotify's refusals are said in the same codes as `play`'s.
`POST /api/player/queue` takes `{ deviceId, uris }`, 1 to 30 track addresses (`spotify:track:…`), and sends them
to Spotify one after another, in their order. If Spotify refuses one part-way, those before it stay queued and
the answer counts them; only a refusal of the first is an error. The page sends one track at a time, since it
keeps the queue itself ("Playing", below). `PUT /api/player/shuffle` takes
`{ deviceId, state }` with `state` true or false, and `PUT /api/player/repeat` takes `{ deviceId, state }` with
`state` one of `track`, `context` and `off`. `GET /api/player/queue` takes nothing: it lists what Spotify says
is to come, leaving out what is not a whole track (an episode), and is one visitor's own, never cached.

The device a command names is the browser's own player or, since 27 December 2026, another of the visitor's
devices that the page follows ("Playing", "On another device"). The commands only such a device needs take
that device and little more: `PUT /api/player/pause`, `PUT /api/player/resume`, `POST /api/player/next` and
`POST /api/player/previous` take `{ deviceId }`; `PUT /api/player/seek` takes `{ deviceId, positionMs }`, a
whole number of milliseconds up to a day's; `PUT /api/player/volume` takes `{ deviceId, percent }`, a whole
number from 0 to 100; `PUT /api/player/transfer` takes `{ deviceId, play? }`, and sends Spotify that one device
with `play: true` only when the music was playing. A device's id is letters, digits, `_` and `-`, 128 at most:
anything else is refused before Spotify is asked. `GET /api/player/state` and `GET /api/player/devices` take
nothing, read with the visitor's token, and are one visitor's own, never cached.

**A 403 is told apart by Spotify's own reason for it**, where it gives one (`lib/spotify/command.ts`): the
owner's Premium by its words (`OWNER_PREMIUM_REQUIRED`), then any `reason` other than `PREMIUM_REQUIRED` as
something Spotify won't do just now (`NOT_ALLOWED`: an advertisement is on, there is no track before, the
device takes no commands), and a 403 with that reason, or with none, as the account's plan
(`PREMIUM_REQUIRED`). Spotify's message is logged by the route and never decided by.

Routes that change something or hand out a token (`logout`, `token`, `play`, `shuffle`, `repeat`, `transfer`,
`pause`, `resume`, `next`, `previous`, `seek`, `volume`, and `queue` when it is added to) refuse requests that
didn't come from this site's own pages (`Sec-Fetch-Site`, or the `Origin` in browsers that don't send it).

**A 401 `SIGNED_OUT` ends nothing by itself.** Every route that goes with a visitor answers it when it finds no
session, and leaves the cookies as they are: it may have been sent cookies that a renewal has replaced since.
Only `GET /api/auth/token` ends a session, by answering `null` and clearing the cookies, and only when Spotify
says the refresh token is no good. So the browser, refused with `SIGNED_OUT`, asks that route for a fresh
token: `null` there is the end; a token, and the call is made once more ("Signing in", "Staying logged in").

## Signing in

The authorization-code flow with PKCE (`lib/spotify/session.ts`). No client secret is involved, whether or not
the site is given one: Spotify takes a PKCE sign-in at any port of a registered loopback address, which is how
`npm run dev` signs in on whatever port it finds free, and takes one made with the secret only at an address
registered to the port ("Spotify's rules this is built to"). The secret serves one sign-in, which no visitor
starts: the one that asks again for a session Spotify has ended ("Staying logged in").

1. `GET /api/auth/login?returnTo=/songs` makes a verifier, its S256 challenge and a state, keeps them in an
   `httpOnly` cookie for ten minutes (`mc_pkce`, path `/api/auth`), and redirects to Spotify with the scopes
   below. `returnTo` must be a path on this site; anything else becomes `/`. The header's **Log in**, and the
   **Log in to listen** of the player's sheet, send the page they are on.
2. Spotify sends the visitor back to `GET /api/auth/callback`. The state must be the cookie's. The code and the
   verifier are exchanged for tokens.
3. The tokens are kept in `httpOnly`, `SameSite=Lax` cookies (`Secure` over https): the access token until a
   minute before it expires (`mc_at`), the refresh token for 400 days, the longest Chrome keeps any cookie
   (`mc_rt`; 180 days until 29 December 2026, 60 until the 27th). Spotify takes a refresh token for six months
   from the sign-in, whatever the cookie says. The cookie outlasts the token so that the end of the six months
   is Spotify's to say (`invalid_grant`), which the site can act on, and not a cookie's that has gone without
   a word.
4. The visitor lands on the page they came from with `?spotify=connected` (or `denied`, `failed`). The page
   removes the parameter from the address and says how it went in a toast: for `connected`, once their library
   has answered, since only that says whether Spotify let the account in.

Scopes asked for: `streaming`, `user-read-email`, `user-read-private`, `user-library-read`,
`user-read-recently-played`, `user-read-playback-state`, `user-modify-playback-state`.

**Log out** in the header forgets the cookies, and what the tab kept of the library ("The cache"); the app
stays allowed on the visitor's Spotify account until they remove it there. Since 29 December 2026 it also
disconnects Spotify's player, in the tab and, as each hears of the logout, in the visitor's others: the tab is
then no longer among the devices their Spotify apps list ("Playing", "The tab's player, over time"). Until
then the player was only paused, and the tab stayed a device of theirs until it was closed. Since that
afternoon this holds too in a tab left so long that the player's own token has run out: asking for a token to
take the tab off the visitor's devices, the player is handed the one the page held, which the page keeps in
memory for a minute after the logout for that alone. How a session is kept going until then, and what else
ends it, is under "Staying logged in", below.

**Logging in to listen.** The browser knows whether the visitor is logged in from `GET /api/auth/token`: a
token, or `null` (until 27 December 2026 it went by `GET /api/me/library`, and so took a library that couldn't
be read for nobody being logged in). The records Spotify plays (their address isn't `demo:`) are a logged-in
visitor's own, so one who isn't logged in is shown none, and no record asks them to log in. The player answers
one of Spotify's records with `SIGNED_OUT` (below) when no one is logged in, and its sheet then offers **Log in
to listen**. Nothing about this is asked of Spotify. A 403 `OWNER_PREMIUM_REQUIRED` counts as logged in, with
nothing of the visitor's own to show.

The redirect URI is `NEXT_PUBLIC_SITE_URL` + `/api/auth/callback` when that is set; otherwise the address the
visitor's browser used (`lib/api/origin.ts`: the `Host` it asked for, or what a proxy forwards). A route handler's
own `request.url` is not that address: under `next start` and `next dev` it names the server (`localhost`)
whatever the browser asked for.

### Staying logged in

Since 27 December 2026 (`lib/spotify/session.ts`, `lib/api/browser.ts`, `components/home/library.ts`). Until
then a visitor was taken for logged out whenever their library couldn't be read or a token couldn't be had
(offline for a moment, Spotify not answering, a quota spent): the page put away what was playing and offered
**Log in**. And a refresh token could be spent twice: a request that had left the browser before a renewal's
answer set the new cookies arrived with the old one, Spotify refused it, and the cookies the renewal had just
set were cleared. Now a session lasts for as long as Spotify takes its refresh token, six months from the
sign-in ("Spotify's rules this is built to"), and nothing else ends it. And since 29 December 2026 its end
need not be seen either: where the site has the app's client secret, a session that Spotify has ended is asked
for again without the visitor ("When a session does end", below).

- **Whether somebody is logged in is `GET /api/auth/token`'s to say**: a token, or `null`. It is the first
  thing a page asks (one request, and no error for the visitor who isn't logged in), and the library is asked
  for only once it has given a token.
- **A token is renewed minutes before its end.** The route renews one with under six minutes left
  (`TOKEN_RENEWED_AHEAD_MS`) before handing it out, and the page asks again five minutes before the end of the
  one it holds (and up to 20 s later, so that a visitor's tabs don't all ask in the same moment), counted on
  its own clock from how long the route said the token lasts (`lastsMs`). So a token is replaced while it
  still works, and Spotify's player, asking for one when its own has run out, is handed one that is already
  there.
- **A renewal that can't be made changes nothing.** The route hands out the token it has while that still
  works (more than 30 s left), and answers 502 once it doesn't; the cookies stay as they are either way. The
  page tries again after 5, 10, 20 and 40 s, then every minute, and at once when the browser is back on a
  network. The music plays on with the token Spotify's player has. When the account service asks to be left
  alone (429 with a `Retry-After`), no renewal is sent to it before that wait is over, for any visitor: the
  limit is the app's (each copy of the server keeps the wait for itself, as it does for the Web API). The token
  route then answers 502 with what is left of the wait, and the page waits that long.
- **One renewal at a time.** Requests that arrive together with one refresh token share a renewal, and its
  answer is kept for a minute (in the server's memory, by that refresh token), so that a request which left
  the browser before the new cookies were set is given the same tokens, instead of spending a refresh token
  Spotify has already replaced. A host that runs several copies of the server shares no memory between them,
  so the page does its part: it sends the token route one request at a time, in the tab and across the
  visitor's tabs (the Web Locks API, where the browser has it), and a call whose token is about to run out
  waits for the renewal first, so that it goes out with the new cookies.
- **Only Spotify ends a session**, by refusing the refresh token (`invalid_grant`: the visitor removed the app
  from their account, or its six months are over), and only the token route acts on that: it clears the
  cookies and answers `null`. Spotify refusing the app itself (`invalid_client`), a rate limit and a fault of
  Spotify's all leave the session alone. The refresh token's cookie is kept longer than Spotify takes the
  token (400 days, since 29 December 2026), so that six months' end comes as that refusal, which the site can
  answer (below), and not as a cookie that is gone.
- **A route that finds no session says so and touches nothing** (401 `SIGNED_OUT`; "This site's routes"). The
  page then asks the token route for a fresh token (`?fresh=1`): `null` is the end; given a token, the page
  makes the call once more. Refused again, that is a fault (said as 502), not a sign-out.
- **Spotify's player and its token** (`lib/player/spotifyEngine.ts`). Every token the player asks for is
  handed over, late if need be, since Spotify's script waits for it without end ("Spotify's rules this is
  built to", "What Spotify's script does"). When none can be had just now, one is asked for again after 2, 5,
  10 and 20 s, then every half-minute, until one is had. When the site says that nobody is signed in, the
  session is over: an asking then, as a rule the player's as it takes the tab off the visitor's devices, is
  answered with the session's last token, for a minute after its end (`partingToken`), and later with the
  token of whoever logs in next in that page ("The tab's player, over time"). When the
  player refuses a token (`authentication_error`), the page asks the site for a fresh one: if the site says
  that nobody is signed in, the session is over; otherwise only the player's connection is lost, the sheet
  says "Spotify's player lost its connection. Press play to go on.", and the press connects the same player
  again ("The tab's player, over time").
- **When a session does end** while a page is open, and the site has the app's client secret
  (`SPOTIFY_CLIENT_SECRET`), it is first asked for again, unseen (since 29 December 2026). The token route, as
  it ends the session, says so (`again: true`) and gives the browser a leave that lasts two minutes and serves
  once (`mc_again`, an `httpOnly` cookie for `/api/auth`). The page puts a frame nobody sees at `GET
  /api/auth/login?quiet=1`, which takes the leave and sends the frame on to Spotify's sign-in with the app's
  id, a state and no PKCE challenge. A browser that is still signed in to Spotify, on an account that still
  allows the app, is sent straight back to the callback with a code ("Spotify's rules this is built to"); the
  callback exchanges it with the secret, keeps the new tokens, and answers the frame with nothing. The page
  gives the frame 8 s, takes it away, and asks the token route once more. A token, and the session goes on:
  the player, its queue and the music are as they were, nothing is said, and a press that found the session
  ended is made again and taken. The library is read again, since the session is that of whoever is signed in
  to Spotify in that browser now: as a rule the same visitor, and if not, the shelves become the other's.
- **When that can't be done**, the session ends as it always did: what was Spotify's is put away (the player,
  which is disconnected; its queue; the visitor's shelves), the header offers **Log in**, and the page says
  "Your Spotify session has ended. Log in again to see your library and to listen." Logging in again is then
  one press and Spotify's page, gone to and come back from, which loads the page anew, so music stops there.
  It can't be done where the site has no client secret; where the visitor is no longer signed in to Spotify in
  that browser, or has removed the app from their account (Spotify then answers with a page of its own, which
  no frame may show); where the browser doesn't give Spotify its cookies inside another site's frame (Safari,
  Firefox and Brave as they come, and a private window of Chrome's, by their makers' accounts: only Chrome as
  it comes was tried); and where the site runs at an address the Spotify app has not registered to the port
  (Spotify answers `server_error`, which the server's log says).
- **Only that sign-in is made with the secret.** The one a visitor starts is PKCE, with a secret set or
  without ("Signing in"). The session that an unseen sign-in makes is renewed with the secret, and its refresh
  token's cookie says so (it begins `secret.`); one made by **Log in** is renewed without, as before. A site
  whose secret is taken away ends the sessions made with it, which nothing can renew then, and asks for none
  again. A secret that Spotify turns away at an exchange (`invalid_client`) is not presented for another by
  that copy of the server: no session is asked for again until it is put right and the server started again.
- **Who may start a sign-in unseen.** This site's own page only (`Sec-Fetch-Site: same-origin`), and only with
  the leave the token route gave as it ended a session: so no other site can have a visitor signed in here,
  and no page can sign in a visitor who has logged out, or who never logged in. Whatever comes of such a
  sign-in, its answer is an empty 200, never the page with `?spotify=`; and it leaves the waits Spotify asked
  for as they are, which a sign-in the visitor makes forgets.
- **A library that can't be read says nothing of the session.** The visitor stays logged in, with the library
  the page has or, failing one, the shop's shelves, and is told why: "Spotify isn't answering just now. You're
  still logged in: your library is read again as soon as it does."; or, when Spotify asks to be left alone
  (429), "Spotify limits this shop's requests, whoever is logged in. Your library is read again after Mon
  11:15. You're still logged in." (Until 28 December 2026 it said "Spotify has asked this shop to wait before
  it reads your library again (until Mon 11:15)", which its owner read as a limit on requests made without a
  login, and logged in again: there are no such requests, and what Spotify counts is what the app asks for
  everybody it lets in, its owner too.) It is read again after 15 s, a minute, 5 and 15 minutes, then every
  half-hour, and at once when the browser is back on a network; after a 429, when the wait Spotify set is over
  and no sooner, a page loaded meanwhile included (the tab keeps until when: `my-collection:library-wait` in
  `sessionStorage`). Only a new sign-in asks sooner: the tab and the server both forget the wait, and Spotify is
  asked at once; while its limit still holds it refuses again, and the wait is back.
- **The visitor's other tabs** hear of a login and of a logout (a mark in `localStorage`,
  `my-collection:session`, which holds a time and nothing else): each forgets what it kept, and asks the token
  route again. A tab that hears of a logout disconnects its player as the one that was pressed does; one that
  hears of a login connects the player it has again. A session asked for again unseen is told to them the same
  way, and each reads its library again.
- **What can still cost a session**, short of Spotify ending it. A renewal whose answer never reaches the
  browser (the connection cut in that moment, the tab closed on it) leaves the browser with the refresh token
  that the renewal spent: asked again within the minute at the same copy of the server, it is given that
  renewal's tokens; otherwise Spotify refuses it, and the visitor has to log in again. That is so of a renewal
  that brings another refresh token, which Spotify's page says only some do: none of the four watched on 28
  December 2026 did, and the one whose answer was thrown away cost nothing ("Seen on Spotify itself, later
  that day", below). A browser without the Web Locks API, on a host with several copies of the server, can
  still send two tabs' renewals to two copies in the same moment, with the same end. Sessions kept on the
  server would mend both; the site keeps nothing there (it has no database). And a **Log out** pressed in the
  moment a renewal is on its way can be undone by that renewal's answer, if its cookies arrive after the
  logout's: the page says logged out, and the next page loaded finds the visitor logged in.

**Seen on Spotify itself** (28 December 2026, 11:15 to 11:28, with the owner's leave: their account, their
development server, Chrome, one song of 6:28 from their library). The token had been renewed an hour before, so
its end was known: 11:24:31 as the server counts it, a minute later at Spotify.

- **The renewal ahead**: the page asked the token route 4:56 before the server's end, 44 s into the song, and the
  route, having asked Spotify, answered in 410 ms. Spotify's player was not handed the new token then and asked
  for none. The song went on: sampled every second, 114.4 s of it in 114.5 s by the clock, never paused, and
  Spotify's own account of it (`GET /me/player`, every 15 s) said playing each time. A pause 76 s after the
  renewal went through.
- **The end of the player's token**: started again 45 s before it, the song played through it and for two
  minutes after (160.1 s in 160.1 s, never paused), the player asking for nothing. It asked for a token when the
  song was paused, two minutes after its own had run out and 0.4 s after it had paused, and was handed the one
  the page had renewed eight minutes before. No `authentication_error` and no `not_ready` came.
- **The visitor** was "Logged in" in the header throughout and was told nothing; each of the 45 calls made
  from the page to the site's routes (38 of them the walk's own, asking how Spotify had the playback) answered
  200 or 204. The library, asked for at 11:16, was read: the quota's wait had ended at 11:14:50.

So Spotify's player plays on with the token it has, and asks for another when it next has something to say to
Spotify; what it is handed then is already there.

**Seen on Spotify itself, later that day** (13:57 to 15:13: the built site on a server of this machine's own,
the owner's account and test profile, Chrome). A preload in the server sent everything to Spotify as it was,
but a renewal of the visitor's token, which went through, was not sent (no answer), was sent with nothing of
the visitor's or the app's so that Spotify refused the app, was answered and thrown away, or was sent with a
made-up refresh token in place of the visitor's, as the walk said. Two walks, at two tokens' ends: 14:07:21
and 15:09:09 as the server counts them (`README.md`, "Checks", has them whole).

- **Renewals that fail.** The page asked eight times before the end (4:48 ahead of it, then 5, 10, 20 and 40 s
  later and every minute): six renewals with no answer, two that were Spotify's own 400 `invalid_client`. The
  route handed out the token it had each time, and the song played on through the server's end and through
  Spotify's end of the player's token, never paused, the player asking for nothing.
- **No token to be had.** Past the server's end the token route answered 502 `SPOTIFY_UNAVAILABLE`, as did a
  player's route; the access token's cookie had run out and the refresh token's was kept. Paused 10 s after
  its token's end, Spotify's player paused, and asked for a token 0.6 s after the press. Handed none, it sent
  no `authentication_error` and no `not_ready`, and when Play was pressed 35 s later it played on from where
  it was (43.4 s in 43.4 s). The page asked the token route again after 2, 5, 10, 20 and 30 s
  (`TOKEN_RETRY_MS`).
- **The account service back.** The next of those askings, 17 s after it answered again, brought a token in
  334 ms, and the player was handed it as it came; the song's position, as the player gave it, stepped back a
  second then. What the player had done with no token reached Spotify's servers only with it, and as if done
  then: `GET /me/player` had the song 35 s ahead of the player as the token came (the pause unheard of) and
  62 s behind it from then on (the play taken for that moment's). The page shows its own player's position;
  what reads Spotify's account of it (another device, following along) is that far out.
- **A renewal's answer lost.** Spotify had answered it with a token and no refresh token, and the refresh
  token the browser kept renewed again 53 minutes later. None of the four renewals of that day brought a
  refresh token.
- **A track's end past the player's token.** The page's own renewal came five minutes before the server's end,
  and the player kept the token it had. 29.7 s after Spotify's end of that token the page handed the queue's
  first to Spotify (`POST /me/player/queue`, 200); 0.5 s after Spotify's answer the player asked for a token
  and was handed the renewed one, with no request made for it. The track ended 29 s later and the next came on
  in the same moment (playing 0.04 s after it was named), as it had an hour before with the token good. So
  with something queued the hand-over is the player's occasion to ask, half a minute before the end.
- **A refresh token that Spotify turns away.** Sent a made-up refresh token in place of the visitor's, Spotify
  answered each renewal 400 `invalid_grant`, "Invalid refresh token". With the access token's cookie put away
  as its end would and Next pressed, `PUT /api/player/play` answered 401 `SIGNED_OUT` and left the cookies;
  `GET /api/auth/token?fresh=1` cleared them and answered `null`; the music stopped 0.7 s after the press, the
  header offered **Log in** a second after it, and the shop said that the session had ended. The tab's copy of
  the library was gone. Spotify's player was paused and not disconnected: its state could still be read half a
  minute later (`setConnected(false)` stops what plays and keeps the player). So the tab is left among the
  visitor's devices until it is closed, as by the same code it is after **Log out**; that much is read from
  the player's staying connected, since Spotify's list of devices could not be asked by then, with no token.
  (Mended the next day: the player is disconnected, and Spotify's list was asked. Below.)

**Seen on Spotify itself on 29 December** (2026, 00:55 to 01:26 and 03:28 to 03:30: the owner's development
server at the address its Spotify app has registered, their account in the test profile, headless Chrome at
390×844 with touch, muted; nothing typed or pressed on a page of Spotify's, and no token, cookie, code or
state read). Three walks. A session was ended each time as on the day before: a made-up refresh token put in
the browser's cookie, which Spotify turned away (`invalid_grant`). The first walk ran on the change as first
written, which made a new player after a logout; the second on the player as it is; the third on all of the
code as it is, after the sign-in a visitor starts (which no walk presses) had gone back from the secret to
PKCE.

- **Logged in unseen as a page loads** (each walk). With a refresh token that Spotify turns away, the token
  route answered `null` with `again` (0.27 to 0.30 s); the page's frame went to the site's sign-in (307),
  Spotify answered 303 to the callback in 0.23 to 0.25 s, the callback kept the new session and answered 200,
  and the token route gave a token: 0.64, 0.50 and 0.54 s from the first answer to the token. The browser held
  the session's two cookies, the refresh token's for 400 days, and the header named the visitor once the
  library had been read (4.1 to 4.6 s), as at any load. Asked for a fresh token then, the route renewed it
  with the secret (0.22 and 0.24 s).
- **A session ended under the music** (the first and third walks). With a track of the library playing, the
  refresh cookie was made one that Spotify turns away, the access token's cookie was put away as its end
  would, and Next was pressed. `PUT /api/player/play` answered 401 `SIGNED_OUT`; the token route, asked for a
  fresh token, `null` with `again`; the frame was back from Spotify in 0.41 and 0.18 s; the token route then
  gave a token, and the press, made once more, was taken (204): 0.68 and 0.53 s from the session's end to the
  new token, 1.9 and 1.6 s from the press to the play taken. In 55 looks over 14 s each time the header never
  said **Log in**, the player was never silent and nothing was said; the next track played, on the same player
  and device, and the library was read again behind it (5.1 and 4.5 s).
- **Log out** (four times on the player as it is: twice with nothing playing, twice under the music).
  `disconnect()` was called 0.4 to 0.6 s after the press; its frame asked Spotify to delete the device
  (`DELETE …/track-playback/v1/devices/{id}`, 204) 0.1 to 0.3 s after that, and the player said that it holds
  nothing 0.15 to 0.5 s after the call, 1.1 s after the press at the latest. The header said **Log in**; no
  cookie was left, nothing was said, and Spotify's sign-in was not asked. One player had been made in the
  page, and it was kept. Five and twenty seconds after the second walk's last logout, Spotify's list of
  devices, asked with another session's token from a page with none of the site's code, did not have the tab's
  device.
- **Logged in again without loading the page** (the second and third walks: the page was told of a log-in
  elsewhere, as another of the visitor's tabs would tell it). The session was made anew in the frame (0.50 and
  0.36 s), the library read (4.6 and 3.6 s), and the header then said "Logged in"; the page connected the
  player it had, which asked for its token and was `ready` 0.34 s later with the same device id, 6.2 and 5.2 s
  after the page was told. One player had been made in the page in all. Spotify's list of devices had it 3 and
  1.7 s later, and still 23 s after it was ready (the third walk). In the second walk the shelf's Play then
  played at the first asking (`PUT /api/player/play` 204), and Spotify's list had the device as the active
  one.
- **What the first walk showed of a second player.** With a new player made at the log-in that followed a
  logout, that player was `ready` with an id Spotify's list never had, while the device of the player
  disconnected before it was listed again, 19, 25 and 40 s after the logout: Spotify's frame had registered
  the first device anew ("Spotify's rules this is built to", "One player to a page"). Hence the one player,
  kept and connected again.
- **The console**, for each session asked for again: the page's own `[api] Spotify has ended the session: it
  is asked for again, unseen`, and Chrome's error for the callback's answer, which no frame may show ("Framing
  '…' violates the following Content Security Policy directive: "frame-ancestors 'none'". The request has been
  blocked."); and for the press that found the session ended, the 401 of its first try.

What these walks cost the owner's account: nine sessions made unseen, eight reads of the library, and some
70 s of its music played with the sound off.

**Not tried against Spotify itself**: a sign-in that Spotify ends (the app removed from the account, or its
six months over), which can't be made without removing the app and was watched against a stand-in for
Spotify's account service only (`README.md`, "Checks"): so neither what Spotify then does to a player in a
browser and to an access token already handed out, nor that it answers `invalid_grant` then. Nor a 5xx, a 429
or a timeout of the account service's own (a renewal not sent stood for them); a renewal that brings another
refresh token; a track that ends with nothing handed over before it (the queue's last, a track set to repeat,
Spotify's own picks) while the player's token has run out; a track that has to start with no token to be had;
a second tab; or more than one copy of the server. Of asking again unseen: any browser but Chrome as it comes;
a visitor who is no longer signed in to Spotify, or who has removed the app (Spotify's own page in a frame was
seen for a PKCE sign-in only); a browser signed in to Spotify as somebody else by then; the deployed site,
over https at its own registered address; and a second tab open as the session ends (the page was told of a
log-in elsewhere by an event made for it). Those were walked against the stand-ins. And one thing nobody can
try in a night: whether a session made unseen has six months of its own. Spotify's page counts them "from when
the user authorizes your app" and doesn't say whether a sign-in that it sends straight back is one. If it is
not, such a session would be ended at its first renewal, an hour on, and asked for again each time: the
visitor would stay logged in, and their library be read once an hour.

## Playing

1. Once the visitor is signed in, Spotify's script (`https://sdk.scdn.co/spotify-player.js`) is loaded and a
   player named after the site ("my collection") is made, so that the first press is quick. It asks for a token
   whenever it needs one; the page hands it the one it holds, which it gets from `GET /api/auth/token` and
   keeps in memory, never in storage ("Signing in", "Staying logged in"). If readying the player fails (no
   Premium, a browser without encrypted media, the script blocked), the browser's console says why (`[player] Spotify's player
   could not be readied ahead of a tap: …`); a press tries again, and the sheet says what is wrong.
2. The visitor presses play. Inside that tap the player is unlocked (browsers start sound only from a gesture).
3. When the player is ready it has a device id. The page sends `PUT /api/player/play` with it and the address
   of the one track that was asked for (`uris`, a list of one). Since 27 December 2026 that is all it ever
   sends: an album is no longer sent as `contextUri` (the route still takes one), and what follows the track is
   the queue, which the page keeps and hands over a track at a time (below).
4. From then on the SDK reports what is playing, and the page follows: the plate of what is playing, the
   sheet's timeline, the CD player's little screen, the turning disc. Pause, seek and volume go to the SDK
   directly. On and back are the page's to work out ("The order of play", below): the SDK's `nextTrack` is
   called only where Spotify itself holds what comes next, and `previousTrack` only for music that wasn't asked
   for here. So does resume go to the SDK, when it still holds what it played (below). While the music is on
   another of the visitor's devices the SDK says nothing of it: Spotify's Web API is asked what plays, and the
   commands go to it ("On another device").

**The tab's player, over time** (`lib/player/spotifyEngine.ts`). A tab has one player for as long as it is
open, so the visitor's devices list it once, and never makes a second: one is all a page can have that plays,
as Spotify's own script showed on 29 December 2026 ("Spotify's rules this is built to", "One player to a
page"). Whatever becomes of it, it is that player that is connected again:

- **A pause is told until it is taken** (`lib/player/store.ts`, `pausing`). The track is shown paused at once,
  and the SDK's `pause()` is told again every 0.4 s, eight times at most, until the SDK says it is paused: told
  as a track comes on, it was taken without a word and did nothing. One pressed while the track is still on its
  way is not told then (the SDK would refuse it, "no list was loaded", and play the track anyway), but once the
  SDK says it plays it. A press of play before that lets the track come on as asked; pressed while an album's
  tracks are still being read, nothing is asked of Spotify at all. Another device that is followed is told
  once, through `PUT /api/player/pause`, as before. All seen to work on 31 December 2026.
- **Before a resume, the SDK is asked what it holds** (`getCurrentState`, given 1.5 s). After a while unused, or
  once playing has moved to another device (which the SDK says with a null state), it may hold nothing, and a
  resume would end in "no list was loaded": the record is then started again from where it was, through
  `PUT /api/player/play` (step 3). If the SDK says it holds the record and the resume fails all the same, the
  sheet says "Spotify had let go of this in the meantime. Press play to start it again.", and that press starts
  it again. A seek with nothing loaded fails with the same words, and so does back where it is a seek to the
  track's start. On doesn't any more (since 27 December 2026), nor back to the track before: each asks for its
  track outright, which plays. Only where Spotify was to go on by itself (it had been handed the queue's first,
  or plays what wasn't asked for here) is it told to, and that fails as a seek does.
- **A visitor who logs out, or whose session is over, takes the tab out of their devices** (since 29 December
  2026; `release`). The player is disconnected, which Spotify's servers are told at once, and it is kept: for
  whoever logs in next in that page (they log in in another tab, and this one hears of it) the same player is
  connected again, and is the same device. **Log in** itself loads the page anew, which makes its own player.
  While it is put away the player is not listened to: what it says as it lets go, that it holds nothing, is
  not taken for the music having moved to another device. A logout that comes while the player is still
  connecting for the first time puts it away all the same, and whoever waited for it is told that nobody is
  logged in. Until then a logout only paused the player, and the tab stayed among the visitor's devices until
  it was closed. Nothing of this happens while a session is asked for again unseen ("Staying logged in"): the
  player is put away only once that has come to nothing.
- **A player that drops** (`not_ready`: offline, the tab asleep) is asked on the next press to connect again,
  and its `ready` is waited for, 8 s at most; one that comes back by itself is used as it is. One that says
  nothing in that time is disconnected, left a second to finish that, and asked once more, 20 s at most (as
  when the page made it): connecting from nothing, its frame registers the device anew. If it still says
  nothing, the sheet says "Spotify's player did not answer.", with **Try again**; the player stays put away,
  and the next press asks it again. A player put away at a logout is connected again the same way.
- **A device Spotify no longer knows** (the play route's 404, twice, 0.9 s apart): the player is put away,
  disconnected and kept, the sheet says "Spotify lost sight of this tab. Press play again.", and that press,
  or **Try again**, connects it again, which registers its device anew under the same id.
- **A player that can't connect, or is refused for the account's plan** (an account error), is put away too,
  and the sheet says why; the next press asks it again, so that a Premium that has come through meanwhile
  plays without a reload. **An initialization error** is said once a page: the player is not asked again in
  that page, and a press says that the browser can't run Spotify's player. **One that refuses its token** (an
  authentication error) is put away once the site has been asked whether the session is over: it mostly isn't,
  and the next press connects it again with the site's fresh token ("Staying logged in").
- **Every token Spotify's player asks for is handed over**, late if need be, whether or not the player is put
  away: its frame waits for one without end, and meanwhile can neither connect nor finish disconnecting ("What
  Spotify's script does"). An asking that comes once nobody is signed in is answered with the session's last
  token, for a minute after the session's end (below); one that comes later is kept, and answered with the
  token of whoever logs in next in that page, a second before the player is asked to connect again.
- **Never a second player** (mended on 29 December 2026). Until then those three recoveries let the player go
  and made a new one, which Spotify's frame named, at its `ready`, a device its servers were never told of:
  the play route could only answer 404 for it, until the page was loaded anew. They had been written against a
  stand-in that gave each player a device of its own, which Spotify doesn't; the walks since are against one
  that does what Spotify's script was read to do (`README.md`, "Checks").
- **Seen on Spotify itself** (29 December 2026, 12:40; the owner's account in their test profile, muted).
  With a record playing and the play route's two 404s made up in the page (nothing sent for them), the page
  disconnected its player, whose frame deleted the device (204) 0.38 s later; **Try again**, 1.3 s after the
  disconnect, connected the same player with the token it had, which its frame asked for twice; the device was
  registered anew and the player `ready` with the same id 1.2 s after `connect()`, and the record played 3.8 s
  after the press, on the device Spotify then listed as the active one. One player was made in the page. A
  drop itself could not be made there (above, "What Spotify's script does").
- **Log out, or a session's end, once the frame's own token has run out** (mended on 29 December 2026, in the
  afternoon; a tab left an hour or more with nothing played). Disconnecting, the frame asks for a token to
  delete the device, and from a session that is over none can be had: the frame waited, and the tab stayed
  among the visitor's devices until somebody logged in again in that page, or it was closed. Now the page
  keeps the token it held when the session ended, in memory, for a minute and for this alone (`partingToken`,
  `lib/api/browser.ts`), and hands it to an asking that comes in that minute while it has half a minute left
  to run: the frame deletes the device with it. The site's logout tells Spotify nothing, so the token works
  until its end all the same. An asking after that minute waits, as before, for whoever logs in next in that
  page. Read in Spotify's script and walked against the stand-in (`README.md`, "Checks"); not seen on Spotify
  itself, where a frame's token can't be made to run out short of an hour's wait.
- **A connection made behind the page's back** (mended that afternoon, and again that night). A `connect()`
  that waits for the browser to be online, or is under way, goes through even if the page has disconnected the
  player meanwhile, and that `disconnect()` leaves the frame nothing to disconnect later ("What Spotify's
  script does"). The tab was then one of the visitor's devices while the page held its player put away, the
  next press took 8 s longer (asked to connect, the player said nothing, and was disconnected and asked once
  more), and a **Log out** left the tab among the visitor's devices until it was closed. It took a press while
  offline that the page gave up on (28 s), or a logout in the second or two while the player was connecting;
  seen once on Spotify itself, made by a walk. Now the page never disconnects its player while a `connect()`
  of its own is under way, and one that answered yes is under way until its device is registered: until the
  `ready` that comes with that, or the account refused there, or for 5 s when neither comes (a connection that
  was up already registers nothing). It puts the player away at once, as before, and disconnects it once the
  last of them is through, if it holds it put away still; if a press has asked for the player again meanwhile,
  nothing is disconnected. A connection that goes through after a logout asks for a token, is handed the
  session's last (above), and is disconnected as soon as its device is registered. As first mended, that
  afternoon, the page disconnected at the answer itself, which a stand-in that answered only once it had
  registered let pass; on Spotify the answer comes 0.1 s before the registration, which went on all the same,
  and the tab stayed listed (below).
- **Seen on Spotify itself that night** (22:51 to 22:53 as first mended, 23:24 to 23:26 as mended again; the
  owner's account in their test profile, muted). The page put its player away (the play route's two 404s made
  up in the page), Spotify's frame alone was told that it was offline, and **Try again** made its two
  connects, which waited: after 28 s the page said that the player did not answer, and disconnected nothing.
  Online again, the frame asked for a token twice (the same, handed twice), and both connects answered yes
  1.04 and 1.07 s after; the device was registered (200) and `ready` said 0.10 and 0.12 s after the answers.
  As first mended, the page disconnected 1 ms after the answers: nothing was deleted, and the tab was still
  among the account's devices. As mended again, it disconnected 1 ms after `ready`: the frame deleted the
  device (204), and the tab was no longer listed. **Try again** played 5.0 and 3.8 s after it was pressed, on
  the same device, with the page's one player. Then a **Log out** while one connect waited, online again 1.7
  and 2.0 s after it: the connect was handed the session's last token, twice, and went through the same way,
  deleting nothing as first mended, and the device (204) as mended again; the page asked the site for nothing
  but the logout.
- **Spotify's own words** (the SDK's messages) go to the browser's console, `[player]`; the visitor is told in
  the site's.

**The order of play is the page's own; Spotify plays one track at a time** (since 27 December 2026;
`lib/player/sequence.ts`, `lib/player/store.ts`). Until then an album was sent to Spotify as a context, which
Spotify ran through by its own rules, and the page kept only what the visitor queued; the two were listed apart
("Next in queue", "Next from …") and came apart, as the owner found: an album whose other tracks were never in
the queue, a queue that held the next album and nothing of the one playing, and, with what follows the queue
switched off, an album that stopped after its first track. Now there is one queue, kept in the page for Spotify's
tracks and the stand-in's alike:

- **Play**, on a release or on one of its tracks, puts that track on and queues the tracks after it on the
  release, as one group under the release's name, ahead of whatever was queued. With shuffle on it queues all
  the release's other tracks, in a random order; with everything set to repeat, those before the track follow
  those after it. What an earlier press of **Play** queued of the same release is replaced. Everything else
  that was queued stays, behind.
- **A press to queue** adds one track, or all of a release's tracks that play, at the queue's end or (**Play
  next**) at its head; a press of several is one group, listed under the release's name, numbered, with a cross
  for the whole and one for each track. With nothing on it starts the queue: its first track comes on and the
  rest is queued ("The first of 5 tracks plays now; the rest are queued."). The press is answered ("Added to the
  queue.", "5 tracks added to the queue.", "Plays next.", "5 tracks play next.").
- **Next** is the queue's first. **Back**, in a track's first 3 s, is the track that was on before it (the last
  50 are kept), and the track left goes back to the queue's head; past them it is a seek to the track's start.
  A row of the queue goes straight to its track, and what stood ahead of it is passed by.
- **Shuffle** puts each group in a random order where it stands in the queue, and, switched off, back in its
  own. **Repeat** goes round nothing, everything, this track. Everything: when the queue's last track comes on,
  what has come on since the last press of **Play** (500 tracks at most) is queued again, as groups of its own.
  One track is Spotify's to repeat.

What is asked of Spotify, through this site's routes, each with the device's id:

- **Each track by itself** (`PUT /api/player/play`, `uris` with that one track): a press of **Play**, a row,
  **Next** where Spotify holds nothing of the queue yet, **Back** to the track before.
- **The queue's first, ahead of time** (`POST /api/player/queue`, one track a request), when the track that is
  on has 30 s left, or as it starts if it is shorter. Spotify's queue can be added to but not taken from: until
  then, whatever is taken out, moved or shuffled costs nothing. On a device that is followed it is the same
  while the page is seen, going by where the device last said it was; once the page isn't seen it is handed over
  at once (`visibilitychange`), since a browser holds back the timers of a page that is neither seen nor
  heard, and the track's end could be missed. For music that wasn't begun here it is handed over at once as
  well. Not while the track that is on is set to repeat (it has no end to hand anything over before), and not
  while Spotify's queue still holds something taken out of this one (below). When the track comes on by itself
  (the SDK names another track, or the same one under another `playback_id`), it leaves the queue. A hand-over
  that Spotify refuses is offered again 5 s later.
- **Never twice.** What Spotify was handed is not handed again on the word of `GET /me/player/queue`. That
  list is 2 to 5 s behind the player ("Seen on 27 December 2026", above). Until that day a track the list did
  not show yet was given again, and Spotify, which had it all along, played it twice.
- **When Spotify has nothing of the queue left** (it refused the hand-over, or was handed the track in the
  last second, which is too late), it stops at the track's end, paused at the start of the track it was last
  asked for. The page then asks for the queue's first outright (`onEnded` and `halt` in
  `lib/player/store.ts`): about a second of silence, and no track skipped or played twice. A track handed over
  too late is still in Spotify's queue, and is passed over when it comes on (next).
- **A track that Spotify holds and that is not to play next any more** is passed over when it comes on: the
  queue's first once another was put ahead of it or it was taken out, a track queued in another of the
  visitor's apps that was taken out here, what Spotify held when the disc was taken out. Where the SDK names it
  as next, the sound goes 0.25 s before the end of the track before it (`setVolume(0)`); when it comes on the
  page asks for the queue's first in its place (`PUT /api/player/play`), or, with nothing queued, pauses the
  player there and shows the track that was on, over; the sound comes back with the next track (after 1.5 s at
  most). Spotify's player is not told to skip: told as a track comes on, while it still loads, it stays where it
  is (seen that day), and the track would play. Nothing of the track is shown. Until it has come on, nothing
  more is handed over: Spotify plays its queue in order, so the queue's first would only stand behind it there
  and come on a second time after being asked for outright. So one change of track after such a press has the
  second's silence of a track asked for outright, and the hand-overs go on from the next. On a device that is
  followed the sound is not the page's to turn off, and the page hears that the track has come on only by
  asking: its first second or so is heard there before the queue's first takes its place. For music that wasn't
  begun here, what comes next is Spotify's to know: there the player is told to go on (`nextTrack`), once the
  track has loaded.
- **Shuffle and repeat** (`PUT /api/player/shuffle`, `PUT /api/player/repeat`) are kept here and told to
  Spotify, so that the visitor's other apps show them: shuffle as it is set, repeat as `track` or `off`, never
  `context`, since all Spotify could go round is the one track it was asked for. Whether Spotify took shuffle in
  changes nothing here; a repeat of one track that it refuses is put back, and a word says so. They are the
  account's all the same: what the player says of them when it first speaks is taken up, and so is a change made
  in another of the visitor's apps (`context`, set there, as everything here). What was just pressed here is
  held for 1.5 s, by when the player's own word has caught up.
- **The release of each track** played or queued from here is remembered (the last 400), so that when one
  comes on its title, its cover and the disc that goes into the CD player are the right ones.

**After the queue.** Spotify, asked for one track, has nothing more to play when its queue is empty, and stops
(above). After the queue's last track it is therefore back at the track it was last asked for, paused at its
start: the page shows none of that, keeps the last track as the one that is named, over, and **Play** asks for
that track again. The visitor's other Spotify apps see one track of the queue at most, and with the tab shut the
rest of it doesn't play.

- **Spotify's own picks** (its autoplay) were not seen to follow tracks asked for this way, on an account with
  nothing set against them. Should its list hold tracks after the ones it is filled out with ("What is to
  come", below), the sheet says so under the queue ("After the queue", "Then Spotify’s own picks.") and has a
  switch there: **Don’t play**, and once pressed **Play these**. It is the visitor's for every record, kept in
  their browser (`localStorage`, `my-collection:go-on`; on until they say otherwise). Switched off, the queue
  still plays, a line says "Not played: the music stops when the queue is over.", and **Next** has nowhere to go
  once the queue is empty. Spotify can't be told to stop after a track ("Read on 27 December 2026", above), so
  the page stops its player itself (`halt`): the sound goes 0.25 s before the last track ends; when the player
  then goes on by itself to a track nobody asked for, within 3 s of the end of the one that was on, it is
  paused there, unheard, and the sound is put back; the track that was on stays the one that is shown, over;
  what the paused player says for the next 2 s is not shown; a word says why ("Stopped here: what comes after
  the queue is switched off."); and **Play** starts that track again. For as long as the music is to stop this
  way, Spotify's list is read 5 s before each track's end as well, whether the sheet is open or not (not where
  the page first hears with under 5 s to go that a track is ending). On a device the page follows the sound
  isn't the page's to turn off, and the pause lands after the pick has begun: its start is heard there.
- **The track Spotify was last asked for, come round again by itself** after the queue's last (as it would
  where another app has set Spotify to repeat) is stopped the same way, whatever the switch says: nothing was
  queued to follow.

**What is to come, as Spotify lists it** (`GET /api/player/queue`). For what was asked for here the queue is
the page's own, and Spotify's list adds only what the page didn't put there: tracks queued in another of the
visitor's Spotify apps. As seen on 27 December 2026 the list is Spotify's queue and then the track it was last
asked for, over and over, to ten entries in all, whatever is on. So what stands before that track's first entry
is Spotify's queue: the track it was handed (listed once, as the queue's own row), what was taken out since
(not listed), and anything else, which another app queued: listed ahead of the page's queue, where Spotify will
play it, with a cross and no way to go straight to it. Anything after those entries that isn't that track is a
pick of Spotify's own (above). A list without that track is of another moment, and says nothing.

- **The player is believed first.** Where the tab plays, the SDK's `next_tracks` names what stands first in
  Spotify's queue the moment it is there, and the list is seconds behind: the list's account of the queue is
  used only where it begins with the same track (or where the player's first is one the list has after the
  filling, a pick). Otherwise the couple of tracks the player names are shown, and the list is read again 2.5 s
  later, three times at most.
- **On a device that is followed** there is only the list. An entry at its head that is the track now on (the
  list has not caught up) is left out, unless that track was handed over again.
- **When it is read**: when the sheet opens, when another track comes on and 0.7 s after a hand-over, while the
  sheet, which shows it, is open. Open or not: when something comes on, or a track is asked for, while Spotify
  holds a track that was taken out; and 5 s before a track's end where the music is to stop after the queue.
- **What was taken out is forgotten** once Spotify no longer lists it (`reconcile`): missing from two reads
  in a row, made at least 10 s after it was taken out. Nothing else follows from a read.
- **Next** goes to what Spotify holds where it holds something (the track handed over, or one from another
  app), by the SDK's `nextTrack`; it waits up to 2 s for a hand-over on its way.

**What another of the visitor's apps begins.** Spotify names what it plays from (`context`). For what was
asked for here that is an address of its own making (`spotify:webapi:…`, seen that day). When it names an
album, a list, an artist or a show, the music was begun elsewhere, on this tab's device or on the one that is
followed. The page takes it so for a track that is none of those played or queued from here, and for one of
those that came on by itself without being the track handed over (another app started a record that is on the
shelf here); a track just asked for, or handed over, is never taken so, whatever Spotify names beside it. The
sheet then says "Playing from Spotify", with the album, and lists what Spotify has next as its own ("Next from
Spotify", none of it a way to its track; its list is believed where it begins as its player says, and until
then the couple of tracks the player names are shown). The rest of a release that a press of **Play** here had
queued goes from the queue, as it would in Spotify's own apps; what was queued by hand stays, is handed over at
once, and plays first, as Spotify plays its queue first. **Next** and **Back** are then Spotify's
(`nextTrack`, `previousTrack`), and so are shuffle and repeat, as its player says them. A press of **Play**
here makes the order the page's again, with shuffle and repeat as they then stood.

- **A track the page didn't ask for** (queued in another app, or a pick of Spotify's own) is shown as itself,
  from what the SDK says of it: its title, artists, cover and album, "Playing from Spotify", and its page only
  if it is one of the visitor's songs. **Back** from it, in its first 3 s, is to the last track that was asked
  for here.
- A row that can't be gone to says so when pressed ("Spotify plays this in its turn: it can’t be sent straight
  to a track in its queue."): no press goes unanswered. A row that is gone to is shown to have been pressed: the
  list goes back to its head, where that track now stands as the one that is on, lit for a moment, its bars
  waiting until it plays.

Spotify's tracks and the stand-in's cannot follow one another: a press that offers one kind to a queue of the
other says so, and a press of **Play** drops what was queued of the other kind. The stand-in's tracks go by the
same queue (`lib/player/sequence.ts`): the synthesiser plays one track and says when it is over, and is given
the queue's first then; with nothing queued the music stops. An album of the shop's shelf, which comes without
its tracks, is read first (`GET /api/albums/{id}`). **Eject** (the plate's cross, or the sheet's foot) puts
the page's player away and drops the queue. The stand-in's music stops. Spotify's player is paused and nothing
more is asked of it. A track it was handed stays in its queue, since nothing empties one: it is passed over if
it comes on in this tab, and plays if the visitor goes on in another of their apps.

### On another device

Since 27 December 2026 the sheet's foot has a cell for where Spotify's music plays (Spotify Connect;
`components/player/DeviceChoice.tsx`). It lists this browser, then the visitor's devices that are open just
now (their apps, their speakers) as `GET /api/player/devices` gives them, read as the sheet opens and again as
the choice does. A device Spotify lets no other app command (`restricted`) and one that came without an id are
listed, and can't be chosen. A press on a device sends `PUT /api/player/transfer` with it, and with `play:
true` only if the music was playing; a word says where it now is ("Now on Kitchen."), and the sheet's first
line names the device.

While the music is on another device the tab's own player holds nothing and says nothing, so the page follows
that device (`lib/player/spotifyEngine.ts`, `remote`):

- **It asks what the account plays** (`GET /api/player/state`): every 5 s while it plays, every 10 s while it
  is paused, every 20 s while the page isn't seen, 0.6 s after the track should have ended, and 0.7 s and again
  1.3 s after each command. An answer that a later question has overtaken is dropped; told to slow down (429),
  it leaves Spotify alone for 30 s.
- **What the visitor presses goes to that device** through the Web API, each command once: pause, resume, on
  (to a track Spotify holds), a place in the track and the volume by their own routes, and play, shuffle,
  repeat and the queue by naming that device. Back is a play of the track before, as in the tab; only for music
  that wasn't asked for here is it Spotify's own command. A pause, a resume and a seek are shown at once and
  held until the device's own word has caught up; a track just asked for is waited for 3 s before what the
  device says instead is believed.
- **The queue is still the page's**: each track is asked of that device by itself, and the queue's first is
  handed to it 30 s before the end of the track that is on, as in the tab; at once when the page is no longer
  seen ("Playing", above). The tab has to stay open for the queue to go on: shut, or asleep, it hands nothing
  over, and the device stops after the track it holds (two, where the next was handed over already).
- **At the queue's end the device stops by itself**, back at the track it was last asked for, as the tab's
  player was seen to: the page shows the last track, over, and sends the device nothing (a device refuses a
  pause it has no use for). Only a pick of Spotify's own that is not to be played is paused there, and its
  start is heard before the pause lands.

The page comes to follow a device in two ways. The visitor chose it. Or the tab's player says it holds nothing
after having held something, which is how it says the music was taken over in another of the visitor's apps:
Spotify is asked 0.3 s and again 1.2 s later where it went, and a device that is playing is followed. One that
isn't is left alone, and the page shows the record paused, as it did before any of this.

It stops following when the tab's player says it has the music again, when Spotify names this tab as the
active device, when nothing plays anywhere any more, when the device is gone (a command's 404: "Kitchen is no
longer there. Press play to listen here."), when the visitor chooses this browser (a transfer back), on
**Eject**, and when a demo record is played (the device is paused first: the synthesiser and Spotify don't play
together).

### What Spotify won't do just now

Spotify's player says what it won't do at the moment (`disallows`: an advertisement is on, there is no track
before, what it plays from can't be shuffled), the SDK for the tab's player and `GET /me/player` for another
device. What it names is not offered: **Next** goes (`skipping_next`); **Back** stays while the track can be
gone about in, since back is then a seek to its start, and goes when neither is allowed (`skipping_prev` and
`seeking`); the timeline has no handle (`seeking`); **Shuffle** goes (`toggling_shuffle`); **Repeat** goes when
neither kind is allowed (`toggling_repeat_context`, `toggling_repeat_track`), and steps past the one kind that
isn't. `pausing` and `resuming` are not acted on: the play button is always there, and a refusal is said if it
comes. Nor are `transferring_playback`, `interrupting_playback`, `peeking_next` and `peeking_prev`, which the
reference names and doesn't explain. A command Spotify refuses all the same (403 with a reason other than its
plan's) is told as "Spotify won't do that just now." (`NOT_ALLOWED`).

That is for music begun in another of the visitor's apps. For what was asked for here the order of play is
the page's own (since 27 December 2026), and less is Spotify's to refuse: the timeline's handle goes
(`seeking`), and the repeat of one track is stepped past (`toggling_repeat_track`). **Next** is there whenever
something is queued, whatever Spotify's player says of going on (`skipping_next`): going on is done here, by
asking for the queue's first, and a device that plays the one track it was asked for may say that it has
nowhere to go (this tab's player was never seen to; as it says `skipping_prev` of every track asked for by
itself, another device may). With the queue over, **Next** is there only for Spotify's own picks, where those
are to be played and Spotify says it will go on. **Back** is there whenever there is a track to go back to or
the track can be gone about in (`skipping_prev` is not gone by), and shuffle and the repeat of everything
always, since those are done here.

### How loud, and what is on

**The volume** shown is the page's own while the tab plays, set through the SDK and read back from it
(`getVolume`), so that a change made in another of the visitor's apps shows here. On an iPhone or an iPad a
page can't set it, and the SDK always reads 1: there (and only there: the test is made on Apple's touch devices
alone) a player that reads 1 where the page had made it quieter is taken to be such a one, and the sound's cell
and bar are no longer offered. While another device is followed, the volume is that device's
(`volume_percent`), a drag asks for it at most once every 250 ms, and a device that says it has none to set
(`supports_volume` false), or that takes no commands, is offered none.

**What Spotify plays that wasn't asked for here.** Spotify names what it plays from (`context`). When that is
an album, a list, an artist or a show, and the track is none that was played or queued from here, the music was
begun in another of the visitor's apps: the sheet says "Playing from Spotify", and lists what Spotify says is
next ("What another of the visitor's apps begins", above). A **podcast's episode** is shown as itself
("Playing a podcast", its show for artist), and leads to Spotify as an episode; an **advertisement** as "An
advertisement", with whatever Spotify disallows during it taken away. Neither has words to look up, and neither
is listed in what is to come.

### The light behind the player

Spotify's own apps show a song's moving picture behind it (its "Canvas"), which an app can't have ("Spotify's
rules this is built to", 27 December 2026). In its place the sheet has a light made here
(`components/player/Backdrop.tsx`): the cover is read once in the browser, 24 pixels a side, three colours are
kept of it (`lib/player/palette.ts`; Spotify's picture host allows the read), and three soft pools of those
colours go slowly round one another behind the player for as long as the music plays, each track starting them
at a place of its own. Nothing of the cover's drawing is shown, and nothing is asked of Spotify for it. It is
the player's: the queue, beside it or in its place, has none; paused, it holds still and nothing is drawn; with
reduced motion it never moves. It is no picture of the song, and doesn't claim to be.

### What of Spotify's player the site doesn't use

- **Saving the track that is on** (the heart): not the player's but the library's (`PUT /me/library`), under
  `user-library-modify`, a scope the site doesn't ask for. Adding it would send every visitor through the
  sign-in again.
- **Smart shuffle**: Spotify says whether it is on (`smart_shuffle`) and gives nothing to turn it on or off
  with.
- **`GET /me/player/currently-playing`**: `GET /me/player` says the same and the device as well.
- **`setName`**, **`removeListener`**, **`enableMediaSession`** and **`autoplay_failed`** of the SDK: the
  tab's player keeps the site's name; its listeners live as long as it does; the browser's own media keys and
  lock-screen controls are left as the SDK sets them; and a sound held back by the browser is caught by the
  press that follows (`BLOCKED`, below).
- **A playlist as what is played from**: the shelves hold albums and songs. A playlist begun in another of the
  visitor's apps is followed like anything else that wasn't asked for here.
- **Going straight to a track in Spotify's own queue**: Spotify has no such command. A row of the page's queue
  is asked for by itself instead; one that another app put in Spotify's queue can't be gone to ("What is to
  come", above).
- **A song's moving picture and its words**: not in the Web API or the SDK at all ("Spotify's rules this is
  built to"); see "The light behind the player" and "A song's words".

What can go wrong, and what the visitor is told (`PlayerErrorCode` in `lib/player/types.ts`):

| Code | When | The sheet offers |
| --- | --- | --- |
| `SIGNED_OUT` | Nobody is logged in, and one of Spotify's records was pressed. A session that ends while the page is open is not said here: what was Spotify's is put away, and the page says that the session has ended ("Signing in", "Staying logged in") | Log in to listen (the sign-in, back to the page it was pressed on) |
| `PREMIUM_REQUIRED` | The account isn't Premium | (the link below) |
| `OWNER_PREMIUM_REQUIRED` | Spotify refuses the app itself until it sees its owner's Premium: a command's 403 says so (or the SDK's account error, should its words say so) | (the link below) |
| `UNSUPPORTED` | The browser can't run the player (no encrypted media, the script blocked) | (the link below) |
| `NO_DEVICE` | The player wasn't ready when asked, or Spotify no longer knows it (it is then disconnected, and the next press connects it again); or the device the page was following is gone (the page stops following, and the next press plays here) | Try again |
| `NOT_ALLOWED` | Spotify refuses the command for a reason other than the account's plan (an advertisement is on, there is nothing before). Said as a passing word; the sheet is not opened and the music goes on | nothing |
| `RATE_LIMITED` | Spotify asks to slow down (a spent quota comes the same way: the server's log says which, `[QUOTA_EXCEEDED]`) | Try again |
| `BLOCKED` | The browser held the sound back | Try again |
| `UNAVAILABLE` | Spotify has said it won't play the release (`restricted`) or any of its tracks from the one asked for. Nothing is sent to Spotify | (the link below) |
| `FAILED` | Anything else, such as Spotify's player having let go of what it played (above), having refused its token while the visitor is still logged in, or having said nothing, or been unable to connect, when asked to (it is then disconnected, and the next press asks it again) | Try again |

Whatever the error, a release that is Spotify's also gets "Open in Spotify" there.

The stand-in's records are played by the synthesiser, whoever presses play. A signed-in visitor still has them
wherever their library has nothing of that kind (no saved albums, no liked songs); the first one they play says
so for six seconds: "A demo record, so a synthesiser plays it. What you save
in Spotify plays here through Spotify."

A command to the order of play that fails (shuffle, repeat, a track for the queue) is another matter: the music
goes on, the sheet is not opened, and a word says so for a moment: the same words as above for an account
that isn't Premium, an owner whose Premium Spotify hasn't seen, a player that wasn't ready or a request to
slow down, and otherwise
what couldn't be done ("Spotify couldn't queue that. Try again in a moment."). Spotify's list that can't be
read is only logged (`[player]`): the sheet goes on showing the queue and what the SDK says comes next. A queued
track that Spotify refuses when its turn comes to be handed over is logged too, and offered again 5 s later;
should the track that is on end first, the queue's first is asked for outright ("Playing", above).

A track Spotify has said it won't play (`playable` false) is listed on its release's page and can't be pressed;
asked to start on one (**Play album** on an album whose first track is such), the player starts on the first
after it that plays.

Listening is also noted in the browser (`lib/player/history.ts`, `localStorage`): the last 24 tracks played
here and where the visitor left off. That is what the highlights show without an account, and what puts a song
played a moment ago at the head of "Recently played" before Spotify's own record has caught up.

## A song's words

Since 27 December 2026 the sheet's foot has a cell, **Lyrics**, that puts a song's words where the CD player
stands, the line being sung lit and kept in view (`components/player/Lyrics.tsx`). They are not Spotify's.

**Spotify has none to give.** Its own apps show lyrics; the Web API and the SDK have no field and no endpoint
for them ("Unfortunately we do not have a public API offering access to lyrics.", Spotify on its developers'
forum; a track's page in the reference, read 27 December 2026, has none either). So the words come from
[LRCLIB](https://lrclib.net), a free catalogue of lyrics kept by its users, which needs no key. Read on 27
December 2026 (its documentation, `lrclib.net/docs`):

- **`GET https://lrclib.net/api/get`** takes `track_name` and `artist_name`, and, "recommended", `album_name`
  and `duration` (seconds, "must be between 1 and 3600"); it answers with the one record that matches, the
  length within two seconds, or 404 (`TrackNotFound`). **`GET /api/search`** takes `track_name` (or `q`) with
  `artist_name` and `album_name`, and answers a list, twenty at most.
- **A record** has `trackName`, `artistName`, `albumName`, `duration` (seconds), `instrumental`,
  `plainLyrics` and `syncedLyrics` (either may be null). Timed words are LRC: a line to a line of the song,
  led by when it is sung, `[mm:ss.xx]`.
- **Who asks must say so**: "Set the User-Agent header with your application's name, version, and a link to
  its homepage or project page, or an email address". It asks for requests one at a time, gives about 90 a
  minute to a caller that names itself, and "Your client must honor Retry-After".
- **It states no licence for the words.** Its code is MIT-licensed; its documentation has no terms and says
  nothing of who owns what its users put in. Lyrics are their writers' and publishers'.

**What the site does** (`lib/data/lyrics.ts`, `lib/lyrics/map.ts`, `GET /api/lyrics`):

- **Asked only when a visitor asks to see them**, for the track that is on, and only for a track that Spotify
  plays: not the stand-in's (a synthesiser plays those, and they are no song's recording), not a podcast, not
  an advertisement. The cell is there and can't be pressed for those.
- **The browser asks this site's server**, which asks LRCLIB: with the track's title, its first artist, its
  album and its length, and the site's name, version and address in `User-Agent` (`NEXT_PUBLIC_SITE_URL`).
  Nothing of the visitor goes: no token, no cookie, no address of theirs. Only a signed-in visitor is answered
  (401 otherwise), so the route is no open way to LRCLIB.
- **By the recording first** (`/api/get`, with the album and the length), **then by the song**: `/api/search`
  with the title shorn of what marks an issue ("- Remastered 2011", "(feat. …)"), of whose records the one
  within three seconds of the track's length is taken, timed words before untimed.
- **What comes back is taken for nothing**: lines are text, shown as text, 300 characters at most and 800 lines
  at most; a time past an hour is not believed. Timed words follow the track's own clock, wherever it plays
  (this tab, or a device that is followed), and a press on a line goes to it where Spotify allows a seek. Words
  nobody timed are shown as they are and say so; an instrumental says so; a song LRCLIB doesn't have says so.
- **Kept by the server**, since a song's words are the same for whoever asks: a day when found (profile
  `lyrics`), a quarter of an hour when not (`lyricsMissing`: LRCLIB may have them by then). A failure is kept
  by nobody: the sheet says "The words couldn’t be read just now." and offers to try again. The visitor's
  browser keeps an answer for an hour (`Cache-Control: private`).
- **One request at a time is not enforced**: each track asks once (twice when the search is needed), at the
  pace a visitor plays tracks. After a 429 LRCLIB is left alone for as long as `Retry-After` says (a minute
  when it doesn't say, ten at most), by every request of that server process; a request takes 8 s at most and
  is never tried twice.
- **They say where they are from**: "Words from LRCLIB, not from Spotify", with a link, under the box the words
  scroll in. It stays at the foot of their place whatever they do, after their last line too, and is not shown
  (its room kept) when there are no words to credit.

**Turning it off.** `LYRICS=off` (`.env.example`), set before the build: the cell is not drawn, and `GET
/api/lyrics` answers 404 `LYRICS_OFF` and asks LRCLIB nothing.

**What Spotify's rules say of it**, for the owner to weigh (the Developer Policy read on 27 December 2026):
"Do not create any product or service which is integrated with streams or any other content from another
service" (III.5), and "Do not synchronize any sound recordings with any visual media, including any
advertising, film" (III.6). The site shows another service's content beside Spotify's playback, timed to it;
whether those lines are meant for lyrics is Spotify's to say, and the site has not asked. The words themselves
are in copyright, and LRCLIB claims no licence to pass on. A site shown to the public should have this settled,
or the feature off.

## A soundtrack's trailer

Since 28 December 2026 the page of a soundtrack of the visitor's, an album whose title says it is one
("Interstellar (Original Motion Picture Soundtrack)", "Arrival (Original Score)", "Inception (Music from the
Motion Picture)", "… OST": `lib/music/soundtrack.ts`), shows its film's trailer in its big picture, where the
artist's picture would be: YouTube's still of it, a **Trailer** button on the frame's last rule, and, pressed,
YouTube's own player in the frame's middle (`components/detail/ArtistSection.tsx`). Spotify has nothing of a
film; the trailer is found on YouTube, with the site's own key (`YOUTUBE_API_KEY`).

Read on 28 December 2026 (YouTube Data API v3's reference, its quota pages and the YouTube API Services
Developer Policies; the IFrame player's parameters; YouTube's help on age-restricted videos):

- **`GET https://www.googleapis.com/youtube/v3/search`** with `part=snippet`, `type=video`,
  `videoEmbeddable=true`, `maxResults` (50 at most) and `q` answers videos, each with its id, title, channel's
  title, `publishedAt` and `liveBroadcastContent`. Its titles come HTML-escaped (`&#39;`, `&amp;`). A project may
  make a hundred searches a day, an allowance of their own.
- **`GET …/youtube/v3/videos`** with `part=snippet,status,contentDetails` and up to fifty ids answers each
  video's title and channel as plain text, its stills (`thumbnails`: `maxres` 1280×720 when there is one,
  `standard` 640×480, `high` 480×360, on `i.ytimg.com`), its `status` (`embeddable`, `privacyStatus`) and, in
  `contentDetails`, `contentRating.ytRating` (`ytAgeRestricted` for a video kept to YouTube's own signed-in
  adults; YouTube's help says "Age-restricted videos cannot be watched on most third-party websites") and
  `regionRestriction` (the countries a video is blocked in, or the only ones it is shown in). It costs one unit
  of the project's ten thousand a day. Quotas start again at midnight, Pacific time.
- **Refusals** are 403 with a reason: `quotaExceeded` (the day's quota is spent) or `rateLimitExceeded`.
- **The policies**: what the API gives may be kept 30 days at most (III.E.4.d); search results are not to be
  altered when shown as such (III.C.5); YouTube is to be named as where the content is from (III.F.2.a), and
  the player's own marks never hidden (III.F.2.c); a site using the API links to YouTube's Terms of Service
  (III.A.1, `https://www.youtube.com/t/terms`); the key is kept secret (III.D.1).
- **The embedded player** in its privacy-enhanced mode is `https://www.youtube-nocookie.com/embed/<id>`; it
  is to be asked with a `Referer` naming the site that embeds it. `autoplay=1`, `playsinline=1` (inline on an
  iPhone) and `rel=0` (what it shows at the end is of the same channel) are its parameters here;
  `modestbranding` no longer does anything.

**What the site does** (`lib/data/trailers.ts`, `lib/youtube/map.ts`, `GET /api/trailer`):

- **Asked only for a soundtrack of the visitor's**: a Spotify album whose title is a soundtrack's, on a site
  with a key. The demo shelf has none, and a visitor who isn't signed in is answered 401. A signed-in visitor
  could still spend the day's hundred searches, by asking for many titles of their own that read as a
  soundtrack's: what is kept (below) doesn't stop that. The search is the server's, with the film's name and the
  site's key, and nothing of the visitor's: no token, no cookie, no address. Their browser loads the still from
  YouTube's image server (`i.ytimg.com`), as it loads Spotify's pictures from Spotify's, and YouTube's player
  from `youtube-nocookie.com` once **Trailer** is pressed.
- **The film** is the title without its soundtrack's words and the brackets at its end ("Dune: Part Two"), and
  its part before a colon or a dash ("Dune") for trailers titled that way. **Its studio** is read from the record's
  copyright lines and label, which a soundtrack shares with its film more often than not ("© 2014 Warner Bros.
  Entertainment Inc.", "℗ 2014 WaterTower Music"): fourteen studios are known, each with its channels on
  YouTube (Warner Bros., Paramount, Universal, Sony and Columbia, Disney with Marvel, Pixar, Lucasfilm, 20th
  Century and Searchlight, Lionsgate, A24, Netflix, Amazon MGM, Apple TV, HBO, Neon, Legendary, Blumhouse).
- **One search** for "<film> trailer"; of what it answers, only **a known studio's own channels'** videos,
  whose title says trailer or teaser, isn't a reaction, a review, a featurette, a clip, a TV spot, a red-band
  cut and the like, and **names the film and no other**: the name (failing that, its short name) with nothing
  before it but whose film it is ("Marvel Studios' …") and nothing between it and the word "trailer" but which
  trailer it is ("Official", "Main", "Final", "International" and a few more) or the film's year. So "Dune: Part
  Three | Official Teaser Trailer" is not Dune's, and "Dune | Official Main Hindi Trailer" is not the trailer as
  it first came out. A fan's upload, a trailer site's or a cinema chain's is never taken: better none than
  somebody's cut of it.
- **Whose.** A studio's that the record names: the likeliest studio's main channels first, then its regional
  ones ("Warner Bros." before "Warner Bros. UK & Ireland"), then the next studio's. When none of theirs has one,
  or the record names no studio, any known studio's, but then only **a main channel's**, and only a trailer from
  **the years about the record's** (the three before it, its own and the one after): a record with no year gets
  none this way. A name alone is too little to go by, as "Monster" showed (below).
- **When.** Of a named studio's trailers, the ones from the years about the record's, when there are any.
  Otherwise the older ones, which are of a film whose music was pressed again later (an expanded edition of 2020
  for a film of 2014); one that came out after those years must say the record's year in its title, or it may be
  of the film made again (the Dune of 1984, and the one of 2021). Then **the earliest** first: the film's first
  teaser or trailer.
- **One look-up** of the five best (`videos.list`): the first that is public, may be embedded, isn't
  age-restricted and has a still on `i.ytimg.com` is the trailer, with its title and channel as `videos.list`
  gives them. None: no trailer.
- **Kept by the server**, the same for whoever asks: a week when found, looked for again after it and kept two
  weeks at most (profile `trailers`), within YouTube's 30 days; three days when nothing was found
  (`trailersMissing`). On a host that has a cache its instances share, it is kept there (`use cache: remote`;
  "The cache"), so that a film is searched for once and not once by each instance. A failure is kept by
  nobody. Refused for its quota or its rate (403 `quotaExceeded`, `rateLimitExceeded`; 429), YouTube is left
  alone for an hour by every request of that server process. A request takes 8 s at most and is never tried
  twice. The visitor's browser keeps an answer for an hour.
- **The page**: the big picture waits up to three seconds for the answer, so that one picture never gives way
  to another; a trailer found later has its button, and the artist's picture stays. The credit is at the
  frame's foot, under the still: "Trailer: <channel> on YouTube", linked to the video on YouTube, and
  "YouTube’s terms". **Trailer** pauses the music, and YouTube's player, in its privacy-enhanced mode, takes
  the frame's middle, as wide as the frame and never too tall for it, its Close and its credit to fit between
  the header and the player's plate; the page scrolls it there, and Close takes the focus. Close, or Escape,
  puts it away and gives the focus back to **Trailer**; music started again (the dock, the sheet) puts it away
  too. Nothing of the page moves for any of it: the frame keeps its height. The player is YouTube's own, never
  covered; the page's origin goes as its `Referer` (the site's `Referrer-Policy` and the frame's own,
  `strict-origin-when-cross-origin`).
- **The still's black bars** are kept out of the frame. YouTube's still is as wide as the video's frame, so a
  film in a wider format comes with a black bar above its picture and one below, and every four-by-three still
  does. Laid as large as the frame they would show at its top and its foot; so the page measures them once the
  picture has loaded (`lib/youtube/still.ts`; `i.ytimg.com` lets any page read its pictures) and lays the picture
  between them where a whole picture would be (`.release-artist_img[data-barred]`). A still that doesn't load
  leaves the artist's picture, and the button.

**What YouTube itself answered** (28 December 2026, with the owner's key, from this machine, in Vietnam). The
site's own route was asked, as a signed-in visitor's page asks it, for ten well-known soundtracks described as
Spotify describes them (title, label, copyright lines, year), and then for two more of one name; a stand-in
answered for Spotify. Twelve searches and twenty-one look-ups went to YouTube, some 1,220 of the day's 10,000
units (a search is 100); its answers were kept on this machine, so that the rules could be tried on them again
without asking.

- **The search** answered 50 videos each time, and `regionCode: "VN"`: the site sends no region, and YouTube
  answered for where this machine is, so a host elsewhere may be answered otherwise. Between 6 and 33 of the 50
  were a known studio's; the rest were trailer sites', reviewers', fans', a festival's, a cinema chain's. Titles
  came escaped with `&#39;`, `&quot;` and `&amp;` and nothing else (550 titles); a channel's name can hold line
  breaks.
- **Nine of the ten got their film's first trailer, from its studio's own channel**: Dune (Warner Bros., 9
  September 2020), Oppenheimer (Universal Pictures, 19 December 2022), Everything Everywhere All at Once and
  After Yang (A24), The Revenant (20th Century Studios, its teaser of 17 July 2015), Arrival (Paramount
  Pictures), Spider-Man: Across the Spider-Verse (Sony Pictures Entertainment), Guardians of the Galaxy (Marvel
  Entertainment; by its short name, the record being "…: Awesome Mix Vol. 1"), and Interstellar, whose teaser
  no main channel of Warner's had among the 50: "Warner Bros. India" had it, of 14 December 2013, a day before
  "Warner Bros. Philippines" and four before the German channel's.
- **The tenth was wrong, and the rules were tightened for it.** "Monster (Original Motion Picture Soundtrack)"
  of 2023 names no studio: its label is Milan. The search held three films of that name, the record's own on no
  studio's channel, and the rules as first written took "Monster | Official Trailer | Netflix" of 2024, from
  "Netflix Malaysia". Since then a studio the record doesn't name is trusted only by its main channel, a title
  must name the film and no other, and a trailer from after the record's years must say its year. The same ten
  searches, read again, give the same nine, and no trailer for Monster. Tried on those answers with records made
  up for it: the Dune of 1984 gets none (it got the 2021 film's), Dune: Part Two and Guardians of the Galaxy
  Vol. 2 and Vol. 3 get their own, an expanded edition of 2020 gets Interstellar's teaser of 2013, and a Monster
  that names Netflix gets Netflix's.
- **A film made again**, asked of YouTube afterwards: "The Lion King (Original Motion Picture Soundtrack)" of
  1994 gets no trailer, and the same title of 2019 gets Disney's "The Lion King Official Trailer" of 10 April
  2019. The one search held the 2019 film's trailers, Mufasa's, a musical's, and a Disney+ upload of 2019
  titled "Original Trailer" that names no year: nothing there could be told to be the 1994 film's. The 2019
  film's first teaser, of November 2018, was there from regional channels only: a main channel's comes first.
- **The look-ups**: all 34 videos looked up by the rules as they now are were public and embeddable, and none
  was age-restricted. One had a `regionRestriction`: A24's trailer of After Yang is blocked in fourteen
  countries, the United Kingdom, Germany and Italy among them. The site takes it all the same: it doesn't know
  where a visitor is, and what YouTube's player shows where a video is blocked is YouTube's to say.
- **The stills**: 32 of those 34 had a `maxres` still; the two others ("Warner Bros. Philippines", "Disney UK")
  had none larger than 640×480. The stills of the 32 videos that the first rules looked up were measured: every
  640×480 and 480×360 one has a black bar of an eighth of its height above the picture and one below, or more;
  and five of the 31 `maxres` ones have bars too, of 12 to 13% each, those of Interstellar's and Guardians of
  the Galaxy's trailers among them. `i.ytimg.com` answers `Access-Control-Allow-Origin: *`.
- **The player**: `https://www.youtube-nocookie.com/embed/<id>?autoplay=1&playsinline=1&rel=0` played Dune's
  trailer in the page, in Chrome, from `http://127.0.0.1`, within seconds, with no sign-in and no error.
- **Not seen**: a refusal (403 `quotaExceeded`), which the site knows from the reference only; an age-restricted
  video; a video blocked where the visitor is; the site on its host, where the search is answered for another
  country.

**Turning it on.** A key from a Google Cloud project with "YouTube Data API v3" enabled (Credentials, Create
credentials, API key), restricted to that API, in `YOUTUBE_API_KEY` (`.env.example`), set before the build.
Only the server reads it; it never reaches a browser and is never logged. Without it nothing is drawn, YouTube is
asked nothing, and `GET /api/trailer` answers 404 `TRAILERS_OFF`.

**What the rules say of it**, for the owner to weigh: the site shows no search results, only one video, as
YouTube's, unaltered (YouTube's III.C.5). Spotify's Developer Policy, read on 27 December 2026, says "Do not
create any product or service which is integrated with streams or any other content from another service"
(III.5), and "Do not synchronize any sound recordings with any visual media, including any advertising, film"
(III.6). The trailer plays with its own sound and Spotify's music paused, so no recording of Spotify's is set to
its pictures; whether a film's trailer on its soundtrack's page is content integrated with Spotify's is
Spotify's to say, and the site has not asked. A site shown to the public should have this settled, or no key.

## The cache

Only what is the same for every visitor is cached (`lib/data/*`, profiles in `next.config.ts`): since 26
December 2026 that is the stand-in's, which Spotify is asked nothing for, since 27 December 2026 a song's
words, which are LRCLIB's, and since 28 December 2026 a film's trailer, which is YouTube's:

| Profile | Refreshed | Kept at most | What |
| --- | --- | --- | --- |
| `catalog` | hourly | a day | Each album and song of the shop's shelf (tags `shelf`, `album:<id>`, `track:<id>`) |
| `artists` | daily | a week | Each of the stand-in's artists (tag `artist:<id>`) |
| `lyrics` | daily | a week | A track's words, found at LRCLIB (by its title, artist, album and length in seconds) |
| `lyricsMissing` | every quarter of an hour | an hour | That LRCLIB has no words for a track |
| `trailers` | weekly | two weeks | A film's trailer, found on YouTube (by the film's name, its studios and the record's year) |
| `trailersMissing` | every three days | a week | That no studio's channel has a trailer for a film |

A refresh runs behind the reader, who gets the copy the server has. A visitor's library, their listens and the
artists of their records are read on every request and never stored on the server. There is no webhook:
Spotify has none.

**A visitor's tokens** are in their cookies and nowhere else, with one exception since 27 December 2026: what a
renewal brought is held in the server's memory for a minute, by the refresh token it spent, for a request that
arrives late with that one ("Signing in", "Staying logged in"). It is written nowhere and logged nowhere.

**A visitor's library is kept in their own tab** (since 27 December 2026; `components/home/library.ts`): the
answer of `GET /api/me/library`, in `sessionStorage` (`my-collection:library`), so that a page loaded again
shows their shelves at once and asks Spotify for nothing it gave minutes ago. A read of the library is up to
eleven requests against the app's quota, and until then every page loaded made one.

| Its age | What a page does with it |
| --- | --- |
| under 5 minutes | Shows it, and asks for nothing |
| up to a day | Shows it, and asks for the library again behind it: what comes takes its place, a part that is as it was staying the very list it was (so a shelf is not set up again), and a part Spotify wouldn't give just now (`leftOut`) staying as it is. If the read fails, the copy stays and the page says why |
| over a day | Throws it away, and asks |

It is one tab's and one session's: logging out, the session's end, Spotify refusing the account, and a login or
a logout in another tab all throw it away, and so does coming back from Spotify's sign-in. It is read back
through checks of its shape (a copy of another make, or not shaped as a library, is thrown away), holds what
the route answered and no token, and is gone with the tab. A library too large for the tab's storage is not
kept, and is read on every page as before. Only a whole library is kept: one with a part missing and nothing
in hand to fill it is asked for once more, a minute later.

Spotify's Developer Terms allow this much and no more ("Spotify's rules this is built to": no persistent copies,
nothing stored indefinitely, only the temporary caching that performance needs, what is shown being the most up
to date there is; they name no number of days). A copy in the visitor's own tab, asked for again once it is
five minutes old, a day old at most and thrown away at logout, is the site's reading of that. It is the
owner's to weigh.

The cached functions are `use cache`, but for one: each instance of the server keeps its own copy, in memory.
Next.js's guide to `use cache: remote` keeps a remote cache for rate-limited or costly sources, and advises
against one where the work is already fast and local, as reading the stand-in is. A build reads the shop's shelf
from the stand-in, then prerenders `/`, `/songs` and every release's page from it, in as many processes as
Next.js chooses: reading it costs nothing, so a build no longer keeps to one.

**A film's trailer is the one** (`use cache: remote`, `lib/data/trailers.ts`, since 28 December 2026): YouTube
gives a key a hundred searches a day, which is the rate-limited source that guide means. Vercel's pages (read
that day: "Runtime Cache", updated 15 December 2026) say that `use cache` "is in-memory by default" and
"disappears when the instance that served the request is shut down", so each new instance would search again for
a film already found; and that `use cache: remote` keeps its output in the host's runtime cache, one for each
region the functions run in, on every plan (on Hobby within a million reads and 200,000 writes a month, after
which it is paused, not charged). That cache is not durable: an entry can be dropped to make room, and the film
is then searched for again. A server with no such cache (`next start`, `next dev`) keeps a `remote` entry in its
own memory, as it keeps the others (Next.js's `cacheHandlers` reference). Seen under `next start`: twelve
records asked for twice sent the server's 22 questions the first time (a search each, and a look-up where there
was a candidate) and none the second, each answer then coming in about a hundredth of a second. Not seen on a
host: its shared cache.

Until 26 December 2026, while the shelf could be read from Spotify, these functions were `use cache: remote`
(one copy for all of a host's instances), Spotify's answers were also kept on disk (`.next/cache/spotify`, which
stood in while Spotify couldn't be asked), and a build drew its pages in one process (`experimental.cpus: 1`)
so as to read the shelf once: in seven processes a build had spent the app's day's quota. Git history has the
measurements (commit `e4dbcf8`). A `.next/cache/spotify` left by then is read by nothing and can be deleted.

To expire something at once, call `revalidateTag` with one of the tags above from a script or a deploy hook.
