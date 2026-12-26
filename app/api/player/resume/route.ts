import { API } from "@/lib/api/endpoints";
import { apiPut } from "@/lib/api/http";
import { DEVICE_EXPECTED, deviceOf, done, playerCommand } from "@/lib/spotify/command";

/*
 * PUT /api/player/resume: has one of the visitor's devices that the page follows go on with what it paused. It is
 * Spotify's command to play, sent with nothing to play: what was on goes on from where it was.
 */
export function PUT(request: Request) {
  return playerCommand(
    request,
    deviceOf,
    DEVICE_EXPECTED,
    async (order, token) => {
      await apiPut(API.me.play, { token }, { device_id: order.deviceId });
      return done();
    },
    "playback could not be resumed",
  );
}
