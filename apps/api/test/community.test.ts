import { describe, expect, it } from "vitest";
import { query, queryOne } from "../src/db";
import { outbox } from "../src/mail";
import { checkQuietCommunities } from "../src/domain/community";
import { looksLikeContact } from "@craftgali/shared/contact";
import { addListing, call, openShop, signUp } from "./helpers";

/* M4: artist communities (PRD F-16 to F-21, permission matrix, quiet rule). */

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function verify(user: { token: string; email: string }) {
  outbox.length = 0;
  expect((await call("/me/verify-email", { method: "POST", token: user.token })).status).toBe(202);
  const link = outbox.find((m) => m.to === user.email)!.text.match(/verify-email\/([\w-]+)/)![1];
  expect((await call(`/auth/verify-email/${link}`, { method: "POST" })).status).toBe(200);
}

/** A verified artist with a live piece and an open community. */
async function community() {
  const artist = await openShop("host");
  const listing = await addListing(artist.token, { title: "Linked piece" });
  await verify(artist);
  const form = new FormData();
  form.set("name", "Clay Circle");
  form.set("description", "Work in progress from the wheel.");
  form.set("rules", "Be kind.");
  form.append("cover", new Blob([PNG], { type: "image/png" }), "c.png");
  const res = await call("/me/community", { method: "POST", token: artist.token, form });
  expect(res.status).toBe(201);
  return { artist, listing, handle: artist.handle };
}

async function join(handle: string, alerts = false) {
  const member = await signUp("member");
  const res = await call(`/communities/${handle}/join`, { method: "POST", token: member.token, body: { adult: true, alerts } });
  expect(res.status).toBe(200);
  return member;
}

async function post(token: string, handle: string, body: string, extra: (f: FormData) => void = () => {}) {
  const form = new FormData();
  form.set("body", body);
  extra(form);
  return call(`/communities/${handle}/posts`, { method: "POST", token, form });
}

/* ------------------------------------------------------------------ F-16 --- */

describe("F-16 create a community", () => {
  it("needs a verified email and a live piece", async () => {
    const artist = await openShop("eligible");
    const form = () => {
      const f = new FormData();
      f.set("name", "N");
      f.set("description", "D");
      f.set("rules", "R");
      return f;
    };
    const unverified = await call("/me/community", { method: "POST", token: artist.token, form: form() });
    expect(unverified.status).toBe(403);
    expect(unverified.json.error).toMatch(/verify/i);
    await verify(artist);
    const nothingLive = await call("/me/community", { method: "POST", token: artist.token, form: form() });
    expect(nothingLive.status).toBe(403);
    expect(nothingLive.json.error).toMatch(/live/i);
    await addListing(artist.token);
    expect((await call("/me/community", { method: "POST", token: artist.token, form: form() })).status).toBe(201);
    const buyer = await signUp("no-shop");
    expect((await call("/me/community", { method: "POST", token: buyer.token, form: form() })).status).toBe(403);
  });

  it("has a name, cover, description and rules, and one per artist", async () => {
    const { artist, handle } = await community();
    const page = await call(`/communities/${handle}`);
    expect(page.json.community).toMatchObject({ name: "Clay Circle", description: "Work in progress from the wheel.", rules: "Be kind.", memberCount: 0, status: "active" });
    expect(page.json.community.coverId).toMatch(/^[0-9a-f-]{36}$/);
    const again = new FormData();
    again.set("name", "Second");
    again.set("description", "D");
    again.set("rules", "R");
    expect((await call("/me/community", { method: "POST", token: artist.token, form: again })).status).toBe(409);
  });

  it("can be paused, which stops new posts and comments", async () => {
    const { artist, handle } = await community();
    const member = await join(handle);
    const p = await post(artist.token, handle, "Before the pause");
    await call("/me/community", { method: "PATCH", token: artist.token, body: { status: "paused" } });
    expect((await call(`/communities/${handle}`)).json.community.status).toBe("paused");
    expect((await post(artist.token, handle, "During")).status).toBe(409);
    expect((await call(`/posts/${p.json.id}/comments`, { method: "POST", token: member.token, body: { body: "Hi" } })).status).toBe(409);
    await call("/me/community", { method: "PATCH", token: artist.token, body: { status: "active" } });
    expect((await post(artist.token, handle, "After")).status).toBe(201);
  });

  it("closes with 14 days' notice to members, then is hidden", async () => {
    const { artist, handle } = await community();
    const member = await join(handle, true);
    expect((await call("/me/community/close", { method: "POST", token: artist.token })).status).toBe(200);
    const page = await call(`/communities/${handle}`);
    expect(page.json.community.status).toBe("closing");
    const days = (new Date(page.json.community.closesAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
    expect((await call("/me/notifications", { token: member.token })).json.notifications.some((n: any) => n.kind === "closing")).toBe(true);
    await query("update communities set closes_at = now() - interval '1 minute' where storefront_id = (select id from storefronts where handle = $1)", [handle]);
    expect((await call(`/communities/${handle}`)).status).toBe(404);
    /* The storefront and its listings are untouched. */
    expect((await call(`/storefronts/${handle}/page`)).status).toBe(200);
  });
});

/* ------------------------------------------------------------------ F-17 --- */

describe("F-17 join and leave", () => {
  it("is offered from the artist's storefront and listings", async () => {
    const { handle, listing } = await community();
    expect((await call(`/storefronts/${handle}/page`)).json.community).toEqual({ name: "Clay Circle", memberCount: 0 });
    expect((await call(`/listings/${listing}/page`)).json.community).toEqual({ name: "Clay Circle", memberCount: 0 });
    const plain = await openShop("no-community");
    expect((await call(`/storefronts/${plain.handle}/page`)).json.community).toBeNull();
  });

  it("joins in one tap when signed in, confirming 18+, and leaves the same way", async () => {
    const { handle } = await community();
    const buyer = await signUp("joiner");
    expect((await call(`/communities/${handle}/join`, { method: "POST", body: { adult: true } })).status).toBe(401);
    expect((await call(`/communities/${handle}/join`, { method: "POST", token: buyer.token, body: {} })).json.field).toBe("adult");
    expect((await call(`/communities/${handle}/join`, { method: "POST", token: buyer.token, body: { adult: true } })).status).toBe(200);
    expect((await call(`/communities/${handle}`, { token: buyer.token })).json.community).toMatchObject({ memberCount: 1, viewer: { member: true } });
    expect((await call(`/communities/${handle}/membership`, { method: "DELETE", token: buyer.token })).status).toBe(200);
    expect((await call(`/communities/${handle}`, { token: buyer.token })).json.community).toMatchObject({ memberCount: 0, viewer: { member: false } });
  });
});

/* ------------------------------------------------------------------ F-18 --- */

describe("F-18 posts and comments", () => {
  it("lets the artist post text, up to 10 photos and linked listings that keep Buy Now", async () => {
    const { artist, handle, listing } = await community();
    const member = await join(handle);
    const res = await post(artist.token, handle, "New glaze test", (f) => {
      for (let i = 0; i < 3; i++) f.append("photos", new Blob([PNG], { type: "image/png" }), `p${i}.png`);
      f.append("listingIds", listing);
    });
    expect(res.status).toBe(201);
    const posts = (await call(`/communities/${handle}/posts`, { token: member.token })).json.posts;
    const p = posts.find((x: any) => x.id === res.json.id);
    expect(p.photoIds).toHaveLength(3);
    expect(p.listings[0]).toMatchObject({ id: listing, title: "Linked piece" });
    expect(p.listings[0].buyNow).toBe(`/messages?about=${listing}`);

    const eleven = await post(artist.token, handle, "Too many", (f) => {
      for (let i = 0; i < 11; i++) f.append("photos", new Blob([PNG], { type: "image/png" }), `p${i}.png`);
    });
    expect(eleven.json.field).toBe("photos");
    const other = await openShop("other-shop");
    const foreign = await addListing(other.token);
    expect((await post(artist.token, handle, "Not mine", (f) => f.append("listingIds", foreign))).json.field).toBe("listingIds");
  });

  it("only the artist starts posts; members comment and react", async () => {
    const { artist, handle } = await community();
    const member = await join(handle);
    expect((await post(member.token, handle, "Member post")).status).toBe(403);
    const p = (await post(artist.token, handle, "Hello")).json.id;
    expect((await call(`/posts/${p}/comments`, { method: "POST", token: member.token, body: { body: "Lovely" } })).status).toBe(201);
    expect((await call(`/posts/${p}/reaction`, { method: "PUT", token: member.token })).json).toMatchObject({ reacted: true, count: 1 });
    expect((await call(`/posts/${p}/reaction`, { method: "PUT", token: member.token })).json).toMatchObject({ reacted: false, count: 0 });
    const outsider = await signUp("outsider");
    expect((await call(`/posts/${p}/comments`, { method: "POST", token: outsider.token, body: { body: "Hi" } })).status).toBe(403);
    expect((await call(`/posts/${p}/reaction`, { method: "PUT", token: outsider.token })).status).toBe(403);
  });

  it("pins one post at a time", async () => {
    const { artist, handle } = await community();
    const a = (await post(artist.token, handle, "First")).json.id;
    const b = (await post(artist.token, handle, "Second")).json.id;
    await call(`/posts/${a}/pin`, { method: "POST", token: artist.token, body: { pinned: true } });
    await call(`/posts/${b}/pin`, { method: "POST", token: artist.token, body: { pinned: true } });
    expect((await call(`/communities/${handle}`)).json.community.pinned.id).toBe(b);
    const pinned = (await call(`/communities/${handle}/posts`, { token: artist.token })).json.posts.filter((p: any) => p.pinned);
    expect(pinned.map((p: any) => p.id)).toEqual([b]);
  });

  it("holds posts and comments that seem to contain a phone number or address, until edited", async () => {
    const { artist, handle } = await community();
    const member = await join(handle);
    const held = await post(artist.token, handle, "Call me on 98765 43210 to buy");
    expect(held.status).toBe(202);
    expect(held.json.held).toBe(true);
    let posts = (await call(`/communities/${handle}/posts`, { token: member.token })).json.posts;
    expect(posts.map((p: any) => p.id)).not.toContain(held.json.id);
    const own = (await call(`/communities/${handle}/posts`, { token: artist.token })).json.posts.find((p: any) => p.id === held.json.id);
    expect(own.status).toBe("held");

    expect((await call(`/posts/${held.json.id}`, { method: "PATCH", token: artist.token, body: { body: "Message me on Craftgali to buy" } })).json.held).toBe(false);
    posts = (await call(`/communities/${handle}/posts`, { token: member.token })).json.posts;
    expect(posts.map((p: any) => p.id)).toContain(held.json.id);

    const c = await call(`/posts/${held.json.id}/comments`, { method: "POST", token: member.token, body: { body: "I live at Flat 4B, 12 MG Road, Pune 411001" } });
    expect(c.status).toBe(202);
    expect(c.json.held).toBe(true);
  });

  it("detects Indian phone numbers and addresses, but not prices or sizes", () => {
    for (const s of ["+91 98765 43210", "098765-43210", "9876543210", "whatsapp 87654 32109", "Flat 4B, 12 MG Road", "House no. 22, Baner Road, Pune 411045"]) {
      expect(looksLikeContact(s), s).toBe(true);
    }
    for (const s of ["₹1,500", "30 x 40 cm", "Listed 2026", "Fired at 1240 degrees", "Collection of 12 pieces"]) {
      expect(looksLikeContact(s), s).toBe(false);
    }
  });
});

/* ------------------------------------------------------------------ F-19 --- */

describe("F-19 artist moderation", () => {
  it("deletes comments, locks posts, mutes and bans members; a banned member can't rejoin", async () => {
    const { artist, handle } = await community();
    const member = await join(handle);
    const p = (await post(artist.token, handle, "Thread")).json.id;
    const c = (await call(`/posts/${p}/comments`, { method: "POST", token: member.token, body: { body: "Rude" } })).json.id;

    expect((await call(`/comments/${c}`, { method: "DELETE", token: artist.token })).status).toBe(200);
    let posts = (await call(`/communities/${handle}/posts`, { token: member.token })).json.posts;
    expect(posts.find((x: any) => x.id === p).comments).toHaveLength(0);

    await call(`/posts/${p}/lock`, { method: "POST", token: artist.token, body: { locked: true } });
    expect((await call(`/posts/${p}/comments`, { method: "POST", token: member.token, body: { body: "Hm" } })).status).toBe(409);
    await call(`/posts/${p}/lock`, { method: "POST", token: artist.token, body: { locked: false } });

    await call(`/me/community/members/${member.id}`, { method: "PATCH", token: artist.token, body: { muted: true } });
    expect((await call(`/posts/${p}/comments`, { method: "POST", token: member.token, body: { body: "Still here" } })).status).toBe(403);
    await call(`/me/community/members/${member.id}`, { method: "PATCH", token: artist.token, body: { muted: false } });
    expect((await call(`/posts/${p}/comments`, { method: "POST", token: member.token, body: { body: "Back" } })).status).toBe(201);

    await call(`/me/community/members/${member.id}`, { method: "PATCH", token: artist.token, body: { banned: true } });
    expect((await call(`/communities/${handle}/posts`, { token: member.token })).status).toBe(403);
    expect((await call(`/communities/${handle}/join`, { method: "POST", token: member.token, body: { adult: true } })).status).toBe(403);
  });

  it("lets a member delete only their own comment", async () => {
    const { artist, handle } = await community();
    const a = await join(handle);
    const b = await join(handle);
    const p = (await post(artist.token, handle, "Thread")).json.id;
    const ca = (await call(`/posts/${p}/comments`, { method: "POST", token: a.token, body: { body: "Mine" } })).json.id;
    expect((await call(`/comments/${ca}`, { method: "DELETE", token: b.token })).status).toBe(404);
    expect((await call(`/comments/${ca}`, { method: "DELETE", token: a.token })).status).toBe(200);
  });
});

/* ------------------------------------------------------------------ F-20 --- */

async function staff() {
  const s = await signUp("moderator");
  await query("update users set staff = true where id = $1", [s.id]);
  return s;
}

describe("F-20 reports and Craftgali review", () => {
  it("takes reports on a post, comment, member or community, with 24 h and 7 d deadlines", async () => {
    const { artist, handle } = await community();
    const member = await join(handle);
    const p = (await post(artist.token, handle, "Reported post")).json.id;
    const c = (await call(`/posts/${p}/comments`, { method: "POST", token: member.token, body: { body: "Reported comment" } })).json.id;
    const community_ = (await call(`/communities/${handle}`)).json.community.id;
    const reporter = await join(handle);
    for (const [kind, id] of [["post", p], ["comment", c], ["member", member.id], ["community", community_]]) {
      expect((await call("/reports", { method: "POST", token: reporter.token, body: { kind, id, reason: "Spam" } })).status, kind).toBe(201);
    }
    expect((await call("/reports", { method: "POST", token: reporter.token, body: { kind: "post", id: "00000000-0000-0000-0000-000000000000", reason: "x" } })).status).toBe(404);
    expect((await call("/reports", { method: "POST", body: { kind: "post", id: p, reason: "x" } })).status).toBe(401);

    const mod = await staff();
    const queue = (await call("/staff/reports", { token: mod.token })).json.reports.filter((r: any) => [p, c, member.id, community_].includes(r.targetId));
    expect(queue).toHaveLength(4);
    const r = queue[0];
    expect(new Date(r.acknowledgeBy).getTime() - new Date(r.createdAt).getTime()).toBe(24 * 3_600_000);
    expect(new Date(r.resolveBy).getTime() - new Date(r.createdAt).getTime()).toBe(7 * 86_400_000);
    expect((await call(`/staff/reports/${r.id}/acknowledge`, { method: "POST", token: mod.token })).status).toBe(200);
    expect((await call(`/staff/reports/${r.id}/resolve`, { method: "POST", token: mod.token, body: { resolution: "No action needed" } })).status).toBe(200);
    expect((await call("/staff/reports", { token: member.token })).status).toBe(403);
  });

  it("lets staff remove content and suspend accounts, recording the reason; a suspended shop's community is read-only", async () => {
    const { artist, handle } = await community();
    const member = await join(handle);
    const p = (await post(artist.token, handle, "To remove")).json.id;
    const mod = await staff();

    expect((await call(`/staff/posts/${p}/remove`, { method: "POST", token: mod.token, body: {} })).json.field).toBe("reason");
    expect((await call(`/staff/posts/${p}/remove`, { method: "POST", token: mod.token, body: { reason: "Off-platform payment request" } })).status).toBe(200);
    expect((await call(`/communities/${handle}/posts`, { token: member.token })).json.posts.map((x: any) => x.id)).not.toContain(p);
    const action = await queryOne<{ reason: string; action: string }>("select reason, action from moderation_actions where target_id = $1", [p]);
    expect(action).toEqual({ reason: "Off-platform payment request", action: "remove_post" });

    expect((await call(`/staff/users/${artist.id}/suspend`, { method: "POST", token: mod.token, body: { reason: "Scam reports" } })).status).toBe(200);
    expect((await call(`/communities/${handle}`)).json.community.readOnly).toBe(true);
    expect((await post(artist.token, handle, "While suspended")).status).toBe(403);
    const q = (await call(`/communities/${handle}/posts`, { token: member.token })).json.posts;
    expect(Array.isArray(q)).toBe(true); // still readable
    expect((await call(`/staff/users/${artist.id}/unsuspend`, { method: "POST", token: mod.token, body: { reason: "Cleared" } })).status).toBe(200);
    expect((await post(artist.token, handle, "Back")).status).toBe(201);
  });
});

/* ------------------------------------------------------------------ F-21 --- */

describe("F-21 notifications", () => {
  it("alerts opted-in members to new posts and replies, and lets them mute a community", async () => {
    const { artist, handle } = await community();
    const alerted = await join(handle, true);
    const quiet = await join(handle, false);
    const p = (await post(artist.token, handle, "News")).json.id;

    const mine = async (u: { token: string }) => (await call("/me/notifications", { token: u.token })).json;
    expect((await mine(alerted)).notifications.filter((n: any) => n.kind === "post")).toHaveLength(1);
    expect((await mine(quiet)).notifications.filter((n: any) => n.kind === "post")).toHaveLength(0); // separate opt-in

    /* A reply alerts the post's author and earlier commenters with alerts on. */
    await call(`/posts/${p}/comments`, { method: "POST", token: alerted.token, body: { body: "First" } });
    await call(`/posts/${p}/comments`, { method: "POST", token: quiet.token, body: { body: "Second" } });
    expect((await mine(artist)).notifications.filter((n: any) => n.kind === "reply").length).toBeGreaterThanOrEqual(2);
    expect((await mine(alerted)).notifications.filter((n: any) => n.kind === "reply")).toHaveLength(1);

    await call(`/communities/${handle}/membership`, { method: "PATCH", token: alerted.token, body: { alerts: false } });
    await post(artist.token, handle, "Muted news");
    expect((await mine(alerted)).notifications.filter((n: any) => n.kind === "post")).toHaveLength(1);

    const before = (await mine(alerted)).unread;
    expect(before).toBeGreaterThan(0);
    await call("/me/notifications/read", { method: "POST", token: alerted.token });
    expect((await mine(alerted)).unread).toBe(0);
  });
});

/* ------------------------------------------------------- permission matrix --- */

describe("who can do what", () => {
  it("shows visitors only the name, description, count and pinned post", async () => {
    const { artist, handle } = await community();
    const member = await join(handle);
    const p = (await post(artist.token, handle, "Pinned hello")).json.id;
    await post(artist.token, handle, "Members only");
    await call(`/posts/${p}/pin`, { method: "POST", token: artist.token, body: { pinned: true } });
    await call(`/posts/${p}/comments`, { method: "POST", token: member.token, body: { body: "Nice" } });

    const page = await call(`/communities/${handle}`);
    expect(page.json.community.pinned).toMatchObject({ id: p, body: "Pinned hello" });
    expect(page.json.community.pinned.comments).toBeUndefined();
    expect(page.text).not.toContain("Members only");
    expect(page.text).not.toContain("member Tester");
    expect((await call(`/communities/${handle}/posts`)).status).toBe(401);
    expect((await call(`/communities/${handle}/posts`, { token: (await signUp("nonmember")).token })).status).toBe(403);
  });

  it("shows members' names only on comments, the member list only to the artist, and no emails to anyone", async () => {
    const { artist, handle } = await community();
    const a = await join(handle);
    const b = await join(handle);
    const p = (await post(artist.token, handle, "Hi")).json.id;
    await call(`/posts/${p}/comments`, { method: "POST", token: a.token, body: { body: "Hello" } });

    const asMember = await call(`/communities/${handle}/posts`, { token: b.token });
    expect(asMember.json.posts.find((x: any) => x.id === p).comments[0].authorName).toBe("member Tester");
    expect((await call("/me/community/members", { token: b.token })).status).toBe(403);
    const list = await call("/me/community/members", { token: artist.token });
    expect(list.json.members.map((m: any) => m.name)).toEqual(expect.arrayContaining(["member Tester"]));
    for (const res of [asMember, list, await call(`/communities/${handle}`, { token: b.token })]) {
      expect(res.text).not.toContain(a.email);
      expect(res.text).not.toContain(b.email);
    }
  });

  it("lets staff read any community but not comment or react", async () => {
    const { artist, handle } = await community();
    const p = (await post(artist.token, handle, "Hi")).json.id;
    const mod = await staff();
    expect((await call(`/communities/${handle}/posts`, { token: mod.token })).status).toBe(200);
    expect((await call(`/posts/${p}/comments`, { method: "POST", token: mod.token, body: { body: "Staff" } })).status).toBe(403);
    expect((await call(`/posts/${p}/reaction`, { method: "PUT", token: mod.token })).status).toBe(403);
  });
});

/* ------------------------------------------------------------ quiet rule --- */

describe("quiet community", () => {
  it("reminds the artist after 30 days without a post, and stops promoting after 90", async () => {
    const { artist, handle } = await community();
    const id = (await call(`/communities/${handle}`)).json.community.id;
    expect((await call("/communities")).json.communities.map((c: any) => c.handle)).toContain(handle);

    await query("update communities set last_artist_post_at = now() - interval '31 days' where id = $1", [id]);
    await checkQuietCommunities();
    await checkQuietCommunities(); // once, not twice
    expect((await call("/me/notifications", { token: artist.token })).json.notifications.filter((n: any) => n.kind === "quiet")).toHaveLength(1);

    await query("update communities set last_artist_post_at = now() - interval '91 days' where id = $1", [id]);
    expect((await call("/communities")).json.communities.map((c: any) => c.handle)).not.toContain(handle);
    await post(artist.token, handle, "I'm back");
    expect((await call("/communities")).json.communities.map((c: any) => c.handle)).toContain(handle);
  });
});

/* ------------------------------------------------------------------ F-23 --- */

describe("F-23 member-started posts", () => {
  it("is off by default; when on, members post, the artist moderates", async () => {
    const { artist, handle } = await community();
    const member = await join(handle);
    expect((await call(`/communities/${handle}`)).json.community.memberPosts).toBe(false);
    expect((await post(member.token, handle, "Can I post?")).status).toBe(403);

    await call("/me/community", { method: "PATCH", token: artist.token, body: { memberPosts: true } });
    expect((await call(`/communities/${handle}`)).json.community.memberPosts).toBe(true);
    const mine = await post(member.token, handle, "My glaze attempt");
    expect(mine.status).toBe(201);
    const listed = (await call(`/communities/${handle}/posts`, { token: artist.token })).json.posts.find((p: any) => p.id === mine.json.id);
    expect(listed).toMatchObject({ authorName: "member Tester", byArtist: false });

    /* Members can't link pieces or pin; the artist can delete. */
    const other = await openShop("member-shop");
    const theirPiece = await addListing(other.token);
    expect((await post(member.token, handle, "Mine", (f) => f.append("listingIds", theirPiece))).json.field).toBe("listingIds");
    expect((await call(`/posts/${mine.json.id}/pin`, { method: "POST", token: member.token, body: { pinned: true } })).status).toBe(403);
    expect((await call(`/posts/${mine.json.id}`, { method: "PATCH", token: member.token, body: { body: "My glaze attempt, take two" } })).status).toBe(200);
    expect((await call(`/posts/${mine.json.id}`, { method: "DELETE", token: artist.token })).status).toBe(200);

    /* A member's post doesn't count as the artist being active. */
    const id = (await call(`/communities/${handle}`)).json.community.id;
    await query("update communities set last_artist_post_at = now() - interval '91 days' where id = $1", [id]);
    await post(member.token, handle, "Anyone here?");
    expect((await call("/communities")).json.communities.map((c: any) => c.handle)).not.toContain(handle);

    await call(`/me/community/members/${member.id}`, { method: "PATCH", token: artist.token, body: { muted: true } });
    expect((await post(member.token, handle, "Muted")).status).toBe(403);
  });
});

describe("urgent takedowns (PRD privacy rules)", () => {
  it("sets shorter deadlines for urgent, intimate-image and court-order reports, and lists them first", async () => {
    const { artist, handle } = await community();
    const p = (await post(artist.token, handle, "Reported")).json.id;
    const reporter = await signUp("urgent-reporter");
    const hours = { urgent: 36, intimate: 2, legal: 3, general: 168 } as const;
    for (const category of Object.keys(hours)) {
      expect((await call("/reports", { method: "POST", token: reporter.token, body: { kind: "post", id: p, reason: "x", category } })).status).toBe(201);
    }
    expect((await call("/reports", { method: "POST", token: reporter.token, body: { kind: "post", id: p, reason: "x", category: "other" } })).json.field).toBe("category");
    const mod = await staff();
    const mine = (await call("/staff/reports", { token: mod.token })).json.reports.filter((r: any) => r.targetId === p);
    for (const r of mine) {
      const h = (new Date(r.resolveBy).getTime() - new Date(r.createdAt).getTime()) / 3_600_000;
      expect(h).toBe(hours[r.category as keyof typeof hours]);
      expect(new Date(r.acknowledgeBy).getTime()).toBeLessThanOrEqual(new Date(r.resolveBy).getTime());
    }
    expect(mine.map((r: any) => r.category)).toEqual(["intimate", "legal", "urgent", "general"]);
  });
});
