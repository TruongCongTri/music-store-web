import { connection } from "next/server";
import type { ApiItem, DeviceInfo, SpotifyDevices } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiGet } from "@/lib/api/http";
import { problem } from "@/lib/api/problem";
import { refusalOf, unavailable } from "@/lib/spotify/command";
import { devicesFrom } from "@/lib/spotify/map";
import { isSecure, visitorToken } from "@/lib/spotify/session";

const NO_STORE = { headers: { "Cache-Control": "private, no-store" } };

/*
 * GET /api/player/devices: the visitor's Spotify devices that are open just now (their apps, their speakers, this
 * browser's own player), for the player's sheet to offer. They belong to one visitor: never cached, by the server or
 * by anything in between.
 */
export async function GET(request: Request) {
  // One visitor's answer, made when they ask: never at build time.
  await connection();
  try {
    const session = await visitorToken(isSecure(request));
    if (!session) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
    const body = await apiGet<SpotifyDevices>(API.me.devices, { token: session.accessToken });
    return Response.json({ data: devicesFrom(body) } satisfies ApiItem<DeviceInfo[]>, NO_STORE);
  } catch (e) {
    return refusalOf(e) ?? unavailable("the devices could not be read", e);
  }
}
