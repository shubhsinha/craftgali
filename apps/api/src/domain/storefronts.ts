import { query, queryOne } from "../db";
import { DEFAULT_HERITAGE } from "@craftgali/shared/skins";
import type { SkinId, SkinMode, Studio } from "@craftgali/shared/types";

interface StorefrontRow {
  id: string;
  name: string;
  handle: string;
  categories: string[];
  pickupNeighborhood: string;
  citySlug: string | null;
  tagline: string | null;
  bio: string | null;
  skin: SkinId;
  mode: SkinMode;
  heritage: Record<string, boolean> | null;
  coverId: string | null;
  avatarId: string | null;
  city: string | null;
  artist: string;
  joined: number;
  live: number;
  sold: number;
}

const SELECT = `
  select s.id,
         s.name,
         s.handle,
         s.categories,
         s.pickup_neighborhood as "pickupNeighborhood",
         s.city_slug           as "citySlug",
         s.tagline,
         s.bio,
         s.skin,
         s.mode,
         s.heritage,
         (select id from storefront_media m where m.storefront_id = s.id and m.kind = 'cover')  as "coverId",
         (select id from storefront_media m where m.storefront_id = s.id and m.kind = 'avatar') as "avatarId",
         u.city,
         u.full_name as artist,
         extract(year from u.created_at)::int as joined,
         (select count(*) from listings l where l.storefront_id = s.id and l.status = 'live')::int as live,
         (select count(*) from listings l where l.storefront_id = s.id and l.status = 'sold')::int as sold
    from storefronts s
    join users u on u.id = s.owner_id
   where s.status = 'active'`;

/** A storefront row as the pages render it. Every figure is counted, none stated. */
function rowToStudio(row: StorefrontRow): Studio & { id: string } {
  return {
    id: row.id,
    handle: row.handle,
    name: row.name,
    artist: row.artist,
    shortName: row.artist.split(" ")[0],
    city: row.city ?? row.pickupNeighborhood,
    citySlug: row.citySlug ?? undefined,
    neighbourhood: row.pickupNeighborhood,
    discipline: row.categories.join(" · ") || "Handmade",
    skin: row.skin,
    mode: row.mode,
    heritage: row.heritage ?? DEFAULT_HERITAGE,
    coverId: row.coverId ?? undefined,
    avatarId: row.avatarId ?? undefined,
    seed: seedFor(row.handle),
    /* No verification flow exists yet, so no shop can claim the badge. */
    verifiedMaker: false,
    joined: row.joined,
    place: [row.city ?? row.pickupNeighborhood, `since ${row.joined}`].filter(Boolean).join(" · "),
    quote: row.tagline ?? undefined,
    blurb: row.bio ?? undefined,
    /* Reply time is not measured yet; an empty string renders as nothing. */
    stats: { live: row.live, sold: row.sold, repliesIn: "" },
  };
}

/** Resolves /artist/<handle>. Only a real, active storefront row is a shop. */
export async function resolveStudio(handle: string): Promise<(Studio & { id: string }) | null> {
  const row = await queryOne<StorefrontRow>(`${SELECT} and s.handle = $1`, [handle]);
  return row ? rowToStudio(row) : null;
}

/** The studios directory: every active shop, busiest shelves first. */
export async function listStudios(limit = 100) {
  const [rows, total] = await Promise.all([
    query<StorefrontRow>(`${SELECT} order by live desc, s.created_at desc limit $1`, [limit]),
    queryOne<{ n: number }>("select count(*)::int as n from storefronts where status = 'active'"),
  ]);
  return { studios: rows.map(rowToStudio), total: total?.n ?? 0 };
}

function seedFor(handle: string) {
  return [...handle].reduce((total, char) => total + char.charCodeAt(0), 0) % 900;
}
