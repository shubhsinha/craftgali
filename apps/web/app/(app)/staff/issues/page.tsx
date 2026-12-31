import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/guard";

export const metadata: Metadata = { title: "First issues to review", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireUser("/staff/issues");
  let issues: { id: string; subject: string; shopName: string; handle: string }[];
  try {
    issues = (await api<{ issues: typeof issues }>("/staff/issues")).issues;
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) notFound();
    throw error;
  }
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">First issues to review</h1>
      {issues.length === 0 ? <p className="cg-empty">Nothing waiting.</p> : (
        <ul className="cg-inbox__list">
          {issues.map((i) => (
            <li key={i.id}><Link href={`/staff/issues/${i.id}`} className="cg-thread"><span className="cg-thread__who">{i.shopName}</span><span>{i.subject}</span></Link></li>
          ))}
        </ul>
      )}
    </main>
  );
}
