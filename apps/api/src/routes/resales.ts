import { Hono } from "hono";
import { cityBySlug } from "@craftgali/shared/cities";
import type { DoneResponse, PurchasesResponse, ResalePageResponse } from "@craftgali/shared/contracts";
import { query, queryOne } from "../db";
import { bad, conflict, notFound, UUID } from "../errors";
import { requireUser, type Vars } from "../auth/middleware";
import { LIMITS, throttle } from "../ratelimit";
import { shopLocation } from "../domain/places";
import { liveResale, purchases } from "../domain/resales";
import { resolveStudio } from "../domain/storefronts";
import { jsonBody, str } from "./_input";

/** Pre-Loved: relisting what you bought here. See domain/resales.ts. */
export const resales = new Hono<{ Variables: Vars }>();

resales.get("/me/purchases", async (c) => {
  const user = requireUser(c);
  return c.json<PurchasesResponse>({ purchases: await purchases(user.id) });
});

resales.post("/me/resales", async (c) => {
  const user = requireUser(c);
  await throttle(`resale:user:${user.id}`, LIMITS.createListing);
  const body = await jsonBody(c);

  const listingId = str(body, "listingId");
  const bought = UUID.test(listingId)
    ? await queryOne<{ id: string }>(
        "select id from listings where id = $1 and buyer_id = $2 and status = 'sold'",
        [listingId, user.id],
      )
    : null;
  if (!bought) throw notFound("Only the recorded buyer of a sold piece can sell it on.");

  const price = Number(str(body, "price").replace(/[^0-9]/g, ""));
  if (!Number.isInteger(price) || price < 1 || price > 10_000_000) throw bad("Set a price in rupees.", "price");
  const city = cityBySlug(str(body, "city"));
  if (!city) throw bad("Pick the city you hand over in.", "city");
  const neighbourhood = str(body, "neighbourhood");
  if (!neighbourhood) throw bad("Buyers see a neighbourhood, never your address.", "neighbourhood");
  if (neighbourhood.length > 60) throw bad("Keep the neighbourhood short.", "neighbourhood");
  const note = str(body, "note");
  if (note.length > 500) throw bad("Keep the note under 500 characters.", "note");
  const place = shopLocation(city, str(body, "pincode"));
  if (!place) throw bad("We don't know that pincode. Check the six digits.", "pincode");

  const row = await queryOne<{ id: string }>(
    `insert into resales (listing_id, seller_id, price_inr, note, city_slug, neighbourhood, pincode, lat, lng)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     on conflict (listing_id) where status = 'live' do nothing
     returning id`,
    [listingId, user.id, price, note || null, city.slug, neighbourhood, place.pincode, place.lat, place.lng],
  );
  if (!row) throw conflict("This piece is already listed.");
  return c.json({ id: row.id }, 201);
});

resales.patch("/me/resales/:id", async (c) => {
  const user = requireUser(c);
  const id = c.req.param("id");
  const next = str(await jsonBody(c), "status");
  if (!["sold", "withdrawn"].includes(next)) throw bad("Unknown status.");
  const rows = UUID.test(id)
    ? await query(
        "update resales set status = $3, updated_at = now() where id = $1 and seller_id = $2 and status = 'live' returning id",
        [id, user.id, next],
      )
    : [];
  if (!rows.length) throw notFound("That listing is no longer yours to change.");
  return c.json<DoneResponse>({ done: next === "sold" ? "Marked sold." : "Taken down." });
});

/** Public: a live Pre-Loved piece. Mounted under /v1 and /v1/public. */
export const resalePages = new Hono<{ Variables: Vars }>();

resalePages.get("/resales/:id/page", async (c) => {
  const id = c.req.param("id");
  if (!UUID.test(id)) throw notFound("That piece is no longer for sale.");
  const lat = Number(c.req.query("lat"));
  const lng = Number(c.req.query("lng"));
  const from = Number.isFinite(lat) && Number.isFinite(lng) && c.req.query("lat") ? { lat, lng } : undefined;

  const found = await liveResale(id, from);
  if (!found) throw notFound("That piece is no longer for sale.");
  const { piece, row } = found;
  return c.json<ResalePageResponse>({
    piece,
    resale: {
      sellerName: row.sellerName,
      neighbourhood: row.neighbourhood,
      city: cityBySlug(row.citySlug ?? "")?.name ?? "",
      note: row.note,
    },
    studio: await resolveStudio(row.handle),
  });
});
