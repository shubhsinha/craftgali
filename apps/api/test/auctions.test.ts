import { describe, expect, it } from "vitest";
import { query } from "../src/db";
import { settleDueAuctions } from "../src/domain/auctions";
import { addListing, call, openShop, signUp } from "./helpers";

/* Simple timed auctions: a seller puts a live piece up with a start price and
   an end 1–7 days out; signed-in buyers bid in fixed steps; when it ends the
   top bidder and the seller are put into a chat. Payment stays offline. */

const BANDRA = "lat=19.06&lng=72.84&radiusKm=25";

async function auctioned(startPrice = "1000") {
  const artist = await openShop();
  const listingId = await addListing(artist.token, { title: "Going once" });
  const res = await call(`/me/pieces/${listingId}/auction`, {
    method: "POST",
    token: artist.token,
    body: { startPrice, days: "3" },
  });
  expect(res.status).toBe(201);
  return { artist, listingId, auctionId: res.json.id as string };
}

const bid = (token: string, auctionId: string, amount: number) =>
  call(`/auctions/${auctionId}/bids`, { method: "POST", token, body: { amount: String(amount) } });

async function endNow(auctionId: string) {
  await query("update auctions set ends_at = now() - interval '1 second' where id = $1", [auctionId]);
}

describe("starting an auction", () => {
  it("checks the start price and the length", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    const start = (body: Record<string, string>) =>
      call(`/me/pieces/${id}/auction`, { method: "POST", token: artist.token, body });
    expect((await start({ startPrice: "0", days: "3" })).json.field).toBe("startPrice");
    expect((await start({ startPrice: "1000", days: "0" })).json.field).toBe("days");
    expect((await start({ startPrice: "1000", days: "8" })).json.field).toBe("days");
    expect((await start({ startPrice: "1000", days: "7" })).status).toBe(201);
    expect((await start({ startPrice: "1000", days: "2" })).status).toBe(409);
  });

  it("only lets the shop auction its own live pieces", async () => {
    const { listingId } = await auctioned();
    const other = await openShop("other");
    const res = await call(`/me/pieces/${listingId}/auction`, {
      method: "POST",
      token: other.token,
      body: { startPrice: "1000", days: "3" },
    });
    expect(res.status).toBe(404);
  });

  it("moves the piece from the shop feed into the Auctions tab", async () => {
    const { listingId, auctionId } = await auctioned();
    const art = await call(`/feed?${BANDRA}&stream=art`);
    expect(art.json.pieces.map((p: any) => p.id)).not.toContain(listingId);

    const tab = await call(`/feed?${BANDRA}&tab=auctions`);
    const piece = tab.json.pieces.find((p: any) => p.id === listingId);
    expect(piece.auction).toMatchObject({ id: auctionId, currentInr: 1000, bids: 0, stepInr: 50 });
    expect(new Date(piece.auction.endsAt).getTime()).toBeGreaterThan(Date.now() + 2.9 * 86_400_000);
    expect(tab.json.counts.auctions).toBeGreaterThanOrEqual(1);
  });
});

describe("bidding", () => {
  it("takes the start price first, then fixed steps above the top bid", async () => {
    const { auctionId } = await auctioned("1000");
    const a = await signUp("bidder-a");
    const b = await signUp("bidder-b");

    expect((await bid(a.token, auctionId, 999)).json.field).toBe("amount");
    expect((await bid(a.token, auctionId, 1000)).status).toBe(201);
    expect((await bid(b.token, auctionId, 1049)).json.field).toBe("amount");
    expect((await bid(b.token, auctionId, 1050)).status).toBe(201);

    const page = await call(`/auctions/${auctionId}`, { token: a.token });
    expect(page.json.auction).toMatchObject({ currentInr: 1050, bids: 2, minimumInr: 1100, leading: false });
    const mine = await call(`/auctions/${auctionId}`, { token: b.token });
    expect(mine.json.auction.leading).toBe(true);
  });

  it("refuses the seller, signed-out visitors and ended auctions", async () => {
    const { artist, auctionId } = await auctioned();
    expect((await bid(artist.token, auctionId, 1000)).status).toBe(400);
    expect((await call(`/auctions/${auctionId}/bids`, { method: "POST", body: { amount: "1000" } })).status).toBe(401);
    await endNow(auctionId);
    const late = await signUp("late");
    expect((await bid(late.token, auctionId, 5000)).status).toBe(409);
  });

  it("accepts exactly one of many simultaneous equal bids", async () => {
    const { auctionId } = await auctioned("1000");
    const bidders = await Promise.all(Array.from({ length: 10 }, (_, i) => signUp(`racer${i}`)));
    const results = await Promise.all(bidders.map((u) => bid(u.token, auctionId, 1000)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    const page = await call(`/auctions/${auctionId}`);
    expect(page.json.auction.bids).toBe(1);
  });

  it("never shows who the bidders are", async () => {
    const { auctionId } = await auctioned();
    const a = await signUp("secretive");
    await bid(a.token, auctionId, 1000);
    const page = await call(`/auctions/${auctionId}`);
    expect(page.text).not.toContain(a.email);
    expect(page.text).not.toContain(a.id);
    expect(page.text).not.toContain("secretive");
  });
});

describe("when it ends", () => {
  it("puts the top bidder and the seller into a chat about the piece", async () => {
    const { artist, auctionId, listingId } = await auctioned("1000");
    const a = await signUp("winner");
    const b = await signUp("runner-up");
    await bid(b.token, auctionId, 1000);
    await bid(a.token, auctionId, 1050);
    await endNow(auctionId);

    expect(await settleDueAuctions()).toBeGreaterThanOrEqual(1);
    const page = await call(`/auctions/${auctionId}`, { token: a.token });
    expect(page.json.auction).toMatchObject({ status: "ended", currentInr: 1050, won: true });
    expect(page.json.auction.threadId).toMatch(/^[0-9a-f-]{36}$/);

    const winnerInbox = await call("/me/inbox", { token: a.token });
    const thread = winnerInbox.json.threads.find((t: any) => t.id === page.json.auction.threadId);
    expect(thread.subject).toMatch(/Auction won.*₹1,050/);
    const sellerView = await call(`/threads/${page.json.auction.threadId}`, { token: artist.token });
    expect(sellerView.status).toBe(200);
    expect(sellerView.json.thread.listingId).toBe(listingId);

    const loser = await call(`/auctions/${auctionId}`, { token: b.token });
    expect(loser.json.auction.won).toBe(false);
    expect(loser.json.auction.threadId).toBeNull();
    /* Settling twice does nothing more. */
    await settleDueAuctions();
    expect((await call("/me/inbox", { token: a.token })).json.threads.filter((t: any) => t.subject?.startsWith("Auction won"))).toHaveLength(1);
  });

  it("returns an unsold piece to the shop feed", async () => {
    const { auctionId, listingId } = await auctioned();
    await endNow(auctionId);
    await settleDueAuctions();
    const art = await call(`/feed?${BANDRA}&stream=art`);
    expect(art.json.pieces.map((p: any) => p.id)).toContain(listingId);
    const tab = await call(`/feed?${BANDRA}&tab=auctions`);
    expect(tab.json.pieces.map((p: any) => p.id)).not.toContain(listingId);
  });

  it("settles on read even before the sweep runs", async () => {
    const { auctionId } = await auctioned();
    const a = await signUp("eager");
    await bid(a.token, auctionId, 1000);
    await endNow(auctionId);
    const page = await call(`/auctions/${auctionId}`, { token: a.token });
    expect(page.json.auction).toMatchObject({ status: "ended", won: true });
  });

  it("lets the seller cancel only before the first bid", async () => {
    const { artist, auctionId } = await auctioned();
    const cancel = () => call(`/me/auctions/${auctionId}`, { method: "DELETE", token: artist.token });
    const fresh = await auctioned();
    expect((await call(`/me/auctions/${fresh.auctionId}`, { method: "DELETE", token: fresh.artist.token })).status).toBe(200);
    const a = await signUp("bidder");
    await bid(a.token, auctionId, 1000);
    expect((await cancel()).status).toBe(409);
  });
});
