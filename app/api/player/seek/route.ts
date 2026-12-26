import type { SeekRequest } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiPut } from "@/lib/api/http";
import { DEVICE, done, fieldsOf, playerCommand, whole } from "@/lib/spotify/command";

/** The request's body as a `SeekRequest`, or null when it isn't one: a device, and a place in ms (a day at most). */
function parse(body: unknown): SeekRequest | null {
  const b = fieldsOf(body);
  if (!b || typeof b.deviceId !== "string" || !DEVICE.test(b.deviceId) || !whole(b.positionMs, 86_400_000)) return null;
  return { deviceId: b.deviceId, positionMs: b.positionMs };
}

/*
 * PUT /api/player/seek: moves one of the visitor's devices that the page follows to a place in the track that is
 * on. Past the track's end, Spotify goes on to the next. The browser's own player is told directly (the SDK).
 */
export function PUT(request: Request) {
  return playerCommand(
    request,
    parse,
    { detail: "Expected a deviceId and a positionMs", code: "BAD_SEEK_REQUEST" },
    async (order, token) => {
      await apiPut(API.me.seek, { token }, { position_ms: order.positionMs, device_id: order.deviceId });
      return done();
    },
    "the place in the track could not be set",
  );
}
