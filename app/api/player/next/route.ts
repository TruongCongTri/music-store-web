import { API } from "@/lib/api/endpoints";
import { apiPost } from "@/lib/api/http";
import { DEVICE_EXPECTED, deviceOf, done, playerCommand } from "@/lib/spotify/command";

/*
 * POST /api/player/next: sends one of the visitor's devices that the page follows on to what it has next: what was
 * queued, then the rest of what it plays from. The browser's own player is told directly (the SDK).
 */
export function POST(request: Request) {
  return playerCommand(
    request,
    deviceOf,
    DEVICE_EXPECTED,
    async (order, token) => {
      await apiPost(API.me.next, { token }, { device_id: order.deviceId });
      return done();
    },
    "the next track could not be gone to",
  );
}
