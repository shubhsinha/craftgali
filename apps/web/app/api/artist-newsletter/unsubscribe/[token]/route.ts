import { internalApiOrigin } from "@/lib/api";

/** RFC 8058 one-click unsubscribe for an artist's newsletter. */
export async function POST(request: Request, props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  const i = new URL(request.url).searchParams.get("i");
  const res = await fetch(
    `${internalApiOrigin()}/v1/artist-newsletter/unsubscribe/${encodeURIComponent(token)}${i ? `?i=${encodeURIComponent(i)}` : ""}`,
    { method: "POST", cache: "no-store" },
  );
  return new Response(null, { status: res.ok ? 200 : res.status });
}
