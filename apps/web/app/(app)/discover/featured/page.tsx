import type { Metadata } from "next";
import { DiscoverFeed } from "../DiscoverFeed";

export const metadata: Metadata = { title: "Featured" };

export default async function Page(props: { searchParams: Promise<{ q?: string; page?: string; max?: string }> }) {
  const searchParams = await props.searchParams;
  return <DiscoverFeed streamId="featured" searchParams={searchParams} />;
}
