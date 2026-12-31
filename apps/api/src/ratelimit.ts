import type { Context } from "hono";
import { getConnInfo } from "@hono/node-server/conninfo";
import { env } from "./env";
import { query, queryOne } from "./db";
import { tooMany } from "./errors";

/**
 * A throttle shared by every API replica.
 *
 * Shared because a counter per process would be no limit at all once there
 * is more than one. Two backends behind one interface:
 *
 *   - Upstash Redis, when UPSTASH_REDIS_REST_URL is set: one INCR per attempt
 *     on a key per bucket per fixed window, expiring with the window. Over
 *     HTTP, so it needs no connection and no dependency.
 *   - the `auth_attempts` table otherwise: a row per attempt, counted over a
 *     sliding window. Correct, and fine for a laptop; at volume it is a write
 *     to the primary for every save and follow, which is why Redis exists.
 *
 * If Redis cannot be reached the attempt is counted in Postgres instead. A
 * limiter that fails open is no limiter during exactly the outage an attacker
 * would pick.
 */

export interface Limit {
  max: number;
  windowSec: number;
}

export const LIMITS = {
  signInEmail: { max: 5, windowSec: 15 * 60 },
  signInIp: { max: 30, windowSec: 15 * 60 },
  registerIp: { max: 10, windowSec: 60 * 60 },
  resetEmail: { max: 3, windowSec: 60 * 60 },
  resetIp: { max: 10, windowSec: 60 * 60 },
  resetConfirmIp: { max: 20, windowSec: 60 * 60 },
  changePassword: { max: 10, windowSec: 60 * 60 },
  openStudio: { max: 15, windowSec: 60 * 60 },
  createListing: { max: 40, windowSec: 60 * 60 },
  updateShop: { max: 20, windowSec: 60 * 60 },
  save: { max: 200, windowSec: 60 * 60 },
  review: { max: 20, windowSec: 60 * 60 },
  follow: { max: 200, windowSec: 60 * 60 },
  shopDetails: { max: 30, windowSec: 60 * 60 },
  shopMedia: { max: 20, windowSec: 60 * 60 },
  publishSkin: { max: 30, windowSec: 60 * 60 },
  sendMessage: { max: 120, windowSec: 60 * 60 },
  startThread: { max: 30, windowSec: 60 * 60 },
  bid: { max: 120, windowSec: 60 * 60 },
  subscribe: { max: 20, windowSec: 60 * 60 },
} satisfies Record<string, Limit>;

/**
 * The end user's address, as far as it can be trusted.
 *
 * The web server saw the browser; the API saw the web server. So the web
 * server states the address in `x-client-ip`, and the API believes it only
 * when the request also carries the shared internal key. A direct request —
 * a native app, a curl — is placed by the proxy headers in front of the API
 * instead, and failing those by the socket.
 */
export function clientIp(c: Context) {
  const stated = c.req.header("x-client-ip");
  const key = c.req.header("x-internal-key");
  const trusted = env.internalKey ? key === env.internalKey : !env.production;
  if (stated && trusted) return stated.trim();

  const cf = c.req.header("cf-connecting-ip");
  if (cf) return cf.trim();
  const forwarded = c.req.header("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  const real = c.req.header("x-real-ip");
  if (real) return real.trim();

  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown";
  }
}

export interface RateResult {
  limited: boolean;
  used: number;
  limit: Limit;
}

/** Records an attempt and reports whether the bucket is now over its limit. */
export async function hit(bucket: string, limit: Limit): Promise<RateResult> {
  if (env.redis) {
    try {
      const [count] = await redis([
        ["INCR", windowKey(bucket, limit)],
        ["EXPIRE", windowKey(bucket, limit), String(limit.windowSec), "NX"],
      ]);
      const used = Number(count);
      return { limited: used > limit.max, used, limit };
    } catch (error) {
      console.error("ratelimit: redis unavailable, counting in postgres:", (error as Error).message);
    }
  }
  return hitPostgres(bucket, limit);
}

async function hitPostgres(bucket: string, limit: Limit): Promise<RateResult> {
  await query("insert into auth_attempts (bucket) values ($1)", [bucket]);

  const row = await queryOne<{ used: string }>(
    `select count(*) as used
       from auth_attempts
      where bucket = $1
        and occurred_at > now() - make_interval(secs => $2)`,
    [bucket, limit.windowSec],
  );

  const used = Number(row?.used ?? 0);

  if (used % 10 === 0) {
    await query(
      `delete from auth_attempts
        where bucket = $1 and occurred_at <= now() - make_interval(secs => $2)`,
      [bucket, limit.windowSec],
    );
  }

  return { limited: used > limit.max, used, limit };
}

/** `hit`, and a 429 with the human message when it is over. */
export async function throttle(bucket: string, limit: Limit) {
  const result = await hit(bucket, limit);
  if (result.limited) throw tooMany(retryMessage(limit));
  return result;
}

/** Clears a bucket. Called after a success, so one good sign-in resets the count. */
export async function clear(bucket: string, limit: Limit) {
  if (env.redis) {
    try {
      await redis([["DEL", windowKey(bucket, limit)]]);
    } catch (error) {
      console.error("ratelimit: redis unavailable on clear:", (error as Error).message);
    }
  }
  /* Always, too: attempts counted here while Redis was down must not linger. */
  await query("delete from auth_attempts where bucket = $1", [bucket]);
}

/* ---------------------------------------------------------------- redis --- */

/** `rl:<bucket>:<window number>` — a fresh key each window, so expiry is the reset. */
function windowKey(bucket: string, limit: Limit) {
  return `rl:${bucket}:${Math.floor(Date.now() / 1000 / limit.windowSec)}`;
}

/** Upstash's REST pipeline: several commands, one round-trip, results in order. */
async function redis(commands: string[][]): Promise<unknown[]> {
  const { url, token } = env.redis!;
  const response = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(commands),
    /* A limiter that hangs a sign-in is worse than one that falls back. */
    signal: AbortSignal.timeout(1500),
  });
  if (!response.ok) throw new Error(`upstash ${response.status}`);
  const results = (await response.json()) as { result?: unknown; error?: string }[];
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(`upstash: ${failed.error}`);
  return results.map((r) => r.result);
}

export function retryMessage(limit: Limit) {
  const minutes = Math.round(limit.windowSec / 60);
  const [amount, unit] =
    minutes >= 60 ? [Math.round(minutes / 60), "hour"] : [minutes, "minute"];
  return `Too many attempts. Try again in about ${amount} ${unit}${amount === 1 ? "" : "s"}.`;
}
