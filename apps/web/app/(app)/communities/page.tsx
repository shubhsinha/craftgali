import type { Metadata } from "next";
import Link from "next/link";
import type { CommunitySummary } from "@craftgali/shared/contracts";
import { api } from "@/lib/api";
import { communityPhotoUrl } from "@/lib/media";

export const metadata: Metadata = { title: "Artist communities" };
export const dynamic = "force-dynamic";

/* Quiet communities (no artist post in 90 days) drop out of this list. */
export default async function Page() {
  const { communities } = await api<{ communities: CommunitySummary[] }>("/communities", { auth: false });
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Artist communities</h1>
      <p className="cg-shelf__lede">Follow work in progress, studio notes and new pieces, straight from the artists.</p>
      {communities.length === 0 ? <p className="cg-empty">No communities yet.</p> : (
        <ul className="cg-community-list">
          {communities.map((c) => (
            <li key={c.handle}>
              <Link href={`/community/${c.handle}`} className="cg-thread">
                {c.coverId ? <img src={communityPhotoUrl(c.coverId)} alt="" width={72} height={48} /> : null}
                <span className="cg-thread__who">{c.name}</span>
                <span>{c.memberCount} {c.memberCount === 1 ? "member" : "members"} · {c.description}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
