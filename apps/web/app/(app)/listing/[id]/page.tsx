import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ListingPageResponse } from "@craftgali/shared/contracts";
import { ListingPage } from "@/components/marketplace/ListingPage";
import { api, ApiError } from "@/lib/api";
import { readPlace } from "@/lib/place";

/* Real listings and seeded comp pieces both resolve in the API, which measures
   the handover distance from the buyer's place and says whether the viewer
   may save or review it. */
async function load(id: string): Promise<ListingPageResponse | null> {
  const place = await readPlace();
  try {
    return await api<ListingPageResponse>(`/listings/${encodeURIComponent(id)}/page`, {
      publicWhenAnonymous: true,
      query: { lat: place.point.lat, lng: place.point.lng },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const params = await props.params;
  const data = await load(params.id);
  if (!data) return { title: "Listing" };
  const { piece } = data;
  return {
    title: piece.title,
    description: `${piece.medium} · ${piece.dimensions} — from ${piece.studio.name}.`,
  };
}

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const data = await load(params.id);
  if (!data) notFound();

  return (
    <ListingPage
      piece={data.piece}
      place={await readPlace()}
      rating={data.rating}
      reviews={data.reviews}
      standing={data.standing}
      saved={data.saved}
      saveCount={data.saveCount}
      savable={data.savable}
    />
  );
}
