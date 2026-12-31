import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { IssueResponse } from "@craftgali/shared/contracts";
import { ReviewIssue } from "@/components/issues/ReviewIssue";
import { api, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/guard";

export const metadata: Metadata = { title: "Review issue", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  await requireUser(`/staff/issues/${id}`);
  let issue: IssueResponse["issue"];
  try {
    issue = (await api<IssueResponse>(`/staff/issues/${encodeURIComponent(id)}`)).issue;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) notFound();
    throw error;
  }
  return (
    <main className="cg-inbox">
      <Link href="/staff/issues" className="cg-chat__back">← Queue</Link>
      <h1 className="cg-shelf__title">{issue.subject}</h1>
      {issue.held ? <p className="cg-notice">Seems to contain a phone number or address.</p> : null}
      <iframe className="cg-issue__preview" title="Preview" srcDoc={issue.preview.html} sandbox="" />
      {issue.status === "review" ? <ReviewIssue id={issue.id} /> : <p>Status: {issue.status}</p>}
    </main>
  );
}
