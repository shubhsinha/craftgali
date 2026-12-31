-- 0013_newsletter.sql
-- M3: Craftgali's weekly local newsletter (PRD F-10 to F-14), and the staff
-- role that edits it.

-- Staff: editors, reviewers, moderators. Granted by hand (docs/deploy.md).
alter table users add column if not exists staff boolean not null default false;

-- Subscribers need no account (F-10). One row per address.
create table if not exists newsletter_subscribers (
    id              uuid primary key default gen_random_uuid(),
    email           text not null unique,
    pincode         text not null check (pincode ~ '^[1-9][0-9]{5}$'),
    city_slug       text not null,
    lat             double precision not null,
    lng             double precision not null,
    interests       text[] not null default '{art,decor}',
    status          text not null default 'pending' check (status in ('pending', 'active', 'unsubscribed')),
    -- The secret in every manage / unsubscribe link. Never shown elsewhere.
    token           text not null unique,
    confirm_token   text unique,
    -- Consent record (F-10, PRD privacy table): when and where it was given,
    -- the wording shown, and the 18+ confirmation.
    consent_source  text not null,
    consent_text    text not null,
    adult_confirmed boolean not null check (adult_confirmed),
    created_at      timestamptz not null default now(),
    confirmed_at    timestamptz,
    unsubscribed_at timestamptz,
    unsubscribed_from uuid
);
create index if not exists idx_subscribers_city on newsletter_subscribers (city_slug) where status = 'active';

-- "Stop all Craftgali email" (F-13). Every send checks this first.
create table if not exists email_suppressions (
    email      text primary key,
    reason     text not null,
    created_at timestamptz not null default now()
);

-- One edition per area (city) per week.
create table if not exists newsletter_editions (
    id                  uuid primary key default gen_random_uuid(),
    city_slug           text not null,
    week_of             date not null check (extract(isodow from week_of) = 1),
    status              text not null default 'draft'
                        check (status in ('draft', 'scheduled', 'sending', 'sent', 'cancelled', 'skipped')),
    intro               text not null default '',
    spotlight_storefront_id uuid references storefronts (id) on delete set null,
    -- The candidate listings, in order. Readers get the nearest 6 to 10.
    listing_ids         uuid[] not null default '{}',
    skip_reason         text,
    approved_by         uuid references users (id),
    approved_at         timestamptz,
    send_at             timestamptz,
    sent_at             timestamptz,
    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now(),
    unique (city_slug, week_of)
);
create index if not exists idx_editions_due on newsletter_editions (send_at) where status = 'scheduled';

-- One row per reader per edition: what they got, and what became of it.
create table if not exists newsletter_deliveries (
    id            uuid primary key default gen_random_uuid(),
    edition_id    uuid not null references newsletter_editions (id) on delete cascade,
    subscriber_id uuid not null references newsletter_subscribers (id) on delete cascade,
    -- The secret in this email's links: clicks and chats are counted by it.
    token         text not null unique,
    listing_ids   uuid[] not null,
    provider_id   text,
    status        text not null default 'sent' check (status in ('sent', 'delivered', 'bounced', 'complained')),
    created_at    timestamptz not null default now(),
    unique (edition_id, subscriber_id)
);
create index if not exists idx_deliveries_provider on newsletter_deliveries (provider_id);

create table if not exists newsletter_clicks (
    id          uuid primary key default gen_random_uuid(),
    delivery_id uuid not null references newsletter_deliveries (id) on delete cascade,
    target      text not null,
    created_at  timestamptz not null default now()
);
create index if not exists idx_clicks_delivery on newsletter_clicks (delivery_id, created_at);

-- A Buy Now chat that started within 7 days of a newsletter click (F-14).
alter table threads add column if not exists source_delivery_id uuid references newsletter_deliveries (id) on delete set null;
