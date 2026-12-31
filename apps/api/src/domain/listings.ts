import { query, queryOne } from "../db";
import { distanceKm } from "@craftgali/shared/cities";
import type { AuctionSummary, Handover, Piece, Stream, TabCounts } from "@craftgali/shared/types";

/**
 * Listings, mapped into the `Piece` shape the pages render. Every piece a
 * buyer sees is a row here.
 */

export interface ListingRow {
  id: string;
  slug: string;
  title: string;
  story: string | null;
  priceInr: number;
  soldForInr: number | null;
  stream: Stream;
  medium: string;
  dimensions: string;
  year: number | null;
  materials: string | null;
  edition: string | null;
  hours: number | null;
  framing: string | null;
  handover: Handover[];
  negotiable: boolean;
  aiAssisted: boolean;
  status: string;
  handle: string;
  shopName: string;
  citySlug: string | null;
  neighbourhood: string;
  photoIds: string[];
  /* The shop's point. Read for measuring, never copied onto a Piece. */
  shopLat: number | null;
  shopLng: number | null;
  auction?: AuctionSummary | null;
}

export type Point = { lat: number; lng: number };

export const SELECT_LISTING = `
  select l.id,
         l.slug,
         l.title,
         l.story,
         l.price_inr    as "priceInr",
         l.sold_for_inr as "soldForInr",
         l.stream,
         l.medium,
         l.dimensions,
         l.year,
         l.materials,
         l.edition,
         l.hours,
         l.framing,
         l.handover,
         l.negotiable,
         l.ai_assisted  as "aiAssisted",
         l.status,
         s.handle,
         s.name         as "shopName",
         s.city_slug    as "citySlug",
         s.pickup_neighborhood as "neighbourhood",
         s.lat          as "shopLat",
         s.lng          as "shopLng",
         (select json_build_object(
                   'id', a.id, 'endsAt', a.ends_at, 'stepInr', a.step_inr, 'bids', count(b.id),
                   'currentInr', coalesce(max(b.amount_inr), a.start_price_inr))
            from auctions a left join bids b on b.auction_id = a.id
           where a.listing_id = l.id and a.status = 'live'
           group by a.id) as auction,
         coalesce(
           (select array_agg(p.id::text order by p.position, p.created_at)
              from listing_photos p where p.listing_id = l.id),
           '{}'
         ) as "photoIds"
    from listings l
    join storefronts s on s.id = l.storefront_id`;

export /** A stable number in [0,900) from a uuid, for placeholder photography. */
function seedFromId(id: string) {
  let total = 0;
  for (const char of id) total = (total * 31 + char.charCodeAt(0)) % 900;
  return total;
}

export function rowToPiece(row: ListingRow): Piece {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    /* Only read when a listing has no photographs — which the create form does
       not allow, but a seeded row or one whose pictures were removed can be.
       Deriving it from the id keeps such a piece visually distinct instead of
       giving every one of them the same placeholder. */
    seed: seedFromId(row.id),
    photoIds: row.photoIds,
    priceInr: row.priceInr,
    soldForInr: row.soldForInr ?? undefined,
    medium: row.medium,
    dimensions: row.dimensions,
    year: row.year ?? undefined,
    stream: row.stream,
    studio: { name: row.shopName, handle: row.handle },
    negotiable: row.negotiable,
    /* Verification is a property of the studio, and no verification flow
       exists yet, so no piece carries the badge. */
    verifiedMaker: false,
    aiAssisted: row.aiAssisted,
    handover: row.handover,
    citySlug: row.citySlug ?? undefined,
    auction: row.auction ?? undefined,
    detail: {
      story: row.story ? row.story.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean) : [],
      hours: row.hours ?? undefined,
      materials: row.materials ?? "",
      edition: row.edition ?? "One of one",
      framing: row.framing ?? undefined,
      meetNote: `Meet around ${row.neighbourhood} and pay on handover.`,
    },
  };
}

/** Rows to pieces, each measured from the buyer when a point is given. */
export function piecesFrom(rows: ListingRow[], from?: Point): Piece[] {
  return rows.map((row) => {
    const piece = rowToPiece(row);
    if (!from || row.shopLat === null || row.shopLng === null) return piece;
    const km = distanceKm(from, { lat: row.shopLat, lng: row.shopLng });
    return { ...piece, distanceKm: Math.round(km * 10) / 10 };
  });
}

/* Great-circle km from a bound point ($lat, $lng) to the shop, in SQL. */
function distanceSql(lat: string, lng: string) {
  return `(6371 * 2 * asin(sqrt(
            power(sin(radians(s.lat - ${lat}) / 2), 2)
          + cos(radians(${lat})) * cos(radians(s.lat)) * power(sin(radians(s.lng - ${lng}) / 2), 2))))`;
}

/* A piece is out of the shop feeds while it is up for auction, and for a week
   after it was won while the shop and the winner settle the handover. */
const AUCTION_HOLD = `not exists (select 1 from auctions a where a.listing_id = l.id
  and (a.status = 'live' or (a.status = 'ended' and a.winner_id is not null and a.ends_at > now() - interval '7 days')))`;
const IN_AUCTION = `exists (select 1 from auctions a where a.listing_id = l.id and a.status = 'live' and a.ends_at > now())`;

/* Saves in the last 30 days: what makes a piece Featured. */
const RECENT_SAVES = `(select count(*) from saves v where v.listing_id = l.id and v.created_at > now() - interval '30 days')`;

/** How many listings a feed request fetches. */
export const FEED_PAGE = 48;

export interface FeedQuery {
  stream?: Stream;
  /** A special tab. Featured: live pieces saved in the last 30 days, most-saved
      first. Auctions: pieces up for auction, ending soonest first. */
  tab?: "featured" | "auctions";
  /** Only shops within `radiusKm` of this point. */
  near?: { point: Point; radiusKm: number };
  q?: string;
  /** F-08 Under-X: only pieces priced at or under this many rupees. */
  maxPrice?: number;
  page?: number;
}

/**
 * One page of the feed, filtered in Postgres.
 *
 * The first version loaded every live listing on every request and let the
 * browser filter — fine at a hundred rows, a full table scan and a megabyte of
 * JSON at a hundred thousand. This pushes stream, city and the search term into
 * the query, pages it, and leans on idx_listings_feed.
 */
export async function feedPage(opts: FeedQuery = {}): Promise<{ pieces: Piece[]; hasMore: boolean }> {
  const page = Math.max(0, opts.page ?? 0);
  const where: string[] = ["l.status in ('live','sold')", "s.status = 'active'"];
  const params: unknown[] = [];

  if (opts.stream) { params.push(opts.stream); where.push(`l.stream = $${params.length}`); }
  if (opts.near) {
    params.push(opts.near.point.lat, opts.near.point.lng, opts.near.radiusKm);
    const n = params.length;
    where.push(`${distanceSql(`$${n - 2}`, `$${n - 1}`)} <= $${n}`);
  }
  if (opts.q?.trim()) {
    params.push(`%${opts.q.trim()}%`);
    where.push(`(l.title ilike $${params.length} or l.medium ilike $${params.length} or s.name ilike $${params.length})`);
  }
  if (opts.maxPrice) { params.push(opts.maxPrice); where.push(`l.price_inr <= $${params.length}`); }
  let order = "l.created_at desc";
  if (opts.tab === "auctions") {
    where.push("l.status = 'live'", IN_AUCTION);
    order = "(select a.ends_at from auctions a where a.listing_id = l.id and a.status = 'live') asc";
  } else {
    where.push(AUCTION_HOLD);
  }
  if (opts.tab === "featured") {
    where.push("l.status = 'live'", `${RECENT_SAVES} > 0`);
    order = `${RECENT_SAVES} desc, l.created_at desc`;
  }

  params.push(FEED_PAGE + 1, page * FEED_PAGE);
  const rows = await query<ListingRow>(
    `${SELECT_LISTING} where ${where.join(" and ")}
      order by ${order}
      limit $${params.length - 1} offset $${params.length}`,
    params,
  );

  return {
    pieces: piecesFrom(rows.slice(0, FEED_PAGE), opts.near?.point),
    hasMore: rows.length > FEED_PAGE,
  };
}

/** Live pieces per tab inside the buyer's radius, for the tab counts. */
export async function tabCounts(point: Point, radiusKm: number): Promise<TabCounts> {
  const row = await queryOne<Pick<TabCounts, "art" | "decor" | "featured" | "auctions">>(
    `select count(*) filter (where l.stream = 'art' and ${AUCTION_HOLD})::int   as art,
            count(*) filter (where l.stream = 'decor' and ${AUCTION_HOLD})::int as decor,
            count(*) filter (where ${RECENT_SAVES} > 0 and ${AUCTION_HOLD})::int as featured,
            count(*) filter (where ${IN_AUCTION})::int as auctions
       from listings l join storefronts s on s.id = l.storefront_id
      where l.status = 'live' and s.status = 'active' and ${distanceSql("$1", "$2")} <= $3`,
    [point.lat, point.lng, radiusKm],
  );
  return {
    art: row?.art ?? 0,
    decor: row?.decor ?? 0,
    featured: row?.featured ?? 0,
    "pre-loved": 0,
    auctions: row?.auctions ?? 0,
  };
}

/** A shop's other live pieces, newest first, for "More from" on a listing. */
export async function moreFromShop(handle: string, exceptId: string, from?: Point, limit = 6): Promise<Piece[]> {
  const rows = await query<ListingRow>(
    `${SELECT_LISTING} where s.handle = $1 and l.id <> $2 and l.status = 'live'
      order by l.created_at desc limit $3`,
    [handle, exceptId, limit],
  );
  return piecesFrom(rows, from);
}

export async function pieceBySlugOrId(idOrSlug: string, from?: Point): Promise<Piece | null> {
  const byId = /^[0-9a-f-]{36}$/i.test(idOrSlug);
  const row = await queryOne<ListingRow>(
    `${SELECT_LISTING} where ${byId ? "l.id = $1" : "l.slug = $1"} and l.status in ('live','sold') limit 1`,
    [idOrSlug],
  );
  return row ? piecesFrom([row], from)[0] : null;
}

/** One shop's shelf, for the storefront and the studio. */
export async function shelfFromDb(handle: string) {
  const rows = await query<ListingRow>(
    `${SELECT_LISTING} where s.handle = $1 and l.status in ('live','sold')
      order by l.created_at desc`,
    [handle],
  );
  const pieces = rows.map(rowToPiece);
  return {
    live: pieces.filter((p) => !p.soldForInr),
    sold: pieces.filter((p) => p.soldForInr),
  };
}

/** Everything the seller owns, drafts and archive included. */
export async function ownPieces(handle: string) {
  const rows = await query<ListingRow & { status: string }>(
    `${SELECT_LISTING} where s.handle = $1 order by l.created_at desc`,
    [handle],
  );
  return rows.map((row) => ({ ...rowToPiece(row), status: row.status }));
}

/** Live pieces count against the plan's slots; sold and archived do not. */
export async function liveCount(handle: string) {
  const row = await queryOne<{ n: string }>(
    `select count(*) as n from listings l
       join storefronts s on s.id = l.storefront_id
      where s.handle = $1 and l.status = 'live'`,
    [handle],
  );
  return Number(row?.n ?? 0);
}
