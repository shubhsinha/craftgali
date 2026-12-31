import { describe, expect, it } from "vitest";
import { addListing, call, openShop, signUp } from "./helpers";

/* Everything a buyer or seller sees comes from the database. The design comps
   in packages/shared/src/sample-data.ts must never reach an API answer. */

const MUMBAI = "lat=19.076&lng=72.8777&radiusKm=25";

describe("no hard-coded data in API answers", () => {
  it("feed holds only real listings", async () => {
    const res = await call(`/feed?${MUMBAI}`);
    expect(res.json.pieces.every((p: any) => Array.isArray(p.photoIds))).toBe(true);
    expect(res.text).not.toContain("p-101");
  });

  it("a sample piece id is not a listing", async () => {
    expect((await call("/listings/p-101/page")).status).toBe(404);
  });

  it("a sample studio handle with no storefront row is not a shop", async () => {
    expect((await call("/storefronts/anaya/page")).status).toBe(404);
  });

  it("a buyer cannot open a chat about a sample piece", async () => {
    const buyer = await signUp("buyer");
    expect((await call("/threads", { method: "POST", token: buyer.token, body: { about: "p-101" } })).status).toBe(404);
  });
});

describe("real figures", () => {
  it("feed reports real per-stream counts within the radius", async () => {
    const before = (await call(`/feed?${MUMBAI}`)).json.counts;
    const artist = await openShop();
    await addListing(artist.token, { stream: "art" });
    await addListing(artist.token, { stream: "decor" });
    const after = (await call(`/feed?${MUMBAI}`)).json.counts;
    expect(after.art).toBe(before.art + 1);
    expect(after.decor).toBe(before.decor + 1);
  });

  it("storefront stats count the shop's real live and sold pieces", async () => {
    const artist = await openShop();
    await addListing(artist.token);
    const sold = await addListing(artist.token);
    await call(`/me/pieces/${sold}/status`, { method: "PATCH", token: artist.token, body: { status: "sold" } });
    const page = await call(`/storefronts/${artist.handle}/page`);
    expect(page.json.studio.stats.live).toBe(1);
    expect(page.json.studio.stats.sold).toBe(1);
  });

  it("listing page carries its maker and their other live pieces", async () => {
    const artist = await openShop();
    const a = await addListing(artist.token, { title: "First" });
    const b = await addListing(artist.token, { title: "Second" });
    const page = await call(`/listings/${a}/page`);
    expect(page.json.studio.handle).toBe(artist.handle);
    expect(page.json.studio.stats.live).toBe(2);
    expect(page.json.more.map((p: any) => p.id)).toEqual([b]);
  });

  it("studio directory lists real shops with counts and no emails", async () => {
    const artist = await openShop();
    await addListing(artist.token);
    const res = await call("/storefronts");
    const row = res.json.studios.find((s: any) => s.handle === artist.handle);
    expect(row.stats.live).toBe(1);
    expect(res.json.total).toBeGreaterThanOrEqual(1);
    expect(res.text).not.toContain(artist.email);
    expect(res.text).not.toContain('"anaya"');
  });

  it("seller dashboard figures are the seller's own", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    const buyer = await signUp("buyer");
    await call(`/listings/${id}/save`, { method: "POST", token: buyer.token });
    const thread = (await call("/threads", { method: "POST", token: buyer.token, body: { about: id } })).json.id;
    await call(`/threads/${thread}/messages`, { method: "POST", token: buyer.token, body: { body: "Hello" } });

    const studio = await call("/me/studio", { token: artist.token });
    expect(studio.json.stats).toEqual({ saves: 1, conversations: 1, awaitingReply: 1, sold: 0 });
  });
});
