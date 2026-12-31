import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ArchivedEditionView } from "@craftgali/shared/contracts";
import { ArchivedEdition } from "@/components/newsletter/ArchivedEdition";
import { api, ApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

async function load(id: string) {
  try {
    return (await api<{ edition: ArchivedEditionView }>(`/newsletter/archive/${encodeURIComponent(id)}`, { publicWhenAnonymous: true })).edition;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const e = await load((await props.params).id);
  return { title: e?.subject ?? "Past edition" };
}

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const e = await load((await props.params).id);
  if (!e) notFound();
  return <ArchivedEdition edition={e} />;
}
