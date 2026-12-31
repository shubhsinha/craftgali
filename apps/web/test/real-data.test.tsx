import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DISCOVER_STREAMS } from "@craftgali/shared/ui-config";
import type { Piece, Studio } from "@craftgali/shared/types";
import { DiscoverPage } from "@/components/marketplace/DiscoverPage";
import { ListingPage } from "@/components/marketplace/ListingPage";
import { SafetyCard } from "@/components/marketplace/SafetyCard";
import { StudioDashboard } from "@/components/studio/StudioDashboard";

/* Pages render what the API sent, never the design comps. "anaya" is a handle
   that exists in sample-data.ts, so a lookup there would leak comp figures. */

const piece: Piece = {
  id: "00000000-0000-4000-8000-000000000002",
  slug: "rain",
  title: "Rain on Baner Road",
  seed: 2,
  photoIds: ["p2"],
  priceInr: 2000,
  medium: "Oil",
  dimensions: "40 x 40 cm",
  stream: "art",
  distanceKm: 1,
  citySlug: "pune",
  studio: { name: "Real Anaya", handle: "anaya" },
  verifiedMaker: false,
  handover: ["in-person"],
};

const studio: Studio & { id: string } = {
  id: "s1",
  handle: "anaya",
  name: "Real Anaya",
  artist: "Anaya Real",
  shortName: "Anaya",
  city: "Pune",
  neighbourhood: "Baner",
  discipline: "Art & Paintings",
  skin: "indigo",
  seed: 1,
  verifiedMaker: false,
  stats: { live: 3, sold: 2, repliesIn: "" },
};

describe("listing page", () => {
  it("shows the maker and siblings the API sent, not the comp studio", () => {
    const other = { ...piece, id: "00000000-0000-4000-8000-000000000003", title: "Second real piece" };
    const html = renderToStaticMarkup(
      <ListingPage piece={piece} rating={{ count: 0, rating: null }} reviews={[]} studio={studio} more={[other]} />,
    );
    expect(html).toContain("Real Anaya");
    expect(html).toContain("2 sold");
    expect(html).toContain("Second real piece");
    expect(html).not.toContain("Anaya Deshpande"); /* the comp's artist name */
    expect(html).not.toContain("Wet Tarmac"); /* a comp piece by the same handle */
  });
});

describe("studio dashboard", () => {
  it("shows the seller's own counts and none of the comp figures", () => {
    const html = renderToStaticMarkup(
      <StudioDashboard
        name="Anaya Real"
        handle="anaya"
        liveCount={3}
        slots={5}
        stats={{ saves: 7, conversations: 4, awaitingReply: 2, sold: 2 }}
      />,
    );
    expect(html).toContain("<strong>3</strong> live right now");
    expect(html).toMatch(/>7<\/dt>/);
    expect(html).toContain("2 buyers are waiting");
    for (const fake of ["31", "1,284", "Wet Tarmac", "Rhea M.", "Diamond founding seller", "monsoon painting pune"]) {
      expect(html).not.toContain(fake);
    }
  });
});

describe("discover counts", () => {
  it("labels the tabs with the counts the API sent", () => {
    const html = renderToStaticMarkup(
      <DiscoverPage
        stream={DISCOVER_STREAMS.find((s) => s.id === "art")!}
        pieces={[piece]}
        counts={{ art: 12, decor: 5, featured: 0, "pre-loved": 0, auctions: 0 }}
        place={{ city: "Pune", radiusKm: 25 }}
        saved={[]}
        page={0}
        hasMore={false}
      />,
    );
    expect(html).toContain("Art &amp; Paintings · 12");
    expect(html).toContain("Handmade Decor · 5");
    expect(html).toContain("Everything · 17");
    expect(html).not.toContain("4,206");
  });
});

describe("safety card", () => {
  it("states no invented zone count", () => {
    expect(renderToStaticMarkup(<SafetyCard />)).not.toContain("142");
  });
});

describe("landing page", () => {
  it("shows the pieces, studios and counts it was given", async () => {
    const { LandingPage } = await import("@/components/marketing/LandingPage");
    const { cityBySlug } = await import("@craftgali/shared/cities");
    const city = cityBySlug("pune")!;
    const html = renderToStaticMarkup(
      <LandingPage
        stream="art"
        place={{ city, point: { lat: city.lat, lng: city.lng }, radiusKm: 25, detected: false } as any}
        pieces={[piece]}
        studios={[studio]}
        totalStudios={12}
      />,
    );
    expect(html).toContain("Rain on Baner Road");
    expect(html).toContain("Real Anaya");
    expect(html).toContain("See all 12 studios");
    expect(html).toContain("12 claimed");
    for (const fake of ["Meera", "1,416", "1,153", "Monsoon Serenade"]) expect(html).not.toContain(fake);
  });
});

describe("featured tab", () => {
  it("is in the rail with its own count", () => {
    const html = renderToStaticMarkup(
      <DiscoverPage
        stream={DISCOVER_STREAMS.find((s) => s.id === "featured")!}
        pieces={[piece]}
        counts={{ art: 12, decor: 5, featured: 3, "pre-loved": 0, auctions: 0 }}
        place={{ city: "Pune", radiusKm: 25 }}
        saved={[]}
        page={0}
        hasMore={false}
      />,
    );
    expect(html).toContain('href="/discover/featured">Featured · 3</a>');
    expect(html).toContain("Rain on Baner Road");
  });
});
