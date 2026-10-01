import type { Metadata } from "next";
import { DiscoverFeed } from "../DiscoverFeed";

export const metadata: Metadata = { title: "Pre-Loved" };

export default function Page({ searchParams }: { searchParams: { q?: string; page?: string } }) {
  return <DiscoverFeed streamId="pre-loved" searchParams={searchParams} />;
}
