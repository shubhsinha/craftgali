import { proxyPicture } from "@/lib/proxy";

/** A shop's cover or avatar, passed through from the API. See photos/. */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return proxyPicture("media", params.id);
}
