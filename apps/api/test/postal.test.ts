import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { addListing, call, signUp } from "./helpers";

/* Baner 411045; 411001 is 8.3 km away; 411014 is 14.4 km away (GeoNames centroids). */
const BANER = { lat: 18.5586, lng: 73.7794 };

async function shopAt(pincode: string | undefined, city = "pune") {
  const user = await signUp("artist");
  const handle = `pin-${randomUUID().slice(0, 8)}`;
  const res = await call("/storefronts", {
    method: "POST",
    token: user.token,
    body: { name: "Pin Studio", handle, city, neighbourhood: "Somewhere", categories: ["Art & Paintings"], ...(pincode ? { pincode } : {}) },
  });
  return { ...user, handle, res };
}

const feedAt = (p: { lat: number; lng: number }, radiusKm: number) =>
  call(`/feed?lat=${p.lat}&lng=${p.lng}&radiusKm=${radiusKm}`);

describe("pincode lookup", () => {
  it("turns a pincode into a point, an area and the nearest city", async () => {
    const res = await call("/places/pincode/411045");
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ pincode: "411045", area: "Baner", district: "Pune", citySlug: "pune" });
    expect(res.json.lat).toBeCloseTo(BANER.lat, 3);
  });

  it("is a cacheable public read", async () => {
    const res = await call("/public/places/pincode/411045");
    expect(res.status).toBe(200);
  });

  it("answers 404 for a pincode that does not exist and for nonsense", async () => {
    expect((await call("/places/pincode/999999")).status).toBe(404);
    expect((await call("/places/pincode/abc")).status).toBe(404);
  });
});

describe("shops located by pincode", () => {
  it("filters the feed by distance between pincodes", async () => {
    const near = await shopAt("411045");
    const mid = await shopAt("411001");
    const far = await shopAt("411014");
    expect(near.res.status).toBe(201);
    const ids = {
      near: await addListing(near.token),
      mid: await addListing(mid.token),
      far: await addListing(far.token),
    };

    const has = async (radius: number) => {
      const pieces = (await feedAt(BANER, radius)).json.pieces.map((p: any) => p.id);
      return { near: pieces.includes(ids.near), mid: pieces.includes(ids.mid), far: pieces.includes(ids.far) };
    };
    expect(await has(5)).toEqual({ near: true, mid: false, far: false });
    expect(await has(10)).toEqual({ near: true, mid: true, far: false });
    expect(await has(25)).toEqual({ near: true, mid: true, far: true });

    const piece = (await feedAt(BANER, 10)).json.pieces.find((p: any) => p.id === ids.mid);
    expect(piece.distanceKm).toBeCloseTo(8.3, 0);
  });

  it("falls back to the city centre when a shop gives no pincode", async () => {
    const shop = await shopAt(undefined, "pune");
    const id = await addListing(shop.token);
    const pieces = (await feedAt(BANER, 25)).json.pieces;
    expect(pieces.some((p: any) => p.id === id)).toBe(true);
  });

  it("refuses a malformed or unknown pincode", async () => {
    expect((await shopAt("12345")).res.status).toBe(400);
    expect((await shopAt("999999")).res.status).toBe(400);
  });

  it("lets the seller change the pincode from handover settings", async () => {
    const shop = await shopAt("411014");
    const id = await addListing(shop.token);
    const before = (await feedAt(BANER, 5)).json.pieces.some((p: any) => p.id === id);
    const res = await call("/me/storefront/handover", {
      method: "PATCH",
      token: shop.token,
      body: { city: "pune", neighbourhood: "Baner", pincode: "411045" },
    });
    expect(res.status).toBe(200);
    const after = (await feedAt(BANER, 5)).json.pieces.some((p: any) => p.id === id);
    expect({ before, after }).toEqual({ before: false, after: true });
  });

  it("never shows the shop's pincode to anyone", async () => {
    const shop = await shopAt("411045");
    const id = await addListing(shop.token);
    for (const path of [`/feed?lat=${BANER.lat}&lng=${BANER.lng}&radiusKm=5`, `/listings/${id}/page`, `/storefronts/${shop.handle}/page`, "/storefronts"]) {
      expect((await call(path)).text).not.toContain("411045");
    }
  });
});

describe("seller's own view", () => {
  it("shows the seller their own pincode in studio settings", async () => {
    const shop = await shopAt("411045");
    const studio = await call("/me/studio", { token: shop.token });
    expect(studio.json.shop.pincode).toBe("411045");
  });
});
