import type { Metadata } from "next";
import { DiscoverFeed } from "./DiscoverFeed";

export const metadata: Metadata = { title: "Discover" };

export default function Page({ searchParams }: { searchParams: { q?: string; page?: string } }) {
  return <DiscoverFeed streamId="everything" searchParams={searchParams} />;
}
