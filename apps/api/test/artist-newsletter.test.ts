import { describe, expect, it } from "vitest";
import { query, queryOne } from "../src/db";
import { outbox } from "../src/mail";
import { sendDueIssues } from "../src/domain/issues";
import { mailEvent } from "../src/domain/newsletter";
import { addListing, call, openShop, signUp } from "./helpers";

/* M5: artist newsletters (PRD F-24 to F-27), plus F-22 and F-28 (M6). */

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function verify(token: string) {
  const me = (await call("/me", { token })).json.user;
  await query("update users set email_verified_at = now() where id = $1", [me.id]);
}

/** A verified artist with a live piece. */
async function artist() {
  const a = await openShop("writer");
  const listing = await addListing(a.token, { title: "Indigo study" });
  await verify(a.token);
  return { ...a, listing };
}

async function staff() {
  const s = await signUp("reviewer");
  await query("update users set staff = true where id = $1", [s.id]);
  return s;
}

let n = 0;
/** Subscribes and confirms a reader; returns their manage token. */
async function reader(handle: string, source = "portfolio") {
  const email = `reader-${Date.now()}-${n++}@example.test`;
  outbox.length = 0;
  const res = await call(`/artists/${handle}/subscribe`, { method: "POST", body: { email, consent: true, adult: true, source } });
  expect(res.status).toBe(202);
  const link = outbox.find((m) => m.to === email)!.text.match(/artist-newsletter\/confirm\/([\w-]+)/)![1];
  expect((await call(`/artist-newsletter/confirm/${link}`, { method: "POST" })).status).toBe(200);
  const row = await queryOne<{ token: string }>("select token from artist_subscribers where email = $1", [email]);
  return { email, token: row!.token };
}

async function draft(token: string, subject = "Studio notes", body = "The indigo vat is ready.", extra: (f: FormData) => void = () => {}) {
  const f = new FormData();
  f.set("subject", subject);
  f.set("body", body);
  extra(f);
  const res = await call("/me/issues", { method: "POST", token, form: f });
  return res;
}

/** Sends an artist's first issue through staff review, so later ones go straight out. */
async function firstIssueSent(a: { token: string; listing: string }) {
  const id = (await draft(a.token, "First", "The indigo vat is ready.", (f) => f.append("listingIds", a.listing))).json.id;
  expect((await call(`/me/issues/${id}/send`, { method: "POST", token: a.token, body: {} })).json.status).toBe("review");
  const s = await staff();
  expect((await call(`/staff/issues/${id}/approve`, { method: "POST", token: s.token })).status).toBe(200);
  await sendDueIssues();
  return id;
}

/* ------------------------------------------------------------------ F-24 --- */

describe("F-24 subscribe to an artist", () => {
  it("works without an account, by confirmed link, and adds to no other list", async () => {
    const a = await artist();
    const email = `solo-${Date.now()}@example.test`;
    outbox.length = 0;
    expect((await call(`/artists/${a.handle}/subscribe`, { method: "POST", body: { email, consent: true, adult: false, source: "listing" } })).json.field).toBe("adult");
    expect((await call(`/artists/${a.handle}/subscribe`, { method: "POST", body: { email, consent: false, adult: true, source: "listing" } })).json.field).toBe("consent");
    expect((await call(`/artists/${a.handle}/subscribe`, { method: "POST", body: { email, consent: true, adult: true, source: "listing" } })).status).toBe(202);
    const mail = outbox.find((m) => m.to === email)!;
    expect(mail.subject).toContain("writer Studio");
    const row = await queryOne<{ status: string; consent_source: string; consent_text: string }>(
      "select status, consent_source, consent_text from artist_subscribers where email = $1",
      [email],
    );
    expect(row).toMatchObject({ status: "pending", consent_source: "listing" });
    expect(row!.consent_text).toContain("writer Studio");
    expect(await queryOne("select 1 from newsletter_subscribers where email = $1", [email])).toBeNull();
    expect(await queryOne("select 1 from community_members m join users u on u.id = m.user_id where u.email = $1", [email])).toBeNull();
    const confirmToken = mail.text.match(/artist-newsletter\/confirm\/([\w-]+)/)![1];
    expect((await call(`/artist-newsletter/confirm/${confirmToken}`, { method: "POST" })).status).toBe(200);
    expect((await queryOne<{ status: string }>("select status from artist_subscribers where email = $1", [email]))!.status).toBe("active");
  });

  it("says the same thing for an address that is already subscribed or suppressed", async () => {
    const a = await artist();
    const r = await reader(a.handle);
    outbox.length = 0;
    const again = await call(`/artists/${a.handle}/subscribe`, { method: "POST", body: { email: r.email, consent: true, adult: true, source: "portfolio" } });
    expect(again.status).toBe(202);
    expect(outbox).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ F-25 --- */

describe("F-25 newsletter editor", () => {
  it("saves a draft with subject, text, photos and linked pieces, and previews it in the Craftgali template", async () => {
    const a = await artist();
    const res = await draft(a.token, "Indigo week", "New pieces from the vat.", (f) => {
      f.append("photos", new Blob([PNG], { type: "image/png" }), "a.png");
      f.append("listingIds", a.listing);
    });
    expect(res.status).toBe(201);
    const id = res.json.id;
    expect((await call(`/me/issues/${id}`, { method: "PATCH", token: a.token, body: { subject: "Indigo week, revised" } })).status).toBe(200);
    const view = (await call(`/me/issues/${id}`, { token: a.token })).json.issue;
    expect(view).toMatchObject({ subject: "Indigo week, revised", body: "New pieces from the vat.", status: "draft" });
    expect(view.photoIds).toHaveLength(1);
    expect(view.listings[0].id).toBe(a.listing);
    expect(view.preview.html).toContain("writer Studio via Craftgali");
    expect(view.preview.html).toContain("Message the artist");
    expect(view.preview.html).toContain("Indigo study");
    expect(view.preview.text).toContain("Indigo week, revised");

    const other = await openShop("other");
    expect((await call(`/me/issues/${id}`, { token: other.token })).status).toBe(404);
  });

  it("sends a test to the artist only", async () => {
    const a = await artist();
    await reader(a.handle);
    const id = (await draft(a.token)).json.id;
    outbox.length = 0;
    expect((await call(`/me/issues/${id}/test`, { method: "POST", token: a.token })).status).toBe(200);
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe(a.email);
    expect(outbox[0].subject).toMatch(/^\[Test\] /);
  });

  it("sends from 'Artist via Craftgali' with a Message the artist link, one-click unsubscribe and stop-all", async () => {
    const a = await artist();
    const r = await reader(a.handle);
    outbox.length = 0;
    await firstIssueSent(a);
    const mail = outbox.find((m) => m.to === r.email)!;
    expect(mail.fromName).toBe("writer Studio");
    expect(mail.text).toMatch(/Message the artist: http:\/\/[^\s]+\/n\/[\w-]+\/m/);
    expect(mail.text).toContain(`/artist-newsletter/unsubscribe/${r.token}`);
    expect(mail.text).toContain(`/email/stop/${r.token}`);
    expect(mail.headers!["List-Unsubscribe"]).toContain(`/api/artist-newsletter/unsubscribe/${r.token}`);
    expect(mail.text).not.toContain(a.email);
  });

  it("holds an issue that seems to contain a phone number or address", async () => {
    const a = await artist();
    const res = await draft(a.token, "Call me", "WhatsApp 98765 43210 for prices");
    expect(res.json.held).toBe(true);
    const send = await call(`/me/issues/${res.json.id}/send`, { method: "POST", token: a.token, body: {} });
    expect(send.status).toBe(409);
    expect(send.json.field).toBe("body");
    await call(`/me/issues/${res.json.id}`, { method: "PATCH", token: a.token, body: { body: "Message me on Craftgali for prices" } });
    expect((await call(`/me/issues/${res.json.id}/send`, { method: "POST", token: a.token, body: {} })).status).toBe(200);
  });

  it("schedules for later, and can cancel back to draft", async () => {
    const a = await artist();
    await firstIssueSent(a);
    await query("update artist_issues set sent_at = now() - interval '8 days' where storefront_id = (select id from storefronts where handle = $1)", [a.handle]);
    const id = (await draft(a.token, "Later")).json.id;
    const at = new Date(Date.now() + 86_400_000).toISOString();
    expect((await call(`/me/issues/${id}/send`, { method: "POST", token: a.token, body: { sendAt: at } })).json.status).toBe("scheduled");
    await sendDueIssues();
    expect((await call(`/me/issues/${id}`, { token: a.token })).json.issue.status).toBe("scheduled");
    expect((await call(`/me/issues/${id}/cancel`, { method: "POST", token: a.token })).status).toBe(200);
    expect((await call(`/me/issues/${id}`, { token: a.token })).json.issue.status).toBe("draft");
  });
});

/* ------------------------------------------------------------------ F-26 --- */

describe("F-26 limits and checks", () => {
  it("needs a verified email and a live piece", async () => {
    const a = await openShop("unverified");
    expect((await draft(a.token)).status).toBe(403);
    await verify(a.token);
    expect((await draft(a.token)).json.error).toMatch(/live/i);
  });

  it("sends the first issue to staff review; later issues go straight out", async () => {
    const a = await artist();
    const r = await reader(a.handle);
    const id = (await draft(a.token)).json.id;
    expect((await call(`/me/issues/${id}/send`, { method: "POST", token: a.token, body: {} })).json.status).toBe("review");
    outbox.length = 0;
    await sendDueIssues();
    expect(outbox.filter((m) => m.to === r.email)).toHaveLength(0);
    const s = await staff();
    const queue = (await call("/staff/issues", { token: s.token })).json.issues;
    expect(queue.map((i: any) => i.id)).toContain(id);
    expect((await call("/staff/issues", { token: a.token })).status).toBe(403);
    await call(`/staff/issues/${id}/approve`, { method: "POST", token: s.token });
    await sendDueIssues();
    expect(outbox.filter((m) => m.to === r.email)).toHaveLength(1);

    await query("update artist_issues set sent_at = now() - interval '8 days' where id = $1", [id]);
    const second = (await draft(a.token, "Second")).json.id;
    expect((await call(`/me/issues/${second}/send`, { method: "POST", token: a.token, body: {} })).json.status).toBe("scheduled");
  });

  it("lets staff send a first issue back with a reason", async () => {
    const a = await artist();
    const id = (await draft(a.token)).json.id;
    await call(`/me/issues/${id}/send`, { method: "POST", token: a.token, body: {} });
    const s = await staff();
    expect((await call(`/staff/issues/${id}/reject`, { method: "POST", token: s.token, body: {} })).json.field).toBe("reason");
    await call(`/staff/issues/${id}/reject`, { method: "POST", token: s.token, body: { reason: "Please remove the price list image." } });
    const issue = (await call(`/me/issues/${id}`, { token: a.token })).json.issue;
    expect(issue).toMatchObject({ status: "draft", reviewNote: "Please remove the price list image." });
  });

  it("allows one issue a week", async () => {
    const a = await artist();
    await firstIssueSent(a);
    const id = (await draft(a.token, "Too soon")).json.id;
    const res = await call(`/me/issues/${id}/send`, { method: "POST", token: a.token, body: {} });
    expect(res.status).toBe(409);
    expect(res.json.error).toMatch(/one issue a week/i);
    /* Scheduling for 7 days after the last send is allowed. */
    const later = new Date(Date.now() + 7 * 86_400_000 + 60_000).toISOString();
    expect((await call(`/me/issues/${id}/send`, { method: "POST", token: a.token, body: { sendAt: later } })).status).toBe(200);
  });

  it("pauses sending when complaints on an issue reach 0.3%", async () => {
    const a = await artist();
    const readers = [];
    for (let i = 0; i < 3; i++) readers.push(await reader(a.handle));
    const id = await firstIssueSent(a);
    const delivery = await queryOne<{ providerId: string }>(
      `update artist_deliveries set provider_id = 'prov-' || id where issue_id = $1 returning provider_id as "providerId"`,
      [id],
    );
    await mailEvent("email.complained", delivery!.providerId);
    const shop = await queryOne<{ paused: boolean }>("select newsletter_paused_at is not null as paused from storefronts where handle = $1", [a.handle]);
    expect(shop!.paused).toBe(true);
    await query("update artist_issues set sent_at = now() - interval '8 days' where id = $1", [id]);
    const next = (await draft(a.token, "Next")).json.id;
    const res = await call(`/me/issues/${next}/send`, { method: "POST", token: a.token, body: {} });
    expect(res.status).toBe(409);
    expect(res.json.error).toMatch(/paused/i);
    const s = await staff();
    expect((await call(`/staff/artists/${a.handle}/newsletter/resume`, { method: "POST", token: s.token, body: { reason: "Reviewed: one complaint from a friend" } })).status).toBe(200);
    expect((await call(`/me/issues/${next}/send`, { method: "POST", token: a.token, body: {} })).status).toBe(200);
  });

  it("holds scheduled issues while the artist is suspended", async () => {
    const a = await artist();
    const r = await reader(a.handle);
    await firstIssueSent(a);
    await query("update artist_issues set sent_at = now() - interval '8 days' where storefront_id = (select id from storefronts where handle = $1)", [a.handle]);
    const id = (await draft(a.token, "While suspended")).json.id;
    await call(`/me/issues/${id}/send`, { method: "POST", token: a.token, body: {} });
    await query("update users set suspended_at = now() where id = $1", [a.id]);
    outbox.length = 0;
    await sendDueIssues();
    expect(outbox.filter((m) => m.to === r.email)).toHaveLength(0);
    await query("update users set suspended_at = null where id = $1", [a.id]);
    await sendDueIssues();
    expect(outbox.filter((m) => m.to === r.email)).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ F-27 --- */

describe("F-27 subscribers and results", () => {
  it("shows counts, growth and per-issue results, never an email address", async () => {
    const a = await artist();
    const r1 = await reader(a.handle);
    const r2 = await reader(a.handle);
    const id = await firstIssueSent(a);
    const mail = outbox.find((m) => m.to === r1.email && m.subject === "First")!;
    const token = mail.text.match(/\/n\/([\w-]+)\/l\//)![1];
    const click = await call("/newsletter/click", { method: "POST", body: { token, target: `l/${a.listing}` } });
    expect(click.json.redirect).toBe(`/listing/${a.listing}`);
    const buyer = await signUp("buyer");
    await call("/threads", { method: "POST", token: buyer.token, body: { about: a.listing, ref: token } });
    await call(`/artist-newsletter/unsubscribe/${r2.token}?i=${id}`, { method: "POST" });

    const subs = await call("/me/subscribers", { token: a.token });
    expect(subs.json.count).toBe(1);
    expect(subs.json.growth.at(-1).joined).toBe(2);
    const report = await call(`/me/issues/${id}/report`, { token: a.token });
    expect(report.json.report).toEqual({ deliveries: 2, clicks: 1, unsubscribes: 1, complaints: 0, chats: 1 });
    for (const res of [subs, report, await call(`/me/issues/${id}`, { token: a.token }), await call("/me/issues", { token: a.token })]) {
      expect(res.text).not.toContain(r1.email);
      expect(res.text).not.toContain(r2.email);
      expect(res.text).not.toMatch(/@example\.test/);
    }
  });

  it("unsubscribes from one artist only; stop-all stops everything", async () => {
    const a = await artist();
    const b = await artist();
    const r = await reader(a.handle);
    const email = r.email;
    outbox.length = 0;
    await call(`/artists/${b.handle}/subscribe`, { method: "POST", body: { email, consent: true, adult: true, source: "portfolio" } });
    const link = outbox.find((m) => m.to === email)!.text.match(/artist-newsletter\/confirm\/([\w-]+)/)![1];
    await call(`/artist-newsletter/confirm/${link}`, { method: "POST" });

    await call(`/artist-newsletter/unsubscribe/${r.token}`, { method: "POST" });
    const rows = await query<{ status: string; handle: string }>(
      "select a.status, s.handle from artist_subscribers a join storefronts s on s.id = a.storefront_id where a.email = $1",
      [email],
    );
    expect(rows.find((x) => x.handle === a.handle)!.status).toBe("unsubscribed");
    expect(rows.find((x) => x.handle === b.handle)!.status).toBe("active");

    expect((await call(`/email/stop/${r.token}`, { method: "POST" })).status).toBe(200);
    const after = await query<{ status: string }>("select status from artist_subscribers where email = $1", [email]);
    expect(after.every((x) => x.status === "unsubscribed")).toBe(true);
    expect(await queryOne("select 1 from email_suppressions where email = $1", [email])).not.toBeNull();
  });

  it("opens the community join page and the artist chat from issue links", async () => {
    const a = await artist();
    await query("insert into communities (storefront_id, name, description, rules) select id, 'Indigo Circle', 'D', 'R' from storefronts where handle = $1", [a.handle]);
    const r = await reader(a.handle);
    await firstIssueSent(a);
    const mail = outbox.find((m) => m.to === r.email && m.subject === "First")!;
    expect(mail.text).toContain("Join Indigo Circle");
    const token = mail.text.match(/\/n\/([\w-]+)\/c/)![1];
    expect((await call("/newsletter/click", { method: "POST", body: { token, target: "c" } })).json.redirect).toBe(`/community/${a.handle}`);
    expect((await call("/newsletter/click", { method: "POST", body: { token, target: "m" } })).json.redirect).toBe(`/messages?to=${a.handle}`);
  });
});

/* ------------------------------------------------------- F-22 and F-28 --- */

describe("F-22 turn a post into an issue", () => {
  it("drafts an issue from a community post, which then follows the weekly limit", async () => {
    const a = await artist();
    await query("insert into communities (storefront_id, name, description, rules) select id, 'Circle', 'D', 'R' from storefronts where handle = $1", [a.handle]);
    const f = new FormData();
    f.set("body", "Kiln opening tonight\nTwelve new bowls came out.");
    f.append("listingIds", a.listing);
    f.append("photos", new Blob([PNG], { type: "image/png" }), "a.png");
    const post = (await call(`/communities/${a.handle}/posts`, { method: "POST", token: a.token, form: f })).json.id;
    const res = await call(`/posts/${post}/to-issue`, { method: "POST", token: a.token });
    expect(res.status).toBe(201);
    const issue = (await call(`/me/issues/${res.json.id}`, { token: a.token })).json.issue;
    expect(issue).toMatchObject({ subject: "Kiln opening tonight", status: "draft" });
    expect(issue.body).toContain("Twelve new bowls");
    expect(issue.listings.map((l: any) => l.id)).toEqual([a.listing]);
    expect(issue.photoIds).toHaveLength(1);
    const other = await artist();
    expect((await call(`/posts/${post}/to-issue`, { method: "POST", token: other.token })).status).toBe(404);
    /* It is an ordinary issue: sending it uses up the week. */
    expect((await call(`/me/issues/${res.json.id}/send`, { method: "POST", token: a.token, body: {} })).status).toBe(200);
    const another = (await draft(a.token, "Same week")).json.id;
    expect((await call(`/me/issues/${another}/send`, { method: "POST", token: a.token, body: {} })).status).toBe(409);
  });
});

describe("F-28 artist public archive", () => {
  it("lists sent issues on the portfolio, without personal links, and the artist can hide one", async () => {
    const a = await artist();
    await reader(a.handle);
    const id = await firstIssueSent(a);
    const list = await call(`/artists/${a.handle}/issues`);
    expect(list.json.issues.map((i: any) => i.id)).toEqual([id]);
    const page = await call(`/artists/${a.handle}/issues/${id}`);
    expect(page.json.issue.subject).toBe("First");
    expect(page.text).not.toMatch(/\/n\/[\w-]{20,}/);
    expect(page.text).not.toContain("unsubscribe/");
    expect((await call(`/artists/${a.handle}/issues`)).json.issues).toHaveLength(1);

    await call(`/me/issues/${id}`, { method: "PATCH", token: a.token, body: { hidden: true } });
    expect((await call(`/artists/${a.handle}/issues`)).json.issues).toHaveLength(0);
    expect((await call(`/artists/${a.handle}/issues/${id}`)).status).toBe(404);
    const draftId = (await draft(a.token, "Unsent")).json.id;
    expect((await call(`/artists/${a.handle}/issues/${draftId}`)).status).toBe(404);
  });
});
