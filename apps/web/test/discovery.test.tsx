import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DISCOVER_STREAMS } from "@craftgali/shared/ui-config";
import type { Piece, Studio } from "@craftgali/shared/types";
import { DiscoverPage } from "@/components/marketplace/DiscoverPage";
import { LandingPage } from "@/components/marketing/LandingPage";
import { CITIES } from "@craftgali/shared/cities";

const counts = { art: 3, decor: 1, featured: 0, "pre-loved": 0, auctions: 0 };
const art = DISCOVER_STREAMS.find((s) => s.id === "art")!;

const piece: Piece = {
  id: "44444444-4444-4444-8444-444444444444",
  slug: "small-study",
  title: "Small study",
  seed: 1,
  photoIds: [],
  priceInr: 450,
  medium: "Ink",
  dimensions: "10 x 10 cm",
  stream: "art",
  studio: { name: "Nila Studio", handle: "nila" },
  verifiedMaker: false,
  handover: ["in-person"],
  distanceKm: 1,
};

const render = (maxPrice?: number) =>
  renderToStaticMarkup(
    <DiscoverPage stream={art} pieces={[piece]} counts={counts} place={{ city: "Pune", radiusKm: 25 }}
      saved={[]} page={0} hasMore maxPrice={maxPrice} />,
  );

describe("F-08 Under-X and Affordable Art tags", () => {
  it("offers the three tags as links the API filters", () => {
    const html = render();
    expect(html).toContain('href="/discover/art?max=500"');
    expect(html).toContain("Under ₹500");
    expect(html).toContain('href="/discover/art?max=2000"');
    expect(html).toContain("Under ₹2,000");
    expect(html).toContain('href="/discover/art?max=3000"');
    expect(html).toContain("Affordable Art");
  });

  it("marks the active tag, says so in the heading line, and keeps it when paging", () => {
    const html = render(500);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Under ₹500</);
    expect(html).toContain("under ₹500");
    expect(html).toContain("max=500&amp;page=1");
  });
});

const studio: Studio & { id: string } = {
  id: "s1",
  handle: "nila",
  name: "Nila Studio",
  artist: "Nila Rao",
  shortName: "Nila",
  city: "Pune",
  citySlug: "pune",
  neighbourhood: "Baner",
} as Studio & { id: string };

describe("F-09 Local Artist of the Week", () => {
  const place = { city: CITIES.find((c) => c.slug === "pune")!, radiusKm: 25, precise: false, point: { lat: 18.52, lng: 73.85 } };

  it("shows the week's artist from data, with their pieces", () => {
    const html = renderToStaticMarkup(
      <LandingPage place={place as any} pieces={[]} studios={[]} totalStudios={1}
        spotlight={{ weekOf: "2026-12-28", studio, pieces: [piece] }} />,
    );
    expect(html).toContain("Local Artist of the Week");
    expect(html).toContain("Nila Studio");
    expect(html).toContain("Baner");
    expect(html).toContain("Small study");
    expect(html).toContain('href="/artist/nila"');
  });

  it("falls back to the invitation when nobody qualifies", () => {
    const html = renderToStaticMarkup(
      <LandingPage place={place as any} pieces={[]} studios={[]} totalStudios={0} spotlight={null} />,
    );
    expect(html).not.toContain("Local Artist of the Week");
    expect(html).toContain("Share Your Art Globally");
  });
});
