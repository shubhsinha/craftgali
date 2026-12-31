import type { Metadata } from "next";
import Link from "next/link";
import { cityBySlug } from "@craftgali/shared/cities";
import { NewsletterSignup } from "@/components/newsletter/NewsletterSignup";
import { api } from "@/lib/api";

export const metadata: Metadata = { title: "Past editions" };
export const dynamic = "force-dynamic";

/* F-15: every sent edition has a public page. */
export default async function Page() {
  const { editions } = await api<{ editions: { id: string; city: string; weekOf: string }[] }>("/newsletter/archive", { publicWhenAnonymous: true });
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Past editions</h1>
      {editions.length ? (
        <ul className="cg-inbox__list">
          {editions.map((e) => (
            <li key={e.id}>
              <Link href={`/newsletter/archive/${e.id}`} className="cg-thread">
                <span className="cg-thread__who">{cityBySlug(e.city)?.name ?? e.city}</span>
                <span>Week of {e.weekOf}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="cg-empty">No editions yet.</p>}
      <h2 className="cg-section__title">Get the next one</h2>
      <NewsletterSignup source="archive" />
    </main>
  );
}
