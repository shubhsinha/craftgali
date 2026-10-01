import { Hono, type Context } from "hono";
import { queryOne } from "../db";
import { UUID } from "../errors";

/**
 * Pictures, out of the database.
 *
 * Immutable per id — a change is a new row with a new id — so they are cached
 * hard and for a year, and Cloudflare in front of the API can hold them
 * without ever asking again. A uuid is not a security boundary here: every
 * photo belongs to a listing or a shop that is public anyway.
 *
 * This is the first thing to move to object storage as uploads grow; the URL
 * shape stays and this handler becomes a redirect.
 */
export const media = new Hono();

function picture(table: "listing_photos" | "storefront_media") {
  return async (c: Context) => {
    const id = c.req.param("id") ?? "";
    if (!UUID.test(id)) return c.text("Not found", 404);

    const row = await queryOne<{ bytes: Buffer; content_type: string }>(
      `select bytes, content_type from ${table} where id = $1`,
      [id],
    );
    if (!row) return c.text("Not found", 404);

    return c.body(new Uint8Array(row.bytes), 200, {
      "content-type": row.content_type,
      "content-length": String(row.bytes.length),
      "cache-control": "public, max-age=31536000, immutable",
    });
  };
}

media.get("/photos/:id", picture("listing_photos"));
media.get("/media/:id", picture("storefront_media"));
