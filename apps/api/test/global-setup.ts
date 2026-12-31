import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import EmbeddedPostgres from "embedded-postgres";

/* A real, throwaway Postgres 17 for the whole run, migrated with the real
   script. Real rather than an emulator because chat depends on LISTEN/NOTIFY
   across connections. The data directory is deleted when the run ends. */
export const TEST_DB_URL = "postgresql://postgres:postgres@127.0.0.1:54399/craftgali_test";

export default async function setup() {
  const pg = new EmbeddedPostgres({
    databaseDir: join(mkdtempSync(join(tmpdir(), "craftgali-pg-")), "data"),
    port: 54399,
    user: "postgres",
    password: "postgres",
    persistent: false,
    onLog: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("craftgali_test");

  await promisify(execFile)("node", ["scripts/migrate.mjs"], {
    env: { ...process.env, DATABASE_URL: TEST_DB_URL },
  });

  return async () => {
    await pg.stop();
  };
}
