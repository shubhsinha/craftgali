import { describe, expect, it } from "vitest";
import { addListing, call, openShop, signUp } from "./helpers";

/* Pre-Loved: the buyer recorded on a sold piece can sell it on at a fixed
   price, without a storefront. Buyers chat with the reseller, not the artist. */

const BANDRA = "lat=19.06&lng=72.84&radiusKm=25";

/** An artist sells a piece to a recorded buyer. */
async function bought() {
  const artist = await openShop("artist");
  const listingId = await addListing(artist.token, { title: "Second life" });
  const owner = await signUp("owner");
  await call(`/me/pieces/${listingId}/status`, {
    method: "PATCH",
    token: artist.token,
    body: { status: "sold", buyerEmail: owner.email },
  });
  return { artist, owner, listingId };
}

const resale = (listingId: string, extra: Record<string, unknown> = {}) => ({
  listingId,
  price: "2500",
  city: "mumbai",
  neighbourhood: "Khar West",
  ...extra,
});

describe("relisting a purchase", () => {
  it("lists what the buyer bought", async () => {
    const { owner, listingId } = await bought();
    const res = await call("/me/purchases", { token: owner.token });
    expect(res.status).toBe(200);
    expect(res.json.purchases).toEqual([expect.objectContaining({ id: listingId, title: "Second life", resale: null })]);
  });

  it("lets the recorded buyer relist it, once", async () => {
    const { owner, listingId } = await bought();
    const res = await call("/me/resales", { method: "POST", token: owner.token, body: resale(listingId) });
    expect(res.status).toBe(201);
    expect(res.json.id).toMatch(/^[0-9a-f-]{36}$/);

    const again = await call("/me/resales", { method: "POST", token: owner.token, body: resale(listingId) });
    expect(again.status).toBe(409);
    const mine = await call("/me/purchases", { token: owner.token });
    expect(mine.json.purchases[0].resale).toMatchObject({ id: res.json.id, status: "live", priceInr: 2500 });
  });

  it("refuses anyone but the recorded buyer, and pieces not sold", async () => {
    const { artist, listingId } = await bought();
    const stranger = await signUp("stranger");
    expect((await call("/me/resales", { method: "POST", token: stranger.token, body: resale(listingId) })).status).toBe(404);
    expect((await call("/me/resales", { method: "POST", token: artist.token, body: resale(listingId) })).status).toBe(404);
    const live = await addListing(artist.token);
    expect((await call("/me/resales", { method: "POST", token: artist.token, body: resale(live) })).status).toBe(404);
  });

  it("checks the price and the place", async () => {
    const { owner, listingId } = await bought();
    const post = (extra: Record<string, unknown>) =>
      call("/me/resales", { method: "POST", token: owner.token, body: resale(listingId, extra) });
    expect((await post({ price: "0" })).json.field).toBe("price");
    expect((await post({ city: "atlantis" })).json.field).toBe("city");
    expect((await post({ neighbourhood: "" })).json.field).toBe("neighbourhood");
    expect((await post({ pincode: "999999" })).json.field).toBe("pincode");
  });
});

describe("the Pre-Loved tab", () => {
  it("shows live resales near the buyer, crediting the artist", async () => {
    const { artist, owner, listingId } = await bought();
    const { id } = (await call("/me/resales", { method: "POST", token: owner.token, body: resale(listingId) })).json;

    const feed = await call(`/feed?${BANDRA}&tab=pre-loved`);
    const piece = feed.json.pieces.find((p: any) => p.id === id);
    expect(piece).toMatchObject({ resaleOf: listingId, title: "Second life", priceInr: 2500 });
    expect(piece.studio.handle).toBe(artist.handle);
    expect(piece.photoIds.length).toBe(1);
    expect(feed.json.counts["pre-loved"]).toBeGreaterThanOrEqual(1);

    const far = await call("/feed?lat=28.6139&lng=77.209&radiusKm=25&tab=pre-loved");
    expect(far.json.pieces.map((p: any) => p.id)).not.toContain(id);
  });

  it("has a public page that names the reseller by first name only", async () => {
    const { owner, listingId } = await bought();
    const { id } = (await call("/me/resales", { method: "POST", token: owner.token, body: resale(listingId, { pincode: "400052" }) })).json;
    const res = await call(`/public/resales/${id}/page`);
    expect(res.status).toBe(200);
    expect(res.json.piece).toMatchObject({ id, resaleOf: listingId });
    expect(res.json.resale).toMatchObject({ sellerName: "owner", neighbourhood: "Khar West", city: "Mumbai" });
    expect(res.text).not.toContain(owner.email);
    expect(res.text).not.toContain("400052");
    expect(res.text).not.toContain("owner Tester");
  });

  it("drops a resale the reseller withdraws or marks sold", async () => {
    const { owner, listingId } = await bought();
    const { id } = (await call("/me/resales", { method: "POST", token: owner.token, body: resale(listingId) })).json;
    const stranger = await signUp("stranger");
    expect((await call(`/me/resales/${id}`, { method: "PATCH", token: stranger.token, body: { status: "withdrawn" } })).status).toBe(404);
    expect((await call(`/me/resales/${id}`, { method: "PATCH", token: owner.token, body: { status: "sold" } })).status).toBe(200);
    const feed = await call(`/feed?${BANDRA}&tab=pre-loved`);
    expect(feed.json.pieces.map((p: any) => p.id)).not.toContain(id);
    expect((await call(`/public/resales/${id}/page`)).status).toBe(404);
  });
});

describe("chatting about a resale", () => {
  it("connects the buyer with the reseller, not the artist", async () => {
    const { artist, owner, listingId } = await bought();
    const { id } = (await call("/me/resales", { method: "POST", token: owner.token, body: resale(listingId) })).json;
    const buyer = await signUp("buyer");

    const opened = await call("/threads", { method: "POST", token: buyer.token, body: { resale: id } });
    expect(opened.status).toBe(201);
    const thread = opened.json.id;
    const same = await call("/threads", { method: "POST", token: buyer.token, body: { resale: id } });
    expect(same.json.id).toBe(thread);

    await call(`/threads/${thread}/messages`, { method: "POST", token: buyer.token, body: { body: "Still yours?" } });
    const ownerInbox = await call("/me/inbox", { token: owner.token });
    expect(ownerInbox.json.threads.map((t: any) => t.id)).toContain(thread);
    const artistInbox = await call("/me/inbox", { token: artist.token });
    expect(artistInbox.json.threads.map((t: any) => t.id)).not.toContain(thread);
    expect((await call(`/threads/${thread}`, { token: artist.token })).status).toBe(404);

    const view = await call(`/threads/${thread}`, { token: buyer.token });
    expect(view.json.thread).toMatchObject({ withName: "owner", withHandle: null, subject: "Second life" });
  });

  it("refuses chatting with yourself and about a withdrawn resale", async () => {
    const { owner, listingId } = await bought();
    const { id } = (await call("/me/resales", { method: "POST", token: owner.token, body: resale(listingId) })).json;
    expect((await call("/threads", { method: "POST", token: owner.token, body: { resale: id } })).status).toBe(400);
    await call(`/me/resales/${id}`, { method: "PATCH", token: owner.token, body: { status: "withdrawn" } });
    const buyer = await signUp("buyer");
    expect((await call("/threads", { method: "POST", token: buyer.token, body: { resale: id } })).status).toBe(404);
  });

  it("keeps shop chats working as before", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    const buyer = await signUp("buyer");
    const a = await call("/threads", { method: "POST", token: buyer.token, body: { about: id } });
    const b = await call("/threads", { method: "POST", token: buyer.token, body: { about: id } });
    expect(a.status).toBe(201);
    expect(b.json.id).toBe(a.json.id);
    expect((await call(`/threads/${a.json.id}`, { token: artist.token })).status).toBe(200);
  });
});
