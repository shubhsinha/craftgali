import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { IssueReport, IssueResponse, OwnPiecesResponse } from "@craftgali/shared/contracts";
import { IssueEditor } from "@/components/issues/IssueEditor";
import { api, ApiError } from "@/lib/api";
import { requireSeller } from "@/lib/guard";

export const metadata: Metadata = { title: "Issue" };
export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  await requireSeller(`/sell/newsletter/${id}`);
  let issue: IssueResponse["issue"];
  try {
    issue = (await api<IssueResponse>(`/me/issues/${encodeURIComponent(id)}`)).issue;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const [own, report] = await Promise.all([
    api<OwnPiecesResponse>("/me/pieces"),
    issue.status === "sent" ? api<{ report: IssueReport }>(`/me/issues/${encodeURIComponent(id)}/report`).then((r) => r.report) : null,
  ]);
  const live = own.pieces.filter((p) => p.status === "live").map((p) => ({ id: p.id, title: p.title }));
  return (
    <main className="cg-inbox">
      <Link href="/sell/newsletter" className="cg-chat__back">← Your newsletter</Link>
      <h1 className="cg-shelf__title">{issue.subject}</h1>
      <IssueEditor issue={issue} listings={live} report={report} />
    </main>
  );
}
