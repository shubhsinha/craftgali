import { notFound } from "next/navigation";
import type { FeedResponse } from "@craftgali/shared/contracts";
import { DISCOVER_STREAMS } from "@craftgali/shared/sample-data";
import type { StreamId } from "@craftgali/shared/types";
import { DiscoverPage } from "@/components/marketplace/DiscoverPage";
import { api } from "@/lib/api";
import { readPlace } from "@/lib/place";

/**
 * One feed, five rails. The buyer's place is read from the cookie here and
 * handed to the API as a point and a radius; the API narrows real listings in
 * Postgres, lays the seeded comp pieces behind page one, measures distances,
 * and says which of them the viewer has saved — one round-trip per page.
 */
export async function DiscoverFeed({
  streamId,
  searchParams,
}: {
  streamId: StreamId;
  searchParams: { q?: string; page?: string };
}) {
  const stream = DISCOVER_STREAMS.find((s) => s.id === streamId);
  if (!stream) notFound();

  const place = await readPlace();
  const page = Math.max(0, Number(searchParams.page ?? 0) || 0);

  const feed = await api<FeedResponse>("/feed", {
    publicWhenAnonymous: true,
    query: {
      stream: stream.streams?.length === 1 ? stream.streams[0] : undefined,
      q: searchParams.q,
      page,
      lat: place.point.lat,
      lng: place.point.lng,
      radiusKm: place.radiusKm,
    },
  });

  return (
    <DiscoverPage
      stream={stream}
      q={searchParams.q}
      pieces={feed.pieces}
      place={{ city: place.city.name, radiusKm: place.radiusKm }}
      saved={feed.saved}
      page={page}
      hasMore={feed.hasMore}
    />
  );
}
