import { Hono } from "hono";
import type { AuthResponse, MeResponse, MetaResponse } from "@craftgali/shared/contracts";
import { checkHandle, STUDIO_CATEGORIES } from "@craftgali/shared/handles";
import { cityBySlug } from "@craftgali/shared/cities";
import { query, queryOne, transaction, isUniqueViolation } from "../db";
import { bad, conflict } from "../errors";
import { siteOrigin } from "../env";
import { requireUser, viewer, type Vars } from "../auth/middleware";
import { mintSession, revokeSessions, sessionUser } from "../auth/session";
import {
  hashPassword,
  hashResetToken,
  makeResetToken,
  MIN_PASSWORD,
  RESET_TTL_MINUTES,
  verifyPassword,
} from "../auth/passwords";
import { clear, clientIp, hit, LIMITS, retryMessage, throttle } from "../ratelimit";
import { deliver, mailIsConfigured } from "../mail";
import { unreadCount } from "../domain/messages";
import { jsonBody, raw, str, strings } from "./_input";

export const auth = new Hono<{ Variables: Vars }>();

function emailLooksValid(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/* ---------------------------------------------------------------- who --- */

auth.get("/me", async (c) => {
  const user = viewer(c);
  if (!user) return c.json({ error: "Not signed in." }, 401);
  const unread = await unreadCount(user.id);
  return c.json<MeResponse>({ user, unread });
});

auth.get("/meta", (c) => c.json<MetaResponse>({ mailConfigured: mailIsConfigured() }));

/* ----------------------------------------------------------- register --- */

auth.post("/auth/register", async (c) => {
  const body = await jsonBody(c);
  const fullName = str(body, "fullName");
  const email = str(body, "email").toLowerCase();
  const password = raw(body, "password");
  const city = str(body, "city") || null;

  if (!fullName) throw bad("Tell us what to call you.", "fullName");
  if (!emailLooksValid(email)) throw bad("That email doesn't look right.", "email");
  if (password.length < MIN_PASSWORD) throw bad(`Use at least ${MIN_PASSWORD} characters.`, "password");

  /* Signup is per-IP only: there is no account yet to key a limit on. */
  await throttle(`register:ip:${clientIp(c)}`, LIMITS.registerIp);

  let user: { id: string } | null;
  try {
    user = await queryOne<{ id: string }>(
      `insert into users (email, password_hash, full_name, city)
       values ($1, $2, $3, $4)
       returning id`,
      [email, await hashPassword(password), fullName, city],
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw conflict("That email already has an account. Sign in instead.", "email");
    }
    throw error;
  }
  if (!user) throw bad("Could not create the account. Try again.");

  return c.json<AuthResponse>({ token: await mintSession(user.id), user: (await sessionUser(user.id))! }, 201);
});

/* ------------------------------------------------------------ sign in --- */

auth.post("/auth/sign-in", async (c) => {
  const body = await jsonBody(c);
  const email = str(body, "email").toLowerCase();
  const password = raw(body, "password");

  /* Two buckets, because they stop different attacks: a word list against one
     account from anywhere, and one host spraying one password across many. */
  const emailBucket = `signin:email:${email}`;
  const [byEmail, byIp] = await Promise.all([
    hit(emailBucket, LIMITS.signInEmail),
    hit(`signin:ip:${clientIp(c)}`, LIMITS.signInIp),
  ]);
  if (byEmail.limited) return c.json({ error: retryMessage(LIMITS.signInEmail) }, 429);
  if (byIp.limited) return c.json({ error: retryMessage(LIMITS.signInIp) }, 429);

  const user = await queryOne<{ id: string; password_hash: string | null }>(
    "select id, password_hash from users where email = $1",
    [email],
  );

  /* One message for both halves — telling a stranger which emails exist here
     is a favour to whoever is guessing. */
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return c.json({ error: "That email and password don't match an account." }, 401);
  }

  await clear(emailBucket, LIMITS.signInEmail);
  return c.json<AuthResponse>({ token: await mintSession(user.id), user: (await sessionUser(user.id))! });
});

/* ------------------------------------------------ sign out everywhere --- */

auth.post("/auth/sign-out-everywhere", async (c) => {
  const user = requireUser(c);
  await revokeSessions(user.id);
  return c.body(null, 204);
});

/* ----------------------------------------------------- password reset --- */

auth.post("/auth/password/forgot", async (c) => {
  const body = await jsonBody(c);
  const email = str(body, "email").toLowerCase();
  if (!emailLooksValid(email)) throw bad("That email doesn't look right.", "email");

  /* Over the limit still reads as accepted: a different answer would leak
     both which addresses exist and which ones are being probed. */
  const byEmail = await hit(`reset:email:${email}`, LIMITS.resetEmail);
  const byIp = await hit(`reset:ip:${clientIp(c)}`, LIMITS.resetIp);
  if (byEmail.limited || byIp.limited) return c.body(null, 202);

  const user = await queryOne<{ id: string }>("select id from users where email = $1", [email]);
  if (!user) return c.body(null, 202);

  await query(
    "update password_resets set used_at = now() where user_id = $1 and used_at is null",
    [user.id],
  );

  const { token, tokenHash } = makeResetToken();
  await query(
    `insert into password_resets (user_id, token_hash, expires_at)
     values ($1, $2, now() + make_interval(mins => $3))`,
    [user.id, tokenHash, RESET_TTL_MINUTES],
  );

  const link = `${siteOrigin()}/reset-password?token=${token}`;
  await deliver({
    to: email,
    subject: "Reset your CraftGali password",
    text: [
      "Someone asked to reset the password on this CraftGali account.",
      "",
      `Open this link within ${RESET_TTL_MINUTES} minutes to choose a new one:`,
      link,
      "",
      "If that wasn't you, ignore this — your password has not changed, and the",
      "link stops working as soon as it expires.",
    ].join("\n"),
  });

  return c.body(null, 202);
});

auth.post("/auth/password/reset", async (c) => {
  const body = await jsonBody(c);
  const token = str(body, "token");
  const password = raw(body, "password");
  const confirm = raw(body, "confirm");

  await throttle(`resetconfirm:ip:${clientIp(c)}`, LIMITS.resetConfirmIp);

  if (password.length < MIN_PASSWORD) throw bad(`Use at least ${MIN_PASSWORD} characters.`, "password");
  if (password !== confirm) throw bad("Those two passwords don't match.", "confirm");

  /* Looked up by digest, must be unused and unexpired, and burned in the same
     statement that claims it — two tabs racing one link cannot both win. */
  const claimed = await queryOne<{ user_id: string }>(
    `update password_resets
        set used_at = now()
      where token_hash = $1
        and used_at is null
        and expires_at > now()
      returning user_id`,
    [hashResetToken(token)],
  );
  if (!claimed) throw bad("That link has expired or has already been used. Ask for a new one.");

  await queryOne(
    "update users set password_hash = $1, updated_at = now() where id = $2 returning id",
    [await hashPassword(password), claimed.user_id],
  );

  /* Whoever knew the old password is signed out everywhere. */
  await revokeSessions(claimed.user_id);

  return c.json<AuthResponse>({
    token: await mintSession(claimed.user_id),
    user: (await sessionUser(claimed.user_id))!,
  });
});

/* ---------------------------------------------------- change password --- */

auth.post("/auth/password/change", async (c) => {
  const user = requireUser(c);
  const body = await jsonBody(c);
  const current = raw(body, "current");
  const password = raw(body, "password");
  const confirm = raw(body, "confirm");

  await throttle(`changepw:user:${user.id}`, LIMITS.changePassword);

  if (password.length < MIN_PASSWORD) throw bad(`Use at least ${MIN_PASSWORD} characters.`, "password");
  if (password !== confirm) throw bad("Those two passwords don't match.", "confirm");

  const row = await queryOne<{ password_hash: string | null }>(
    "select password_hash from users where id = $1",
    [user.id],
  );
  /* Proving the old password is what stops a borrowed open session from
     locking the real owner out of their own account. */
  if (!(await verifyPassword(current, row?.password_hash ?? null))) {
    throw bad("That isn't your current password.", "current");
  }

  await queryOne(
    "update users set password_hash = $1, updated_at = now() where id = $2 returning id",
    [await hashPassword(password), user.id],
  );

  await revokeSessions(user.id);
  /* A fresh token for the tab that made the change, so it stays signed in. */
  return c.json<AuthResponse>({ token: await mintSession(user.id), user });
});

/* ------------------------------------------------------ open a studio --- */

auth.post("/storefronts", async (c) => {
  const user = requireUser(c);

  /* A handle is a public address people link to; this form opens a shop and
     never edits one. A seller who has one is told so, and sent to the studio. */
  if (user.handle) throw conflict("You already have a storefront.", undefined, "already-seller");

  const body = await jsonBody(c);
  const name = str(body, "name");
  const neighbourhood = str(body, "neighbourhood");
  const categories = strings(body, "categories").filter(Boolean);
  const city = cityBySlug(str(body, "city"));

  await throttle(`openstudio:user:${user.id}`, LIMITS.openStudio);

  if (!name) throw bad("Your storefront needs a name.", "name");
  if (name.length > 60) throw bad("Keep the name to 60 characters or fewer.", "name");

  const checked = checkHandle(str(body, "handle"));
  if (!checked.ok) throw bad(checked.reason, "handle");

  if (!city) throw bad("Pick the city you hand over in.", "city");
  if (!neighbourhood) throw bad("Buyers see a neighbourhood, never your address.", "neighbourhood");
  if (neighbourhood.length > 80) throw bad("That neighbourhood name is too long.", "neighbourhood");
  if (!categories.length) throw bad("Choose at least one thing you make.", "categories");
  if (!categories.every((category) => STUDIO_CATEGORIES.includes(category))) {
    throw bad("Pick from the listed categories.", "categories");
  }

  try {
    await transaction(async (run) => {
      await run(
        `insert into storefronts
           (owner_id, name, handle, categories, pickup_neighborhood, city_slug)
         values ($1, $2, $3, $4, $5, $6)`,
        [user.id, name, checked.handle, categories, neighbourhood, city.slug],
      );
      await run("update users set role = 'seller', updated_at = now() where id = $1", [user.id]);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      if ((error.constraint ?? "").includes("owner")) {
        throw conflict("You already have a storefront.", undefined, "already-seller");
      }
      throw conflict("That handle is taken. Try another.", "handle");
    }
    throw error;
  }

  return c.json({ handle: checked.handle }, 201);
});
