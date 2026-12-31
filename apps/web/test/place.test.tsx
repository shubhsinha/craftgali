import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cityBySlug } from "@craftgali/shared/cities";

let cookie: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "cg_place" && cookie ? { value: cookie } : undefined) }),
}));

const { readPlace } = await import("@/lib/place");
const { CityPicker } = await import("@/components/shell/CityPicker");

describe("place from a pincode", () => {
  beforeEach(() => (cookie = undefined));

  it("reads the pincode and its point back from the cookie", async () => {
    cookie = encodeURIComponent(JSON.stringify({ c: "pune", r: 10, lat: 18.56, lng: 73.78, p: "411045" }));
    const place = await readPlace();
    expect(place).toMatchObject({ pincode: "411045", radiusKm: 10, point: { lat: 18.56, lng: 73.78 } });
    expect(place.city.slug).toBe("pune");
  });

  it("ignores a malformed pincode", async () => {
    cookie = encodeURIComponent(JSON.stringify({ c: "pune", r: 10, p: "12ab" }));
    expect((await readPlace()).pincode).toBeUndefined();
  });

  it("labels the picker with the pincode when one is set", () => {
    const html = renderToStaticMarkup(
      <CityPicker city={cityBySlug("pune")!} radiusKm={10} precise pincode="411045" />,
    );
    expect(html).toContain("411045");
  });
});
