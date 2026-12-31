import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { StorefrontPageResponse } from "@craftgali/shared/contracts";
import { ArtistSubscribe } from "@/components/issues/ArtistSubscribe";
import { api, ApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  return { title: `Newsletter · @${(await props.params).handle}` };
}

/* F-28: the artist's past issues, with a subscribe form. */
export default async function Page(props: { params: Promise<{ handle: string }> }) {
  const { handle } = await props.params;
  let shopName: string;
  try {
    shopName = (await api<StorefrontPageResponse>(`/storefronts/${encodeURIComponent(handle)}/page`, { publicWhenAnonymous: true })).studio.name;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { issues } = await api<{ issues: { id: string; subject: string; sentAt: string }[] }>(
    `/artists/${encodeURIComponent(handle)}/issues`,
    { publicWhenAnonymous: true },
  );
  return (
    <main className="cg-community">
      <p className="cg-eyebrow"><Link href={`/artist/${handle}`}>{shopName}</Link></p>
      <h1 className="cg-shelf__title">{shopName}&rsquo;s newsletter</h1>
      <ArtistSubscribe handle={handle} shopName={shopName} source="archive" />
      {issues.length ? (
        <ul className="cg-inbox__list">
          {issues.map((i) => (
            <li key={i.id}>
              <Link href={`/artist/${handle}/issues/${i.id}`} className="cg-thread">
                <span className="cg-thread__who">{i.subject}</span>
                <span>{new Date(i.sentAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="cg-empty">No past issues yet.</p>}
    </main>
  );
}
