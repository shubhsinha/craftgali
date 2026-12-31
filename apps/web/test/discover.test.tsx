import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DISCOVER_STREAMS } from "@craftgali/shared/ui-config";
import type { Piece } from "@craftgali/shared/types";
import { DiscoverPage } from "@/components/marketplace/DiscoverPage";
import { ListingPage } from "@/components/marketplace/ListingPage";

const art = DISCOVER_STREAMS.find((s) => s.id === "art")!;

/* A real listing as the API sends it: unverified (no verification flow exists), 0.5 km away. */
const realPiece: Piece = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "monsoon",
  title: "Monsoon over Bandra",
  seed: 1,
  photoIds: ["p1"],
  priceInr: 1500,
  medium: "Acrylic on canvas",
  dimensions: "30 x 40 cm",
  stream: "art",
  distanceKm: 0.5,
  citySlug: "mumbai",
  studio: { name: "Test Studio", handle: "test-studio" },
  verifiedMaker: false,
  handover: ["in-person"],
};

function render(pieces: Piece[]) {
  return renderToStaticMarkup(
    <DiscoverPage stream={art} pieces={pieces} counts={{ art: pieces.length, decor: 0, featured: 0, "pre-loved": 0, auctions: 0 }} place={{ city: "Mumbai", radiusKm: 25 }} saved={[]} page={0} hasMore={false} />,
  );
}

describe("F-04 discover feed", () => {
  it("shows a nearby real listing with the default filters", () => {
    expect(render([realPiece])).toContain("Monsoon over Bandra");
  });
});

describe("F-05 Buy Now", () => {
  const buyNow = new RegExp(`<a[^>]*href="/messages\\?about=${realPiece.id}"[^>]*>\\s*Buy Now\\s*</a>`);

  it("is the chat button on a piece card", () => {
    expect(render([realPiece])).toMatch(buyNow);
  });

  it("is the main button on the listing page", () => {
    const html = renderToStaticMarkup(<ListingPage piece={realPiece} rating={{ count: 0, rating: 0 }} reviews={[]} />);
    expect(html).toMatch(buyNow);
  });
});

describe("F-04 tab names", () => {
  it("uses the PRD's names for the two streams", () => {
    const html = render([realPiece]);
    expect(html).toContain("Art &amp; Paintings");
    expect(html).toContain("Handmade Decor");
    expect(html).not.toContain("Paintings &amp; Canvas");
    expect(html).not.toContain("Handcrafted Objects");
  });
});
