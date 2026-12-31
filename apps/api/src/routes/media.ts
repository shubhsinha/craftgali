import { Hono, type Context } from "hono";
import { queryOne } from "../db";
import { UUID } from "../errors";
import { getObject, publicUrl } from "../storage";

/**
 * Pictures.
 *
 * Immutable per id — a change is a new row with a new id — so every answer
 * here is cached hard and for a year, and Cloudflare in front of the API can
 * hold it without ever asking again. A uuid is not a security boundary here:
 * every photo belongs to a listing or a shop that is public anyway.
 *
 * The bytes live in one of two places (see storage.ts). In R2 with a public
 * bucket domain, this answers with a redirect and never touches the bytes. In
 * R2 without one, it streams the object through. In the row, it sends them.
 */
export const media = new Hono();

const IMMUTABLE = "public, max-age=31536000, immutable";

function picture(table: "listing_photos" | "storefront_media" | "community_photos" | "issue_photos") {
  return async (c: Context) => {
    const id = c.req.param("id") ?? "";
    if (!UUID.test(id)) return c.text("Not found", 404);

    const row = await queryOne<{ storageKey: string | null; bytes: Buffer | null; contentType: string }>(
      `select storage_key as "storageKey", bytes, content_type as "contentType" from ${table} where id = $1`,
      [id],
    );
    if (!row) return c.text("Not found", 404);

    if (row.storageKey) {
      const direct = publicUrl(row.storageKey);
      if (direct) {
        c.header("cache-control", IMMUTABLE);
        return c.redirect(direct, 301);
      }

      const object = await getObject(row.storageKey);
      if (!object?.body) return c.text("Not found", 404);
      return c.body(object.body, 200, {
        "content-type": row.contentType,
        ...(object.headers.get("content-length") ? { "content-length": object.headers.get("content-length")! } : {}),
        "cache-control": IMMUTABLE,
      });
    }

    if (!row.bytes) return c.text("Not found", 404);
    return c.body(new Uint8Array(row.bytes), 200, {
      "content-type": row.contentType,
      "content-length": String(row.bytes.length),
      "cache-control": IMMUTABLE,
    });
  };
}

media.get("/photos/:id", picture("listing_photos"));
media.get("/media/:id", picture("storefront_media"));
/* Post photos are members-only content, but an id is only ever shown to
   people who may see the post, and ids are random. */
media.get("/community-photos/:id", picture("community_photos"));
media.get("/issue-photos/:id", picture("issue_photos"));
