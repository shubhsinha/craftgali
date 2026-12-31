import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CommunityPost, CommunityResponse, OwnPiecesResponse } from "@craftgali/shared/contracts";
import { CommunityPage } from "@/components/community/CommunityPage";
import { api, ApiError } from "@/lib/api";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function load(handle: string) {
  try {
    return (await api<CommunityResponse>(`/communities/${encodeURIComponent(handle)}`)).community;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function generateMetadata(props: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const c = await load((await props.params).handle);
  return c ? { title: c.name, description: c.description } : { title: "Community" };
}

export default async function Page(props: { params: Promise<{ handle: string }> }) {
  const { handle } = await props.params;
  const community = await load(handle);
  if (!community) notFound();
  const user = await currentUser();
  const v = community.viewer;

  /* Only people who may read posts ask for them: members, the artist, staff. */
  const canRead = Boolean(v && !v.banned && (v.member || v.artist || user?.staff));
  const posts = canRead
    ? (await api<{ posts: CommunityPost[] }>(`/communities/${encodeURIComponent(handle)}/posts`)).posts
    : null;
  const listings = v?.artist
    ? (await api<OwnPiecesResponse>("/me/pieces")).pieces.filter((p) => p.status === "live").map((p) => ({ id: p.id, title: p.title }))
    : [];

  return <CommunityPage community={community} posts={posts} listings={listings} />;
}
