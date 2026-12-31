-- 0015_artist_newsletter.sql
-- M5: each artist's own newsletter (PRD F-24 to F-28, F-22). Craftgali
-- delivers it with the same mail system as the weekly edition.

-- Sending pauses for review when complaints on an issue reach 0.3% (F-26).
alter table storefronts add column if not exists newsletter_paused_at timestamptz;

-- A list per artist. Joining it adds the address to no other list.
create table if not exists artist_subscribers (
    id               uuid primary key default gen_random_uuid(),
    storefront_id    uuid not null references storefronts (id) on delete cascade,
    email            text not null,
    status           text not null default 'pending' check (status in ('pending', 'active', 'unsubscribed')),
    token            text not null unique,
    confirm_token    text unique,
    consent_source   text not null,
    consent_text     text not null,
    adult_confirmed  boolean not null check (adult_confirmed),
    created_at       timestamptz not null default now(),
    confirmed_at     timestamptz,
    unsubscribed_at  timestamptz,
    unsubscribed_from uuid,
    unique (storefront_id, email)
);
create index if not exists idx_artist_subscribers_list on artist_subscribers (storefront_id, status);

-- review: an artist's first issue, waiting for Craftgali staff.
create table if not exists artist_issues (
    id              uuid primary key default gen_random_uuid(),
    storefront_id   uuid not null references storefronts (id) on delete cascade,
    subject         text not null,
    body            text not null,
    listing_ids     uuid[] not null default '{}',
    status          text not null default 'draft'
                    check (status in ('draft', 'review', 'scheduled', 'sending', 'sent')),
    send_at         timestamptz,
    sent_at         timestamptz,
    review_note     text,
    approved_by     uuid references users (id) on delete set null,
    hidden          boolean not null default false,
    source_post_id  uuid references posts (id) on delete set null,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);
create index if not exists idx_artist_issues_shop on artist_issues (storefront_id, created_at desc);
create index if not exists idx_artist_issues_due on artist_issues (status, send_at);

create table if not exists issue_photos (
    id            uuid primary key,
    issue_id      uuid not null references artist_issues (id) on delete cascade,
    bytes         bytea,
    storage_key   text,
    content_type  text not null,
    position      integer not null default 0,
    created_at    timestamptz not null default now()
);

create table if not exists artist_deliveries (
    id             uuid primary key default gen_random_uuid(),
    issue_id       uuid not null references artist_issues (id) on delete cascade,
    subscriber_id  uuid not null references artist_subscribers (id) on delete cascade,
    token          text not null unique,
    provider_id    text,
    status         text not null default 'sent' check (status in ('sent', 'delivered', 'bounced', 'complained')),
    created_at     timestamptz not null default now(),
    unique (issue_id, subscriber_id)
);
create index if not exists idx_artist_deliveries_provider on artist_deliveries (provider_id);

create table if not exists artist_clicks (
    id           bigserial primary key,
    delivery_id  uuid not null references artist_deliveries (id) on delete cascade,
    target       text not null,
    created_at   timestamptz not null default now()
);
create index if not exists idx_artist_clicks_delivery on artist_clicks (delivery_id);

alter table threads add column if not exists source_artist_delivery_id uuid references artist_deliveries (id) on delete set null;
