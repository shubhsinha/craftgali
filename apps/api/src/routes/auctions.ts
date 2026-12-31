import { Hono } from "hono";
import type { AuctionResponse, DoneResponse } from "@craftgali/shared/contracts";
import { bad, notFound, UUID } from "../errors";
import { requireSeller, requireUser, viewer, type Vars } from "../auth/middleware";
import { LIMITS, throttle } from "../ratelimit";
import { auctionView, cancelAuction, createAuction, MAX_DAYS, MIN_DAYS, placeBid } from "../domain/auctions";
import { jsonBody, str } from "./_input";

/** Timed auctions. Rules in domain/auctions.ts. */
export const auctions = new Hono<{ Variables: Vars }>();

auctions.post("/me/pieces/:id/auction", async (c) => {
  const user = requireSeller(c);
  const id = c.req.param("id");
  if (!UUID.test(id)) throw notFound("Only your own live pieces can go up for auction.");
  const body = await jsonBody(c);
  const start = Number(str(body, "startPrice").replace(/[^0-9]/g, ""));
  if (!Number.isInteger(start) || start < 1 || start > 10_000_000) throw bad("Set a start price in rupees.", "startPrice");
  const days = Number(str(body, "days"));
  if (!Number.isInteger(days) || days < MIN_DAYS || days > MAX_DAYS) {
    throw bad(`An auction runs ${MIN_DAYS} to ${MAX_DAYS} days.`, "days");
  }
  return c.json({ id: await createAuction(user.handle, id, start, days) }, 201);
});

auctions.delete("/me/auctions/:id", async (c) => {
  const user = requireSeller(c);
  const id = c.req.param("id");
  if (!UUID.test(id)) throw notFound("That auction isn't yours.");
  await cancelAuction(user.handle, id);
  return c.json<DoneResponse>({ done: "Auction cancelled. The piece is back on your shelf." });
});

auctions.get("/auctions/:id", async (c) => {
  const id = c.req.param("id");
  const auction = UUID.test(id) ? await auctionView(id, viewer(c)?.id ?? null) : null;
  if (!auction) throw notFound("That auction doesn't exist.");
  return c.json<AuctionResponse>({ auction });
});

auctions.post("/auctions/:id/bids", async (c) => {
  const user = requireUser(c);
  const id = c.req.param("id");
  if (!UUID.test(id)) throw notFound("That auction doesn't exist.");
  await throttle(`bid:user:${user.id}`, LIMITS.bid);
  const amount = Number(str(await jsonBody(c), "amount").replace(/[^0-9]/g, ""));
  return c.json({ id: await placeBid(user.id, id, amount) }, 201);
});
