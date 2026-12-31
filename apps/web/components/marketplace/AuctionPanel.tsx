"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { AuctionView, FormState } from "@craftgali/shared/contracts";
import { placeBidAction } from "@/lib/actions/auctions";
import { timeLeft } from "@/lib/auction";
import { rupees } from "./PieceCard";

const EMPTY: FormState = null;

/**
 * Bidding on a piece. The bid must clear the shown minimum — the start price,
 * then the top bid plus the fixed step. Bidders are never named. When it ends
 * the winner and the shop are put into a chat; payment stays offline.
 */
export function AuctionPanel({ auction, signedIn }: { auction: AuctionView; signedIn: boolean }) {
  const [state, action] = useActionState(placeBidAction, EMPTY);
  const live = auction.status === "live";

  return (
    <div className="cg-auction">
      <p className="cg-auction__label">{auction.bids ? "Current bid" : "Starting bid"}</p>
      <p className="cg-listing__figure">{rupees(auction.currentInr)}</p>
      <p className="cg-auction__meta" suppressHydrationWarning>
        {auction.bids === 1 ? "1 bid" : `${auction.bids} bids`} · {live ? timeLeft(auction.endsAt) : "Ended"} · steps of {rupees(auction.stepInr)}
      </p>

      {auction.won ? (
        <p className="cg-form__done">
          You won at {rupees(auction.currentInr)}.{" "}
          {auction.threadId ? <Link href={`/messages/${auction.threadId}`}>Arrange the handover</Link> : null}
        </p>
      ) : !live ? (
        <p className="cg-auction__meta">This auction has ended.</p>
      ) : !signedIn ? (
        <Link href={`/sign-in?next=/listing/${auction.listingId}`} className="cg-btn cg-btn--solid cg-btn--block">
          Sign in to bid
        </Link>
      ) : (
        <>
          {auction.leading ? <p className="cg-form__done">You hold the top bid.</p> : null}
          <form action={action} className="cg-auction__form">
            <input type="hidden" name="auctionId" value={auction.id} />
            <input type="hidden" name="listingId" value={auction.listingId} />
            <label className="cg-field">
              <span className="cg-field__label">Your bid (₹)</span>
              <input
                name="amount"
                type="number"
                min={auction.minimumInr}
                step={auction.stepInr}
                defaultValue={auction.minimumInr}
                required
                aria-invalid={state?.field === "amount" || undefined}
              />
            </label>
            <button type="submit" className="cg-btn cg-btn--solid cg-btn--block">Place bid</button>
          </form>
          {state?.error ? <p className="cg-form__error" role="alert">{state.error}</p> : null}
          {state?.done ? <p className="cg-form__done" role="status">{state.done}</p> : null}
        </>
      )}
    </div>
  );
}
