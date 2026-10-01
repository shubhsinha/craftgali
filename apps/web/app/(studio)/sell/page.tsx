import type { Metadata } from "next";
import type { StudioResponse } from "@craftgali/shared/contracts";
import { shelfFor } from "@craftgali/shared/sample-data";
import { StudioDashboard } from "@/components/studio/StudioDashboard";
import { StudioFirstRun } from "@/components/studio/StudioFirstRun";
import { api } from "@/lib/api";
import { requireSeller } from "@/lib/guard";

export const metadata: Metadata = { title: "Studio" };

export default async function Page() {
  const user = await requireSeller("/sell");
  const { studio, live: ownLive, sold: ownSold } = await api<StudioResponse>("/me/studio");

  /* The dashboard is built around a shop that has stock, traffic and offers.
     A shop with an empty shelf gets the first-run view instead, rather than
     being shown figures that belong to somebody else. */
  const comp = shelfFor(user.handle);
  const live = [...ownLive, ...comp.live];
  const sold = [...ownSold, ...comp.sold];

  if (!live.length && !sold.length) {
    return <StudioFirstRun name={user.fullName} studio={studio} />;
  }

  return <StudioDashboard name={user.fullName} handle={user.handle} />;
}
