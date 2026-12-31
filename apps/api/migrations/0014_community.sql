-- 0014_community.sql
-- M4: artist communities (PRD F-16 to F-21), email verification, account
-- suspension, reports and in-app notifications.

-- An artist must have a confirmed email to open a community (F-16).
alter table users add column if not exists email_verified_at timestamptz;
-- Craftgali can suspend an account (F-20). A suspended artist's community
-- turns read-only; a suspended member can't post, comment or react.
alter table users add column if not exists suspended_at timestamptz;

-- Same shape as password_resets: only the token's SHA-256 is stored.
create table if not exists email_verifications (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references users (id) on delete cascade,
    token_hash  text not null unique,
    expires_at  timestamptz not null,
    used_at     timestamptz,
    created_at  timestamptz not null default now()
);

-- One community per storefront. A closing community stays readable until
-- closes_at, then disappears; the storefront is untouched.
create table if not exists communities (
    id                   uuid primary key default gen_random_uuid(),
    storefront_id        uuid not null unique references storefronts (id) on delete cascade,
    name                 text not null,
    description          text not null,
    rules                text not null,
    cover_id             uuid,
    status               text not null default 'active' check (status in ('active', 'paused', 'closing')),
    closes_at            timestamptz,
    pinned_post_id       uuid,
    last_artist_post_at  timestamptz not null default now(),
    quiet_reminded_at    timestamptz,
    created_at           timestamptz not null default now()
);

-- A ban keeps the row (so the member can't rejoin); leaving deletes it.
create table if not exists community_members (
    community_id  uuid not null references communities (id) on delete cascade,
    user_id       uuid not null references users (id) on delete cascade,
    alerts        boolean not null default false,
    muted         boolean not null default false,
    banned        boolean not null default false,
    adult_confirmed boolean not null check (adult_confirmed),
    joined_at     timestamptz not null default now(),
    primary key (community_id, user_id)
);
create index if not exists idx_members_user on community_members (user_id);

-- held: seemed to contain a phone number or address; only the author sees it
-- until they edit it. removed: taken down by Craftgali.
create table if not exists posts (
    id            uuid primary key default gen_random_uuid(),
    community_id  uuid not null references communities (id) on delete cascade,
    author_id     uuid not null references users (id) on delete cascade,
    body          text not null,
    status        text not null default 'live' check (status in ('live', 'held', 'removed')),
    locked        boolean not null default false,
    created_at    timestamptz not null default now(),
    edited_at     timestamptz
);
create index if not exists idx_posts_community on posts (community_id, created_at desc);

create table if not exists post_listings (
    post_id     uuid not null references posts (id) on delete cascade,
    listing_id  uuid not null references listings (id) on delete cascade,
    position    integer not null,
    primary key (post_id, listing_id)
);

-- Community pictures: covers and post photos. Same storage rule as
-- listing_photos (bytes in the row, or a key in the bucket).
create table if not exists community_photos (
    id            uuid primary key,
    community_id  uuid not null references communities (id) on delete cascade,
    post_id       uuid references posts (id) on delete cascade,
    bytes         bytea,
    storage_key   text,
    content_type  text not null,
    position      integer not null default 0,
    created_at    timestamptz not null default now()
);
create index if not exists idx_community_photos_post on community_photos (post_id, position);

create table if not exists comments (
    id          uuid primary key default gen_random_uuid(),
    post_id     uuid not null references posts (id) on delete cascade,
    author_id   uuid not null references users (id) on delete cascade,
    body        text not null,
    status      text not null default 'live' check (status in ('live', 'held', 'removed', 'deleted')),
    created_at  timestamptz not null default now()
);
create index if not exists idx_comments_post on comments (post_id, created_at);

create table if not exists reactions (
    post_id     uuid not null references posts (id) on delete cascade,
    user_id     uuid not null references users (id) on delete cascade,
    created_at  timestamptz not null default now(),
    primary key (post_id, user_id)
);

-- Reports (F-20). Deadlines are stored, so the queue can sort and flag them.
create table if not exists reports (
    id               uuid primary key default gen_random_uuid(),
    reporter_id      uuid not null references users (id) on delete cascade,
    kind             text not null check (kind in ('post', 'comment', 'member', 'community')),
    target_id        uuid not null,
    community_id     uuid references communities (id) on delete set null,
    reason           text not null,
    status           text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
    acknowledge_by   timestamptz not null,
    resolve_by       timestamptz not null,
    acknowledged_at  timestamptz,
    resolved_at      timestamptz,
    resolution       text,
    handled_by       uuid references users (id) on delete set null,
    created_at       timestamptz not null default now()
);
create index if not exists idx_reports_open on reports (status, created_at);

-- Every Craftgali action, with its reason (F-20).
create table if not exists moderation_actions (
    id          uuid primary key default gen_random_uuid(),
    staff_id    uuid references users (id) on delete set null,
    action      text not null,
    target_id   uuid not null,
    reason      text not null,
    created_at  timestamptz not null default now()
);

-- In-app notifications (F-21). The text is written when the event happens.
create table if not exists notifications (
    id            uuid primary key default gen_random_uuid(),
    user_id       uuid not null references users (id) on delete cascade,
    kind          text not null check (kind in ('post', 'reply', 'closing', 'quiet')),
    community_id  uuid references communities (id) on delete cascade,
    post_id       uuid references posts (id) on delete cascade,
    text          text not null,
    link          text not null,
    read_at       timestamptz,
    created_at    timestamptz not null default now()
);
create index if not exists idx_notifications_user on notifications (user_id, created_at desc);
