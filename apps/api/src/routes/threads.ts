import { Hono } from "hono";
import type {
  InboxResponse,
  OpenedThreadResponse,
  SentMessageResponse,
  ThreadResponse,
} from "@craftgali/shared/contracts";
import { query, queryOne } from "../db";
import { bad, notFound, UUID } from "../errors";
import { requireUser, type Vars } from "../auth/middleware";
import { LIMITS, throttle } from "../ratelimit";
import { mintTicket } from "../auth/session";
import { deliveryForChat } from "../domain/newsletter";
import { artistDeliveryForChat } from "../domain/issues";
import {
  findOrCreateResaleThread,
  findOrCreateThread,
  inbox,
  markRead,
  messagesIn,
  threadFor,
} from "../domain/messages";
import { jsonBody, str } from "./_input";

export const threads = new Hono<{ Variables: Vars }>();

threads.get("/me/inbox", async (c) => {
  const user = requireUser(c);
  return c.json<InboxResponse>({ threads: await inbox(user.id) });
});

/**
 * Opening a conversation. `about` is a listing id; `to` is a
 * handle. Either resolves to the shop and a subject, and the thread is found
 * or created. Over the limit is a 429 the web app turns into "just show the
 * inbox", which is what it did before.
 */
threads.post("/threads", async (c) => {
  const user = requireUser(c);
  const body = await jsonBody(c);
  const about = str(body, "about");
  const to = str(body, "to");
  const resaleId = str(body, "resale");

  /* A Pre-Loved piece: the conversation is with its reseller. */
  if (resaleId) {
    if (!UUID.test(resaleId)) throw notFound("Nothing to talk about.");
    await throttle(`thread:user:${user.id}`, LIMITS.startThread);
    const result = await findOrCreateResaleThread(user.id, resaleId);
    if (!result) throw notFound("That piece is no longer for sale.");
    if ("error" in result) throw bad(result.error);
    return c.json<OpenedThreadResponse>({ id: result.id }, 201);
  }

  let target: { handle: string; listingId: string | null; subject: string | null } | null = null;
  if (about) {
    if (UUID.test(about)) {
      const row = await queryOne<{ handle: string; title: string }>(
        `select s.handle, l.title from listings l join storefronts s on s.id = l.storefront_id
          where l.id = $1 and l.status in ('live','sold')`,
        [about],
      );
      if (row) target = { handle: row.handle, listingId: about, subject: row.title };
    }
  }
  if (!target && to && /^[a-z0-9-]{3,30}$/.test(to)) target = { handle: to, listingId: null, subject: null };
  if (!target) throw notFound("Nothing to talk about.");

  await throttle(`thread:user:${user.id}`, LIMITS.startThread);

  const result = await findOrCreateThread({ buyerId: user.id, ...target });
  if ("error" in result) throw bad(result.error);

  /* Came from a newsletter link clicked in the last 7 days? Count it (F-14). */
  const source = await deliveryForChat(str(body, "ref"));
  if (source) {
    /* Only a chat that started after the click: reopening an older one isn't new. */
    await query(
      `update threads set source_delivery_id = $2
        where id = $1 and source_delivery_id is null
          and created_at >= (select min(created_at) from newsletter_clicks where delivery_id = $2)`,
      [result.id, source],
    );
  }
  const artistSource = source ? null : await artistDeliveryForChat(str(body, "ref"));
  if (artistSource) {
    await query(
      `update threads set source_artist_delivery_id = $2
        where id = $1 and source_artist_delivery_id is null
          and created_at >= (select min(created_at) from artist_clicks where delivery_id = $2)`,
      [result.id, artistSource],
    );
  }
  return c.json<OpenedThreadResponse>({ id: result.id }, 201);
});

/** The thread and its messages. Opening it is reading it. */
threads.get("/threads/:id", async (c) => {
  const user = requireUser(c);
  const thread = await threadFor(user.id, c.req.param("id"));
  if (!thread) throw notFound("That conversation isn't yours.");

  await markRead(user.id, thread.id);
  const messages = await messagesIn(thread.id);
  return c.json<ThreadResponse>({ thread, messages });
});

threads.post("/threads/:id/read", async (c) => {
  const user = requireUser(c);
  const thread = await threadFor(user.id, c.req.param("id"));
  if (!thread) throw notFound("That conversation isn't yours.");
  await markRead(user.id, thread.id);
  return c.body(null, 204);
});

/**
 * Sends a message. The trigger on `messages` does the rest — bumps the thread
 * and notifies every listening replica — so this returns the moment the row
 * is in, and the sender's own stream will echo it back like anyone else's.
 */
threads.post("/threads/:id/messages", async (c) => {
  const user = requireUser(c);
  const body = await jsonBody(c);
  const id = await postMessage(user.id, c.req.param("id"), str(body, "body"));
  return c.json<SentMessageResponse>({ id }, 201);
});

/**
 * One message into a thread, by one of its two participants. Shared by the
 * HTTP route and the chat socket so both enforce exactly the same rules. The
 * trigger on `messages` does the rest — bumps the thread and notifies every
 * listening replica.
 */
export async function postMessage(userId: string, threadId: string, text: string) {
  if (!text) throw bad("Say something first.");
  if (text.length > 2000) throw bad("Keep it under 2,000 characters.");

  await throttle(`msg:user:${userId}`, LIMITS.sendMessage);

  const thread = await threadFor(userId, threadId);
  if (!thread) throw notFound("That conversation isn't yours.");

  const [row] = await query<{ id: string }>(
    "insert into messages (thread_id, sender_id, body) values ($1, $2, $3) returning id",
    [thread.id, userId, text],
  );
  return row.id;
}

/** A one-minute pass for the chat socket. See auth/session.ts. */
threads.post("/ws/ticket", async (c) => {
  const user = requireUser(c);
  return c.json({ ticket: await mintTicket(user.id) });
});
