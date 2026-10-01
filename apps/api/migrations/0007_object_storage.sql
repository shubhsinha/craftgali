-- 0007_object_storage.sql
-- Picture bytes move out of Postgres and into Cloudflare R2. A row now holds
-- either the bytes (development, and rows not yet moved) or the key of the
-- object in the bucket. Never neither: a picture with nowhere to come from is
-- a broken image on a live page.

alter table listing_photos   add column if not exists storage_key text;
alter table storefront_media add column if not exists storage_key text;

alter table listing_photos   alter column bytes drop not null;
alter table storefront_media alter column bytes drop not null;

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'listing_photos_has_source') then
        alter table listing_photos
            add constraint listing_photos_has_source check (bytes is not null or storage_key is not null);
    end if;
    if not exists (select 1 from pg_constraint where conname = 'storefront_media_has_source') then
        alter table storefront_media
            add constraint storefront_media_has_source check (bytes is not null or storage_key is not null);
    end if;
end $$;
