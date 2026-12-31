-- 0010_resales.sql
-- Pre-Loved: the buyer recorded on a sold piece can sell it on, at a fixed
-- price, without opening a storefront. The original listing supplies the
-- photographs and the details, and its artist stays credited.

create table if not exists resales (
    id            uuid primary key default gen_random_uuid(),
    listing_id    uuid not null references listings (id) on delete cascade,
    seller_id     uuid not null references users (id) on delete cascade,
    price_inr     integer not null check (price_inr > 0),
    note          text check (length(note) <= 500),
    -- Where the reseller hands over. Buyers see the neighbourhood and city;
    -- the pincode is private and only places the point used for distance.
    city_slug     text not null,
    neighbourhood text not null,
    pincode       text check (pincode ~ '^[1-9][0-9]{5}$'),
    lat           double precision not null,
    lng           double precision not null,
    status        text not null default 'live' check (status in ('live', 'sold', 'withdrawn')),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now()
);

-- One live resale per piece.
create unique index if not exists uq_resales_live on resales (listing_id) where status = 'live';
create index if not exists idx_resales_seller on resales (seller_id, created_at desc);
create index if not exists idx_resales_live on resales (status, created_at desc) where status = 'live';

-- Threads now name their seller directly: a shop's owner, or a reseller.
alter table threads add column if not exists seller_id uuid references users (id) on delete cascade;
update threads t set seller_id = s.owner_id from storefronts s where s.id = t.storefront_id and t.seller_id is null;
alter table threads alter column seller_id set not null;

alter table threads add column if not exists resale_id uuid references resales (id) on delete set null;
alter table threads alter column storefront_id drop not null;

-- A shop thread is unique per buyer, shop and piece (as before); a resale
-- thread per buyer and resale. The old constraint would treat every resale
-- thread of one buyer as the same (null shop, null piece), so it narrows.
alter table threads drop constraint if exists threads_storefront_id_buyer_id_listing_id_key;
create unique index if not exists uq_threads_shop
    on threads (storefront_id, buyer_id, listing_id) nulls not distinct
    where resale_id is null;
create unique index if not exists uq_threads_resale on threads (resale_id, buyer_id) where resale_id is not null;
create index if not exists idx_threads_seller on threads (seller_id, last_message_at desc);
