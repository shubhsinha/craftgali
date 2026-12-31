import type { FeedResponse, SpotlightResponse, StudiosResponse } from "@craftgali/shared/contracts";
import type { Stream } from "@craftgali/shared/types";
import { LandingPage } from "@/components/marketing/LandingPage";
import { api } from "@/lib/api";
import { readPlace } from "@/lib/place";

export default async function HomePage(props: { searchParams: Promise<{ stream?: string }> }) {
  const searchParams = await props.searchParams;
  const stream: Stream = searchParams.stream === "decor" ? "decor" : "art";
  const place = await readPlace();

  const [feed, directory, week] = await Promise.all([
    api<FeedResponse>("/feed", {
      publicWhenAnonymous: true,
      query: { stream, lat: place.point.lat, lng: place.point.lng, radiusKm: place.radiusKm },
    }),
    api<StudiosResponse>("/storefronts", { publicWhenAnonymous: true, auth: false }),
    api<SpotlightResponse>("/spotlight", { publicWhenAnonymous: true, auth: false, query: { city: place.city.slug } }),
  ]);

  return (
    <LandingPage
      stream={stream}
      place={place}
      pieces={feed.pieces}
      studios={directory.studios.slice(0, 4)}
      totalStudios={directory.total}
      spotlight={week.spotlight}
    />
  );
}
