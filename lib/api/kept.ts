import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { ApiError } from "./errors";

/*
 * Spotify's answers about the shop's shelf, kept on disk in `.next/cache/spotify`, so that a build, a server just
 * started or a development server restarted reads them from there instead of asking Spotify again: a Personal-tier
 * app has a day's quota, and every record read counts (docs/api.md). An answer is used for as long as its cache
 * profile keeps the shelf fresh, then Spotify is asked again. While Spotify can't be asked (no answer, a 429 or its
 * quota spent, a 5xx), the answer it gave last stands in, for as long as the profile keeps anything at all.
 *
 * Only what the app reads with its own token is kept, never a visitor's library (`appCaller`, lib/api/http.ts), and
 * only for a while: Spotify's terms let an app cache metadata temporarily, where its performance needs it, and ask
 * it to delete older data. A newer answer replaces the older one, and what no profile keeps any more is deleted
 * (`sweep`). Keeping is best effort: where the disk can't be read or written, Spotify is asked as before, and the
 * log says so once. A serverless host's disk takes nothing at run time: there the shared cache does this work
 * (`use cache: remote`, lib/data/catalog.ts), and a build still keeps what it reads.
 */

/**
 * For each cache profile, in ms (next.config.ts `cacheLife`, whose numbers these repeat): how long a kept answer is
 * used instead of asking Spotify (its `revalidate`), and how long it may stand in while Spotify can't be asked (its
 * `expire`).
 */
export const KEEP = {
  catalog: { fresh: 3_600_000, atMost: 86_400_000 },
  artists: { fresh: 86_400_000, atMost: 604_800_000 },
} as const satisfies Record<string, { fresh: number; atMost: number }>;
export type KeepFor = keyof typeof KEEP;

/** In Next.js's own cache folder, which `next build` leaves in place. Deleting it makes the next read ask Spotify. */
const DIR = path.join(process.cwd(), ".next", "cache", "spotify");
/** The longest any profile keeps an answer: an older one is deleted, whether or not it is asked for again. */
const OLDEST = Math.max(...Object.values(KEEP).map((k) => k.atMost));
/** How often a server that keeps running looks for answers that old. */
const SWEEP_EVERY = 86_400_000;

interface Kept {
  url: string;
  savedAt: number;
  body: object;
}

function isKept(value: unknown): value is Kept {
  return (
    typeof value === "object" &&
    value !== null &&
    "url" in value &&
    typeof value.url === "string" &&
    "savedAt" in value &&
    typeof value.savedAt === "number" &&
    "body" in value &&
    typeof value.body === "object" &&
    value.body !== null
  );
}

/** One file per address (the token is a header, not part of it), named by its hash. */
const fileOf = (url: string) => path.join(DIR, `${createHash("sha256").update(url).digest("hex")}.json`);
const missing = (e: unknown) => e instanceof Error && "code" in e && e.code === "ENOENT";
/**
 * A disk that takes no files at all: a serverless host's, where the deployment is read-only (Vercel's, at run
 * time), or a folder the server may not write. (Not EPERM: Windows says that for a moment while two processes
 * move files over one another.)
 */
const refused = (e: unknown) => e instanceof Error && "code" in e && (e.code === "EROFS" || e.code === "EACCES");
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What the log has said about the disk: once a process, not once a request. */
const said = new Set<string>();
function sayOnce(what: string, line: string) {
  if (said.has(what)) return;
  said.add(what);
  console.error(line);
}

async function read(url: string): Promise<Kept | null> {
  let text: string;
  try {
    text = await readFile(fileOf(url), "utf8");
  } catch (e) {
    // None kept is the usual case; anything else is worth a line.
    if (!missing(e)) sayOnce("read", `[api] an answer kept from Spotify could not be read, so Spotify is asked: ${reason(e)}`);
    return null;
  }
  try {
    const kept: unknown = JSON.parse(text);
    return isKept(kept) && kept.url === url ? kept : null;
  } catch (e) {
    sayOnce("read", `[api] an answer kept from Spotify is damaged, so Spotify is asked: ${reason(e)}`);
    return null;
  }
}

let serial = 0;
/** This process has found that its disk takes nothing: it no longer tries. */
let readOnly = false;

/** Keeps an answer: written beside its place and then moved there, so that no reader finds half of one. */
async function write(url: string, body: object): Promise<void> {
  if (readOnly) return;
  const file = fileOf(url);
  const part = `${file}.${process.pid}-${++serial}.part`;
  try {
    await mkdir(DIR, { recursive: true });
    await writeFile(part, JSON.stringify({ url, savedAt: Date.now(), body } satisfies Kept));
    await rename(part, file);
  } catch (e) {
    if (refused(e)) {
      readOnly = true;
      sayOnce("write", `[api] this server's disk takes no files (${reason(e)}): Spotify's answers are kept in its cache only`);
      return;
    }
    sayOnce("write", `[api] an answer from Spotify could not be kept on disk, so it is asked for again later: ${reason(e)}`);
    await rm(part, { force: true }).catch((left: unknown) => console.error(`[api] a part-written answer was left on disk: ${reason(left)}`));
  }
}

let sweptAt = 0;

/** Deletes what no profile keeps any more, and what a write cut short left behind. */
async function sweep(now: number): Promise<void> {
  let names: string[];
  try {
    names = await readdir(DIR);
  } catch (e) {
    if (!missing(e)) sayOnce("sweep", `[api] the answers kept from Spotify could not be looked through: ${reason(e)}`);
    return;
  }
  await Promise.all(
    names.map(async (name) => {
      const file = path.join(DIR, name);
      try {
        if (now - (await stat(file)).mtimeMs > OLDEST) await rm(file, { force: true });
      } catch (e) {
        if (!missing(e)) sayOnce("sweep", `[api] an old answer kept from Spotify could not be deleted: ${reason(e)}`);
      }
    }),
  );
}

/**
 * Spotify's answer to `url`: the one kept, while `profile` keeps it fresh; otherwise Spotify's (`ask`), which is
 * kept. If Spotify can't be asked, the one kept stands in while the profile keeps anything; past that, or with none
 * kept, the failure is thrown as it came.
 */
export async function keptOr(url: string, profile: KeepFor, ask: () => Promise<object | null>): Promise<object | null> {
  const now = Date.now();
  if (now - sweptAt > SWEEP_EVERY) {
    sweptAt = now;
    await sweep(now);
  }
  const kept = await read(url);
  if (kept && now - kept.savedAt <= KEEP[profile].fresh) return kept.body;
  try {
    const body = await ask();
    if (body) await write(url, body);
    return body;
  } catch (e) {
    if (!(e instanceof ApiError) || !e.retryable || !kept || Date.now() - kept.savedAt > KEEP[profile].atMost) throw e;
    sayOnce("stand-in", `[api] Spotify can't be asked (${e.message}); answers kept on disk stand in, the first from ${new Date(kept.savedAt).toISOString()}`);
    return kept.body;
  }
}
