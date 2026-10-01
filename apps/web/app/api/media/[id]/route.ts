import { proxyPicture } from "@/lib/proxy";

/** A shop's cover or avatar, passed through from the API. See photos/. */
export const dynamic = "force-dynamic";

export function GET(_request: Request, { params }: { params: { id: string } }) {
  return proxyPicture("media", params.id);
}
