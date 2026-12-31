import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { query, queryOne } from "../src/db";
import { call, openShop, signUp } from "./helpers";

describe("seller categories use the tab names", () => {
  it("opens a shop with the new names and refuses the old ones", async () => {
    await openShop(); /* helper uses "Art & Paintings" */
    const user = await signUp();
    const res = await call("/storefronts", {
      method: "POST",
      token: user.token,
      body: { name: "Old", handle: `old-${user.id.slice(0, 8)}`, city: "mumbai", neighbourhood: "Juhu", categories: ["Paintings & Canvas"] },
    });
    expect(res.status).toBe(400);
  });

  it("migration 0008 renames categories already stored on shops", async () => {
    const user = await signUp();
    const [shop] = await query<{ id: string }>(
      `insert into storefronts (owner_id, name, handle, categories, pickup_neighborhood)
       values ($1, 'Legacy', $2, '{"Paintings & Canvas","Handcrafted Objects","Pre-Loved Items"}', 'Juhu') returning id`,
      [user.id, `legacy-${user.id.slice(0, 8)}`],
    );
    await query(readFileSync("migrations/0008_category_names.sql", "utf8"));
    const row = await queryOne<{ categories: string[] }>("select categories from storefronts where id = $1", [shop.id]);
    expect(row!.categories).toEqual(["Art & Paintings", "Handmade Decor", "Pre-Loved Items"]);
  });
});
