import { describe, expect, it } from "vitest";
import { query } from "../src/db";
import { addListing, call, openShop } from "./helpers";

/* M2. F-08: price-cap tags filtered by the API. F-09: a weekly Local Artist
   of the Week per city, never the same shop twice within 12 weeks. */

const BANDRA = "lat=19.06&lng=72.84&radiusKm=25";

describe("F-08 Under-X", () => {
  it("returns only pieces at or under the cap", async () => {
    const artist = await openShop();
    const cheap = await addListing(artist.token, { title: "Cheap", price: "450" });
    const mid = await addListing(artist.token, { title: "Mid", price: "2000" });
    const dear = await addListing(artist.token, { title: "Dear", price: "2001" });

    const under500 = (await call(`/feed?${BANDRA}&maxPrice=500`)).json.pieces.map((p: any) => p.id);
    expect(under500).toContain(cheap);
    expect(under500).not.toContain(mid);

    const under2000 = (await call(`/feed?${BANDRA}&maxPrice=2000`)).json.pieces.map((p: any) => p.id);
    expect(under2000).toEqual(expect.arrayContaining([cheap, mid]));
    expect(under2000).not.toContain(dear);
    expect((await call(`/feed?${BANDRA}&maxPrice=2000`)).json.pieces.every((p: any) => p.priceInr <= 2000)).toBe(true);
  });

  it("ignores a cap that isn't a positive number", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token, { price: "9000" });
    for (const bad of ["abc", "0", "-5"]) {
      expect((await call(`/feed?${BANDRA}&maxPrice=${bad}`)).json.pieces.map((p: any) => p.id)).toContain(id);
    }
  });
});

/** Moves a shop to another city, centre point included. */
async function moveTo(handle: string, city: string) {
  const centres: Record<string, [number, number]> = { nagpur: [21.1458, 79.0882], indore: [22.7196, 75.8577] };
  const [lat, lng] = centres[city];
  await query("update storefronts set city_slug = $2, lat = $3, lng = $4 where handle = $1", [handle, city, lat, lng]);
}

/** Clears the spotlight table so each test starts a fresh week. */
async function freshWeek() {
  await query("delete from spotlights");
}

describe("F-09 Local Artist of the Week", () => {
  it("picks a shop in the city that has live pieces, and keeps it for the week", async () => {
    await freshWeek();
    const artist = await openShop();
    await addListing(artist.token, { title: "Spotlit" });

    const first = await call("/public/spotlight?city=mumbai");
    expect(first.status).toBe(200);
    expect(first.json.spotlight.studio.handle).toBeTruthy();
    expect(first.json.spotlight.pieces.length).toBeGreaterThan(0);
    expect(first.json.spotlight.weekOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const again = await call("/public/spotlight?city=mumbai");
    expect(again.json.spotlight.studio.handle).toBe(first.json.spotlight.studio.handle);
    expect(first.text).not.toContain("@example.test");
  });

  it("answers null when no shop in the city has anything live", async () => {
    await freshWeek();
    const idle = await openShop("idle");
    await moveTo(idle.handle, "indore");
    expect((await call("/public/spotlight?city=indore")).json.spotlight).toBeNull();
  });

  it("does not repeat a shop within 12 weeks, then allows it again", async () => {
    await freshWeek();
    const x = await openShop("nag-x");
    const y = await openShop("nag-y");
    await addListing(x.token);
    await addListing(y.token);
    await moveTo(x.handle, "nagpur");
    await moveTo(y.handle, "nagpur");
    const pick = async () => (await call("/public/spotlight?city=nagpur")).json.spotlight?.studio.handle ?? null;
    const lastWeek = () => query("update spotlights set week_of = week_of - 7 where city_slug = 'nagpur'");

    const first = await pick();
    await lastWeek();
    const second = await pick();
    expect([first, second].sort()).toEqual([x.handle, y.handle].sort());

    await lastWeek();
    expect(await pick()).toBeNull(); // both were spotlit in the last 12 weeks

    /* Spotlit in week W means eligible again from week W + 12. Move the newer
       of the two to 11 weeks ago and the older to 12: only the older qualifies. */
    await query("update spotlights set week_of = week_of - 70 where city_slug = 'nagpur'");
    expect(await pick()).toBe(first); // 12 weeks ago: eligible; 11 weeks ago: not
  });

  it("refuses an unknown city", async () => {
    expect((await call("/public/spotlight?city=atlantis")).status).toBe(404);
  });
});
