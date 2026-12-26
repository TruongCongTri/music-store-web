import type { VolumeRequest } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiPut } from "@/lib/api/http";
import { DEVICE, done, fieldsOf, playerCommand, whole } from "@/lib/spotify/command";

/** The request's body as a `VolumeRequest`, or null when it isn't one: a device, and how loud, 0 to 100. */
function parse(body: unknown): VolumeRequest | null {
  const b = fieldsOf(body);
  if (!b || typeof b.deviceId !== "string" || !DEVICE.test(b.deviceId) || !whole(b.percent, 100)) return null;
  return { deviceId: b.deviceId, percent: b.percent };
}

/*
 * PUT /api/player/volume: sets how loud one of the visitor's devices that the page follows is. Not every device
 * lets that be set (Spotify's list of them says which). The browser's own player is told directly (the SDK).
 */
export function PUT(request: Request) {
  return playerCommand(
    request,
    parse,
    { detail: "Expected a deviceId and a percent from 0 to 100", code: "BAD_VOLUME_REQUEST" },
    async (order, token) => {
      await apiPut(API.me.volume, { token }, { volume_percent: order.percent, device_id: order.deviceId });
      return done();
    },
    "the volume could not be set",
  );
}
