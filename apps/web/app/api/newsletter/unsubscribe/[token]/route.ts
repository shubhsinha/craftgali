import { internalApiOrigin } from "@/lib/api";

/**
 * RFC 8058 one-click unsubscribe: mail apps POST here from the
 * List-Unsubscribe header, with no page and no sign-in.
 */
export async function POST(request: Request, props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  const e = new URL(request.url).searchParams.get("e");
  const res = await fetch(
    `${internalApiOrigin()}/v1/newsletter/unsubscribe/${encodeURIComponent(token)}${e ? `?e=${encodeURIComponent(e)}` : ""}`,
    { method: "POST", cache: "no-store" },
  );
  return new Response(null, { status: res.ok ? 200 : res.status });
}
