import type { Metadata } from "next";
import { DiscoverFeed } from "../DiscoverFeed";

export const metadata: Metadata = { title: "Handcrafted Objects" };

export default function Page({ searchParams }: { searchParams: { q?: string; page?: string } }) {
  return <DiscoverFeed streamId="decor" searchParams={searchParams} />;
}
