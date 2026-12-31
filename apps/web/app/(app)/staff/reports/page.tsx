import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReportsResponse } from "@craftgali/shared/contracts";
import { ReportQueue } from "@/components/community/ReportQueue";
import { api, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/guard";

export const metadata: Metadata = { title: "Reports", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireUser("/staff/reports");
  let data: ReportsResponse;
  try {
    data = await api<ReportsResponse>("/staff/reports");
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) notFound();
    throw error;
  }
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Reports</h1>
      <p className="cg-shelf__lede">Acknowledge within 24 hours, resolve within 7 days.</p>
      <ReportQueue data={data} />
    </main>
  );
}
