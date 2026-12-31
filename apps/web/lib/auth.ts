import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import type { MeResponse, SessionUser } from "@craftgali/shared/contracts";
import { SESSION_COOKIE, SESSION_DAYS } from "@craftgali/shared/session";
import { api, ApiError } from "./api";

export type { Role, SessionUser } from "@craftgali/shared/contracts";
export { SESSION_COOKIE } from "@craftgali/shared/session";

/**
 * Whether the session cookie may carry `Secure`.
 *
 * Keyed off the origin we are actually served from: a real https:// domain
 * becomes Secure on its own, and an http:// host still works until a
 * certificate is in front of it.
 */
function cookieIsSecure() {
  const origin = process.env.SITE_ORIGIN;
  if (origin) return origin.startsWith("https://");
  return process.env.NODE_ENV === "production";
}

/**
 * Stores a session token the API minted.
 *
 * `COOKIE_DOMAIN` is the parent domain the web app and the API share —
 * `.craftgali.com` for `craftgali.com` and `api.craftgali.com`. Set, the
 * browser sends the cookie to both, which lets pictures load straight from
 * the API. Unset, the cookie stays on this host and pictures go through this
 * server's proxy routes. Chat uses a ticket, not the cookie.
 */
export async function startSession(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieIsSecure(),
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  });
}

export async function endSession() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  /* A cookie set on the parent domain is only cleared on the parent domain. */
  if (process.env.COOKIE_DOMAIN) {
    jar.set(SESSION_COOKIE, "", { path: "/", maxAge: 0, domain: process.env.COOKIE_DOMAIN });
  }
}

/**
 * Who is signed in, and their unread count, once per request.
 *
 * The header, the layout and the page all ask; React's `cache` dedupes them
 * inside one render so the API is asked once. The API re-reads the user row
 * for every call, so a revoked session or a role change takes effect at once.
 */
export const session = cache(async (): Promise<MeResponse | null> => {
  if (!(await cookies()).get(SESSION_COOKIE)?.value) return null;
  try {
    return await api<MeResponse>("/me");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
});

export async function currentUser(): Promise<SessionUser | null> {
  return (await session())?.user ?? null;
}

export async function unreadCount() {
  return (await session())?.unread ?? 0;
}
