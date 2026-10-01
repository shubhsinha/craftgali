/**
 * Moves picture bytes out of Postgres and into R2, one row at a time.
 *
 *   npm run media:move --workspace=apps/api
 *
 * Safe to stop and re-run: each row is uploaded, then flipped to its key and
 * stripped of its bytes in one update, so a row is always servable — from the
 * bucket or from itself. Run it with the R2 variables set (it refuses
 * otherwise), against the database the live API uses.
 *
 * Postgres does not hand the freed space back to the disk until a
 * `vacuum full` of both tables; Neon's storage figure will lag until then.
 */
import { closePool, query, queryOne } from "../db";
import { keyFor, objectStorage, putObject } from "../storage";

const TABLES = [
  { table: "listing_photos", prefix: "photos" },
  { table: "storefront_media", prefix: "media" },
] as const;

async function main() {
  if (!objectStorage) {
    console.error("media:move: R2_BUCKET and its credentials are not set.");
    process.exitCode = 1;
    return;
  }

  for (const { table, prefix } of TABLES) {
    let moved = 0;
    for (;;) {
      /* Ids first, bytes one row at a time: a page of six-megabyte covers
         held in memory at once is how a laptop runs out of it. */
      const batch = await query<{ id: string }>(
        `select id from ${table} where storage_key is null and bytes is not null order by id limit 50`,
      );
      if (!batch.length) break;

      for (const { id } of batch) {
        const row = await queryOne<{ bytes: Buffer; contentType: string }>(
          `select bytes, content_type as "contentType" from ${table} where id = $1 and storage_key is null`,
          [id],
        );
        if (!row) continue;

        const key = keyFor(prefix, id, row.contentType);
        await putObject(key, new Uint8Array(row.bytes), row.contentType);
        await query(`update ${table} set storage_key = $2, bytes = null where id = $1`, [id, key]);
        moved++;
      }
      console.log(`${table}: ${moved} moved`);
    }
    console.log(`${table}: done, ${moved} moved`);
  }
}

main()
  .catch((error) => {
    console.error("media:move:", (error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => closePool());
