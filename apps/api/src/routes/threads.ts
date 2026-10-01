import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type {
  InboxResponse,
  OpenedThreadResponse,
  SentMessageResponse,
  ThreadResponse,
} from "@craftgali/shared/contracts";
import { pieceById } from "@craftgali/shared/sample-data";
import { query, queryOne } from "../db";
import { bad, notFound, UUID } from "../errors";
import { requireUser, type Vars } from "../auth/middleware";
import { LIMITS, throttle } from "../ratelimit";
import { broker } from "../domain/broker";
import {
  findOrCreateThread,
  inbox,
  markRead,
  messageById,
  messagesIn,
  threadFor,
} from "../domain/messages";
import { jsonBody, str } from "./_input";

export const threads = new Hono<{ Variables: Vars }>();

const HEARTBEAT_MS = 25_000;

threads.get("/me/inbox", async (c) => {
  const user = requireUser(c);
  return c.json<InboxResponse>({ threads: await inbox(user.id) });
});

/**
 * Opening a conversation. `about` is a listing id (real or comp); `to` is a
 * handle. Either resolves to the shop and a subject, and the thread is found
 * or created. Over the limit is a 429 the web app turns into "just show the
 * inbox", which is what it did before.
 */
threads.post("/threads", async (c) => {
  const user = requireUser(c);
  const body = await jsonBody(c);
  const about = str(body, "about");
  const to = str(body, "to");

  let target: { handle: string; listingId: string | null; subject: string | null } | null = null;
  if (about) {
    if (UUID.test(about)) {
      const row = await queryOne<{ handle: string; title: string }>(
        "select s.handle, l.title from listings l join storefronts s on s.id = l.storefront_id where l.id = $1",
        [about],
      );
      if (row) target = { handle: row.handle, listingId: about, subject: row.title };
    }
    if (!target) {
      const comp = pieceById(about);
      if (comp) target = { handle: comp.studio.handle, listingId: null, subject: comp.title };
    }
  }
  if (!target && to && /^[a-z0-9-]{3,30}$/.test(to)) target = { handle: to, listingId: null, subject: null };
  if (!target) throw notFound("Nothing to talk about.");

  await throttle(`thread:user:${user.id}`, LIMITS.startThread);

  const result = await findOrCreateThread({ buyerId: user.id, ...target });
  if ("error" in result) throw bad(result.error);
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
  const text = str(body, "body");
  if (!text) throw bad("Say something first.");
  if (text.length > 2000) throw bad("Keep it under 2,000 characters.");

  await throttle(`msg:user:${user.id}`, LIMITS.sendMessage);

  const thread = await threadFor(user.id, c.req.param("id"));
  if (!thread) throw notFound("That conversation isn't yours.");

  const [row] = await query<{ id: string }>(
    "insert into messages (thread_id, sender_id, body) values ($1, $2, $3) returning id",
    [thread.id, user.id, text],
  );
  return c.json<SentMessageResponse>({ id: row.id }, 201);
});

/**
 * The live half of a chat: one Server-Sent Events stream per open thread.
 *
 * Nothing here polls. The stream sits idle until Postgres says a row landed
 * in this thread, then pushes that one message. The browser opens this
 * directly against the API with its cookie — the one place cookie auth is
 * honoured, because EventSource cannot set a header — or, when the API is
 * not reachable from the browser, through the web server's proxy route.
 *
 * The heartbeat is a comment line every 25 s. Cloudflare closes a proxied
 * connection that is silent for 100 s.
 */
threads.get("/threads/:id/stream", async (c) => {
  const user = requireUser(c);
  const thread = await threadFor(user.id, c.req.param("id"));
  if (!thread) throw notFound("That conversation isn't yours.");

  c.header("cache-control", "no-cache, no-transform");
  c.header("x-accel-buffering", "no");

  return streamSSE(c, async (stream) => {
    let open = true;
    let unsubscribe: (() => void) | null = null;
    stream.onAbort(() => {
      open = false;
      unsubscribe?.();
    });

    await stream.write("retry: 3000\n: connected\n\n");

    unsubscribe = await broker.subscribe(thread.id, async (event) => {
      /* The notification carries ids only; the body is read back so the
         payload on the wire is exactly the stored row. */
      const message = await messageById(thread.id, event.messageId);
      if (!message || !open) return;
      await stream.writeSSE({ event: "message", data: JSON.stringify(message) });
    });

    while (open) {
      await stream.sleep(HEARTBEAT_MS);
      if (open) await stream.write(": ping\n\n");
    }
  });
});
