/*
 * The address a visitor's browser used for a request: its scheme and host, as the browser (or the proxy in
 * front of the site) said them.
 *
 * Not `request.url`: under `next start` and `next dev` that carries the server's own host name (`localhost`)
 * whatever the browser asked for, and the Spotify sign-in depends on telling `localhost` from `127.0.0.1`
 * (docs/api.md). Next fills `x-forwarded-host` and `x-forwarded-proto` itself when no proxy has.
 */

/** A host name or an IP, with an optional port: anything else in a header is not taken for one. */
const HOST = /^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(:\d{1,5})?$/i;
const first = (value: string | null) => value?.split(",")[0]?.trim() ?? "";

export function originOf(request: Request): string {
  const url = new URL(request.url);
  const host = [first(request.headers.get("x-forwarded-host")), first(request.headers.get("host"))].find((h) => HOST.test(h)) ?? url.host;
  const scheme = first(request.headers.get("x-forwarded-proto")) || url.protocol.slice(0, -1);
  return `${scheme === "https" ? "https" : "http"}://${host}`;
}
