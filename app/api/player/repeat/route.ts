import type { RepeatRequest } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiPut } from "@/lib/api/http";
import { DEVICE, done, fieldsOf, playerCommand } from "@/lib/spotify/command";

const isState = (v: unknown): v is RepeatRequest["state"] => v === "track" || v === "context" || v === "off";

/** The request's body as a `RepeatRequest`, or null when it isn't one: a device, and what to repeat. */
function parse(body: unknown): RepeatRequest | null {
  const b = fieldsOf(body);
  if (!b || typeof b.deviceId !== "string" || !DEVICE.test(b.deviceId) || !isState(b.state)) return null;
  return { deviceId: b.deviceId, state: b.state };
}

/*
 * PUT /api/player/repeat: what the device named repeats (the browser's own player, or another of the visitor's
 * devices that the page follows): the track that is on, the album or list it is played from, or nothing. Spotify
 * reads the command from the address alone.
 */
export function PUT(request: Request) {
  return playerCommand(
    request,
    parse,
    { detail: "Expected a deviceId and a state of track, context or off", code: "BAD_REPEAT_REQUEST" },
    async (order, token) => {
      await apiPut(API.me.repeat, { token }, { state: order.state, device_id: order.deviceId });
      return done();
    },
    "repeat could not be set",
  );
}
