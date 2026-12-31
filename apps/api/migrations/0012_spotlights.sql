-- 0012_spotlights.sql
-- F-09 Local Artist of the Week: one shop per city per week (weeks start on
-- Monday). Picked automatically on first read of the week; a shop can be the
-- spotlight once every 12 weeks. An editor override can write a row ahead.

create table if not exists spotlights (
    week_of       date not null check (extract(isodow from week_of) = 1),
    city_slug     text not null,
    storefront_id uuid not null references storefronts (id) on delete cascade,
    created_at    timestamptz not null default now(),
    primary key (week_of, city_slug)
);

create index if not exists idx_spotlights_shop on spotlights (storefront_id, week_of desc);
