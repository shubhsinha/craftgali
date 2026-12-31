import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DISCOVER_STREAMS } from "@craftgali/shared/ui-config";
import type { Piece } from "@craftgali/shared/types";
import type { AuctionView } from "@craftgali/shared/contracts";
import { DiscoverPage } from "@/components/marketplace/DiscoverPage";
import { PieceCard } from "@/components/marketplace/PieceCard";
import { AuctionPanel } from "@/components/marketplace/AuctionPanel";
import { PieceRowActions } from "@/components/studio/PieceRowActions";

const ends = new Date(Date.now() + 2 * 86_400_000 + 3_600_000 + 30_000).toISOString();

const piece: Piece = {
  id: "33333333-3333-4333-8333-333333333333",
  slug: "going-once",
  title: "Going once",
  seed: 1,
  photoIds: [],
  priceInr: 4000,
  medium: "Oil",
  dimensions: "50 x 50 cm",
  stream: "art",
  studio: { name: "Nila Studio", handle: "nila" },
  verifiedMaker: false,
  handover: ["in-person"],
  distanceKm: 2,
  auction: { id: "a1", endsAt: ends, stepInr: 50, currentInr: 1050, bids: 2 },
};

const view: AuctionView = {
  id: "a1",
  listingId: piece.id,
  status: "live",
  endsAt: ends,
  startInr: 1000,
  stepInr: 50,
  currentInr: 1050,
  bids: 2,
  minimumInr: 1100,
  leading: false,
  won: false,
  threadId: null,
};

describe("Auctions", () => {
  it("is a working tab with a count", () => {
    const html = renderToStaticMarkup(
      <DiscoverPage
        stream={DISCOVER_STREAMS.find((s) => s.id === "auctions")!}
        pieces={[piece]}
        counts={{ art: 0, decor: 0, featured: 0, "pre-loved": 0, auctions: 6 }}
        place={{ city: "Mumbai", radiusKm: 25 }}
        saved={[]}
        page={0}
        hasMore={false}
      />,
    );
    expect(html).toContain('href="/discover/auctions">Auctions · 6</a>');
    expect(html).toContain("Going once");
  });

  it("shows the current bid and time left on the card, and asks for a bid", () => {
    const html = renderToStaticMarkup(<PieceCard piece={piece} />);
    expect(html).toContain("₹1,050");
    expect(html).toContain("2 bids");
    expect(html).toContain("2d 1h left");
    expect(html).toMatch(/href="\/listing\/33333333-3333-4333-8333-333333333333"[^>]*>Bid</);
    expect(html).not.toContain("₹4,000");
  });

  it("offers the next minimum bid on the listing", () => {
    const html = renderToStaticMarkup(<AuctionPanel auction={view} signedIn />);
    expect(html).toContain("Current bid");
    expect(html).toContain("₹1,050");
    expect(html).toContain('min="1100"');
    expect(html).toContain('step="50"');
    expect(html).toContain("Place bid");
  });

  it("tells the leader, the winner, and signed-out visitors where they stand", () => {
    expect(renderToStaticMarkup(<AuctionPanel auction={{ ...view, leading: true }} signedIn />)).toContain("You hold the top bid");
    const won = renderToStaticMarkup(
      <AuctionPanel auction={{ ...view, status: "ended", won: true, threadId: "t1" }} signedIn />,
    );
    expect(won).toContain("You won");
    expect(won).toContain('href="/messages/t1"');
    expect(won).not.toContain("Place bid");
    const out = renderToStaticMarkup(<AuctionPanel auction={view} signedIn={false} />);
    expect(out).toContain("Sign in to bid");
    expect(out).not.toContain("Place bid");
  });

  it("lets a seller put a live piece up for auction", () => {
    const html = renderToStaticMarkup(<PieceRowActions id={piece.id} status="live" askingInr={4000} />);
    expect(html).toContain("Auction");
  });
});
