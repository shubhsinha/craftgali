import type { AuctionView } from "@craftgali/shared/contracts";
import { query, queryOne, transaction } from "../db";
import { ApiError, bad, conflict, notFound } from "../errors";

/**
 * Simple timed auctions (migration 0011).
 *
 * Bids are serialised by locking the auction row, so two bids can never both
 * beat the same top bid. An auction past its end is settled by the sweep in
 * server.ts, or by whoever reads it first — whichever comes sooner — and
 * settling is idempotent.
 */

export const MIN_DAYS = 1;
export const MAX_DAYS = 7;

/** The fixed bid step: 5% of the start price, rounded to ₹50, at least ₹50. */
export function stepFor(startInr: number) {
  return Math.max(50, Math.round((startInr * 0.05) / 50) * 50);
}

export async function createAuction(handle: string, listingId: string, startInr: number, days: number) {
  const listing = await queryOne<{ id: string }>(
    `select l.id from listings l join storefronts s on s.id = l.storefront_id
      where l.id = $1 and s.handle = $2 and l.status = 'live'`,
    [listingId, handle],
  );
  if (!listing) throw notFound("Only your own live pieces can go up for auction.");
  const row = await queryOne<{ id: string }>(
    `insert into auctions (listing_id, start_price_inr, step_inr, ends_at)
     values ($1, $2, $3, now() + make_interval(days => $4))
     on conflict (listing_id) where status = 'live' do nothing
     returning id`,
    [listingId, startInr, stepFor(startInr), days],
  );
  if (!row) throw conflict("This piece is already up for auction.");
  return row.id;
}

export async function placeBid(userId: string, auctionId: string, amount: number) {
  return transaction(async (run) => {
    const [auction] = await run<{ status: string; ended: boolean; ownerId: string; start: number; step: number }>(
      `select a.status, a.ends_at <= now() as ended, s.owner_id as "ownerId",
              a.start_price_inr as start, a.step_inr as step
         from auctions a
         join listings l on l.id = a.listing_id
         join storefronts s on s.id = l.storefront_id
        where a.id = $1
        for update of a`,
      [auctionId],
    );
    if (!auction) throw notFound("That auction doesn't exist.");
    if (auction.status !== "live" || auction.ended) throw conflict("This auction has ended.");
    if (auction.ownerId === userId) throw bad("You can't bid on your own piece.");

    const [top] = await run<{ amount: number | null }>(
      "select max(amount_inr) as amount from bids where auction_id = $1",
      [auctionId],
    );
    const minimum = top.amount === null ? auction.start : top.amount + auction.step;
    if (!Number.isInteger(amount) || amount < minimum) {
      throw bad(`Bid at least ₹${minimum.toLocaleString("en-IN")}.`, "amount");
    }
    if (amount > 10_000_000) throw bad("That bid is too large.", "amount");

    const [row] = await run<{ id: string }>(
      "insert into bids (auction_id, bidder_id, amount_inr) values ($1, $2, $3) returning id",
      [auctionId, userId, amount],
    );
    return row.id;
  });
}

/** Closes one auction if it is live and past its end. True if it did. */
async function settle(auctionId: string) {
  return transaction(async (run) => {
    const [auction] = await run<{ listingId: string; storefrontId: string; ownerId: string; title: string }>(
      `select a.listing_id as "listingId", l.storefront_id as "storefrontId", s.owner_id as "ownerId", l.title
         from auctions a
         join listings l on l.id = a.listing_id
         join storefronts s on s.id = l.storefront_id
        where a.id = $1 and a.status = 'live' and a.ends_at <= now()
        for update of a`,
      [auctionId],
    );
    if (!auction) return false;

    const [top] = await run<{ bidderId: string; amount: number }>(
      `select bidder_id as "bidderId", amount_inr as amount from bids
        where auction_id = $1 order by amount_inr desc limit 1`,
      [auctionId],
    );

    let threadId: string | null = null;
    if (top) {
      const subject = `Auction won: ${auction.title} — ₹${top.amount.toLocaleString("en-IN")}`;
      const [thread] = await run<{ id: string }>(
        `insert into threads (storefront_id, seller_id, buyer_id, listing_id, subject)
         values ($1, $2, $3, $4, $5)
         on conflict (storefront_id, buyer_id, listing_id) where resale_id is null do update
            set subject = excluded.subject
         returning id`,
        [auction.storefrontId, auction.ownerId, top.bidderId, auction.listingId, subject],
      );
      threadId = thread.id;
    }

    await run(
      `update auctions set status = 'ended', winner_id = $2, winning_bid_inr = $3, thread_id = $4
        where id = $1`,
      [auctionId, top?.bidderId ?? null, top?.amount ?? null, threadId],
    );
    return true;
  });
}

/** The sweep: settles every live auction past its end. Returns how many. */
export async function settleDueAuctions() {
  const due = await query<{ id: string }>(
    "select id from auctions where status = 'live' and ends_at <= now() order by ends_at limit 200",
  );
  let settled = 0;
  for (const { id } of due) if (await settle(id)) settled++;
  return settled;
}

/** One auction as a viewer sees it. Bidders are never named. */
export async function auctionView(auctionId: string, viewerId: string | null): Promise<AuctionView | null> {
  await settle(auctionId);
  const row = await queryOne<AuctionView & { winnerId: string | null; ownerId: string; rawThreadId: string | null }>(
    `select a.id, a.listing_id as "listingId", a.status, a.ends_at as "endsAt",
            a.start_price_inr as "startInr", a.step_inr as "stepInr",
            coalesce(max(b.amount_inr), a.start_price_inr) as "currentInr",
            count(b.id)::int as bids,
            (array_agg(b.bidder_id order by b.amount_inr desc) filter (where b.id is not null))[1] as "leaderId",
            a.winner_id as "winnerId", s.owner_id as "ownerId", a.thread_id as "rawThreadId"
       from auctions a
       join listings l on l.id = a.listing_id
       join storefronts s on s.id = l.storefront_id
       left join bids b on b.auction_id = a.id
      where a.id = $1
      group by a.id, s.owner_id`,
    [auctionId],
  );
  if (!row) return null;
  const { winnerId, ownerId, rawThreadId, leaderId, ...view } = row as typeof row & { leaderId: string | null };
  return {
    ...view,
    minimumInr: view.bids ? view.currentInr + view.stepInr : view.startInr,
    leading: Boolean(viewerId) && leaderId === viewerId,
    won: Boolean(viewerId) && view.status === "ended" && winnerId === viewerId,
    /* Only the two people in the chat learn where it is. */
    threadId: viewerId && (viewerId === winnerId || viewerId === ownerId) ? rawThreadId : null,
  };
}

export async function cancelAuction(handle: string, auctionId: string) {
  const rows = await query<{ id: string }>(
    `update auctions a set status = 'cancelled'
       from listings l, storefronts s
      where a.id = $1 and l.id = a.listing_id and s.id = l.storefront_id and s.handle = $2
        and a.status = 'live' and not exists (select 1 from bids b where b.auction_id = a.id)
      returning a.id`,
    [auctionId, handle],
  );
  if (rows.length) return;
  const mine = await queryOne(
    `select 1 from auctions a join listings l on l.id = a.listing_id join storefronts s on s.id = l.storefront_id
      where a.id = $1 and s.handle = $2`,
    [auctionId, handle],
  );
  if (!mine) throw notFound("That auction isn't yours.");
  throw new ApiError(409, "Someone has bid, so the auction runs to its end.");
}
