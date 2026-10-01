/*
 * Applies migrations/*.sql in order, recording each in schema_migrations so a
 * re-run is a no-op.
 *
 * Runs in two places and has to work in both:
 *   - locally,   `npm run migrate` from apps/api, reading .env.local
 *   - in the container, from the entrypoint, reading the real environment
 *
 * Paths are taken from the working directory, which is apps/api in the repo
 * and /app in the image; both hold a migrations/ folder beside this script's
 * caller. Bundled by esbuild into dist/migrate.cjs for the image, so nothing
 * here may use import.meta or top-level await.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import pg from "pg";

/* A .env.local is a developer convenience. Real environment wins over it, so a
   stale local file can never quietly point production at the wrong database. */
function loadLocalEnv() {
  const file = resolve(process.cwd(), ".env.local");
  if (!existsSync(file)) return;

  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    if (process.env[key]) continue;
    process.env[key] = line.slice(eq + 1).trim().replace(/^"|"$/g, "");
  }
}

/*
 * One deploy at a time.
 *
 * Every container runs this on start, so two replicas coming up together would
 * otherwise race to apply the same file. A session-level advisory lock costs
 * nothing and makes the second one wait and then find nothing to do.
 */
const LOCK = 8_140_991;

async function main() {
  loadLocalEnv();

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("migrate: DATABASE_URL is not set.");
    process.exit(1);
  }

  const dir = resolve(process.cwd(), "migrations");
  if (!existsSync(dir)) {
    console.error(`migrate: no migrations directory at ${dir}.`);
    process.exit(1);
  }

  const pool = new pg.Pool({ connectionString, max: 2 });

  try {
    await pool.query("select pg_advisory_lock($1)", [LOCK]);

    await pool.query(`create table if not exists schema_migrations (
      name text primary key, applied_at timestamptz not null default now())`);

    const done = new Set(
      (await pool.query("select name from schema_migrations")).rows.map((row) => row.name),
    );

    let applied = 0;
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(file)) {
        console.log("skip  ", file);
        continue;
      }

      const sql = readFileSync(join(dir, file), "utf8");
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query(sql);
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
        console.log("apply ", file);
        applied++;
      } catch (error) {
        await client.query("rollback");
        console.error("FAIL  ", file, "->", error.message);
        /* A half-migrated schema is worse than a stopped deploy. */
        process.exitCode = 1;
        break;
      } finally {
        client.release();
      }
    }

    if (!process.exitCode) console.log(`migrate: up to date (${applied} applied)`);
  } finally {
    await pool.query("select pg_advisory_unlock($1)", [LOCK]).catch(() => {});
    await pool.end();
  }
}

main().catch((error) => {
  console.error("migrate:", error.message);
  process.exit(1);
});
