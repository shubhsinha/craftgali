import type { Metadata } from "next";
import Link from "next/link";
import type { IssuesResponse, OwnPiecesResponse, SubscriberStats } from "@craftgali/shared/contracts";
import { NewIssueForm } from "@/components/issues/NewIssueForm";
import { SubscriberPanel } from "@/components/issues/SubscriberPanel";
import { api } from "@/lib/api";
import { requireSeller } from "@/lib/guard";

export const metadata: Metadata = { title: "Your newsletter" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await requireSeller("/sell/newsletter");
  const [stats, list, own] = await Promise.all([
    api<SubscriberStats>("/me/subscribers"),
    api<IssuesResponse>("/me/issues"),
    api<OwnPiecesResponse>("/me/pieces"),
  ]);
  const live = own.pieces.filter((p) => p.status === "live").map((p) => ({ id: p.id, title: p.title }));
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Your newsletter</h1>
      <p className="cg-shelf__lede">
        Write to people who subscribed on your storefront, listings or community. Craftgali delivers it under your name.
        {user.emailVerified ? null : <> You need a <Link href="/settings">confirmed email</Link> to send.</>}
      </p>
      <SubscriberPanel stats={stats} paused={list.paused} />
      <ul className="cg-inbox__list">
        {list.issues.map((i) => (
          <li key={i.id}>
            <Link href={`/sell/newsletter/${i.id}`} className="cg-thread">
              <span className="cg-thread__who">{i.subject}</span>
              <span>{i.status}{i.hidden ? " · hidden" : ""}</span>
            </Link>
          </li>
        ))}
      </ul>
      <h2 className="cg-section__title">New issue</h2>
      <NewIssueForm listings={live} />
    </main>
  );
}
