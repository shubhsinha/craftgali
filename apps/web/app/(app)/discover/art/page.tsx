import type { Metadata } from "next";
import { DiscoverFeed } from "../DiscoverFeed";

export const metadata: Metadata = { title: "Paintings & Canvas" };

export default function Page({ searchParams }: { searchParams: { q?: string; page?: string } }) {
  return <DiscoverFeed streamId="art" searchParams={searchParams} />;
}
