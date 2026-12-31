import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { EditionResponse, ReportResponse } from "@craftgali/shared/contracts";
import { EditionEditor } from "@/components/newsletter/EditionEditor";
import { api, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/guard";

export const metadata: Metadata = { title: "Edition", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  await requireUser(`/staff/newsletter/${id}`);
  try {
    const { edition } = await api<EditionResponse>(`/staff/editions/${encodeURIComponent(id)}`);
    const report = edition.status === "sent" || edition.status === "sending"
      ? (await api<ReportResponse>(`/staff/editions/${encodeURIComponent(id)}/report`)).report
      : null;
    return (
      <main className="cg-inbox">
        <Link href="/staff/newsletter" className="cg-chat__back">← Editions</Link>
        <h1 className="cg-shelf__title">Edition</h1>
        <EditionEditor edition={edition} report={report} />
      </main>
    );
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) notFound();
    throw error;
  }
}
