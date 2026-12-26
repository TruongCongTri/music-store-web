import type { ShuffleRequest } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiPut } from "@/lib/api/http";
import { DEVICE, done, fieldsOf, playerCommand } from "@/lib/spotify/command";

/** The request's body as a `ShuffleRequest`, or null when it isn't one: a device, and on or off. */
function parse(body: unknown): ShuffleRequest | null {
  const b = fieldsOf(body);
  if (!b || typeof b.deviceId !== "string" || !DEVICE.test(b.deviceId) || typeof b.state !== "boolean") return null;
  return { deviceId: b.deviceId, state: b.state };
}

/*
 * PUT /api/player/shuffle: shuffles what the device named plays from (the browser's own player, or another of the
 * visitor's devices that the page follows), or puts it back in its order. Spotify reads the command from the
 * address alone.
 */
export function PUT(request: Request) {
  return playerCommand(
    request,
    parse,
    { detail: "Expected a deviceId and a state of true or false", code: "BAD_SHUFFLE_REQUEST" },
    async (order, token) => {
      await apiPut(API.me.shuffle, { token }, { state: order.state, device_id: order.deviceId });
      return done();
    },
    "shuffle could not be set",
  );
}
