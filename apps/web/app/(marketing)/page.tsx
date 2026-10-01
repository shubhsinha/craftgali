import { LandingPage } from "@/components/marketing/LandingPage";
import { readPlace } from "@/lib/place";
import type { Stream } from "@craftgali/shared/types";

export default function HomePage({ searchParams }: { searchParams: { stream?: string } }) {
  const stream: Stream = searchParams.stream === "decor" ? "decor" : "art";
  return <LandingPage stream={stream} place={readPlace()} />;
}
