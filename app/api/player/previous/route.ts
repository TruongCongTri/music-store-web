import { API } from "@/lib/api/endpoints";
import { apiPost } from "@/lib/api/http";
import { DEVICE_EXPECTED, deviceOf, done, playerCommand } from "@/lib/spotify/command";

/*
 * POST /api/player/previous: sends one of the visitor's devices that the page follows back to the track before.
 * The browser's own player is told directly (the SDK).
 */
export function POST(request: Request) {
  return playerCommand(
    request,
    deviceOf,
    DEVICE_EXPECTED,
    async (order, token) => {
      await apiPost(API.me.previous, { token }, { device_id: order.deviceId });
      return done();
    },
    "the track before could not be gone to",
  );
}
