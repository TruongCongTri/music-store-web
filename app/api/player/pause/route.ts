import { API } from "@/lib/api/endpoints";
import { apiPut } from "@/lib/api/http";
import { DEVICE_EXPECTED, deviceOf, done, playerCommand } from "@/lib/spotify/command";

/*
 * PUT /api/player/pause: pauses one of the visitor's devices that the page follows. The browser's own player is
 * told directly (the SDK), with no request. Spotify reads the command from the address alone.
 */
export function PUT(request: Request) {
  return playerCommand(
    request,
    deviceOf,
    DEVICE_EXPECTED,
    async (order, token) => {
      await apiPut(API.me.pause, { token }, { device_id: order.deviceId });
      return done();
    },
    "playback could not be paused",
  );
}
