import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DISCOVER_STREAMS } from "@craftgali/shared/ui-config";
import type { Piece } from "@craftgali/shared/types";
import { DiscoverPage } from "@/components/marketplace/DiscoverPage";
import { PieceCard } from "@/components/marketplace/PieceCard";
import { ResalePage } from "@/components/marketplace/ResalePage";
import { PurchasesList } from "@/components/marketplace/PurchasesList";

const resale: Piece = {
  id: "11111111-1111-4111-8111-111111111111",
  resaleOf: "22222222-2222-4222-8222-222222222222",
  slug: "second-life",
  title: "Second life",
  seed: 1,
  photoIds: [],
  priceInr: 2500,
  medium: "Acrylic",
  dimensions: "30 x 40 cm",
  stream: "art",
  studio: { name: "Nila Studio", handle: "nila" },
  verifiedMaker: false,
  handover: ["in-person"],
  badges: ["Pre-Loved"],
  distanceKm: 3.2,
};

const counts = { art: 0, decor: 0, featured: 0, "pre-loved": 4, auctions: 0 };

describe("Pre-Loved", () => {
  it("is a working tab with a count, not a placeholder", () => {
    const html = renderToStaticMarkup(
      <DiscoverPage
        stream={DISCOVER_STREAMS.find((s) => s.id === "pre-loved")!}
        pieces={[resale]}
        counts={counts}
        place={{ city: "Mumbai", radiusKm: 25 }}
        saved={[]}
        page={0}
        hasMore={false}
      />,
    );
    expect(html).toContain('href="/discover/pre-loved">Pre-Loved · 4</a>');
    expect(html).toContain("Second life");
    expect(html).not.toContain("Nothing is listed here yet");
  });

  it("links a resale card to its own page and chats with the reseller", () => {
    const html = renderToStaticMarkup(<PieceCard piece={resale} savable />);
    expect(html).toContain(`href="/pre-loved/${resale.id}"`);
    expect(html).toContain(`href="/messages?resale=${resale.id}"`);
    expect(html).not.toContain("/listing/");
    expect(html).toContain("Pre-Loved");
    /* A resale has no listing row to save against. */
    expect(html).not.toContain("cg-save");
  });

  it("renders the resale page with the reseller and the artist credited", () => {
    const html = renderToStaticMarkup(
      <ResalePage
        piece={resale}
        resale={{ sellerName: "Priya", neighbourhood: "Khar West", city: "Mumbai", note: "Framed last year." }}
        studio={null}
      />,
    );
    expect(html).toContain("Second life");
    expect(html).toContain("Sold on by Priya");
    expect(html).toContain("Khar West, Mumbai");
    expect(html).toContain("Framed last year.");
    expect(html).toContain("Made by Nila Studio");
    expect(html).toContain(`href="/messages?resale=${resale.id}"`);
  });

  it("lets a buyer relist a purchase, or shows its resale", () => {
    const html = renderToStaticMarkup(
      <PurchasesList
        purchases={[
          { id: "a", title: "Bought one", photoIds: [], shopName: "Nila Studio", boughtAt: "2026-12-01T00:00:00Z", resale: null },
          { id: "b", title: "Relisted one", photoIds: [], shopName: "Nila Studio", boughtAt: "2026-12-01T00:00:00Z", resale: { id: "r1", status: "live", priceInr: 3000 } },
        ]}
      />,
    );
    expect(html).toContain("Bought one");
    expect(html).toContain('name="listingId" value="a"');
    expect(html).toContain("Relisted one");
    expect(html).toContain("₹3,000");
    expect(html).toContain('href="/pre-loved/r1"');
  });
});
