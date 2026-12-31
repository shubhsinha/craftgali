import { proxyPicture } from "@/lib/proxy";

/**
 * A photo in an artist newsletter issue, fetched from the API and passed through.
 *
 * Only reached when NEXT_PUBLIC_API_URL is unset — when it is set, pages
 * point <img> straight at the API and this server never sees image bytes.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return proxyPicture("issue-photos", params.id);
}
