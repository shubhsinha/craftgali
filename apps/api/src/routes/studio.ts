import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type {
  CreatedListingResponse,
  DoneResponse,
  OwnPiecesResponse,
  SavedPageResponse,
  ShopRow,
  StudioResponse,
} from "@craftgali/shared/contracts";
import { cityBySlug } from "@craftgali/shared/cities";
import { FREE_SLOTS, MAX_PHOTOS, MAX_PHOTO_MB } from "@craftgali/shared/plans";
import { DEFAULT_HERITAGE, HERITAGE_LAYERS, SKINS, skinIsAvailable, type Heritage } from "@craftgali/shared/skins";
import type { Handover, SkinId, SkinMode, Stream } from "@craftgali/shared/types";
import { query, queryOne, transaction } from "../db";
import { bad, notFound } from "../errors";
import { requireSeller, requireUser, type Vars } from "../auth/middleware";
import { LIMITS, throttle } from "../ratelimit";
import { liveCount, ownPieces, shelfFromDb } from "../domain/listings";
import { resolveStudio } from "../domain/storefronts";
import { awaitingReview } from "../domain/reviews";
import { saveCounts, savedPieces } from "../domain/saves";
import { discardPictures, preparePicture, type PreparedPicture } from "../domain/pictures";
import { deleteObject } from "../storage";
import { shopLocation } from "../domain/places";
import { field, fields, files, jsonBody, placeFrom, str, type Multipart } from "./_input";

/** The signed-in person's own things: their saved list, and their shop. */
export const studio = new Hono<{ Variables: Vars }>();

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const MAX_PHOTO_BYTES = MAX_PHOTO_MB * 1024 * 1024;
const MAX_COVER = 6 * 1024 * 1024;
const MAX_AVATAR = 2 * 1024 * 1024;
const STREAMS: Stream[] = ["art", "decor"];
const HANDOVERS: Handover[] = ["in-person", "seller-courier", "buyer-pickup"];

/* ----------------------------------------------------------------- saved --- */

studio.get("/me/saved", async (c) => {
  const user = requireUser(c);
  const { point } = placeFrom(c);
  const [pieces, pending] = await Promise.all([savedPieces(user.id, point), awaitingReview(user.id)]);
  return c.json<SavedPageResponse>({ pieces, pending });
});

/* ---------------------------------------------------------------- studio --- */

async function shopRow(handle: string): Promise<ShopRow> {
  const row = await queryOne<{
    city_slug: string | null; pickup_neighborhood: string; pincode: string | null;
    skin: SkinId; mode: SkinMode; heritage: Partial<Heritage> | null;
    tagline: string | null; bio: string | null; coverId: string | null; avatarId: string | null;
  }>(
    `select city_slug, pickup_neighborhood, pincode, skin, mode, heritage, tagline, bio,
            (select id from storefront_media m where m.storefront_id = s.id and m.kind = 'cover')  as "coverId",
            (select id from storefront_media m where m.storefront_id = s.id and m.kind = 'avatar') as "avatarId"
       from storefronts s where handle = $1`,
    [handle],
  );
  if (!row) throw notFound("Your storefront has gone missing. Reload and try again.");

  return {
    citySlug: row.city_slug,
    neighbourhood: row.pickup_neighborhood,
    pincode: row.pincode,
    skin: row.skin,
    mode: row.mode,
    heritage: { ...DEFAULT_HERITAGE, ...(row.heritage ?? {}) },
    tagline: row.tagline ?? "",
    bio: row.bio ?? "",
    coverId: row.coverId,
    avatarId: row.avatarId,
  };
}

studio.get("/me/studio", async (c) => {
  const user = requireSeller(c);
  const found = await resolveStudio(user.handle);
  if (!found) throw notFound("Your storefront has gone missing.");

  const [own, live, shop, stats] = await Promise.all([
    shelfFromDb(user.handle),
    liveCount(user.handle),
    shopRow(user.handle),
    studioStats(found.id),
  ]);

  return c.json<StudioResponse>({ studio: found, live: own.live, sold: own.sold, liveCount: live, shop, stats });
});

/* The dashboard's figures, all counted from rows the seller owns. A thread is
   awaiting a reply when its newest message came from the buyer. */
async function studioStats(storefrontId: string) {
  const row = await queryOne<StudioResponse["stats"]>(
    `select
       (select count(*) from saves v join listings l on l.id = v.listing_id
         where l.storefront_id = $1)::int as saves,
       (select count(*) from threads t where t.storefront_id = $1
           and exists (select 1 from messages m where m.thread_id = t.id))::int as conversations,
       (select count(*) from threads t where t.storefront_id = $1
           and (select m.sender_id from messages m where m.thread_id = t.id
                 order by m.created_at desc limit 1) = t.buyer_id)::int as "awaitingReply",
       (select count(*) from listings l where l.storefront_id = $1 and l.status = 'sold')::int as sold`,
    [storefrontId],
  );
  return row!;
}

studio.get("/me/pieces", async (c) => {
  const user = requireSeller(c);
  const pieces = await ownPieces(user.handle);
  /* Counts only. Nothing here hands a seller a list of names. */
  const saves = await saveCounts(pieces.map((piece) => piece.id));
  const shop = await shopRow(user.handle);

  return c.json<OwnPiecesResponse>({
    pieces,
    saves: Object.fromEntries(saves),
    shop: { citySlug: shop.citySlug, neighbourhood: shop.neighbourhood },
  });
});

/* ---------------------------------------------------------------- create --- */

function slugify(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "piece";
}

async function freeSlug(storefrontId: string, base: string) {
  const taken = await query<{ slug: string }>(
    "select slug from listings where storefront_id = $1 and slug like $2",
    [storefrontId, `${base}%`],
  );
  const used = new Set(taken.map((row) => row.slug));
  if (!used.has(base)) return base;
  for (let n = 2; n < 500; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
  return `${base}-${Date.now()}`;
}

/* Six photographs of four megabytes, plus the fields. */
studio.post("/me/pieces", bodyLimit({ maxSize: (MAX_PHOTOS * MAX_PHOTO_MB + 2) * 1024 * 1024 }), async (c) => {
  const user = requireSeller(c);
  await throttle(`listing:user:${user.id}`, LIMITS.createListing);

  const form = (await c.req.parseBody({ all: true })) as Multipart;

  const title = field(form, "title");
  const medium = field(form, "medium");
  const dimensions = field(form, "dimensions");
  const priceRaw = field(form, "price").replace(/[^0-9]/g, "");
  const stream = field(form, "stream") as Stream;
  const story = field(form, "story");
  const materials = field(form, "materials");
  const edition = field(form, "edition") || "One of one";
  const framing = field(form, "framing");
  const yearRaw = field(form, "year");
  const hoursRaw = field(form, "hours");
  const handover = fields(form, "handover").filter((h): h is Handover => HANDOVERS.includes(h as Handover));

  if (!title) throw bad("Give the piece a title.", "title");
  if (title.length > 90) throw bad("Keep the title under 90 characters.", "title");
  if (!STREAMS.includes(stream)) throw bad("Say what kind of piece this is.", "stream");
  if (!medium) throw bad("What is it made of or painted in?", "medium");
  if (!dimensions) throw bad("Buyers need the size before they ask.", "dimensions");

  const priceInr = Number(priceRaw);
  if (!priceInr || priceInr < 100) throw bad("Set a price of at least ₹100.", "price");
  if (priceInr > 10_000_000) {
    throw bad("That price looks like a typo. Contact us for anything above ₹1,00,00,000.", "price");
  }
  if (!handover.length) throw bad("Choose at least one way to hand it over.", "handover");

  const year = yearRaw ? Number(yearRaw) : null;
  if (year !== null && (Number.isNaN(year) || year < 1900 || year > new Date().getFullYear())) {
    throw bad("That year doesn't look right.", "year");
  }
  const hours = hoursRaw ? Number(hoursRaw) : null;
  if (hours !== null && (Number.isNaN(hours) || hours < 0 || hours > 10000)) {
    throw bad("Hours should be a plain number.", "hours");
  }

  const photos = files(form, "photos");
  if (!photos.length) throw bad("Add at least one photograph.", "photos");
  if (photos.length > MAX_PHOTOS) throw bad(`Up to ${MAX_PHOTOS} photographs.`, "photos");
  for (const file of photos) {
    if (!ALLOWED_TYPES.includes(file.type)) throw bad("Photographs must be JPEG, PNG, WebP or AVIF.", "photos");
    if (file.size > MAX_PHOTO_BYTES) throw bad(`Each photograph must be under ${MAX_PHOTO_MB} MB.`, "photos");
  }

  const shop = await queryOne<{ id: string }>("select id from storefronts where handle = $1", [user.handle]);
  if (!shop) throw notFound("Your storefront has gone missing. Reload and try again.");

  /* The shelf is a live-at-once count, not a lifetime cap. §4.2 */
  if ((await liveCount(user.handle)) >= FREE_SLOTS) {
    throw bad(`All ${FREE_SLOTS} of your free slots are full. Mark a piece sold to free one, or go Pro for unlimited.`);
  }

  const slug = await freeSlug(shop.id, slugify(title));
  let pictures: PreparedPicture[];
  try {
    pictures = await Promise.all(photos.map((file) => preparePicture("photos", file)));
  } catch (error) {
    console.error("createListing upload failed:", (error as Error).message);
    throw bad("Could not upload the photographs. Try again.", "photos");
  }

  let id: string;
  try {
    id = await transaction(async (run) => {
      const [row] = await run<{ id: string }>(
        `insert into listings
           (storefront_id, title, slug, story, price_inr, stream, medium, dimensions,
            year, materials, edition, hours, framing, handover, negotiable, ai_assisted, status)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'live')
         returning id`,
        [
          shop.id, title, slug, story || null, priceInr, stream, medium, dimensions,
          year, materials || null, edition, hours, framing || null, handover,
          field(form, "negotiable") === "on", field(form, "aiAssisted") === "on",
        ],
      );
      for (const [position, photo] of pictures.entries()) {
        await run(
          `insert into listing_photos (id, listing_id, bytes, storage_key, content_type, position)
           values ($1, $2, $3, $4, $5, $6)`,
          [photo.id, row.id, photo.bytes, photo.storageKey, photo.contentType, position],
        );
      }
      return row.id;
    });
  } catch (error) {
    console.error("createListing failed:", (error as Error).message);
    await discardPictures(pictures);
    throw bad("Could not save the piece. Try again.");
  }

  return c.json<CreatedListingResponse>({ id }, 201);
});

/* ---------------------------------------------------------- status moves --- */

studio.patch("/me/pieces/:id/status", async (c) => {
  const user = requireSeller(c);
  const id = c.req.param("id");
  const body = await jsonBody(c);
  const next = str(body, "status");
  if (!["live", "sold", "archived"].includes(next)) throw bad("Unknown status.");

  const soldFor = next === "sold" ? str(body, "soldFor").replace(/[^0-9]/g, "") : "";

  /* The buyer, if the seller named one. The answer never says whether the
     address has an account, or any seller could test strangers' emails. */
  let buyerId: string | null = null;
  const buyerEmail = next === "sold" ? str(body, "buyerEmail").toLowerCase() : "";
  if (buyerEmail) {
    const buyer = await queryOne<{ id: string }>("select id from users where email = $1", [buyerEmail]);
    if (buyer) buyerId = buyer.id;
  }

  /* Scoped to this seller's own storefront. */
  const moved = await queryOne<{ title: string }>(
    `update listings l
        set status = $3,
            sold_for_inr = case when $3 = 'sold'
                                then coalesce(nullif($4, '')::integer, l.price_inr)
                                else null end,
            buyer_id = case when $3 = 'sold' then $5::uuid else null end,
            sold_at  = case when $3 = 'sold' then now() else null end,
            updated_at = now()
       from storefronts s
      where l.storefront_id = s.id and s.handle = $1 and l.id = $2
      returning l.title`,
    [user.handle, id, next, soldFor, buyerId],
  );
  if (!moved) throw notFound("That piece is no longer yours to move.");

  let done: string;
  if (buyerEmail) {
    done = `Marked sold. If that email has a CraftGali account, they can now review ${moved.title}.`;
  } else if (next === "sold") {
    done = "Marked sold. A slot has freed.";
  } else {
    done = next === "live" ? "Back on the shelf." : "Archived. The slot is free.";
  }
  return c.json<DoneResponse>({ done });
});

/* ------------------------------------------------------------- handover --- */

studio.patch("/me/storefront/handover", async (c) => {
  const user = requireSeller(c);
  await throttle(`handover:user:${user.id}`, LIMITS.updateShop);

  const body = await jsonBody(c);
  const city = cityBySlug(str(body, "city"));
  if (!city) throw bad("Pick the city you hand over in.", "city");

  const neighbourhood = str(body, "neighbourhood");
  if (!neighbourhood) throw bad("Buyers see a neighbourhood, never your address.", "neighbourhood");
  if (neighbourhood.length > 80) throw bad("That neighbourhood name is too long.", "neighbourhood");

  const location = shopLocation(city, str(body, "pincode"));
  if (!location) throw bad("We don't know that pincode. Check the six digits.", "pincode");

  await query(
    `update storefronts
        set city_slug = $2, pickup_neighborhood = $3, pincode = $4, lat = $5, lng = $6, updated_at = now()
      where handle = $1`,
    [user.handle, city.slug, neighbourhood, location.pincode, location.lat, location.lng],
  );
  return c.json<DoneResponse>({ done: `Handover set to ${neighbourhood}, ${city.name}.` });
});

/* ---------------------------------------------------------------- words --- */

studio.patch("/me/storefront/details", async (c) => {
  const user = requireSeller(c);
  await throttle(`shopdetails:user:${user.id}`, LIMITS.shopDetails);

  const body = await jsonBody(c);
  const tagline = str(body, "tagline");
  const bio = str(body, "bio");
  if (tagline.length > 140) throw bad("Keep the line under 140 characters.", "tagline");
  if (bio.length > 1500) throw bad("Keep the about text under 1,500 characters.", "bio");

  await query(
    "update storefronts set tagline = $2, bio = $3, updated_at = now() where handle = $1",
    [user.handle, tagline || null, bio || null],
  );
  return c.json<DoneResponse>({ done: "Saved. It's on your storefront now." });
});

/* ------------------------------------------------------------- pictures --- */

studio.put("/me/storefront/media", bodyLimit({ maxSize: MAX_COVER + 1024 * 1024 }), async (c) => {
  const user = requireSeller(c);
  await throttle(`shopmedia:user:${user.id}`, LIMITS.shopMedia);

  const form = (await c.req.parseBody({ all: true })) as Multipart;
  const kind = field(form, "kind");
  if (kind !== "cover" && kind !== "avatar") throw bad("Unknown picture slot.");

  const [file] = files(form, "file");
  if (!file) throw bad("Choose a picture first.", kind);
  if (!ALLOWED_TYPES.includes(file.type)) throw bad("JPEG, PNG, WebP or AVIF only.", kind);
  const max = kind === "cover" ? MAX_COVER : MAX_AVATAR;
  if (file.size > max) throw bad(`Keep it under ${max / 1024 / 1024} MB.`, kind);

  const shop = await queryOne<{ id: string }>("select id from storefronts where handle = $1", [user.handle]);
  if (!shop) throw notFound("Your storefront has gone missing.");

  let picture: PreparedPicture;
  try {
    picture = await preparePicture("media", file);
  } catch (error) {
    console.error("shopMedia upload failed:", (error as Error).message);
    throw bad("Could not upload that picture. Try again.", kind);
  }

  const previous = await queryOne<{ storageKey: string | null }>(
    `select storage_key as "storageKey" from storefront_media where storefront_id = $1 and kind = $2`,
    [shop.id, kind],
  );

  /* One of each per shop; a new upload replaces the old row with a new id, so
     any cached copy of the old picture is simply never asked for again. */
  try {
    await query(
      `insert into storefront_media (id, storefront_id, kind, bytes, storage_key, content_type)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (storefront_id, kind) do update
          set id = excluded.id,
              bytes = excluded.bytes,
              storage_key = excluded.storage_key,
              content_type = excluded.content_type,
              created_at = now()`,
      [picture.id, shop.id, kind, picture.bytes, picture.storageKey, picture.contentType],
    );
  } catch (error) {
    await discardPictures([picture]);
    throw error;
  }

  if (previous?.storageKey) await deleteObject(previous.storageKey);
  return c.json<DoneResponse>({ done: kind === "cover" ? "Cover updated." : "Portrait updated." });
});

/* ----------------------------------------------------------------- skin --- */

studio.put("/me/storefront/skin", async (c) => {
  const user = requireSeller(c);
  await throttle(`publishskin:user:${user.id}`, LIMITS.publishSkin);

  const body = await jsonBody(c);
  const hue = str(body, "hue");
  const mode = str(body, "mode");
  if (!(hue in SKINS)) throw bad("Pick one of the four hues.");
  if (mode !== "light" && mode !== "dark") throw bad("Pick light or dark.");

  /* Everyone is on the free plan until billing exists. */
  const pro = false;
  if (!skinIsAvailable(hue as SkinId, pro)) throw bad(`${SKINS[hue as SkinId].name} needs Pro Studio.`);

  const given = (body.heritage && typeof body.heritage === "object" ? body.heritage : {}) as Record<string, unknown>;
  const heritage: Record<string, boolean> = {};
  for (const layer of HERITAGE_LAYERS) heritage[layer.id] = given[layer.id] === true;

  await query(
    "update storefronts set skin = $2, mode = $3, heritage = $4::jsonb, updated_at = now() where handle = $1",
    [user.handle, hue, mode, JSON.stringify(heritage)],
  );
  return c.json<DoneResponse>({ done: `Published. Your shop is now ${SKINS[hue as SkinId].name}, ${mode}.` });
});
