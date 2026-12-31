import type { Metadata } from "next";
import type { PurchasesResponse } from "@craftgali/shared/contracts";
import { PurchasesList } from "@/components/marketplace/PurchasesList";
import { api } from "@/lib/api";
import { requireUser } from "@/lib/guard";

export const metadata: Metadata = { title: "Your purchases" };
export const dynamic = "force-dynamic";

export default async function PurchasesPage() {
  await requireUser("/purchases");
  const { purchases } = await api<PurchasesResponse>("/me/purchases");
  return (
    <main className="cg-inbox">
      <header className="cg-inbox__head">
        <h1 className="cg-shelf__title">Your purchases</h1>
        <p className="cg-shelf__lede">Pieces sellers have recorded as sold to you. Sell one on in Pre-Loved.</p>
      </header>
      <PurchasesList purchases={purchases} />
    </main>
  );
}
