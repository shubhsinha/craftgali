import { query, queryOne } from "../db";

/**
 * Artist communities (PRD F-16 to F-21).
 *
 * One per storefront. Visitors see the name, description, member count and
 * pinned post; members see posts and comments; only the artist starts posts
 * and sees the member list; nobody sees anyone's email.
 */

export interface CommunityRow {
  id: string;
  storefrontId: string;
  ownerId: string;
  handle: string;
  shopName: string;
  name: string;
  description: string;
  rules: string;
  coverId: string | null;
  status: "active" | "paused" | "closing";
  closesAt: Date | null;
  pinnedPostId: string | null;
  lastArtistPostAt: Date;
  ownerSuspended: boolean;
  memberPosts: boolean;
}

/* A closing community is gone once its notice runs out. */
export const OPEN = "(c.status <> 'closing' or c.closes_at > now())";

const SELECT = `
  select c.id, c.storefront_id as "storefrontId", s.owner_id as "ownerId", s.handle, s.name as "shopName",
         c.name, c.description, c.rules, c.cover_id as "coverId", c.status, c.closes_at as "closesAt",
         c.pinned_post_id as "pinnedPostId", c.last_artist_post_at as "lastArtistPostAt",
         u.suspended_at is not null as "ownerSuspended", c.member_posts as "memberPosts"
    from communities c
    join storefronts s on s.id = c.storefront_id
    join users u on u.id = s.owner_id`;

export function communityByHandle(handle: string) {
  return queryOne<CommunityRow>(`${SELECT} where s.handle = $1 and ${OPEN}`, [handle]);
}

export function communityById(id: string) {
  return queryOne<CommunityRow>(`${SELECT} where c.id = $1 and ${OPEN}`, [id]);
}

export function communityForOwner(userId: string) {
  return queryOne<CommunityRow>(`${SELECT} where s.owner_id = $1 and ${OPEN}`, [userId]);
}

/** The name and size of a shop's open community, for its storefront and listings (F-17). */
export function communityTeaser(handle: string) {
  return queryOne<{ name: string; memberCount: number }>(
    `select c.name, (select count(*)::int from community_members m where m.community_id = c.id and not m.banned) as "memberCount"
       from communities c join storefronts s on s.id = c.storefront_id
      where s.handle = $1 and ${OPEN}`,
    [handle],
  );
}

export interface Membership {
  alerts: boolean;
  muted: boolean;
  banned: boolean;
}

export function membership(communityId: string, userId: string) {
  return queryOne<Membership>(
    "select alerts, muted, banned from community_members where community_id = $1 and user_id = $2",
    [communityId, userId],
  );
}

export async function notify(
  userIds: string[],
  n: { kind: "post" | "reply" | "closing" | "quiet"; communityId: string; postId?: string; text: string; link: string },
) {
  if (userIds.length === 0) return;
  await query(
    `insert into notifications (user_id, kind, community_id, post_id, text, link)
     select unnest($1::uuid[]), $2, $3, $4, $5, $6`,
    [userIds, n.kind, n.communityId, n.postId ?? null, n.text, n.link],
  );
}

export async function notifyNewPost(community: CommunityRow, postId: string, authorId = community.ownerId) {
  const rows = await query<{ userId: string }>(
    `select user_id as "userId" from community_members
      where community_id = $1 and alerts and not banned and user_id <> $2`,
    [community.id, authorId],
  );
  /* A member's post (F-23) also tells the artist. */
  const ids = rows.map((r) => r.userId);
  if (authorId !== community.ownerId) ids.push(community.ownerId);
  await notify(ids, {
    kind: "post",
    communityId: community.id,
    postId,
    text: `New post in ${community.name}`,
    link: `/community/${community.handle}#post-${postId}`,
  });
}

/** A reply alerts the post's author, and earlier commenters who have alerts on. */
export async function notifyReply(community: CommunityRow, postId: string, authorId: string, commenterId: string) {
  const rows = await query<{ userId: string }>(
    `select distinct cm.author_id as "userId"
       from comments cm
       join community_members m on m.community_id = $2 and m.user_id = cm.author_id
      where cm.post_id = $1 and cm.status = 'live' and m.alerts and not m.banned`,
    [postId, community.id],
  );
  const ids = new Set([authorId, ...rows.map((r) => r.userId)]);
  ids.delete(commenterId);
  await notify([...ids], {
    kind: "reply",
    communityId: community.id,
    postId,
    text: `New reply in ${community.name}`,
    link: `/community/${community.handle}#post-${postId}`,
  });
}

export const QUIET_REMIND_DAYS = 30;
export const QUIET_HIDE_DAYS = 90;

/**
 * The quiet rule: 30 days without an artist post sends one reminder; after 90
 * days the community drops out of the directory (see `directory`) until the
 * artist posts again. Run by the sweep in server.ts.
 */
export async function checkQuietCommunities() {
  const due = await query<{ id: string; ownerId: string; name: string; handle: string }>(
    `update communities c set quiet_reminded_at = now()
       from storefronts s
      where s.id = c.storefront_id and ${OPEN} and c.status = 'active'
        and c.last_artist_post_at < now() - make_interval(days => $1)
        and (c.quiet_reminded_at is null or c.quiet_reminded_at < c.last_artist_post_at)
     returning c.id, s.owner_id as "ownerId", c.name, s.handle`,
    [QUIET_REMIND_DAYS],
  );
  for (const c of due) {
    await notify([c.ownerId], {
      kind: "quiet",
      communityId: c.id,
      text: `${c.name} has been quiet for a month. A short post keeps members coming back; after 90 days it stops being suggested to new people.`,
      link: `/community/${c.handle}`,
    });
  }
  return due.length;
}
