import { Hono } from "hono";
import type {
  FeedResponse,
  FollowToggleResponse,
  ListingPageResponse,
  SaveToggleResponse,
  ShopRating,
  StorefrontPageResponse,
} from "@craftgali/shared/contracts";
import { cityBySlug, citiesWithin, distanceKm } from "@craftgali/shared/cities";
import { PIECES, pieceById, shelfFor, studioFor } from "@craftgali/shared/sample-data";
import type { Piece, Stream } from "@craftgali/shared/types";
import { query, queryOne } from "../db";
import { bad, notFound, UUID } from "../errors";
import { requireUser, viewer, type Vars } from "../auth/middleware";
import { LIMITS, throttle } from "../ratelimit";
import { feedPage, pieceBySlugOrId, shelfFromDb, withDistance } from "../domain/listings";
import { resolveStudio } from "../domain/storefronts";
import { ratingForShop, ratingsForShops, reviewsForShop, standing } from "../domain/reviews";
import { isSaved, saveCounts, savedIds } from "../domain/saves";
import { followerCount, isFollowing } from "../domain/follows";
import { jsonBody, placeFrom, str } from "./_input";

/**
 * Everything a buyer reads, shaped per page.
 *
 * One request per page rather than one per widget: the web server is on the
 * other side of a network hop now, and five sequential round-trips to draw a
 * storefront would be five times the latency the old in-process calls had.
 */
export const catalogue = new Hono<{ Variables: Vars }>();

const STREAMS: Stream[] = ["art", "decor"];

/* ------------------------------------------------------------------ feed --- */

catalogue.get("/feed", async (c) => {
  const { point, radiusKm } = placeFrom(c);
  const streamRaw = c.req.query("stream");
  const stream = STREAMS.includes(streamRaw as Stream) ? (streamRaw as Stream) : undefined;
  const page = Math.max(0, Number(c.req.query("page") ?? 0) || 0);
  const q = c.req.query("q") ?? undefined;

  /* Real listings come one page at a time, already narrowed to the buyer's
     radius by Postgres. The seeded comp pieces ride behind page one. */
  const feed = await feedPage({ stream, cities: citiesWithin(point, radiusKm), q, page });
  const comps = page === 0
    ? PIECES.filter((p) => !stream || p.stream === stream)
        .map((p) => (p.citySlug ? p : { ...p, citySlug: studioFor(p.studio.handle)?.citySlug }))
    : [];
  const pieces = withDistance([...feed.pieces, ...comps], point);

  const user = viewer(c);
  const saved = await savedIds(
    user?.id ?? null,
    pieces.filter((piece) => piece.photoIds).map((piece) => piece.id),
  );

  return c.json<FeedResponse>({ pieces, hasMore: feed.hasMore, saved: [...saved] });
});

/* --------------------------------------------------------------- listing --- */

catalogue.get("/listings/:id/page", async (c) => {
  const id = c.req.param("id");
  const piece: Piece | null = (await pieceBySlugOrId(id)) ?? pieceById(id) ?? null;
  if (!piece) throw notFound("That piece no longer exists.");

  const { point } = placeFrom(c);
  const city = piece.citySlug ? cityBySlug(piece.citySlug) : null;
  const measured = city
    ? { ...piece, distanceKm: Math.round(distanceKm(point, city) * 10) / 10 }
    : piece;

  /* A real listing has a row to key saves and reviews on; a comp piece does
     not, so those controls are absent there rather than broken. */
  const real = Boolean(piece.photoIds);
  const user = viewer(c);

  const [rating, reviews, review, saved, counts] = await Promise.all([
    ratingForShop(piece.studio.handle),
    reviewsForShop(piece.studio.handle, 6),
    real && user ? standing(user.id, piece.id) : Promise.resolve(undefined),
    real && user ? isSaved(user.id, piece.id) : Promise.resolve(false),
    real ? saveCounts([piece.id]) : Promise.resolve(new Map<string, number>()),
  ]);

  return c.json<ListingPageResponse>({
    piece: measured,
    rating,
    reviews,
    standing: review,
    saved,
    saveCount: counts.get(piece.id) ?? 0,
    savable: real,
  });
});

catalogue.post("/listings/:id/save", async (c) => {
  const user = requireUser(c);
  const listingId = c.req.param("id");
  if (!UUID.test(listingId)) throw notFound("That piece no longer exists.");

  await throttle(`save:user:${user.id}`, LIMITS.save);

  /* One statement decides: delete if it was there, and report what happened.
     Reading then writing would let a double-click land twice. */
  const removed = await queryOne<{ ok: boolean }>(
    "delete from saves where user_id = $1 and listing_id = $2 returning true as ok",
    [user.id, listingId],
  );
  if (!removed) {
    await query(
      "insert into saves (user_id, listing_id) values ($1, $2) on conflict do nothing",
      [user.id, listingId],
    );
  }

  return c.json<SaveToggleResponse>({ saved: !removed });
});

/* ------------------------------------------------------------ storefront --- */

/** The maker's own listings first, the comp shelf behind — deduplicated by slug. */
function merge(own: Piece[], comp: Piece[]) {
  const seen = new Set(own.map((p) => p.slug));
  return [...own, ...comp.filter((p) => !seen.has(p.slug))];
}

catalogue.get("/storefronts/:handle/page", async (c) => {
  const handle = c.req.param("handle");
  const studio = await resolveStudio(handle);
  if (!studio) throw notFound("That shop doesn't exist.");

  const user = viewer(c);
  const [own, rating, reviews, followers, following] = await Promise.all([
    shelfFromDb(handle),
    ratingForShop(handle),
    reviewsForShop(handle),
    studio.id ? followerCount(studio.id) : Promise.resolve(0),
    studio.id ? isFollowing(user?.id ?? null, studio.id) : Promise.resolve(false),
  ]);
  const comp = shelfFor(handle);

  return c.json<StorefrontPageResponse>({
    studio,
    live: merge(own.live, comp.live),
    sold: merge(own.sold, comp.sold),
    rating,
    reviews,
    followers,
    following,
    viewerIsOwner: Boolean(user?.handle && user.handle === studio.handle),
  });
});

catalogue.post("/storefronts/:handle/follow", async (c) => {
  const user = requireUser(c);
  const handle = c.req.param("handle");

  await throttle(`follow:user:${user.id}`, LIMITS.follow);

  const shop = await queryOne<{ id: string }>("select id from storefronts where handle = $1", [handle]);
  if (!shop) throw notFound("That shop doesn't exist.");

  const removed = await queryOne<{ ok: boolean }>(
    "delete from follows where user_id = $1 and storefront_id = $2 returning true as ok",
    [user.id, shop.id],
  );
  if (!removed) {
    await query(
      "insert into follows (user_id, storefront_id) values ($1, $2) on conflict do nothing",
      [user.id, shop.id],
    );
  }

  return c.json<FollowToggleResponse>({ following: !removed });
});

/** Ratings for several shops at once — the studios directory. */
catalogue.get("/storefronts/ratings", async (c) => {
  const handles = (c.req.query("handles") ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  if (handles.length > 100) throw bad("Ask for 100 shops at most.");
  const ratings = await ratingsForShops(handles);
  return c.json<Record<string, ShopRating>>(Object.fromEntries(ratings));
});

/* --------------------------------------------------------------- reviews --- */

catalogue.put("/listings/:id/review", async (c) => {
  const user = requireUser(c);
  const listingId = c.req.param("id");
  if (!UUID.test(listingId)) throw notFound("That piece no longer exists.");

  await throttle(`review:user:${user.id}`, LIMITS.review);

  const body = await jsonBody(c);
  const stars = Number(str(body, "stars"));
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw bad("Choose one to five stars.", "stars");

  const text = str(body, "body");
  if (text.length > 1200) throw bad("Keep it under 1,200 characters.", "body");

  /* The gate. Only the buyer the seller recorded at handover gets through,
     and the storefront is taken from the listing rather than from the form. */
  const sale = await queryOne<{ storefrontId: string }>(
    `select storefront_id as "storefrontId" from listings where id = $1 and buyer_id = $2`,
    [listingId, user.id],
  );
  if (!sale) throw bad("Only the buyer of a piece can review it.");

  await query(
    `insert into reviews (listing_id, storefront_id, author_id, stars, body)
     values ($1, $2, $3, $4, $5)
     on conflict (listing_id, author_id) do update
        set stars = excluded.stars, body = excluded.body, updated_at = now()`,
    [listingId, sale.storefrontId, user.id, stars, text || null],
  );

  const shop = await queryOne<{ handle: string }>("select handle from storefronts where id = $1", [sale.storefrontId]);
  return c.json({ done: "Thanks — your review is on their storefront.", handle: shop?.handle ?? null });
});
