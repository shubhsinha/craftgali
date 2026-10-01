import { internalApiOrigin, sessionToken } from "@/lib/api";

/* Node, not edge: the upstream stream is held open for the life of the tab. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The chat stream, passed through from the API.
 *
 * Reached only when the browser cannot open the API's stream itself — no
 * NEXT_PUBLIC_API_URL, or no COOKIE_DOMAIN to share the session across the
 * two hosts. The viewer's cookie becomes the bearer header the API wants,
 * and the bytes flow through untouched. When the tab goes, the upstream
 * request is aborted with it, so no stream is left open on the API.
 */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const token = await sessionToken();
  if (!token) return new Response("Sign in", { status: 401 });

  const upstream = await fetch(`${internalApiOrigin()}/v1/threads/${encodeURIComponent(params.id)}/stream`, {
    headers: { authorization: `Bearer ${token}`, accept: "text/event-stream" },
    cache: "no-store",
    signal: request.signal,
  });

  if (!upstream.ok || !upstream.body) {
    return new Response(await upstream.text(), { status: upstream.status });
  }

  return new Response(upstream.body, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
