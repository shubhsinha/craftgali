import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ResalePageResponse } from "@craftgali/shared/contracts";
import { ResalePage } from "@/components/marketplace/ResalePage";
import { api, ApiError } from "@/lib/api";
import { readPlace } from "@/lib/place";

async function load(id: string): Promise<ResalePageResponse | null> {
  const place = await readPlace();
  try {
    return await api<ResalePageResponse>(`/resales/${encodeURIComponent(id)}/page`, {
      publicWhenAnonymous: true,
      query: { lat: place.point.lat, lng: place.point.lng },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const data = await load((await props.params).id);
  return { title: data ? `${data.piece.title} · Pre-Loved` : "Pre-Loved" };
}

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const data = await load((await props.params).id);
  if (!data) notFound();
  return <ResalePage {...data} />;
}
