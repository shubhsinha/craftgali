import type { Metadata } from "next";
import { DiscoverFeed } from "../DiscoverFeed";

export const metadata: Metadata = { title: "Paintings & Canvas" };

export default async function Page(props: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const searchParams = await props.searchParams;
  return <DiscoverFeed streamId="art" searchParams={searchParams} />;
}
