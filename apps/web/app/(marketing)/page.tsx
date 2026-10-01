import { LandingPage } from "@/components/marketing/LandingPage";
import { readPlace } from "@/lib/place";
import type { Stream } from "@craftgali/shared/types";

export default async function HomePage(props: { searchParams: Promise<{ stream?: string }> }) {
  const searchParams = await props.searchParams;
  const stream: Stream = searchParams.stream === "decor" ? "decor" : "art";
  return <LandingPage stream={stream} place={await readPlace()} />;
}
