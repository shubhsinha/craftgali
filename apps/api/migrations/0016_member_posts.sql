-- 0016_member_posts.sql
-- F-23: the artist can let members start posts. Off by default.
alter table communities add column if not exists member_posts boolean not null default false;
