import type { Piece, Studio } from "@craftgali/shared/types";
import { query, queryOne } from "../db";
import { moreFromShop } from "./listings";
import { resolveStudio } from "./storefronts";

/**
 * F-09 Local Artist of the Week (migration 0012).
 *
 * The first read of a week in a city picks the shop: active, at least one
 * live piece, and not the spotlight in that city or any other during the last
 * 12 weeks. Among those, the shop with the most live pieces, then the one
 * spotlit longest ago (never first), then the oldest shop. The insert is
 * keyed on (week, city), so two first readers agree on one pick.
 */

const FAIR_WEEKS = 12;

export interface Spotlight {
  weekOf: string;
  studio: Studio & { id: string };
  pieces: Piece[];
}

export async function spotlightFor(citySlug: string): Promise<Spotlight | null> {
  /* Monday of this week, in India. */
  const week = `(date_trunc('week', now() at time zone 'Asia/Kolkata'))::date`;

  let row = await queryOne<{ weekOf: string; handle: string }>(
    `select to_char(sp.week_of, 'YYYY-MM-DD') as "weekOf", s.handle
       from spotlights sp join storefronts s on s.id = sp.storefront_id
      where sp.week_of = ${week} and sp.city_slug = $1 and s.status = 'active'`,
    [citySlug],
  );

  if (!row) {
    await query(
      `insert into spotlights (week_of, city_slug, storefront_id)
       select ${week}, $1, s.id
         from storefronts s
        where s.city_slug = $1 and s.status = 'active'
          and exists (select 1 from listings l where l.storefront_id = s.id and l.status = 'live')
          and not exists (select 1 from spotlights p where p.storefront_id = s.id
                           and p.week_of > ${week} - ${FAIR_WEEKS * 7})
        order by (select count(*) from listings l where l.storefront_id = s.id and l.status = 'live') desc,
                 (select max(p.week_of) from spotlights p where p.storefront_id = s.id) asc nulls first,
                 s.created_at asc
        limit 1
       on conflict (week_of, city_slug) do nothing`,
      [citySlug],
    );
    row = await queryOne<{ weekOf: string; handle: string }>(
      `select to_char(sp.week_of, 'YYYY-MM-DD') as "weekOf", s.handle
         from spotlights sp join storefronts s on s.id = sp.storefront_id
        where sp.week_of = ${week} and sp.city_slug = $1`,
      [citySlug],
    );
  }
  if (!row) return null;

  const studio = await resolveStudio(row.handle);
  if (!studio) return null;
  return { weekOf: row.weekOf, studio, pieces: await moreFromShop(row.handle, "00000000-0000-0000-0000-000000000000", undefined, 3) };
}
