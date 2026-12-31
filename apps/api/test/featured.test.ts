import { describe, expect, it } from "vitest";
import { addListing, call, openShop, signUp } from "./helpers";

/* Featured is automatic: live pieces near the buyer that buyers saved in the
   last 30 days, most-saved first, then newest. Unsaved pieces are not featured. */

const BANDRA = "lat=19.06&lng=72.84&radiusKm=25";
const DELHI = "lat=28.6139&lng=77.209&radiusKm=25";

async function save(listingId: string, times: number) {
  for (let i = 0; i < times; i++) {
    const buyer = await signUp("saver");
    await call(`/listings/${listingId}/save`, { method: "POST", token: buyer.token });
  }
}

describe("Featured tab", () => {
  it("ranks saved pieces by saves and leaves unsaved ones out", async () => {
    const artist = await openShop();
    const once = await addListing(artist.token, { title: "Saved once" });
    const thrice = await addListing(artist.token, { title: "Saved thrice", stream: "decor" });
    const never = await addListing(artist.token, { title: "Never saved" });
    await save(once, 1);
    await save(thrice, 3);

    const res = await call(`/feed?${BANDRA}&tab=featured`);
    const ids = res.json.pieces.map((p: any) => p.id);
    expect(ids.indexOf(thrice)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(thrice)).toBeLessThan(ids.indexOf(once));
    expect(ids).not.toContain(never);
    expect(res.json.counts.featured).toBeGreaterThanOrEqual(2);
  });

  it("only features pieces near the buyer", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    await save(id, 1);
    const far = await call(`/feed?${DELHI}&tab=featured`);
    expect(far.json.pieces.map((p: any) => p.id)).not.toContain(id);
  });

  it("drops a piece once it is sold", async () => {
    const artist = await openShop();
    const id = await addListing(artist.token);
    await save(id, 2);
    await call(`/me/pieces/${id}/status`, { method: "PATCH", token: artist.token, body: { status: "sold" } });
    const res = await call(`/feed?${BANDRA}&tab=featured`);
    expect(res.json.pieces.map((p: any) => p.id)).not.toContain(id);
  });
});
