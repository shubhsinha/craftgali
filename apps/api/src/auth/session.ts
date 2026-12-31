import { SignJWT, jwtVerify } from "jose";
import type { SessionUser } from "@craftgali/shared/contracts";
import { SESSION_DAYS } from "@craftgali/shared/session";
import { env } from "../env";
import { queryOne } from "../db";

const secret = () => new TextEncoder().encode(env.authSecret);

/**
 * Mints a session token.
 *
 * It carries the user's current `session_version`. Bumping that column
 * invalidates every token already out there, which is what makes a password
 * change or a "sign out everywhere" actually revoke access — a stateless JWT
 * is otherwise valid until it expires, whatever the server does afterwards.
 */
export async function mintSession(userId: string) {
  const row = await queryOne<{ session_version: number }>(
    "select session_version from users where id = $1",
    [userId],
  );

  return new SignJWT({ sub: userId, sv: row?.session_version ?? 1 })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());
}

/**
 * The user a token stands for, or null. Reads the row every time rather than
 * trusting claims in the token, so a role change, a deletion or a revocation
 * takes effect at once.
 */
export async function userForToken(token: string): Promise<SessionUser | null> {
  let userId: string;
  let version: number;
  try {
    const { payload } = await jwtVerify(token, secret());
    /* A typed token (a chat ticket) is never a session. */
    if (!payload.sub || payload.typ !== undefined) return null;
    userId = payload.sub;
    version = typeof payload.sv === "number" ? payload.sv : 0;
  } catch {
    return null; /* expired, tampered with, or signed by an old secret */
  }

  const user = await queryOne<SessionUser & { sessionVersion: number }>(
    `select u.id,
            u.email,
            u.full_name as "fullName",
            u.role,
            u.city,
            u.staff,
            u.email_verified_at is not null as "emailVerified",
            u.suspended_at is not null as suspended,
            u.session_version as "sessionVersion",
            s.handle
       from users u
       left join storefronts s on s.owner_id = u.id
      where u.id = $1`,
    [userId],
  );

  if (!user || user.sessionVersion !== version) return null;

  const { sessionVersion: _sessionVersion, ...session } = user;
  return session;
}

export async function sessionUser(userId: string) {
  return queryOne<SessionUser>(
    `select u.id, u.email, u.full_name as "fullName", u.role, u.city, u.staff,
            u.email_verified_at is not null as "emailVerified", u.suspended_at is not null as suspended, s.handle
       from users u left join storefronts s on s.owner_id = u.id
      where u.id = $1`,
    [userId],
  );
}

/** Revokes every session the user has, including the caller's own. */
export async function revokeSessions(userId: string) {
  await queryOne(
    "update users set session_version = session_version + 1, updated_at = now() where id = $1 returning id",
    [userId],
  );
}

/* ------------------------------------------------------------ chat ticket --- */

const TICKET_SECONDS = 60;

/**
 * A one-minute pass to open the chat socket. Browsers cannot set headers on a
 * WebSocket and the API may live on another host than the page, so the web
 * server mints this with the user's session and hands it to the page. It is
 * typed, so it cannot stand in for a session, and it dies with the session.
 */
export async function mintTicket(userId: string) {
  const row = await queryOne<{ session_version: number }>("select session_version from users where id = $1", [userId]);
  return new SignJWT({ sub: userId, sv: row?.session_version ?? 1, typ: "ws" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${TICKET_SECONDS}s`)
    .sign(secret());
}

/** The user a chat ticket was minted for, if it is valid and still current. */
export async function userForTicket(ticket: string): Promise<{ id: string } | null> {
  try {
    const { payload } = await jwtVerify(ticket, secret());
    if (payload.typ !== "ws" || !payload.sub) return null;
    const row = await queryOne<{ session_version: number }>("select session_version from users where id = $1", [payload.sub]);
    return row && row.session_version === payload.sv ? { id: payload.sub } : null;
  } catch {
    return null;
  }
}
