import type { Context } from "hono";
import { getConnInfo } from "@hono/node-server/conninfo";
import { env } from "./env";
import { query, queryOne } from "./db";
import { tooMany } from "./errors";

/**
 * A fixed-window throttle backed by the `auth_attempts` table.
 *
 * Postgres rather than process memory because there is more than one API
 * replica and a counter each would be no limit at all. At real scale this is
 * a Redis INCR with a TTL; the interface here does not change when it is.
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
export async function clear(bucket: string) {
  await query("delete from auth_attempts where bucket = $1", [bucket]);
}

export function retryMessage(limit: Limit) {
  const minutes = Math.round(limit.windowSec / 60);
  const [amount, unit] =
    minutes >= 60 ? [Math.round(minutes / 60), "hour"] : [minutes, "minute"];
  return `Too many attempts. Try again in about ${amount} ${unit}${amount === 1 ? "" : "s"}.`;
}
