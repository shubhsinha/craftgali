"use client";

import { useActionState, useState } from "react";
import { setListingStatusAction } from "@/lib/actions/listings";
import { cancelAuctionAction, startAuctionAction } from "@/lib/actions/auctions";
import type { ListingState } from "@craftgali/shared/plans";
import type { AuctionSummary } from "@craftgali/shared/types";

const EMPTY: ListingState = null;

/**
 * The status controls on a row of the seller's shelf.
 *
 * "Mark sold" opens rather than fires, because it asks one thing that cannot be
 * gathered later: who bought it. Naming the buyer is what lets them review the
 * piece afterwards, and a seller who skips it has simply made an ordinary sale
 * to somebody without an account.
 */
export function PieceRowActions({
  id,
  status,
  askingInr,
  auction,
}: {
  id: string;
  status: string;
  askingInr: number;
  auction?: AuctionSummary;
}) {
  const [state, action] = useActionState(setListingStatusAction, EMPTY);
  const [auctionState, auctionAction] = useActionState(startAuctionAction, EMPTY);
  const [cancelState, cancelAction] = useActionState(cancelAuctionAction, EMPTY);
  const [selling, setSelling] = useState(false);
  const [auctioning, setAuctioning] = useState(false);

  /* Up for auction: it runs to its end once anyone has bid. */
  if (status === "live" && auction) {
    return (
      <div className="cg-shelfrow__actions">
        <span className="cg-shelfrow__said">
          In auction · ₹{auction.currentInr.toLocaleString("en-IN")} · {auction.bids === 1 ? "1 bid" : `${auction.bids} bids`}
        </span>
        {auction.bids === 0 ? (
          <form action={cancelAction}>
            <input type="hidden" name="auctionId" value={auction.id} />
            <button type="submit" className="cg-mini">Cancel auction</button>
          </form>
        ) : null}
        {cancelState?.error ? <span className="cg-form__error">{cancelState.error}</span> : null}
      </div>
    );
  }

  if (status === "live" && auctioning) {
    return (
      <form action={auctionAction} className="cg-sold">
        <input type="hidden" name="id" value={id} />
        <label className="cg-field">
          <span className="cg-field__label">Start price</span>
          <div className="cg-money">
            <span aria-hidden="true">₹</span>
            <input name="startPrice" inputMode="numeric" defaultValue={String(askingInr)} required />
          </div>
        </label>
        <label className="cg-field">
          <span className="cg-field__label">Runs for</span>
          <select name="days" defaultValue="3">
            {[1, 2, 3, 4, 5, 6, 7].map((d) => (
              <option key={d} value={d}>{d === 1 ? "1 day" : `${d} days`}</option>
            ))}
          </select>
        </label>
        <p className="cg-field__hint">
          Bids rise in fixed steps. When it ends you and the top bidder are put into a chat; payment stays on handover.
        </p>
        <div className="cg-sold__row">
          <button type="submit" className="cg-mini cg-mini--solid">Start auction</button>
          <button type="button" className="cg-mini" onClick={() => setAuctioning(false)}>Cancel</button>
        </div>
        {auctionState?.error ? <p className="cg-form__error" role="alert">{auctionState.error}</p> : null}
        {auctionState?.done ? <p className="cg-form__done" role="status">{auctionState.done}</p> : null}
      </form>
    );
  }

  if (status !== "live") {
    return (
      <div className="cg-shelfrow__actions">
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="status" value="live" />
          <button type="submit" className="cg-mini">
            Put back on the shelf
          </button>
        </form>
        {state?.done ? <span className="cg-shelfrow__said">{state.done}</span> : null}
      </div>
    );
  }

  if (selling) {
    return (
      <form action={action} className="cg-sold">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="status" value="sold" />

        <label className="cg-field">
          <span className="cg-field__label">Sold for</span>
          <div className="cg-money">
            <span aria-hidden="true">₹</span>
            <input name="soldFor" inputMode="numeric" defaultValue={String(askingInr)} />
          </div>
        </label>

        <label className="cg-field">
          <span className="cg-field__label">
            Buyer&rsquo;s email <span className="cg-field__hint">optional</span>
          </span>
          <input
            name="buyerEmail"
            type="email"
            placeholder="so they can review it"
            autoComplete="off"
          />
        </label>

        <div className="cg-sold__row">
          <button type="submit" className="cg-mini cg-mini--solid">
            Confirm sold
          </button>
          <button type="button" className="cg-mini" onClick={() => setSelling(false)}>
            Cancel
          </button>
        </div>

        {state?.error ? (
          <p className="cg-form__error" role="alert">
            {state.error}
          </p>
        ) : null}
      </form>
    );
  }

  return (
    <div className="cg-shelfrow__actions">
      <button type="button" className="cg-mini cg-mini--solid" onClick={() => setSelling(true)}>
        Mark sold
      </button>
      <button type="button" className="cg-mini" onClick={() => setAuctioning(true)}>
        Auction
      </button>
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="status" value="archived" />
        <button type="submit" className="cg-mini">
          Archive
        </button>
      </form>
      {state?.done ? <span className="cg-shelfrow__said">{state.done}</span> : null}
    </div>
  );
}
