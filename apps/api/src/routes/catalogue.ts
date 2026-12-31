import { cityBySlug } from "@craftgali/shared/cities";
import { Hono } from "hono";
import type {
  FeedResponse,
  FollowToggleResponse,
  ListingPageResponse,
  SaveToggleResponse,
  ShopRating,
  StorefrontPageResponse,
  PincodeResponse,
  StudiosResponse,
  SpotlightResponse,
} from "@craftgali/shared/contracts";
import type { Stream } from "@craftgali/shared/types";
import { query, queryOne } from "../db";
import { communityTeaser } from "../domain/community";
import { bad, notFound, UUID } from "../errors";
import { requireUser, viewer, type Vars } from "../auth/middleware";
import { LIMITS, throttle } from "../ratelimit";
import { FEED_PAGE, feedPage, moreFromShop, pieceBySlugOrId, shelfFromDb, tabCounts } from "../domain/listings";
import { resaleCount, resaleFeed } from "../domain/resales";
import { spotlightFor } from "../domain/spotlight";
import { lookupPincode } from "../domain/places";
import { listStudios, resolveStudio } from "../domain/storefronts";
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
  /* F-08 Under-X: a price cap in rupees; anything else is no cap. */
  const cap = Number(c.req.query("maxPrice"));
  const maxPrice = Number.isInteger(cap) && cap > 0 ? cap : undefined;

  /* One page at a time, already narrowed to the buyer's radius by Postgres.
     Pre-Loved pieces are resales, a table of their own. */
  const tabRaw = c.req.query("tab");
  const near = { point, radiusKm };
  const [feed, listed, preLoved] = await Promise.all([
    tabRaw === "pre-loved"
      ? resaleFeed({ near, q, maxPrice, page, size: FEED_PAGE })
      : feedPage({ stream, tab: tabRaw === "featured" || tabRaw === "auctions" ? tabRaw : undefined, near, q, maxPrice, page }),
    tabCounts(point, radiusKm),
    resaleCount(point, radiusKm),
  ]);
  const counts = { ...listed, "pre-loved": preLoved };
  const pieces = feed.pieces;

  const user = viewer(c);
  const saved = await savedIds(user?.id ?? null, pieces.map((piece) => piece.id));

  return c.json<FeedResponse>({ pieces, hasMore: feed.hasMore, saved: [...saved], counts });
});

/* --------------------------------------------------------------- listing --- */

catalogue.get("/listings/:id/page", async (c) => {
  const id = c.req.param("id");
  const { point } = placeFrom(c);
  const piece = await pieceBySlugOrId(id, point);
  if (!piece) throw notFound("That piece no longer exists.");

  const user = viewer(c);

  const [rating, reviews, review, saved, counts, studio, more, community] = await Promise.all([
    ratingForShop(piece.studio.handle),
    reviewsForShop(piece.studio.handle, 6),
    user ? standing(user.id, piece.id) : Promise.resolve(undefined),
    user ? isSaved(user.id, piece.id) : Promise.resolve(false),
    saveCounts([piece.id]),
    resolveStudio(piece.studio.handle),
    moreFromShop(piece.studio.handle, piece.id, point),
    communityTeaser(piece.studio.handle),
  ]);

  return c.json<ListingPageResponse>({
    piece,
    rating,
    reviews,
    standing: review,
    saved,
    saveCount: counts.get(piece.id) ?? 0,
    studio,
    more,
    community,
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

/* ---------------------------------------------------------------- places --- */

catalogue.get("/places/pincode/:code", (c) => {
  const place = lookupPincode(c.req.param("code"));
  if (!place) throw notFound("We don't know that pincode.");
  return c.json<PincodeResponse>(place);
});

/* ------------------------------------------------------------- spotlight --- */

/** F-09 Local Artist of the Week for a city; null when no shop qualifies. */
catalogue.get("/spotlight", async (c) => {
  const city = cityBySlug(c.req.query("city") ?? "");
  if (!city) throw notFound("We don't know that city.");
  return c.json<SpotlightResponse>({ spotlight: await spotlightFor(city.slug) });
});

/* ------------------------------------------------------------ storefront --- */

catalogue.get("/storefronts/:handle/page", async (c) => {
  const handle = c.req.param("handle");
  const studio = await resolveStudio(handle);
  if (!studio) throw notFound("That shop doesn't exist.");

  const user = viewer(c);
  const [own, rating, reviews, followers, following, community] = await Promise.all([
    shelfFromDb(handle),
    ratingForShop(handle),
    reviewsForShop(handle),
    followerCount(studio.id),
    isFollowing(user?.id ?? null, studio.id),
    communityTeaser(handle),
  ]);

  return c.json<StorefrontPageResponse>({
    studio,
    live: own.live,
    sold: own.sold,
    rating,
    reviews,
    followers,
    following,
    viewerIsOwner: Boolean(user?.handle && user.handle === studio.handle),
    community,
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

/** The studios directory: real shops only, with counted figures. */
catalogue.get("/storefronts", async (c) => {
  const { studios, total } = await listStudios();
  const ratings = await ratingsForShops(studios.map((studio) => studio.handle));
  return c.json<StudiosResponse>({ studios, total, ratings: Object.fromEntries(ratings) });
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
