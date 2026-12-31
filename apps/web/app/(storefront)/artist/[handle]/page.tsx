import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { StorefrontPageResponse } from "@craftgali/shared/contracts";
import { StorefrontPage } from "@/components/storefront/StorefrontPage";
import { api, ApiError } from "@/lib/api";

/* A shop's shelf changes the moment its owner lists or sells, so nothing here
   is frozen at build time. Caching, when it comes, is per-tag — see docs. */
export const dynamic = "force-dynamic";

async function load(handle: string): Promise<StorefrontPageResponse | null> {
  try {
    return await api<StorefrontPageResponse>(`/storefronts/${encodeURIComponent(handle)}/page`, {
      publicWhenAnonymous: true,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function generateMetadata(props: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const params = await props.params;
  const data = await load(params.handle);
  if (!data) return { title: "Storefront" };
  const { studio } = data;
  return {
    title: studio.name,
    description: studio.quote ?? studio.blurb ?? `${studio.discipline} from ${studio.city}.`,
  };
}

export default async function Page(props: { params: Promise<{ handle: string }> }) {
  const params = await props.params;
  const data = await load(params.handle);
  if (!data) notFound();

  return (
    <StorefrontPage
      studio={data.studio}
      community={data.community ?? null}
      live={data.live}
      sold={data.sold}
      rating={data.rating}
      reviews={data.reviews}
      followers={data.followers}
      following={data.following}
      viewerIsOwner={data.viewerIsOwner}
    />
  );
}
