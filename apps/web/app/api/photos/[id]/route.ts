import { proxyPicture } from "@/lib/proxy";

/**
 * A listing photo, fetched from the API and passed through.
 *
 * Only reached when NEXT_PUBLIC_API_URL is unset — when it is set, pages
 * point <img> straight at the API and this server never sees image bytes.
 */
export const dynamic = "force-dynamic";

export function GET(_request: Request, { params }: { params: { id: string } }) {
  return proxyPicture("photos", params.id);
}
