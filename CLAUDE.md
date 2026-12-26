# Project instructions: music-store-web

@AGENTS.md

my collection, a record shop on a 3D shelf: Next.js 16.5 (App Router, Cache Components), React 19, Tailwind CSS 4, Three.js, GSAP and Lenis. What it shows is read on the server from Spotify's Web API; a signed-in visitor's own library replaces the shop's shelf, and Spotify's Web Playback SDK plays it. Until `SPOTIFY_CLIENT_ID` is set, a stand-in inside the app (`lib/mock-api`) answers the same paths with an invented catalogue, and a synthesiser plays it.

`README.md` describes the site as built, and `docs/api.md` is how it uses Spotify. The folders follow the sibling project `../bookstore-web`, which is a reference only: don't edit it from here.

## Commands
<!-- Update this list when a script is added or renamed. -->
- Install: `npm install`. Settings: copy `.env.example` to `.env.local`; every value is optional
- Dev: `npm run dev` (port 3000, or the next free one). If a dev server is already running, leave it alone and don't start a second one. The Spotify sign-in only works at `http://127.0.0.1:<port>`, never `localhost`
- Typecheck: `npx next typegen && npx tsc --noEmit` (typegen again after adding or renaming a route: it writes `PageProps`, `LayoutProps` and `RouteContext`)
- Lint: `npm run lint`
- Build: `npm run build`. It reads `.env.local`: the pages are prerendered with whatever Spotify settings are there
- Run a build: `npm run start`, or on another port for a test, `npx next start -p 3100`. Stop only the server you started
- Tests: none in the repo yet. Say what you ran instead (the build, the page, the viewport) and what it showed

## How to work
- Work in small, reviewable steps, and match existing patterns (naming, error handling, comments) before introducing new ones.
- Keep diffs minimal. Don't reformat or rename unrelated code. No new dependencies without asking.
- Commit only when I ask.
- Next.js 16.5 is newer than what you remember. Before using a routing, caching or config API, read its guide in `node_modules/next/dist/docs/`, as `AGENTS.md` asks.
- Spotify's rules change (redirect addresses, what `/me` returns, who may play). Check its documentation before relying on memory, and write the date beside what you checked in `docs/api.md`.
- After a change in behaviour, update `README.md`. After a change in what the site reads from Spotify or in its own routes, update `docs/api.md`, `lib/api/contracts.ts` and `lib/api/endpoints.ts` together.
- The site is built for phones first: check a change at 390×844 with touch before a desktop width, and with reduced motion.

## Code rules
- TypeScript strict. No `any`, no `@ts-ignore`, no `as` casts to silence errors, no non-null `!` without a stated reason.
- Every async call is awaited or deliberately handled (`void`, `.catch`). No floating promises, no `forEach(async ...)`.
- Validate what comes from outside. Spotify's answers go through `lib/spotify/map.ts`, which takes nothing for granted; route-handler input is checked against patterns before use. Never render HTML from an API.
- Never swallow errors. Log them with context (`[api]`, `[player]`, `[library]`), without tokens or query strings. Never show a stack trace or Spotify's internals to a visitor.
- Secrets and tokens stay on the server: no server setting behind `NEXT_PUBLIC_`, the refresh token only in an `httpOnly` cookie, and the browser calls only this site's own routes. The one exception is the short-lived access token Spotify's player asks for (`GET /api/auth/token`).
- A visitor's library and listening are never cached on the server; only the shop's shelf and artists are (`lib/data/*`).
- The `react-hooks` lint rules (refs, purity, set-state-in-effect) are errors here: refs are named `…Ref` and not read during render, effects call the latest props through `useEffectEvent`, and stores are read with `useSyncExternalStore`.
- Motion: durations and eases come from `lib/motion.ts`; every animation has a reduced-motion path; the 3D stage draws only while something moves (`DiscScene.wake`).

## Definition of done
- Typecheck and lint are clean, and `npm run build` passes.
- The change was seen working in a browser at a phone's size; say what was and wasn't run (the Spotify paths need credentials and a Premium account).
- `README.md` and `docs/api.md` say what the code now does.
- The diff contains no unrelated changes.
