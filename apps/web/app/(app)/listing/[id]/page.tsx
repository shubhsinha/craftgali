import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { AuctionResponse, ListingPageResponse } from "@craftgali/shared/contracts";
import { ListingPage } from "@/components/marketplace/ListingPage";
import { api, ApiError } from "@/lib/api";
import { readPlace } from "@/lib/place";
import { currentUser } from "@/lib/auth";

/* The API resolves the listing, measures the handover distance from the
   buyer's place, and says whether the viewer has saved or may review it. */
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

  /* Up for auction: the bid panel needs the viewer's standing, which is live
     and so never read through the cached /v1/public prefix. */
  const user = await currentUser();
  const auction = data.piece.auction
    ? (await api<AuctionResponse>(`/auctions/${data.piece.auction.id}`)).auction
    : null;

  return (
    <ListingPage
      piece={data.piece}
      community={data.community ?? null}
      place={await readPlace()}
      rating={data.rating}
      reviews={data.reviews}
      standing={data.standing}
      saved={data.saved}
      saveCount={data.saveCount}
      studio={data.studio}
      more={data.more}
      auction={auction}
      signedIn={Boolean(user)}
    />
  );
}
