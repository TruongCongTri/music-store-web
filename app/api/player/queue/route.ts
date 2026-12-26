import { connection } from "next/server";
import type { ApiItem, QueueAdded, QueuedTrack, QueueRequest, SpotifyQueue } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiGet, apiPost } from "@/lib/api/http";
import { problem } from "@/lib/api/problem";
import { DEVICE, fieldsOf, playerCommand, refusalOf, TRACK, unavailable } from "@/lib/spotify/command";
import { queueFrom } from "@/lib/spotify/map";
import { isSecure, visitorToken } from "@/lib/spotify/session";

/** The most tracks one request may queue: Spotify takes a track a request, and counts each against the app. */
const AT_MOST = 30;
const NO_STORE = { headers: { "Cache-Control": "private, no-store" } };

/** The request's body as a `QueueRequest`, or null when it isn't one: a device, and tracks. */
function parse(body: unknown): QueueRequest | null {
  const b = fieldsOf(body);
  if (!b || typeof b.deviceId !== "string" || !DEVICE.test(b.deviceId)) return null;
  if (!Array.isArray(b.uris) || !b.uris.length || b.uris.length > AT_MOST || !b.uris.every((u) => typeof u === "string" && TRACK.test(u))) return null;
  return { deviceId: b.deviceId, uris: b.uris as string[] };
}

/*
 * POST /api/player/queue: puts tracks at the end of the visitor's queue, on the device named (the browser's own
 * player, or another of their devices that the page follows). Spotify takes one track a request and does not
 * promise their order across requests made at once, so they are sent one after another. A refusal part-way
 * leaves what was taken in the queue: the answer says how many that was, and only a refusal of the first is an
 * error.
 */
export function POST(request: Request) {
  return playerCommand(
    request,
    parse,
    { detail: `Expected a deviceId and 1 to ${AT_MOST} track uris`, code: "BAD_QUEUE_REQUEST" },
    async (order, token) => {
      let added = 0;
      for (const uri of order.uris) {
        try {
          await apiPost(API.me.queue, { token }, { uri, device_id: order.deviceId });
        } catch (e) {
          if (added === 0) throw e;
          console.error("[api] the queue was filled only in part:", e instanceof Error ? e.message : e);
          break;
        }
        added += 1;
      }
      return Response.json({ data: { added } } satisfies ApiItem<QueueAdded>, NO_STORE);
    },
    "the queue could not be added to",
  );
}

/*
 * GET /api/player/queue: what the visitor's player will go on to, as Spotify lists it: what they queued, then the
 * rest of what it plays from. It belongs to one visitor: never cached, by the server or by anything in between.
 */
export async function GET(request: Request) {
  // One visitor's answer, made when they ask: never at build time.
  await connection();
  try {
    const session = await visitorToken(isSecure(request));
    if (!session) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
    const body = await apiGet<SpotifyQueue>(API.me.queue, { token: session.accessToken });
    return Response.json({ data: queueFrom(body) } satisfies ApiItem<QueuedTrack[]>, NO_STORE);
  } catch (e) {
    return refusalOf(e) ?? unavailable("the queue could not be read", e);
  }
}
