import type { Piece } from "@craftgali/shared/types";
import type { Purchase } from "@craftgali/shared/contracts";
import { query, queryOne } from "../db";
import { distanceKm } from "@craftgali/shared/cities";
import { rowToPiece, type ListingRow, type Point } from "./listings";

/**
 * Pre-Loved: a piece bought on CraftGali, sold on by the buyer recorded on it.
 *
 * A resale borrows the original listing's photographs and details and keeps
 * its artist credited; the price, the place and the seller are its own. As a
 * `Piece` its id is the resale's and `resaleOf` is the listing's.
 */

const SELECT_RESALE = `
  select r.id,
         l.slug,
         l.title,
         l.story,
         r.price_inr    as "priceInr",
         null::integer  as "soldForInr",
         l.stream,
         l.medium,
         l.dimensions,
         l.year,
         l.materials,
         l.edition,
         l.hours,
         l.framing,
         '{in-person}'::text[] as handover,
         false          as negotiable,
         l.ai_assisted  as "aiAssisted",
         r.status,
         s.handle,
         s.name         as "shopName",
         r.city_slug    as "citySlug",
         r.neighbourhood,
         r.lat          as "shopLat",
         r.lng          as "shopLng",
         l.id           as "resaleOf",
         r.note,
         split_part(u.full_name, ' ', 1) as "sellerName",
         coalesce(
           (select array_agg(p.id::text order by p.position, p.created_at)
              from listing_photos p where p.listing_id = l.id),
           '{}'
         ) as "photoIds"
    from resales r
    join listings l on l.id = r.listing_id
    join storefronts s on s.id = l.storefront_id
    join users u on u.id = r.seller_id`;

type ResaleRow = ListingRow & { resaleOf: string; note: string | null; sellerName: string };

/* Great-circle km from a bound point to the resale's own point, in SQL. */
const distance = (lat: string, lng: string) => `(6371 * 2 * asin(sqrt(
    power(sin(radians(r.lat - ${lat}) / 2), 2)
  + cos(radians(${lat})) * cos(radians(r.lat)) * power(sin(radians(r.lng - ${lng}) / 2), 2))))`;

function toPiece(row: ResaleRow, from?: Point): Piece {
  const piece: Piece = {
    ...rowToPiece(row),
    resaleOf: row.resaleOf,
    badges: ["Pre-Loved"],
  };
  if (from && row.shopLat !== null && row.shopLng !== null) {
    piece.distanceKm = Math.round(distanceKm(from, { lat: row.shopLat, lng: row.shopLng }) * 10) / 10;
  }
  return piece;
}

/** Live resales near a point, newest first. */
export async function resaleFeed(opts: { near: { point: Point; radiusKm: number }; q?: string; maxPrice?: number; page: number; size: number }) {
  const params: unknown[] = [opts.near.point.lat, opts.near.point.lng, opts.near.radiusKm];
  const where = ["r.status = 'live'", `${distance("$1", "$2")} <= $3`];
  if (opts.q?.trim()) {
    params.push(`%${opts.q.trim()}%`);
    where.push(`(l.title ilike $${params.length} or l.medium ilike $${params.length} or s.name ilike $${params.length})`);
  }
  if (opts.maxPrice) { params.push(opts.maxPrice); where.push(`r.price_inr <= $${params.length}`); }
  params.push(opts.size + 1, opts.page * opts.size);
  const rows = await query<ResaleRow>(
    `${SELECT_RESALE} where ${where.join(" and ")}
      order by r.created_at desc
      limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  return {
    pieces: rows.slice(0, opts.size).map((row) => toPiece(row, opts.near.point)),
    hasMore: rows.length > opts.size,
  };
}

export async function resaleCount(point: Point, radiusKm: number) {
  const row = await queryOne<{ n: number }>(
    `select count(*)::int as n from resales r where r.status = 'live' and ${distance("$1", "$2")} <= $3`,
    [point.lat, point.lng, radiusKm],
  );
  return row?.n ?? 0;
}

/** One live resale, for its public page. */
export async function liveResale(id: string, from?: Point) {
  const row = await queryOne<ResaleRow>(`${SELECT_RESALE} where r.id = $1 and r.status = 'live'`, [id]);
  if (!row) return null;
  return { piece: toPiece(row, from), row };
}

/** What this person is recorded as having bought, with any resale of it. */
export async function purchases(userId: string): Promise<Purchase[]> {
  return query<Purchase>(
    `select l.id, l.title, s.name as "shopName", l.sold_at as "boughtAt",
            coalesce(
              (select array_agg(p.id::text order by p.position, p.created_at)
                 from listing_photos p where p.listing_id = l.id),
              '{}'
            ) as "photoIds",
            (select json_build_object('id', r.id, 'status', r.status, 'priceInr', r.price_inr)
               from resales r where r.listing_id = l.id and r.seller_id = $1
              order by (r.status = 'live') desc, r.created_at desc limit 1) as resale
       from listings l join storefronts s on s.id = l.storefront_id
      where l.buyer_id = $1 and l.status = 'sold'
      order by l.sold_at desc nulls last`,
    [userId],
  );
}
