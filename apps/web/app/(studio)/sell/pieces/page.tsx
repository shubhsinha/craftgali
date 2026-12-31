import type { Metadata } from "next";
import Link from "next/link";
import { PieceRowActions } from "@/components/studio/PieceRowActions";
import { FREE_SLOTS } from "@craftgali/shared/plans";
import { requireSeller } from "@/lib/guard";
import type { OwnPiecesResponse } from "@craftgali/shared/contracts";
import { api } from "@/lib/api";
import { HandoverPanel } from "@/components/studio/HandoverPanel";
import { pieceImage } from "@/lib/media";
import { rupees } from "@/components/marketplace/PieceCard";

export const metadata: Metadata = { title: "Pieces" };

const LABEL: Record<string, string> = {
  live: "Live",
  sold: "Sold",
  draft: "Draft",
  archived: "Archived",
};

export default async function Page(
  props: {
    searchParams: Promise<{ added?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  await requireSeller("/sell/pieces");
  /* Save counts only. The API has no call that would hand a seller the
     names, and that is deliberate. §5.1 */
  const { pieces, saves, shop } = await api<OwnPiecesResponse>("/me/pieces");

  const live = pieces.filter((p) => p.status === "live");
  const rest = pieces.filter((p) => p.status !== "live");
  const left = Math.max(0, FREE_SLOTS - live.length);

  return (
    <main className="cg-shelf">
      <header className="cg-shelf__head">
        <div>
          <h1 className="cg-shelf__title">Your pieces</h1>
          <p className="cg-shelf__lede">
            {live.length} live of {FREE_SLOTS} free slots
            {left > 0 ? ` · ${left} open` : " · all full"}. Slots count pieces that are
            live at once, not pieces you have ever uploaded.
          </p>
        </div>
        {left > 0 ? (
          <Link href="/sell/pieces/new" className="cg-btn cg-btn--solid">
            List a piece
          </Link>
        ) : (
          <span className="cg-btn cg-btn--outline" aria-disabled="true">
            All slots full
          </span>
        )}
      </header>

      {!shop.citySlug ? (
        <HandoverPanel tone="alert" city={shop.citySlug} neighbourhood={shop.neighbourhood} />
      ) : null}

      {searchParams.added ? (
        <p className="cg-form__done" role="status">
          Listed. It is live on your storefront and in the feed now.
        </p>
      ) : null}

      {!pieces.length ? (
        <div className="cg-shelf__empty">
          <p className="cg-shelf__emptylead">Nothing on the shelf yet.</p>
          <p className="cg-shelf__emptybody">
            Your storefront is open and the link works — it just has nothing in it. One
            good photograph and a price is enough to start.
          </p>
          <Link href="/sell/pieces/new" className="cg-btn cg-btn--solid">
            List your first piece
          </Link>
        </div>
      ) : (
        <>
          <ul className="cg-shelf__list">
            {live.map((piece) => (
              <Row key={piece.id} piece={piece} saves={saves[piece.id] ?? 0} />
            ))}
          </ul>

          {rest.length ? (
            <>
              <h2 className="cg-eyebrow cg-shelf__section">Sold and archived</h2>
              <ul className="cg-shelf__list">
                {rest.map((piece) => (
                  <Row key={piece.id} piece={piece} saves={saves[piece.id] ?? 0} />
                ))}
              </ul>
            </>
          ) : null}
        </>
      )}
    </main>
  );
}

function Row({
  piece,
  saves,
}: {
  piece: OwnPiecesResponse["pieces"][number];
  saves: number;
}) {
  const sold = piece.status === "sold";

  return (
    <li className={`cg-shelfrow ${sold ? "cg-shelfrow--sold" : ""}`}>
      <Link href={`/listing/${piece.id}`} className="cg-shelfrow__shot">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pieceImage(piece, 200, 200)} alt={piece.title} loading="lazy" />
      </Link>

      <div className="cg-shelfrow__body">
        <Link href={`/listing/${piece.id}`} className="cg-shelfrow__title">
          {piece.title}
        </Link>
        <p className="cg-shelfrow__meta">
          {[piece.medium, piece.dimensions, piece.year].filter(Boolean).join(" · ")}
        </p>
        <p className="cg-shelfrow__price">
          {sold && piece.soldForInr ? `Sold for ${rupees(piece.soldForInr)}` : rupees(piece.priceInr)}
          {saves > 0 ? (
            <span className="cg-shelfrow__saves">
              · saved by {saves} {saves === 1 ? "person" : "people"}
            </span>
          ) : null}
        </p>
      </div>

      <div className="cg-shelfrow__side">
        <span className={`cg-badge ${piece.status === "live" ? "cg-badge--solid" : ""}`}>
          {LABEL[piece.status] ?? piece.status}
        </span>

        <PieceRowActions id={piece.id} status={piece.status} askingInr={piece.priceInr} auction={piece.auction} />
      </div>
    </li>
  );
}
