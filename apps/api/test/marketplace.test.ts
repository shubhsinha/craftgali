import { describe, expect, it } from "vitest";
import { addListing, call, openShop, signUp } from "./helpers";

const MUMBAI = "lat=19.076&lng=72.8777&radiusKm=25";
const DELHI = "lat=28.6139&lng=77.209&radiusKm=25";

describe("F-01 location browsing", () => {
  it("shows a listing inside the radius and hides it outside", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);

    const near = await call(`/feed?${MUMBAI}`);
    const piece = near.json.pieces.find((p: any) => p.id === id);
    expect(piece).toBeDefined();
    expect(typeof piece.distanceKm).toBe("number");

    const far = await call(`/feed?${DELHI}`);
    expect(far.json.pieces.some((p: any) => p.id === id)).toBe(false);
  });

  it("never exposes an address or the seller's email on public reads", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    for (const path of [`/feed?${MUMBAI}`, `/listings/${id}/page`, `/storefronts/${artist.handle}/page`]) {
      const res = await call(path);
      expect(res.text).not.toContain(artist.email);
      expect(res.text).not.toMatch(/address/i);
    }
  });
});

describe("F-02 / F-03 storefront and fixed price", () => {
  it("opens a free storefront and lists a fixed-price piece", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token, { price: "1500" });
    const page = await call(`/listings/${id}/page`);
    expect(page.json.piece.priceInr).toBe(1500);
  });

  it("refuses a price that is not a number", async () => {
    const artist = await openShop();
    await expect(addListing(artist.token, { price: "abc" })).rejects.toThrow(/400/);
  });
});

describe("F-04 discover streams", () => {
  it("keeps art and decor in separate streams", async () => {
    const artist = await openShop();
    const art = await addListing(artist.token, { stream: "art" });
    const decor = await addListing(artist.token, { stream: "decor" });
    const artFeed = (await call(`/feed?${MUMBAI}&stream=art`)).json.pieces;
    const decorFeed = (await call(`/feed?${MUMBAI}&stream=decor`)).json.pieces;
    expect(artFeed.every((p: any) => p.stream === "art")).toBe(true);
    expect(artFeed.some((p: any) => p.id === art)).toBe(true);
    expect(decorFeed.some((p: any) => p.id === decor)).toBe(true);
    expect(decorFeed.some((p: any) => p.id === art)).toBe(false);
  });
});

describe("F-05 / F-06 Buy Now and messaging", () => {
  it("opens one thread per buyer and piece, and both sides can talk", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    const buyer = await signUp("buyer");

    const opened = await call("/threads", { method: "POST", token: buyer.token, body: { about: id } });
    expect(opened.status).toBe(201);
    const again = await call("/threads", { method: "POST", token: buyer.token, body: { about: id } });
    expect(again.json.id).toBe(opened.json.id);

    const thread = opened.json.id;
    expect((await call(`/threads/${thread}/messages`, { method: "POST", token: buyer.token, body: { body: "Still available?" } })).status).toBe(201);
    const inbox = await call("/me/inbox", { token: artist.token });
    expect(inbox.json.threads.find((t: any) => t.id === thread).unread).toBe(1);
    expect(inbox.text).not.toContain(buyer.email);

    expect((await call(`/threads/${thread}/messages`, { method: "POST", token: artist.token, body: { body: "Yes" } })).status).toBe(201);
    const read = await call(`/threads/${thread}`, { token: buyer.token });
    expect(read.json.messages).toHaveLength(2);
    expect(read.text).not.toContain(artist.email);
  });

  it("refuses signed-out visitors and a seller messaging their own shop", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    expect((await call("/threads", { method: "POST", body: { about: id } })).status).toBe(401);
    expect((await call("/threads", { method: "POST", token: artist.token, body: { about: id } })).status).toBe(400);
  });
});

describe("permissions", () => {
  it("keeps a thread private to its two participants", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    const buyer = await signUp("buyer");
    const stranger = await signUp("stranger");
    const thread = (await call("/threads", { method: "POST", token: buyer.token, body: { about: id } })).json.id;

    expect((await call(`/threads/${thread}`, { token: stranger.token })).status).toBe(404);
    expect((await call(`/threads/${thread}/messages`, { method: "POST", token: stranger.token, body: { body: "hi" } })).status).toBe(404);
    expect((await call(`/threads/${thread}/stream`, { token: stranger.token })).status).toBe(404);
  });

  it("lets only the owner change a listing", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    const buyer = await signUp("buyer");
    const other = await openShop("other");

    const move = (token: string) => call(`/me/pieces/${id}/status`, { method: "PATCH", token, body: { status: "archived" } });
    expect((await move(buyer.token)).status).toBe(403);
    expect((await move(other.token)).status).toBe(404);
    expect((await move(artist.token)).status).toBe(200);
  });

  it("refuses listing without a storefront and private reads when signed out", async () => {
    const buyer = await signUp("buyer");
    await expect(addListing(buyer.token)).rejects.toThrow(/403/);
    expect((await call("/me/saved")).status).toBe(401);
  });
});

describe("F-07 portfolio and reviews", () => {
  it("shows the shop and its live pieces at a public handle", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    const page = await call(`/storefronts/${artist.handle}/page`);
    expect(page.json.studio.handle).toBe(artist.handle);
    expect(page.json.live.some((p: any) => p.id === id)).toBe(true);
  });

  it("accepts a review only from the buyer the seller named", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    const buyer = await signUp("buyer");
    const review = (token: string) => call(`/listings/${id}/review`, { method: "PUT", token, body: { stars: "4", body: "Lovely" } });

    expect((await review(buyer.token)).status).toBe(400);
    await call(`/me/pieces/${id}/status`, { method: "PATCH", token: artist.token, body: { status: "sold", buyerEmail: buyer.email } });
    expect((await review(buyer.token)).status).toBe(200);

    const page = await call(`/storefronts/${artist.handle}/page`);
    expect(page.text).toContain("Lovely");
    expect(page.text).not.toContain(buyer.email);
  });
});

describe("B5 chat about hidden listings", () => {
  it("refuses to open a thread about an archived listing", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    await call(`/me/pieces/${id}/status`, { method: "PATCH", token: artist.token, body: { status: "archived" } });
    const buyer = await signUp("buyer");
    const res = await call("/threads", { method: "POST", token: buyer.token, body: { about: id } });
    expect(res.status).toBe(404);
  });

  it("still opens one about a sold listing", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    await call(`/me/pieces/${id}/status`, { method: "PATCH", token: artist.token, body: { status: "sold" } });
    const buyer = await signUp("buyer");
    expect((await call("/threads", { method: "POST", token: buyer.token, body: { about: id } })).status).toBe(201);
  });
});

describe("B4 account probing via mark-sold", () => {
  it("answers the same whether or not the buyer's email has an account", async () => {
    const artist = await openShop();
    const a = await addListing(artist.token);
    const b = await addListing(artist.token);
    const buyer = await signUp("buyer");
    const sell = (id: string, buyerEmail: string) =>
      call(`/me/pieces/${id}/status`, { method: "PATCH", token: artist.token, body: { status: "sold", buyerEmail } });

    const known = await sell(a, buyer.email);
    const unknown = await sell(b, "nobody-here@example.test");
    expect(known.status).toBe(200);
    expect(unknown.json.done).toBe(known.json.done);
  });
});
