import Link from "next/link";
import type { Purchase } from "@craftgali/shared/contracts";
import { rupees } from "./PieceCard";
import { RelistForm, ResaleStatusForm } from "./RelistForm";

/**
 * What the viewer bought here — recorded by the seller when they marked the
 * piece sold — and, for each, the way to sell it on in Pre-Loved.
 */
export function PurchasesList({ purchases }: { purchases: Purchase[] }) {
  if (!purchases.length) {
    return (
      <p className="cg-feed__awaiting">
        Nothing yet. When a seller marks a piece sold to your email, it appears here,
        and you can sell it on in Pre-Loved.
      </p>
    );
  }
  return (
    <ul className="cg-purchases">
      {purchases.map((p) => (
        <li key={p.id} className="cg-card cg-purchase">
          <h2 className="cg-purchase__title">{p.title}</h2>
          <p className="cg-purchase__meta">From {p.shopName}</p>
          {p.resale?.status === "live" ? (
            <>
              <p>
                In Pre-Loved at {rupees(p.resale.priceInr)} ·{" "}
                <Link href={`/pre-loved/${p.resale.id}`}>See the listing</Link>
              </p>
              <ResaleStatusForm id={p.resale.id} />
            </>
          ) : p.resale?.status === "sold" ? (
            <p>Sold on in Pre-Loved for {rupees(p.resale.priceInr)}.</p>
          ) : (
            <details>
              <summary>Sell it on</summary>
              <RelistForm listingId={p.id} />
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
