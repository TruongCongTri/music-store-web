import "server-only";
import type { DeviceRequest } from "@/lib/api/contracts";
import { isApiError, OWNER_PREMIUM_REQUIRED } from "@/lib/api/errors";
import { problem, sameSite } from "@/lib/api/problem";
import { DEVICE_ID } from "./map";
import { isSecure, visitorToken } from "./session";

/*
 * What every command to the visitor's player goes through (app/api/player/*): it is taken only from this site's
 * own pages, its body is checked against patterns before anything is asked of Spotify, it is sent with the
 * visitor's token, and Spotify's refusals are said in this site's own words. Spotify obeys these commands for
 * Premium accounts only: anything else is a 403 the page explains. So is the 403 Spotify gives every call while
 * the app's owner has no Premium, which says so and has nothing to do with the visitor's account. A 403 that
 * gives another reason is of the command itself, just now (an advertisement is on, there is no track before, the
 * device takes no commands): the page says that in passing.
 */

/** A device's id, as Spotify's player hands it over. */
export const DEVICE = DEVICE_ID;
export const TRACK = /^spotify:track:[A-Za-z0-9]{1,64}$/;

/** A request body as a record of fields, or null when it isn't one. */
export const fieldsOf = (body: unknown): Record<string, unknown> | null => (body && typeof body === "object" ? (body as Record<string, unknown>) : null);

/** A whole number from 0 to `max`. */
export const whole = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;

/** A command that names only the device it is for (pause, go on, next, back): its body, or null when it isn't one. */
export function deviceOf(body: unknown): DeviceRequest | null {
  const b = fieldsOf(body);
  if (!b || typeof b.deviceId !== "string" || !DEVICE.test(b.deviceId)) return null;
  return { deviceId: b.deviceId };
}

/** What a command that names only its device is told when its body isn't that. */
export const DEVICE_EXPECTED = { detail: "Expected a deviceId", code: "BAD_DEVICE_REQUEST" };

/** The answer to a command that was carried out. */
export const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

/** One of Spotify's refusals of a command, as this site's routes say it; null for any other failure. */
export function refusalOf(e: unknown): Response | null {
  if (!isApiError(e)) return null;
  if (e.unauthorized) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
  if (e.ownerPremium) return problem(403, "Forbidden", "Spotify is not yet letting this site play", OWNER_PREMIUM_REQUIRED);
  // Spotify's own reason, where it gives one, says whether it is the account's plan; with none, it is taken to be.
  if (e.status === 403 && e.code && e.code !== "PREMIUM_REQUIRED") return problem(403, "Forbidden", "Spotify won't do that just now", "NOT_ALLOWED");
  if (e.status === 403) return problem(403, "Forbidden", "Spotify plays here for Premium accounts only", "PREMIUM_REQUIRED");
  if (e.notFound) return problem(404, "Not Found", "The player is not ready yet", "NO_DEVICE");
  if (e.status === 429) return problem(429, "Too Many Requests", "Spotify asks to slow down", "RATE_LIMITED");
  return null;
}

/** What is said when Spotify fails in any other way; `what` is for the log, and names nothing of the visitor's. */
export function unavailable(what: string, e: unknown): Response {
  console.error(`[api] ${what}:`, e instanceof Error ? e.message : e);
  return problem(502, "Bad Gateway", "Spotify did not answer", "SPOTIFY_UNAVAILABLE");
}

/**
 * Runs a command. `parse` makes the order out of the request's body, or null when it is not one (`expected` and
 * `code` then say what was wanted); `run` sends it with the visitor's token.
 */
export async function playerCommand<T>(
  request: Request,
  parse: (body: unknown) => T | null,
  expected: { detail: string; code: string },
  run: (order: T, token: string) => Promise<Response>,
  what: string,
): Promise<Response> {
  if (!sameSite(request)) return problem(403, "Forbidden", "Cross-site requests are refused", "CROSS_SITE");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problem(400, "Bad Request", "The body must be JSON", "BAD_BODY");
  }
  const order = parse(body);
  if (!order) return problem(400, "Bad Request", expected.detail, expected.code);

  try {
    const session = await visitorToken(isSecure(request));
    if (!session) return problem(401, "Unauthorized", "Not signed in with Spotify", "SIGNED_OUT");
    return await run(order, session.accessToken);
  } catch (e) {
    // A command is sent once and `command` logs nothing: a refusal that keeps the visitor from playing (Premium,
    // Spotify's limits, a quota spent) gets its line here.
    if (isApiError(e) && (e.status === 403 || e.status === 429)) console.error(`[api] ${what}: ${e.message}`);
    return refusalOf(e) ?? unavailable(what, e);
  }
}
