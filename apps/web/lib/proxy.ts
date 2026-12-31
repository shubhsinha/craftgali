import "server-only";

import { internalApiOrigin } from "./api";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Streams a picture from the API to the browser.
 *
 * The fallback path for a deployment where the browser cannot reach the API.
 * It is deliberately dumb: no decoding, no resizing, the upstream headers
 * kept, so Cloudflare in front of this host caches it exactly as it would
 * cache the API's own answer.
 */
export async function proxyPicture(kind: "photos" | "media" | "community-photos" | "issue-photos", id: string) {
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });

  const upstream = await fetch(`${internalApiOrigin()}/v1/${kind}/${id}`, {
    cache: "no-store",
    redirect: "manual",
  });

  /* The picture lives in R2 behind a public domain: send the browser there
     rather than carrying the bytes through this server. */
  const location = upstream.headers.get("location");
  if (upstream.status >= 300 && upstream.status < 400 && location) {
    return new Response(null, {
      status: upstream.status,
      headers: {
        location,
        "cache-control": upstream.headers.get("cache-control") ?? "public, max-age=31536000, immutable",
      },
    });
  }

  if (!upstream.ok || !upstream.body) return new Response("Not found", { status: upstream.status || 404 });

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "application/octet-stream",
      ...(upstream.headers.get("content-length")
        ? { "content-length": upstream.headers.get("content-length")! }
        : {}),
      "cache-control": upstream.headers.get("cache-control") ?? "public, max-age=31536000, immutable",
    },
  });
}
