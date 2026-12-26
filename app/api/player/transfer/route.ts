import type { TransferRequest } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiPut } from "@/lib/api/http";
import { DEVICE, done, fieldsOf, playerCommand } from "@/lib/spotify/command";

/** The request's body as a `TransferRequest`, or null when it isn't one: a device, and whether it is to play. */
function parse(body: unknown): TransferRequest | null {
  const b = fieldsOf(body);
  if (!b || typeof b.deviceId !== "string" || !DEVICE.test(b.deviceId)) return null;
  if (b.play !== undefined && typeof b.play !== "boolean") return null;
  return { deviceId: b.deviceId, ...(b.play === true ? { play: true } : {}) };
}

/*
 * PUT /api/player/transfer: moves what the visitor's account is playing to another of their devices, or back to
 * the browser's own player. Spotify takes one device a request. With `play`, it plays there whatever it was doing;
 * without, it goes on as it was, playing or paused.
 */
export function PUT(request: Request) {
  return playerCommand(
    request,
    parse,
    { detail: "Expected a deviceId, and play as true or false if at all", code: "BAD_TRANSFER_REQUEST" },
    async (order, token) => {
      await apiPut(API.me.player, { token }, {}, { device_ids: [order.deviceId], ...(order.play ? { play: true } : {}) });
      return done();
    },
    "playback could not be moved to another device",
  );
}
