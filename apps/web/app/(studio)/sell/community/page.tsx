import type { Metadata } from "next";
import Link from "next/link";
import type { CommunityMember, CommunityResponse } from "@craftgali/shared/contracts";
import { CommunitySettings, CreateCommunityForm } from "@/components/community/CommunitySettings";
import { api, ApiError } from "@/lib/api";
import { requireSeller } from "@/lib/guard";

export const metadata: Metadata = { title: "Your community" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await requireSeller("/sell/community");
  let members: CommunityMember[] | null = null;
  try {
    members = (await api<{ members: CommunityMember[] }>("/me/community/members")).members;
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  }

  if (!members) {
    return (
      <main className="cg-inbox">
        <h1 className="cg-shelf__title">Open a community</h1>
        <p className="cg-shelf__lede">
          A members&rsquo; space on your storefront for work in progress and studio news. You post; members comment and react.
          You need a confirmed email{user.emailVerified ? " (done)" : <> (<Link href="/settings">confirm it in Settings</Link>)</>} and at least one live piece.
        </p>
        <CreateCommunityForm />
      </main>
    );
  }

  const { community } = await api<CommunityResponse>(`/communities/${encodeURIComponent(user.handle)}`);
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">{community.name}</h1>
      <Link href={`/community/${user.handle}`} className="cg-chat__back">Open the community →</Link>
      <CommunitySettings community={community} members={members} />
    </main>
  );
}
