import "server-only";

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const loopbackHostHeader = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

export function isSameOriginPost(request: Request): boolean {
  const target = new URL(request.url);
  const origin = request.headers.get("origin");
  if (target.protocol === "https:") return origin === target.origin;
  if (target.protocol !== "http:" || !loopbackHosts.has(target.hostname)) return false;

  // Native Next preview can normalize 127.0.0.1 to localhost in the request URL.
  const host = request.headers.get("host");
  if (!host) return origin === target.origin;
  if (!loopbackHostHeader.test(host)) return false;

  try {
    const incoming = new URL(`http://${host}`);
    return incoming.port === target.port && incoming.origin === origin;
  } catch {
    return false;
  }
}
