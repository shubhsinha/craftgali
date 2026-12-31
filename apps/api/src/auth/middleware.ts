import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { SessionUser } from "@craftgali/shared/contracts";
import { SESSION_COOKIE } from "@craftgali/shared/session";
import { forbidden, unauthorized } from "../errors";
import { userForToken } from "./session";

export type Vars = { user: SessionUser | null };

/**
 * Who is asking.
 *
 * Two ways to prove it, deliberately unequal:
 *
 *   - `Authorization: Bearer <token>` — what the web server sends on the
 *     user's behalf, and what a native app will send. Accepted on any method.
 *   - the `cg_session` cookie — what the browser sends on its own when it
 *     opens a chat stream directly against the API. Accepted on GET only.
 *
 * A cookie is attached by the browser to any request it makes, including one
 * a hostile page provoked; a header is not. Refusing the cookie on writes is
 * the whole CSRF defence, and it costs nothing because every write already
 * arrives through the web server with a header.
 */
export const authenticate: MiddlewareHandler<{ Variables: Vars }> = async (c, next) => {
  /* The cacheable prefix answers everyone as nobody. See app.ts. */
  if (c.req.path.startsWith("/v1/public/")) {
    c.set("user", null);
    return next();
  }

  const header = c.req.header("authorization");
  let token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token && c.req.method === "GET") token = getCookie(c, SESSION_COOKIE) ?? "";

  c.set("user", token ? await userForToken(token) : null);
  await next();
};

export function viewer(c: Context<{ Variables: Vars }>) {
  return c.get("user");
}

export function requireUser(c: Context<{ Variables: Vars }>): SessionUser {
  const user = c.get("user");
  if (!user) throw unauthorized();
  return user;
}

export function requireStaff(c: Context<{ Variables: Vars }>): SessionUser {
  const user = requireUser(c);
  if (!user.staff) throw forbidden("Staff only.");
  return user;
}

export function requireSeller(c: Context<{ Variables: Vars }>): SessionUser & { handle: string } {
  const user = requireUser(c);
  if (!user.handle) throw forbidden("Open a storefront first.");
  return user as SessionUser & { handle: string };
}
