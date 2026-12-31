-- 0011_auctions.sql
-- Simple timed auctions. A shop puts one of its live pieces up with a start
-- price and an end 1-7 days out; signed-in buyers bid in fixed steps; at the
-- end the top bidder and the shop are put into a chat. Payment and handover
-- stay offline, as for every sale on CraftGali.

create table if not exists auctions (
    id              uuid primary key default gen_random_uuid(),
    listing_id      uuid not null references listings (id) on delete cascade,
    start_price_inr integer not null check (start_price_inr > 0),
    step_inr        integer not null check (step_inr > 0),
    ends_at         timestamptz not null,
    -- live: taking bids. ended: closed, winner_id set if anyone bid.
    -- cancelled: taken down by the shop before the first bid.
    status          text not null default 'live' check (status in ('live', 'ended', 'cancelled')),
    winner_id       uuid references users (id) on delete set null,
    winning_bid_inr integer,
    thread_id       uuid references threads (id) on delete set null,
    created_at      timestamptz not null default now()
);

-- One open auction per piece.
create unique index if not exists uq_auctions_live on auctions (listing_id) where status = 'live';
-- The sweep: live auctions past their end.
create index if not exists idx_auctions_due on auctions (ends_at) where status = 'live';

create table if not exists bids (
    id          uuid primary key default gen_random_uuid(),
    auction_id  uuid not null references auctions (id) on delete cascade,
    bidder_id   uuid not null references users (id) on delete cascade,
    amount_inr  integer not null check (amount_inr > 0),
    created_at  timestamptz not null default now(),
    -- Each bid must beat the last by a step, so no two bids share an amount.
    unique (auction_id, amount_inr)
);

create index if not exists idx_bids_auction on bids (auction_id, amount_inr desc);
