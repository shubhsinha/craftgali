import type { Metadata } from "next";
import type { StudioResponse } from "@craftgali/shared/contracts";
import { FREE_SLOTS } from "@craftgali/shared/plans";
import { StudioDashboard } from "@/components/studio/StudioDashboard";
import { StudioFirstRun } from "@/components/studio/StudioFirstRun";
import { api } from "@/lib/api";
import { requireSeller } from "@/lib/guard";

export const metadata: Metadata = { title: "Studio" };

export default async function Page() {
  const user = await requireSeller("/sell");
  const { studio, live, sold, liveCount, stats } = await api<StudioResponse>("/me/studio");

  /* A shop with an empty shelf gets the first-run view instead of a dashboard of zeros. */
  if (!live.length && !sold.length) {
    return <StudioFirstRun name={user.fullName} studio={studio} />;
  }

  return (
    <StudioDashboard name={user.fullName} handle={user.handle} liveCount={liveCount} slots={FREE_SLOTS} stats={stats} />
  );
}
