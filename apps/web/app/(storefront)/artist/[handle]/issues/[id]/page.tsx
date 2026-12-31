import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { PublicIssueResponse } from "@craftgali/shared/contracts";
import { PublicIssue } from "@/components/issues/PublicIssue";
import { api, ApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

async function load(handle: string, id: string) {
  try {
    return (await api<PublicIssueResponse>(`/artists/${encodeURIComponent(handle)}/issues/${encodeURIComponent(id)}`, { publicWhenAnonymous: true })).issue;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function generateMetadata(props: { params: Promise<{ handle: string; id: string }> }): Promise<Metadata> {
  const { handle, id } = await props.params;
  const issue = await load(handle, id);
  return { title: issue ? `${issue.subject} · ${issue.shopName}` : "Newsletter" };
}

export default async function Page(props: { params: Promise<{ handle: string; id: string }> }) {
  const { handle, id } = await props.params;
  const issue = await load(handle, id);
  if (!issue) notFound();
  return <PublicIssue issue={issue} />;
}
