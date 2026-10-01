import { Pool } from "pg";
import { env } from "./env";

/**
 * One pool per process, small on purpose: Neon's pooler sits in front and
 * absorbs the fan-out across replicas, so each API instance holds a handful
 * of connections rather than competing for the database's real limit.
 */
let pool: Pool | null = null;

function getPool() {
  if (pool) return pool;
  /* sslmode in the URL drives TLS with real certificate verification. */
  pool = new Pool({ connectionString: env.databaseUrl, max: 8, idleTimeoutMillis: 30_000 });
  pool.on("error", (error) => console.error("pg pool:", error.message));
  return pool;
}

export async function query<T extends object>(text: string, params: unknown[] = []) {
  const result = await getPool().query<T>(text, params);
  return result.rows;
}

export async function queryOne<T extends object>(text: string, params: unknown[] = []) {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/**
 * Several statements as one unit on one connection. Any write that must not
 * half-succeed — opening a storefront writes the shop row and flips the
 * owner's role — goes through here.
 */
export async function transaction<T>(
  work: (run: <R extends object>(text: string, params?: unknown[]) => Promise<R[]>) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const result = await work(async <R extends object>(text: string, params: unknown[] = []) => {
      const rows = await client.query<R>(text, params);
      return rows.rows;
    });
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function closePool() {
  await pool?.end();
  pool = null;
}

/* Postgres unique-violation. Cheaper and less racy than a pre-flight select. */
export const UNIQUE_VIOLATION = "23505";

export function isUniqueViolation(error: unknown): error is { code: string; constraint?: string } {
  return (error as { code?: string })?.code === UNIQUE_VIOLATION;
}
