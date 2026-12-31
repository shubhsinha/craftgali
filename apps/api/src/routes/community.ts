import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type {
  CommunityComment,
  CommunityPost,
  CommunityResponse,
  CommunitySummary,
  NotificationsResponse,
  PostListing,
  ReportsResponse,
} from "@craftgali/shared/contracts";
import { looksLikeContact } from "@craftgali/shared/contact";
import { MAX_PHOTO_MB } from "@craftgali/shared/plans";
import { query, queryOne, transaction } from "../db";
import { bad, conflict, forbidden, notFound, UUID } from "../errors";
import { requireSeller, requireStaff, requireUser, viewer, type Vars } from "../auth/middleware";
import { LIMITS, throttle } from "../ratelimit";
import { discardPictures, preparePicture, type PreparedPicture } from "../domain/pictures";
import {
  communityByHandle,
  communityById,
  communityForOwner,
  membership,
  notify,
  notifyNewPost,
  notifyReply,
  OPEN,
  QUIET_HIDE_DAYS,
  type CommunityRow,
} from "../domain/community";
import { files, field, fields, jsonBody, str, type Multipart } from "./_input";

export const community = new Hono<{ Variables: Vars }>();

type C = Context<{ Variables: Vars }>;

const MAX_POST_PHOTOS = 10;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const MAX_PHOTO_BYTES = MAX_PHOTO_MB * 1024 * 1024;
const CLOSE_NOTICE_DAYS = 14;

function checkPhotos(photos: File[], max: number, key: string) {
  if (photos.length > max) throw bad(`Up to ${max} photographs.`, key);
  for (const file of photos) {
    if (!ALLOWED_TYPES.includes(file.type)) throw bad("Photographs must be JPEG, PNG, WebP or AVIF.", key);
    if (file.size > MAX_PHOTO_BYTES) throw bad(`Each photograph must be under ${MAX_PHOTO_MB} MB.`, key);
  }
}

function text(value: string, key: string, label: string, max: number) {
  if (!value) throw bad(`Add ${label}.`, key);
  if (value.length > max) throw bad(`Keep ${label} under ${max} characters.`, key);
  return value;
}

async function savePictures(communityId: string, postId: string | null, pictures: PreparedPicture[], run = query) {
  for (const [position, p] of pictures.entries()) {
    await run(
      `insert into community_photos (id, community_id, post_id, bytes, storage_key, content_type, position)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [p.id, communityId, postId, p.bytes, p.storageKey, p.contentType, position],
    );
  }
}

/* --------------------------------------------------------- permissions --- */

/** Can this person read posts? The artist, staff, or a member who isn't banned. */
async function reader(c: C, cm: CommunityRow) {
  const user = requireUser(c);
  if (user.id === cm.ownerId || user.staff) return user;
  const m = await membership(cm.id, user.id);
  if (!m || m.banned) throw forbidden("Join the community to read its posts.");
  return user;
}

/** Can this person comment or react right now? */
async function participant(c: C, cm: CommunityRow) {
  const user = requireUser(c);
  if (user.suspended) throw forbidden("Your account is suspended.");
  if (user.id !== cm.ownerId) {
    const m = await membership(cm.id, user.id);
    if (!m || m.banned) throw forbidden("Join the community first.");
    if (m.muted) throw forbidden("The artist has muted you in this community.");
  }
  writable(cm);
  return user;
}

function writable(cm: CommunityRow) {
  if (cm.ownerSuspended) throw forbidden("This community is read-only for now.");
  if (cm.status === "paused") throw conflict("The artist has paused this community.");
  if (cm.status === "closing") throw conflict("This community is closing.");
}

async function owned(c: C) {
  const user = requireSeller(c);
  const cm = await communityForOwner(user.id);
  if (!cm) throw notFound("You don't have a community yet.");
  return { user, cm };
}

async function postWithCommunity(id: string) {
  if (!UUID.test(id)) throw notFound();
  const post = await queryOne<{ id: string; communityId: string; authorId: string; status: string; locked: boolean }>(
    `select id, community_id as "communityId", author_id as "authorId", status, locked from posts where id = $1`,
    [id],
  );
  if (!post || post.status === "removed") throw notFound();
  const cm = await communityById(post.communityId);
  if (!cm) throw notFound();
  return { post, cm };
}

/* -------------------------------------------------------------- views --- */

async function postListings(postIds: string[]) {
  if (postIds.length === 0) return new Map<string, PostListing[]>();
  const rows = await query<PostListing & { postId: string }>(
    `select pl.post_id as "postId", l.id, l.title, l.price_inr as "priceInr", l.status,
            (select p.id from listing_photos p where p.listing_id = l.id order by p.position limit 1) as "photoId",
            case when l.status = 'live' then '/messages?about=' || l.id else null end as "buyNow"
       from post_listings pl join listings l on l.id = pl.listing_id
      where pl.post_id = any($1::uuid[]) and l.status <> 'archived'
      order by pl.position`,
    [postIds],
  );
  const map = new Map<string, PostListing[]>();
  for (const { postId, ...l } of rows) map.set(postId, [...(map.get(postId) ?? []), l]);
  return map;
}

async function postPhotos(postIds: string[]) {
  const rows = await query<{ postId: string; id: string }>(
    `select post_id as "postId", id from community_photos where post_id = any($1::uuid[]) order by position`,
    [postIds],
  );
  const map = new Map<string, string[]>();
  for (const r of rows) map.set(r.postId, [...(map.get(r.postId) ?? []), r.id]);
  return map;
}

async function pinnedView(cm: CommunityRow) {
  if (!cm.pinnedPostId) return null;
  const post = await queryOne<{ id: string; body: string; createdAt: Date }>(
    `select id, body, created_at as "createdAt" from posts where id = $1 and status = 'live'`,
    [cm.pinnedPostId],
  );
  if (!post) return null;
  const [listings, photos] = await Promise.all([postListings([post.id]), postPhotos([post.id])]);
  return { ...post, createdAt: post.createdAt.toISOString(), photoIds: photos.get(post.id) ?? [], listings: listings.get(post.id) ?? [] };
}

/* ---------------------------------------------------- F-16 the artist --- */

community.post("/me/community", bodyLimit({ maxSize: (MAX_PHOTO_MB + 1) * 1024 * 1024 }), async (c) => {
  const user = requireUser(c);
  if (!user.handle) throw forbidden("Open a storefront first.");
  if (!user.emailVerified) throw forbidden("Verify your email first: Settings → Confirm email.");
  if (user.suspended) throw forbidden("Your account is suspended.");
  const shop = await queryOne<{ id: string; live: number }>(
    `select s.id, (select count(*)::int from listings l where l.storefront_id = s.id and l.status = 'live') as live
       from storefronts s where s.owner_id = $1`,
    [user.id],
  );
  if (!shop?.live) throw forbidden("List at least one live piece before opening a community.");
  if (await communityForOwner(user.id)) throw conflict("You already have a community.");

  const form = (await c.req.parseBody({ all: true })) as Multipart;
  const name = text(field(form, "name"), "name", "a name", 80);
  const description = text(field(form, "description"), "description", "a description", 1000);
  const rules = text(field(form, "rules"), "rules", "some house rules", 2000);
  const covers = files(form, "cover");
  checkPhotos(covers, 1, "cover");

  const pictures = await Promise.all(covers.map((f) => preparePicture("media", f)));
  try {
    const id = await transaction(async (run) => {
      /* A closed community leaves its row behind; a new one replaces it. */
      await run(`delete from communities c where c.storefront_id = $1 and not ${OPEN}`, [shop.id]);
      const [row] = await run<{ id: string }>(
        `insert into communities (storefront_id, name, description, rules, cover_id) values ($1,$2,$3,$4,$5) returning id`,
        [shop.id, name, description, rules, pictures[0]?.id ?? null],
      );
      await savePictures(row.id, null, pictures, run);
      return row.id;
    });
    return c.json({ id }, 201);
  } catch (error) {
    await discardPictures(pictures);
    throw error;
  }
});

community.patch("/me/community", async (c) => {
  const { cm } = await owned(c);
  const body = await jsonBody(c);
  const name = body.name === undefined ? cm.name : text(str(body, "name"), "name", "a name", 80);
  const description = body.description === undefined ? cm.description : text(str(body, "description"), "description", "a description", 1000);
  const rules = body.rules === undefined ? cm.rules : text(str(body, "rules"), "rules", "some house rules", 2000);
  const status = body.status === undefined ? cm.status : str(body, "status");
  const memberPosts = typeof body.memberPosts === "boolean" ? body.memberPosts : cm.memberPosts;
  if (!["active", "paused"].includes(status) && status !== cm.status) throw bad("Status is active or paused.", "status");
  /* Reopening a closing community cancels the notice. */
  await query(
    `update communities set name = $2, description = $3, rules = $4, status = $5, member_posts = $6,
            closes_at = case when $5 = 'closing' then closes_at else null end
      where id = $1`,
    [cm.id, name, description, rules, status, memberPosts],
  );
  return c.json({ done: "Saved." });
});

community.post("/me/community/close", async (c) => {
  const { cm } = await owned(c);
  if (cm.status === "closing") return c.json({ done: "Already closing." });
  await query(
    `update communities set status = 'closing', closes_at = now() + make_interval(days => $2) where id = $1`,
    [cm.id, CLOSE_NOTICE_DAYS],
  );
  const members = await query<{ userId: string }>(
    `select user_id as "userId" from community_members where community_id = $1 and not banned`,
    [cm.id],
  );
  await notify(members.map((m) => m.userId), {
    kind: "closing",
    communityId: cm.id,
    text: `${cm.name} is closing in ${CLOSE_NOTICE_DAYS} days. The artist's storefront stays open.`,
    link: `/community/${cm.handle}`,
  });
  return c.json({ done: `Members have been told. It closes in ${CLOSE_NOTICE_DAYS} days.` });
});

community.get("/me/community/members", async (c) => {
  const { cm } = await owned(c);
  const members = await query<{ id: string; name: string; joinedAt: Date; muted: boolean; banned: boolean }>(
    `select u.id, u.full_name as name, m.joined_at as "joinedAt", m.muted, m.banned
       from community_members m join users u on u.id = m.user_id
      where m.community_id = $1 order by m.joined_at`,
    [cm.id],
  );
  return c.json({ members });
});

/* F-19: mute and ban. */
community.patch("/me/community/members/:userId", async (c) => {
  const { cm } = await owned(c);
  const body = await jsonBody(c);
  const sets: string[] = [];
  const params: unknown[] = [cm.id, c.req.param("userId")];
  for (const key of ["muted", "banned"] as const) {
    if (typeof body[key] === "boolean") {
      params.push(body[key]);
      sets.push(`${key} = $${params.length}`);
    }
  }
  if (body.banned === true) sets.push("alerts = false");
  if (sets.length === 0) throw bad("Nothing to change.");
  if (!UUID.test(String(params[1]))) throw notFound();
  const row = await queryOne(
    `update community_members set ${sets.join(", ")} where community_id = $1 and user_id = $2 returning user_id`,
    params,
  );
  if (!row) throw notFound("Not a member.");
  return c.json({ done: "Saved." });
});

/* ----------------------------------------------- visitors and members --- */

community.get("/communities", async (c) => {
  const communities = await query<CommunitySummary>(
    `select s.handle, c.name, c.description, c.cover_id as "coverId",
            (select count(*)::int from community_members m where m.community_id = c.id and not m.banned) as "memberCount"
       from communities c
       join storefronts s on s.id = c.storefront_id
       join users u on u.id = s.owner_id
      where c.status = 'active' and u.suspended_at is null and s.status = 'active'
        and c.last_artist_post_at > now() - make_interval(days => $1)
      order by c.last_artist_post_at desc
      limit 60`,
    [QUIET_HIDE_DAYS],
  );
  return c.json({ communities });
});

community.get("/communities/:handle", async (c) => {
  const cm = await communityByHandle(c.req.param("handle"));
  if (!cm) throw notFound();
  const user = viewer(c);
  const m = user ? await membership(cm.id, user.id) : null;
  const memberCount = (await queryOne<{ n: number }>(
    "select count(*)::int as n from community_members where community_id = $1 and not banned",
    [cm.id],
  ))!.n;
  return c.json<CommunityResponse>({
    community: {
      id: cm.id,
      handle: cm.handle,
      shopName: cm.shopName,
      name: cm.name,
      description: cm.description,
      rules: cm.rules,
      coverId: cm.coverId,
      status: cm.status,
      closesAt: cm.closesAt ? cm.closesAt.toISOString() : null,
      readOnly: cm.ownerSuspended,
      memberPosts: cm.memberPosts,
      memberCount,
      pinned: await pinnedView(cm),
      viewer: user
        ? {
            member: Boolean(m && !m.banned),
            artist: user.id === cm.ownerId,
            alerts: Boolean(m?.alerts),
            muted: Boolean(m?.muted),
            banned: Boolean(m?.banned),
          }
        : null,
    },
  });
});

/* F-17: join and leave in one tap. */
community.post("/communities/:handle/join", async (c) => {
  const user = requireUser(c);
  await throttle(`join:${user.id}`, LIMITS.follow);
  const cm = await communityByHandle(c.req.param("handle"));
  if (!cm) throw notFound();
  if (user.id === cm.ownerId) throw bad("This is your community.");
  if (cm.status === "closing") throw conflict("This community is closing.");
  const m = await membership(cm.id, user.id);
  if (m?.banned) throw forbidden("You can't join this community.");
  const body = await jsonBody(c);
  if (body.adult !== true) throw bad("Communities are for people 18 and over.", "adult");
  const alerts = body.alerts === true;
  await query(
    `insert into community_members (community_id, user_id, alerts, adult_confirmed) values ($1, $2, $3, true)
     on conflict (community_id, user_id) do update set alerts = excluded.alerts`,
    [cm.id, user.id, alerts],
  );
  return c.json({ done: "You've joined." });
});

community.patch("/communities/:handle/membership", async (c) => {
  const user = requireUser(c);
  const cm = await communityByHandle(c.req.param("handle"));
  if (!cm) throw notFound();
  const body = await jsonBody(c);
  if (typeof body.alerts !== "boolean") throw bad("Say whether you want alerts.", "alerts");
  const row = await queryOne(
    "update community_members set alerts = $3 where community_id = $1 and user_id = $2 and not banned returning user_id",
    [cm.id, user.id, body.alerts],
  );
  if (!row) throw notFound("Not a member.");
  return c.json({ done: body.alerts ? "Alerts on." : "Alerts off." });
});

community.delete("/communities/:handle/membership", async (c) => {
  const user = requireUser(c);
  const cm = await communityByHandle(c.req.param("handle"));
  if (!cm) throw notFound();
  /* A banned member's row stays, so leaving can't be used to rejoin. */
  await query("delete from community_members where community_id = $1 and user_id = $2 and not banned", [cm.id, user.id]);
  return c.json({ done: "You've left." });
});

/* ------------------------------------------------- F-18 posts, comments --- */

community.get("/communities/:handle/posts", async (c) => {
  const cm = await communityByHandle(c.req.param("handle"));
  if (!cm) throw notFound();
  const user = await reader(c, cm);
  const posts = await query<{ id: string; body: string; status: "live" | "held"; locked: boolean; createdAt: Date; editedAt: Date | null; reactionCount: number; reacted: boolean; authorName: string; byArtist: boolean; mine: boolean }>(
    `select p.id, p.body, p.status, p.locked, p.created_at as "createdAt", p.edited_at as "editedAt",
            (select full_name from users where id = p.author_id) as "authorName",
            p.author_id = $4 as "byArtist", p.author_id = $2 as mine,
            (select count(*)::int from reactions r where r.post_id = p.id) as "reactionCount",
            exists (select 1 from reactions r where r.post_id = p.id and r.user_id = $2) as reacted
       from posts p
      where p.community_id = $1 and (p.status = 'live' or (p.status = 'held' and p.author_id = $2))
      order by (p.id = $3) desc, p.created_at desc
      limit 50`,
    [cm.id, user.id, cm.pinnedPostId, cm.ownerId],
  );
  const ids = posts.map((p) => p.id);
  const [listings, photos, comments] = await Promise.all([
    postListings(ids),
    postPhotos(ids),
    query<CommunityComment & { postId: string }>(
      `select cm.post_id as "postId", cm.id, u.full_name as "authorName", cm.body, cm.status, cm.created_at as "createdAt",
              cm.author_id = $2 as mine, cm.author_id = $3 as artist
         from comments cm join users u on u.id = cm.author_id
        where cm.post_id = any($1::uuid[]) and (cm.status = 'live' or (cm.status = 'held' and cm.author_id = $2))
        order by cm.created_at`,
      [ids, user.id, cm.ownerId],
    ),
  ]);
  const byPost = new Map<string, CommunityComment[]>();
  for (const { postId, ...cmt } of comments) byPost.set(postId, [...(byPost.get(postId) ?? []), cmt]);
  return c.json<{ posts: CommunityPost[] }>({
    posts: posts.map((p) => ({
      ...p,
      createdAt: p.createdAt.toISOString(),
      editedAt: p.editedAt ? p.editedAt.toISOString() : null,
      pinned: p.id === cm.pinnedPostId,
      photoIds: photos.get(p.id) ?? [],
      listings: listings.get(p.id) ?? [],
      comments: byPost.get(p.id) ?? [],
    })),
  });
});

community.post("/communities/:handle/posts", bodyLimit({ maxSize: (MAX_POST_PHOTOS * MAX_PHOTO_MB + 1) * 1024 * 1024 }), async (c) => {
  const user = requireUser(c);
  const cm = await communityByHandle(c.req.param("handle"));
  if (!cm) throw notFound();
  const byArtist = user.id === cm.ownerId;
  if (!byArtist) {
    /* F-23: members start posts only when the artist allows it. */
    if (!cm.memberPosts) throw forbidden("Only the artist starts posts. You can comment on them.");
    await participant(c, cm);
  }
  if (user.suspended || cm.ownerSuspended) throw forbidden("This community is read-only for now.");
  writable(cm);
  await throttle(`post:${user.id}`, LIMITS.createListing);

  const form = (await c.req.parseBody({ all: true })) as Multipart;
  const body = text(field(form, "body"), "body", "some words", 5000);
  const photos = files(form, "photos");
  checkPhotos(photos, MAX_POST_PHOTOS, "photos");
  const listingIds = [...new Set(fields(form, "listingIds"))].slice(0, 10);
  if (listingIds.some((id) => !UUID.test(id))) throw bad("Link only your own pieces.", "listingIds");
  if (!byArtist && listingIds.length) throw bad("Only the artist links pieces.", "listingIds");
  if (listingIds.length) {
    const mine = await queryOne<{ n: number }>(
      `select count(*)::int as n from listings where id = any($1::uuid[]) and storefront_id = $2 and status = 'live'`,
      [listingIds, cm.storefrontId],
    );
    if (mine!.n !== listingIds.length) throw bad("Link only your own live pieces.", "listingIds");
  }
  const held = looksLikeContact(body);

  const pictures = await Promise.all(photos.map((f) => preparePicture("media", f)));
  let id: string;
  try {
    id = await transaction(async (run) => {
      const [row] = await run<{ id: string }>(
        `insert into posts (community_id, author_id, body, status) values ($1, $2, $3, $4) returning id`,
        [cm.id, user.id, body, held ? "held" : "live"],
      );
      for (const [position, listingId] of listingIds.entries()) {
        await run("insert into post_listings (post_id, listing_id, position) values ($1, $2, $3)", [row.id, listingId, position]);
      }
      await savePictures(cm.id, row.id, pictures, run);
      if (byArtist) await run("update communities set last_artist_post_at = now() where id = $1", [cm.id]);
      return row.id;
    });
  } catch (error) {
    await discardPictures(pictures);
    throw error;
  }
  if (!held) await notifyNewPost(cm, id, user.id);
  return c.json({ id, held, ...(held ? { notice: HELD } : {}) }, held ? 202 : 201);
});

const HELD =
  "This seems to include a phone number or address, so only you can see it. Edit it out: deals happen in Craftgali chat, where Safe Exchange applies.";

community.patch("/posts/:id", async (c) => {
  const user = requireUser(c);
  const { post, cm } = await postWithCommunity(c.req.param("id"));
  if (post.authorId !== user.id) throw notFound();
  writable(cm);
  const body = text(str(await jsonBody(c), "body"), "body", "some words", 5000);
  const held = looksLikeContact(body);
  await query("update posts set body = $2, status = $3, edited_at = now() where id = $1", [post.id, body, held ? "held" : "live"]);
  if (post.status === "held" && !held) await notifyNewPost(cm, post.id, user.id);
  return c.json({ held, ...(held ? { notice: HELD } : {}) });
});

community.delete("/posts/:id", async (c) => {
  const user = requireUser(c);
  const { post, cm } = await postWithCommunity(c.req.param("id"));
  if (user.id !== cm.ownerId && user.id !== post.authorId) throw notFound();
  await query("delete from posts where id = $1", [post.id]);
  return c.json({ done: "Deleted." });
});

community.post("/posts/:id/pin", async (c) => {
  const user = requireUser(c);
  const { post, cm } = await postWithCommunity(c.req.param("id"));
  if (user.id !== cm.ownerId) throw forbidden("Only the artist can pin.");
  const pinned = (await jsonBody(c)).pinned !== false;
  await query(
    `update communities set pinned_post_id = case when $3 then $2::uuid when pinned_post_id = $2::uuid then null else pinned_post_id end where id = $1`,
    [cm.id, post.id, pinned],
  );
  return c.json({ done: pinned ? "Pinned." : "Unpinned." });
});

/* F-19: lock a post's comments. */
community.post("/posts/:id/lock", async (c) => {
  const user = requireUser(c);
  const { post, cm } = await postWithCommunity(c.req.param("id"));
  if (user.id !== cm.ownerId) throw forbidden("Only the artist can lock a post.");
  const locked = (await jsonBody(c)).locked !== false;
  await query("update posts set locked = $2 where id = $1", [post.id, locked]);
  return c.json({ done: locked ? "Comments locked." : "Comments open." });
});

community.post("/posts/:id/comments", async (c) => {
  const { post, cm } = await postWithCommunity(c.req.param("id"));
  const user = await participant(c, cm);
  if (post.status !== "live") throw notFound();
  if (post.locked) throw conflict("The artist has locked comments on this post.");
  await throttle(`comment:${user.id}`, LIMITS.sendMessage);
  const body = text(str(await jsonBody(c), "body"), "body", "a comment", 2000);
  const held = looksLikeContact(body);
  const row = await queryOne<{ id: string }>(
    "insert into comments (post_id, author_id, body, status) values ($1, $2, $3, $4) returning id",
    [post.id, user.id, body, held ? "held" : "live"],
  );
  if (!held) await notifyReply(cm, post.id, post.authorId, user.id);
  return c.json({ id: row!.id, held, ...(held ? { notice: HELD } : {}) }, held ? 202 : 201);
});

/* Your own comment, or any comment in your community (F-19). */
community.delete("/comments/:id", async (c) => {
  const user = requireUser(c);
  const id = c.req.param("id");
  if (!UUID.test(id)) throw notFound();
  const row = await queryOne(
    `update comments cm set status = 'deleted'
       from posts p, communities co, storefronts s
      where cm.id = $1 and p.id = cm.post_id and co.id = p.community_id and s.id = co.storefront_id
        and cm.status in ('live', 'held') and (cm.author_id = $2 or s.owner_id = $2)
     returning cm.id`,
    [id, user.id],
  );
  if (!row) throw notFound();
  return c.json({ done: "Deleted." });
});

community.put("/posts/:id/reaction", async (c) => {
  const { post, cm } = await postWithCommunity(c.req.param("id"));
  const user = await participant(c, cm);
  if (post.status !== "live") throw notFound();
  const removed = await queryOne("delete from reactions where post_id = $1 and user_id = $2 returning post_id", [post.id, user.id]);
  if (!removed) await query("insert into reactions (post_id, user_id) values ($1, $2) on conflict do nothing", [post.id, user.id]);
  const n = await queryOne<{ n: number }>("select count(*)::int as n from reactions where post_id = $1", [post.id]);
  return c.json({ reacted: !removed, count: n!.n });
});

/* ------------------------------------------------------- F-20 reports --- */

const REPORT_KINDS = ["post", "comment", "member", "community"] as const;
/* Hours to resolve, by category (PRD privacy rules). Acknowledge within 24 h, or sooner. */
const RESOLVE_HOURS = { general: 7 * 24, urgent: 36, intimate: 2, legal: 3 } as const;

community.post("/reports", async (c) => {
  const user = requireUser(c);
  await throttle(`report:${user.id}`, LIMITS.review);
  const body = await jsonBody(c);
  const kind = str(body, "kind") as (typeof REPORT_KINDS)[number];
  const id = str(body, "id");
  if (!REPORT_KINDS.includes(kind)) throw bad("Say what you're reporting.", "kind");
  const reason = text(str(body, "reason"), "reason", "a reason", 1000);
  const category = (str(body, "category") || "general") as keyof typeof RESOLVE_HOURS;
  if (!(category in RESOLVE_HOURS)) throw bad("Pick what kind of problem this is.", "category");
  const hours = RESOLVE_HOURS[category];
  if (!UUID.test(id)) throw notFound();
  const target = await queryOne<{ communityId: string | null }>(
    {
      post: `select community_id as "communityId" from posts where id = $1`,
      comment: `select p.community_id as "communityId" from comments cm join posts p on p.id = cm.post_id where cm.id = $1`,
      member: `select null::uuid as "communityId" from users where id = $1`,
      community: `select id as "communityId" from communities where id = $1`,
    }[kind],
    [id],
  );
  if (!target) throw notFound();
  await query(
    `insert into reports (reporter_id, kind, target_id, community_id, reason, category, acknowledge_by, resolve_by)
     values ($1, $2, $3, $4, $5, $6, now() + make_interval(hours => least(24, $7)), now() + make_interval(hours => $7))`,
    [user.id, kind, id, target.communityId, reason, category, hours],
  );
  return c.json({ done: "Thanks. Craftgali will look at it within 24 hours." }, 201);
});

community.get("/staff/reports", async (c) => {
  requireStaff(c);
  const reports = await query<ReportsResponse["reports"][number]>(
    `select r.id, r.kind, r.target_id as "targetId", r.reason, r.status, r.category,
            r.created_at as "createdAt", r.acknowledge_by as "acknowledgeBy", r.resolve_by as "resolveBy",
            s.handle as "communityHandle",
            coalesce(
              (select author_id from posts where id = r.target_id),
              (select author_id from comments where id = r.target_id),
              (select id from users where id = r.target_id),
              (select s2.owner_id from communities c2 join storefronts s2 on s2.id = c2.storefront_id where c2.id = r.target_id)
            ) as "targetUserId",
            coalesce(
              (select left(body, 200) from posts where id = r.target_id),
              (select left(body, 200) from comments where id = r.target_id),
              (select full_name from users where id = r.target_id),
              (select name from communities where id = r.target_id)
            ) as excerpt
       from reports r
       left join communities co on co.id = r.community_id
       left join storefronts s on s.id = co.storefront_id
      where r.status <> 'resolved'
      order by r.resolve_by, r.created_at
      limit 200`,
  );
  return c.json({ reports });
});

community.post("/staff/reports/:id/acknowledge", async (c) => {
  const staff = requireStaff(c);
  const row = await queryOne(
    `update reports set status = 'acknowledged', acknowledged_at = now(), handled_by = $2
      where id = $1 and status = 'open' returning id`,
    [UUID.test(c.req.param("id")) ? c.req.param("id") : null, staff.id],
  );
  if (!row) throw notFound();
  return c.json({ done: "Acknowledged." });
});

community.post("/staff/reports/:id/resolve", async (c) => {
  const staff = requireStaff(c);
  const resolution = text(str(await jsonBody(c), "resolution"), "resolution", "what was done", 1000);
  const row = await queryOne(
    `update reports set status = 'resolved', resolved_at = now(), resolution = $3, handled_by = $2,
            acknowledged_at = coalesce(acknowledged_at, now())
      where id = $1 and status <> 'resolved' returning id`,
    [UUID.test(c.req.param("id")) ? c.req.param("id") : null, staff.id, resolution],
  );
  if (!row) throw notFound();
  return c.json({ done: "Resolved." });
});

async function staffAction(c: C, action: string, sql: string) {
  const staff = requireStaff(c);
  const id = c.req.param("id") ?? "";
  if (!UUID.test(id)) throw notFound();
  const reason = text(str(await jsonBody(c), "reason"), "reason", "a reason", 1000);
  const row = await queryOne(sql, [id]);
  if (!row) throw notFound();
  await query("insert into moderation_actions (staff_id, action, target_id, reason) values ($1, $2, $3, $4)", [
    staff.id, action, id, reason,
  ]);
  return c.json({ done: "Done." });
}

community.post("/staff/posts/:id/remove", (c) =>
  staffAction(c, "remove_post", "update posts set status = 'removed' where id = $1 returning id"));
community.post("/staff/comments/:id/remove", (c) =>
  staffAction(c, "remove_comment", "update comments set status = 'removed' where id = $1 returning id"));
community.post("/staff/users/:id/suspend", (c) =>
  staffAction(c, "suspend_user", "update users set suspended_at = coalesce(suspended_at, now()) where id = $1 returning id"));
community.post("/staff/users/:id/unsuspend", (c) =>
  staffAction(c, "unsuspend_user", "update users set suspended_at = null where id = $1 returning id"));

/* --------------------------------------------------- F-21 notifications --- */

community.get("/me/notifications", async (c) => {
  const user = requireUser(c);
  const notifications = await query<NotificationsResponse["notifications"][number]>(
    `select id, kind, text, link, read_at is not null as read, created_at as "createdAt"
       from notifications where user_id = $1 order by created_at desc limit 50`,
    [user.id],
  );
  const unread = await queryOne<{ n: number }>(
    "select count(*)::int as n from notifications where user_id = $1 and read_at is null",
    [user.id],
  );
  return c.json<NotificationsResponse>({ notifications, unread: unread!.n });
});

community.post("/me/notifications/read", async (c) => {
  const user = requireUser(c);
  await query("update notifications set read_at = now() where user_id = $1 and read_at is null", [user.id]);
  return c.json({ done: "All read." });
});
