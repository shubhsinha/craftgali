import Link from "next/link";
import type { ResalePageResponse } from "@craftgali/shared/contracts";
import { Gallery } from "./Gallery";
import { rupees } from "./PieceCard";

/**
 * A Pre-Loved piece: sold on by the person who bought it here. The artist is
 * credited; the chat is with the reseller, who is named by first name only.
 */
export function ResalePage({ piece, resale, studio }: ResalePageResponse) {
  const story = piece.detail?.story ?? [];
  return (
    <main className="cg-listing">
      <nav className="cg-crumbs" aria-label="Breadcrumb">
        <Link href="/discover">Discover</Link>
        <span aria-hidden="true">/</span>
        <Link href="/discover/pre-loved">Pre-Loved</Link>
        <span aria-hidden="true">/</span>
        <span className="cg-crumbs__here">{piece.title}</span>
      </nav>

      <div className="cg-listing__grid">
        <div className="cg-listing__main">
          <Gallery piece={piece} />
          {story.length ? (
            <section className="cg-story">
              <h2 className="cg-eyebrow">From the artist</h2>
              {story.map((paragraph) => (
                <p key={paragraph.slice(0, 40)} className="cg-story__para">{paragraph}</p>
              ))}
            </section>
          ) : null}
        </div>

        <aside className="cg-listing__side">
          <section className="cg-panel">
            <h1 className="cg-listing__title">{piece.title}</h1>
            <p className="cg-listing__spec">{[piece.medium, piece.dimensions, piece.year].filter(Boolean).join(" · ")}</p>
            <p className="cg-listing__spec">
              Made by{" "}
              {studio ? <Link href={`/artist/${studio.handle}`}>{piece.studio.name}</Link> : piece.studio.name}
            </p>
            <div className="cg-listing__price">
              <span className="cg-listing__figure">{rupees(piece.priceInr)}</span>
              <span className="cg-listing__keeps">Pre-Loved</span>
            </div>
            <div className="cg-listing__actions">
              <Link href={`/messages?resale=${piece.id}`} className="cg-btn cg-btn--solid cg-btn--block">
                Buy Now
              </Link>
            </div>
            <div className="cg-notice cg-listing__notice">
              <p className="cg-notice__title">Never pay in advance.</p>
              <p className="cg-notice__body">
                CraftGali does not process payments and cannot recover money sent outside
                the app. See the piece, then pay on handover.
              </p>
            </div>
          </section>

          <section className="cg-panel cg-panel--stacked">
            <h2 className="cg-eyebrow">Sold on by {resale.sellerName}</h2>
            <p>
              Meet around {resale.neighbourhood}, {resale.city}
              {piece.distanceKm !== undefined ? ` · ${piece.distanceKm} km away` : ""}.
            </p>
            {resale.note ? <p className="cg-story__para">{resale.note}</p> : null}
          </section>
        </aside>
      </div>
    </main>
  );
}
