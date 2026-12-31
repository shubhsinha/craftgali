import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { EditionsResponse } from "@craftgali/shared/contracts";
import { DraftEditionForm } from "@/components/newsletter/DraftEditionForm";
import { api, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/guard";

export const metadata: Metadata = { title: "Newsletter editions", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireUser("/staff/newsletter");
  let data: EditionsResponse;
  try {
    data = await api<EditionsResponse>("/staff/editions");
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) notFound();
    throw error;
  }
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Newsletter editions</h1>
      <DraftEditionForm />
      <ul className="cg-inbox__list">
        {data.editions.map((e) => (
          <li key={e.id}>
            <Link href={`/staff/newsletter/${e.id}`} className="cg-thread">
              <span className="cg-thread__who">{e.city} · week of {e.weekOf}</span>
              <span>{e.status} · {e.pieces} pieces</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
