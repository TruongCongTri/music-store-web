import type { PlayRequest } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiPut } from "@/lib/api/http";
import { DEVICE, done, fieldsOf, playerCommand, TRACK } from "@/lib/spotify/command";

const CONTEXT = /^spotify:(album|playlist|artist):[A-Za-z0-9]{1,64}$/;
const whole = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;

/** The request's body as a `PlayRequest`, or null when it isn't one: a device, and either a context or tracks. */
function parse(body: unknown): PlayRequest | null {
  const b = fieldsOf(body);
  if (!b || typeof b.deviceId !== "string" || !DEVICE.test(b.deviceId)) return null;
  const play: PlayRequest = { deviceId: b.deviceId };
  if (b.positionMs !== undefined) {
    if (!whole(b.positionMs, 86_400_000)) return null;
    play.positionMs = b.positionMs;
  }
  const hasContext = b.contextUri !== undefined;
  const hasUris = b.uris !== undefined;
  if (hasContext === hasUris) return null;
  if (hasContext) {
    if (typeof b.contextUri !== "string" || !CONTEXT.test(b.contextUri)) return null;
    play.contextUri = b.contextUri;
    if (b.offset !== undefined) {
      if (!whole(b.offset, 10_000)) return null;
      play.offset = b.offset;
    }
  } else {
    if (!Array.isArray(b.uris) || !b.uris.length || b.uris.length > 50 || !b.uris.every((u) => typeof u === "string" && TRACK.test(u))) return null;
    play.uris = b.uris as string[];
  }
  return play;
}

/*
 * PUT /api/player/play: starts playback on the browser's own player (the Web Playback SDK's device), with the
 * visitor's token. Spotify plays only for Premium accounts: anything else is a 403 the page explains.
 */
export function PUT(request: Request) {
  return playerCommand(
    request,
    parse,
    { detail: "Expected a deviceId and either contextUri or uris", code: "BAD_PLAY_REQUEST" },
    async (play, token) => {
      await apiPut(
        API.me.play,
        { token },
        { device_id: play.deviceId },
        {
          ...(play.contextUri ? { context_uri: play.contextUri, ...(play.offset !== undefined ? { offset: { position: play.offset } } : {}) } : { uris: play.uris }),
          ...(play.positionMs !== undefined ? { position_ms: play.positionMs } : {}),
        },
      );
      return done();
    },
    "playback could not be started",
  );
}
