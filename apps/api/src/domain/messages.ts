import type { Message, ThreadSummary, ThreadView } from "@craftgali/shared/contracts";
import { query, queryOne } from "../db";

export type { Message, ThreadSummary, ThreadView };

/**
 * Threads and messages.
 *
 * A thread has exactly two people in it: the buyer who opened it and the
 * seller (`seller_id`) — the owner of the shop it was opened against, or the
 * person reselling a Pre-Loved piece. Every read here is scoped to one of
 * those two, so a thread id in a URL is never enough on its own. A reseller
 * is shown by first name only: they have no shop and asked for no public page.
 */

/** Everything this person is part of, newest activity first. */
export async function inbox(userId: string): Promise<ThreadSummary[]> {
  return query<ThreadSummary>(
    `select t.id,
            t.subject,
            case when t.buyer_id = $1 then coalesce(s.name, split_part(su.full_name, ' ', 1)) else u.full_name end as "withName",
            case when t.buyer_id = $1 then s.handle else null end      as "withHandle",
            case when t.buyer_id = $1 then 'buyer' else 'seller' end   as role,
            (select body from messages m where m.thread_id = t.id
              order by m.created_at desc limit 1) as "lastBody",
            t.last_message_at as "lastAt",
            (select count(*) from messages m
              where m.thread_id = t.id and m.sender_id <> $1 and m.read_at is null)::int as unread
       from threads t
       left join storefronts s on s.id = t.storefront_id
       join users u on u.id = t.buyer_id
       join users su on su.id = t.seller_id
      where t.buyer_id = $1 or t.seller_id = $1
      order by t.last_message_at desc
      limit 100`,
    [userId],
  );
}

/** For the badge. One query, indexed on the unread partial. */
export async function unreadCount(userId: string) {
  const row = await queryOne<{ n: string }>(
    `select count(*) as n
       from messages m
       join threads t on t.id = m.thread_id
      where m.read_at is null and m.sender_id <> $1
        and (t.buyer_id = $1 or t.seller_id = $1)`,
    [userId],
  );
  return Number(row?.n ?? 0);
}

/** The thread, if and only if this person is one of its two participants. */
export async function threadFor(userId: string, threadId: string): Promise<ThreadView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(threadId)) return null;
  const row = await queryOne<ThreadView>(
    `select t.id,
            t.subject,
            t.listing_id as "listingId",
            t.resale_id as "resaleId",
            case when t.buyer_id = $1 then 'buyer' else 'seller' end as role,
            case when t.buyer_id = $1 then coalesce(s.name, split_part(su.full_name, ' ', 1)) else u.full_name end as "withName",
            case when t.buyer_id = $1 then s.handle else null end      as "withHandle",
            $1::text as "viewerId"
       from threads t
       left join storefronts s on s.id = t.storefront_id
       join users u on u.id = t.buyer_id
       join users su on su.id = t.seller_id
      where t.id = $2 and (t.buyer_id = $1 or t.seller_id = $1)`,
    [userId, threadId],
  );
  return row;
}

export async function messagesIn(threadId: string, limit = 200): Promise<Message[]> {
  return query<Message>(
    `select id, body, sender_id as "senderId", created_at as "createdAt"
       from messages where thread_id = $1
      order by created_at asc limit $2`,
    [threadId, limit],
  );
}

export async function messageById(threadId: string, messageId: string): Promise<Message | null> {
  return queryOne<Message>(
    `select id, body, sender_id as "senderId", created_at as "createdAt"
       from messages where thread_id = $1 and id = $2`,
    [threadId, messageId],
  );
}

/** Everything the other person sent, now read. Idempotent. */
export async function markRead(userId: string, threadId: string) {
  await query(
    `update messages set read_at = now()
      where thread_id = $1 and sender_id <> $2 and read_at is null`,
    [threadId, userId],
  );
}

/**
 * Finds the buyer's thread with a shop about a piece, creating it if new.
 *
 * `listingId` is null for a general enquiry; `subject`
 * carries the title either way so the inbox can say what it is about.
 */
export async function findOrCreateThread(input: {
  buyerId: string;
  handle: string;
  listingId: string | null;
  subject: string | null;
}): Promise<{ id: string } | { error: string }> {
  const shop = await queryOne<{ id: string; ownerId: string }>(
    `select id, owner_id as "ownerId" from storefronts where handle = $1 and status = 'active'`,
    [input.handle],
  );
  if (!shop) return { error: "That shop doesn't exist." };
  if (shop.ownerId === input.buyerId) return { error: "That's your own shop." };

  const row = await queryOne<{ id: string }>(
    `insert into threads (storefront_id, seller_id, buyer_id, listing_id, subject)
     values ($1, $2, $3, $4, $5)
     on conflict (storefront_id, buyer_id, listing_id) where resale_id is null do update
        set subject = coalesce(threads.subject, excluded.subject)
     returning id`,
    [shop.id, shop.ownerId, input.buyerId, input.listingId, input.subject],
  );
  return row ? { id: row.id } : { error: "Could not open the conversation." };
}

/** The buyer's thread with a reseller about a live Pre-Loved piece. */
export async function findOrCreateResaleThread(buyerId: string, resaleId: string): Promise<{ id: string } | { error: string } | null> {
  const resale = await queryOne<{ sellerId: string; title: string }>(
    `select r.seller_id as "sellerId", l.title
       from resales r join listings l on l.id = r.listing_id
      where r.id = $1 and r.status = 'live'`,
    [resaleId],
  );
  if (!resale) return null;
  if (resale.sellerId === buyerId) return { error: "That's your own piece." };

  const row = await queryOne<{ id: string }>(
    `insert into threads (seller_id, buyer_id, resale_id, subject)
     values ($1, $2, $3, $4)
     on conflict (resale_id, buyer_id) where resale_id is not null do update
        set subject = coalesce(threads.subject, excluded.subject)
     returning id`,
    [resale.sellerId, buyerId, resaleId, resale.title],
  );
  return row ? { id: row.id } : { error: "Could not open the conversation." };
}

