import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { query, queryOne } from "../src/db";
import { outbox } from "../src/mail";
import { draftWeeklyEditions, sendDueEditions } from "../src/domain/newsletter";
import { addListing, call, signUp } from "./helpers";

/*
 * M3: Craftgali's weekly local newsletter (PRD F-10 to F-14).
 *
 * The scene, in Nashik district, which no other test uses: three shops at
 * Ojhar (422221), two new art pieces each, plus a third from the first shop
 * (an artist may have at most 2 listings in an edition). Readers at 0 km
 * (422222), 23 km (422206: only after widening from 10 to 25 miles) and 53 km
 * (422209: skipped).
 */

const NEAR = "422222";
const MID = "422206";
const FAR = "422209";

async function shopAt(pincode: string, name: string) {
  const user = await signUp(name);
  const handle = `nl-${randomUUID().slice(0, 8)}`;
  const res = await call("/storefronts", {
    method: "POST",
    token: user.token,
    body: { name: `${name} Studio`, handle, city: "nashik", neighbourhood: "Ojhar", pincode, categories: ["Art & Paintings"] },
  });
  if (res.status !== 201) throw new Error(res.text);
  return { ...user, handle };
}

async function staff() {
  const editor = await signUp("editor");
  await query("update users set staff = true where id = $1", [editor.id]);
  return editor;
}

/** Subscribes and confirms, as a reader would by clicking the link. */
async function reader(pincode: string, interests = ["art", "decor"]) {
  const email = `reader-${randomUUID().slice(0, 8)}@example.test`;
  const res = await call("/newsletter/subscribe", {
    method: "POST",
    body: { email, pincode, interests, consent: true, adult: true, source: "test" },
  });
  expect(res.status).toBe(202);
  const row = await queryOne<{ confirm_token: string; token: string }>(
    "select confirm_token, token from newsletter_subscribers where email = $1",
    [email],
  );
  expect((await call(`/newsletter/confirm/${row!.confirm_token}`, { method: "POST" })).status).toBe(200);
  return { email, token: row!.token };
}

let shops: Awaited<ReturnType<typeof shopAt>>[] = [];
let pieces: string[] = [];
let extra = "";

beforeEach(async () => {
  await query("delete from newsletter_editions");
  await query("delete from newsletter_subscribers");
  await query("delete from email_suppressions");
  await query("delete from spotlights where city_slug = 'nashik'");
  outbox.length = 0;
  if (!shops.length) {
    shops = [await shopAt("422221", "nl-a"), await shopAt("422221", "nl-b"), await shopAt("422221", "nl-c")];
    for (const shop of shops) {
      for (let i = 0; i < 2; i++) pieces.push(await addListing(shop.token, { title: `${shop.handle} piece ${i}`, price: "1500" }));
    }
    extra = await addListing(shops[0].token, { title: "One too many", price: "1500" });
  }
});

async function draft() {
  const editor = await staff();
  const res = await call("/staff/editions", { method: "POST", token: editor.token, body: { city: "nashik" } });
  expect(res.status).toBe(201);
  return { editor, edition: res.json.edition };
}

async function approveAndSend(editor: { token: string }, id: string) {
  const res = await call(`/staff/editions/${id}/schedule`, {
    method: "POST",
    token: editor.token,
    body: { sendAt: new Date(Date.now() - 1000).toISOString() },
  });
  expect(res.status).toBe(200);
  return sendDueEditions();
}

const mailTo = (email: string) => outbox.filter((m) => m.to === email);

/* ------------------------------------------------------------------ F-10 --- */

describe("F-10 signup and consent", () => {
  const body = (extraBody: Record<string, unknown> = {}) => ({
    email: `x-${randomUUID().slice(0, 6)}@example.test`,
    pincode: NEAR,
    interests: ["art"],
    consent: true,
    adult: true,
    source: "landing",
    ...extraBody,
  });

  it("needs explicit consent, an 18+ confirmation, a real address and a known pincode", async () => {
    const post = (b: Record<string, unknown>) => call("/newsletter/subscribe", { method: "POST", body: b });
    expect((await post(body({ consent: undefined }))).json.field).toBe("consent");
    expect((await post(body({ consent: false }))).json.field).toBe("consent");
    expect((await post(body({ adult: undefined }))).json.field).toBe("adult");
    expect((await post(body({ email: "not-an-email" }))).json.field).toBe("email");
    expect((await post(body({ pincode: "999999" }))).json.field).toBe("pincode");
    expect((await post(body({ interests: [] }))).json.field).toBe("interests");
  });

  it("works without an account and sends a confirmation link, recording the consent", async () => {
    const b = body();
    const res = await call("/newsletter/subscribe", { method: "POST", body: b });
    expect(res.status).toBe(202);
    const [mail] = mailTo(b.email);
    expect(mail.subject).toMatch(/confirm/i);
    const row = await queryOne<any>("select * from newsletter_subscribers where email = $1", [b.email]);
    expect(row).toMatchObject({ status: "pending", consent_source: "landing", adult_confirmed: true, city_slug: "nashik" });
    expect(row.consent_text).toMatch(/weekly/i);
    expect(mail.text).toContain(`/newsletter/confirm/${row.confirm_token}`);

    expect((await call(`/newsletter/confirm/${row.confirm_token}`, { method: "POST" })).status).toBe(200);
    const after = await queryOne<any>("select status, confirmed_at from newsletter_subscribers where email = $1", [b.email]);
    expect(after.status).toBe("active");
    expect(after.confirmed_at).toBeTruthy();
    expect((await call("/newsletter/confirm/nonsense", { method: "POST" })).status).toBe(404);
  });

  it("answers the same way for an address already subscribed", async () => {
    const r = await reader(NEAR);
    const res = await call("/newsletter/subscribe", { method: "POST", body: body({ email: r.email }) });
    expect(res.status).toBe(202);
    expect(res.json).toEqual((await call("/newsletter/subscribe", { method: "POST", body: body() })).json);
    expect(mailTo(r.email).filter((m) => /confirm/i.test(m.subject))).toHaveLength(1); // only the first
  });

  it("never sends an edition to an unconfirmed address", async () => {
    const pending = body({ email: `pending-${randomUUID().slice(0, 6)}@example.test` });
    await call("/newsletter/subscribe", { method: "POST", body: pending });
    const ok = await reader(NEAR);
    const { editor, edition } = await draft();
    await approveAndSend(editor, edition.id);
    expect(mailTo(ok.email).some((m) => !/confirm/i.test(m.subject))).toBe(true);
    expect(mailTo(pending.email).filter((m) => !/confirm/i.test(m.subject))).toHaveLength(0);
  });

  it("does not subscribe people just for having an account", async () => {
    const user = await signUp("account-holder");
    expect(await queryOne("select 1 from newsletter_subscribers where email = $1", [user.email])).toBeNull();
  });
});

/* ------------------------------------------------------------------ F-11 --- */

describe("F-11 local edition", () => {
  it("drafts one spotlight and the area's new pieces, at most 2 per artist", async () => {
    const { edition } = await draft();
    expect(edition.status).toBe("draft");
    expect(shops.map((s) => s.handle)).toContain(edition.spotlight.handle);
    expect(edition.listings).toHaveLength(6);
    /* Exactly 2 from each shop: shop A's third piece is left out. */
    for (const shop of shops) expect(edition.listings.filter((l: any) => l.handle === shop.handle)).toHaveLength(2);
    expect(edition.listings.map((l: any) => l.id).every((id: string) => [...pieces, extra].includes(id))).toBe(true);
  });

  it("skips an area with fewer than 6 new pieces", async () => {
    const editor = await staff();
    const res = await call("/staff/editions", { method: "POST", token: editor.token, body: { city: "raipur" } });
    expect(res.json.edition.status).toBe("skipped");
    expect(res.json.edition.skipReason).toMatch(/fewer than 6/i);
  });

  it("starts at 10 miles, widens to 25, and skips readers still short", async () => {
    const near = await reader(NEAR);
    const mid = await reader(MID);
    const far = await reader(FAR);
    const { editor, edition } = await draft();
    const sent = await approveAndSend(editor, edition.id);
    expect(sent).toBe(2);
    expect(mailTo(near.email).filter((m) => m.subject.includes("Nashik"))).toHaveLength(1);
    expect(mailTo(mid.email).filter((m) => m.subject.includes("Nashik"))).toHaveLength(1);
    expect(mailTo(far.email).filter((m) => m.subject.includes("Nashik"))).toHaveLength(0);
  });

  it("follows the reader's interests", async () => {
    const decorOnly = await reader(NEAR, ["decor"]);
    const { editor, edition } = await draft();
    await approveAndSend(editor, edition.id);
    expect(mailTo(decorOnly.email).filter((m) => m.subject.includes("Nashik"))).toHaveLength(0); // all six are art
  });

  it("shows photo, price, neighbourhood and a link per piece, readable with images off, with no addresses", async () => {
    const r = await reader(NEAR);
    const { editor, edition } = await draft();
    await approveAndSend(editor, edition.id);
    const [mail] = mailTo(r.email).filter((m) => m.subject.includes("Nashik"));
    for (const l of edition.listings) expect(mail.html).toContain(`/l/${l.id}`);
    expect(mail.html).toContain("₹1,500");
    expect(mail.html).toContain("Ojhar");
    expect(mail.html).toMatch(/<img [^>]*alt="[^"]+"/);
    expect(mail.text).toContain("₹1,500");
    expect(mail.text).toContain("Ojhar");
    expect(mail.html).not.toContain("422221");
    expect(mail.html).not.toContain("@example.test");
    expect(mail.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });

  it("sends a click on a sold piece to the artist's storefront, never an error", async () => {
    const r = await reader(NEAR);
    const { editor, edition } = await draft();
    await approveAndSend(editor, edition.id);
    const delivery = await queryOne<{ token: string }>(
      "select d.token from newsletter_deliveries d join newsletter_subscribers s on s.id = d.subscriber_id where s.email = $1",
      [r.email],
    );
    const live = await call("/newsletter/click", { method: "POST", body: { token: delivery!.token, target: `l/${pieces[0]}` } });
    expect(live.json.redirect).toBe(`/listing/${pieces[0]}`);
    await call(`/me/pieces/${pieces[1]}/status`, { method: "PATCH", token: shops[0].token, body: { status: "sold" } });
    const sold = await call("/newsletter/click", { method: "POST", body: { token: delivery!.token, target: `l/${pieces[1]}` } });
    expect(sold.json.redirect).toBe(`/artist/${shops[0].handle}`);
    await call(`/me/pieces/${pieces[1]}/status`, { method: "PATCH", token: shops[0].token, body: { status: "live" } });
    const junk = await call("/newsletter/click", { method: "POST", body: { token: "nope", target: "l/x" } });
    expect(junk.json.redirect).toBe("/");
  });

  it("keeps the spotlight fair: not a shop spotlit in the last 12 weeks", async () => {
    const { editor, edition } = await draft();
    const other = shops.find((s) => s.handle !== edition.spotlight.handle)!;
    await query(
      `insert into spotlights (week_of, city_slug, storefront_id)
       select (date_trunc('week', now() at time zone 'Asia/Kolkata'))::date - 28, 'nashik', id
         from storefronts where handle = $1`,
      [other.handle],
    );
    const res = await call(`/staff/editions/${edition.id}`, { method: "PATCH", token: editor.token, body: { spotlight: other.handle } });
    expect(res.status).toBe(400);
    expect(res.json.field).toBe("spotlight");
  });
});

/* ------------------------------------------------------------------ F-12 --- */

describe("F-12 editor console", () => {
  it("is for staff only", async () => {
    const someone = await signUp("not-staff");
    expect((await call("/staff/editions", { method: "POST", token: someone.token, body: { city: "nashik" } })).status).toBe(403);
    expect((await call("/staff/editions", { token: someone.token })).status).toBe(403);
    expect((await call("/staff/editions", { method: "POST", body: { city: "nashik" } })).status).toBe(401);
  });

  it("writes the intro and swaps items, keeping at most 2 per artist", async () => {
    const { editor, edition } = await draft();
    const patch = (body: Record<string, unknown>) =>
      call(`/staff/editions/${edition.id}`, { method: "PATCH", token: editor.token, body });

    /* Shop A has three new pieces; the draft holds two. Swap one for the third. */
    const shopA = [pieces[0], pieces[1], extra];
    const drafted = edition.listings.map((l: any) => l.id);
    const [out] = shopA.filter((id) => drafted.includes(id));
    const [left] = shopA.filter((id) => !drafted.includes(id));
    expect((await patch({ add: [left] })).json.field).toBe("add"); // shop A would have 3

    const res = await patch({ intro: "Monsoon week in Nashik.", remove: [out], add: [left] });
    expect(res.status).toBe(200);
    expect(res.json.edition.intro).toBe("Monsoon week in Nashik.");
    const ids = res.json.edition.listings.map((l: any) => l.id);
    expect(ids).toContain(left);
    expect(ids).not.toContain(out);
    expect(ids).toHaveLength(6);
  });

  it("sends a test to the editor only", async () => {
    const r = await reader(NEAR);
    const { editor, edition } = await draft();
    expect((await call(`/staff/editions/${edition.id}/test`, { method: "POST", token: editor.token })).status).toBe(200);
    expect(mailTo(editor.email)).toHaveLength(1);
    expect(mailTo(editor.email)[0].subject).toMatch(/^\[Test\]/);
    expect(mailTo(r.email).filter((m) => m.subject.includes("Nashik"))).toHaveLength(0);
  });

  it("sends nothing without approval, and nothing once cancelled or edited after approval", async () => {
    const r = await reader(NEAR);
    const { editor, edition } = await draft();
    await query("update newsletter_editions set send_at = now() - interval '1 minute' where id = $1", [edition.id]);
    expect(await sendDueEditions()).toBe(0); // a draft with a time is still a draft

    const at = { sendAt: new Date(Date.now() - 1000).toISOString() };
    await call(`/staff/editions/${edition.id}/schedule`, { method: "POST", token: editor.token, body: at });
    expect((await call(`/staff/editions/${edition.id}/cancel`, { method: "POST", token: editor.token })).json.edition.status).toBe("draft");
    expect(await sendDueEditions()).toBe(0);

    await call(`/staff/editions/${edition.id}/schedule`, { method: "POST", token: editor.token, body: at });
    const edited = await call(`/staff/editions/${edition.id}`, { method: "PATCH", token: editor.token, body: { intro: "Changed" } });
    expect(edited.json.edition.status).toBe("draft"); // approval is for what was reviewed
    expect(await sendDueEditions()).toBe(0);
    expect(mailTo(r.email).filter((m) => m.subject.includes("Nashik"))).toHaveLength(0);

    await approveAndSend(editor, edition.id);
    expect(mailTo(r.email).filter((m) => m.subject.includes("Nashik"))).toHaveLength(1);
    expect(await sendDueEditions()).toBe(0); // never twice
  });

  it("drafts each pilot city's edition once a week by itself", async () => {
    expect(await draftWeeklyEditions(["nashik"])).toBe(1);
    expect(await draftWeeklyEditions(["nashik"])).toBe(0);
    const editor = await staff();
    const list = await call("/staff/editions", { token: editor.token });
    expect(list.json.editions.filter((e: any) => e.city === "nashik")).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ F-13 --- */

describe("F-13 preferences and unsubscribe", () => {
  it("changes area and interests by link, without signing in", async () => {
    const r = await reader(NEAR);
    const got = await call(`/newsletter/manage/${r.token}`);
    expect(got.json).toMatchObject({ pincode: NEAR, interests: ["art", "decor"], status: "active" });
    expect(got.text).not.toContain(r.email.split("@")[0].slice(0, 20) + "@"); // masked
    const res = await call(`/newsletter/manage/${r.token}`, { method: "PATCH", body: { pincode: FAR, interests: ["decor"] } });
    expect(res.status).toBe(200);
    expect((await call(`/newsletter/manage/${r.token}`)).json).toMatchObject({ pincode: FAR, interests: ["decor"] });
    expect((await call("/newsletter/manage/nonsense")).status).toBe(404);
  });

  it("unsubscribes in one click, before the next send", async () => {
    const r = await reader(NEAR);
    const { editor, edition } = await draft();
    expect((await call(`/newsletter/unsubscribe/${r.token}?e=${edition.id}`, { method: "POST" })).status).toBe(200);
    await approveAndSend(editor, edition.id);
    expect(mailTo(r.email).filter((m) => m.subject.includes("Nashik"))).toHaveLength(0);
  });

  it("stops all Craftgali email with one link", async () => {
    const r = await reader(NEAR);
    expect((await call(`/email/stop/${r.token}`, { method: "POST" })).status).toBe(200);
    expect(await queryOne("select 1 from email_suppressions where email = $1", [r.email])).not.toBeNull();
    /* Even signing up again sends nothing, not even a confirmation. */
    outbox.length = 0;
    await call("/newsletter/subscribe", { method: "POST", body: { email: r.email, pincode: NEAR, interests: ["art"], consent: true, adult: true, source: "test" } });
    expect(mailTo(r.email)).toHaveLength(0);
  });

  it("puts the manage, unsubscribe and stop-all links in every edition", async () => {
    const r = await reader(NEAR);
    const { editor, edition } = await draft();
    await approveAndSend(editor, edition.id);
    const [mail] = mailTo(r.email).filter((m) => m.subject.includes("Nashik"));
    expect(mail.text).toContain(`/newsletter/manage/${r.token}`);
    expect(mail.text).toContain(`/newsletter/unsubscribe/${r.token}`);
    expect(mail.text).toContain(`/email/stop/${r.token}`);
  });
});

/* ------------------------------------------------------------------ F-14 --- */

describe("F-14 reporting", () => {
  it("counts deliveries, clicks, unsubscribes, complaints and Buy Now chats per edition", async () => {
    const a = await reader(NEAR);
    const b = await reader(NEAR);
    const c = await reader(MID);
    const { editor, edition } = await draft();
    await approveAndSend(editor, edition.id);

    const token = async (email: string) =>
      (await queryOne<{ token: string; provider_id: string | null; id: string }>(
        "select d.token, d.provider_id, d.id from newsletter_deliveries d join newsletter_subscribers s on s.id = d.subscriber_id where s.email = $1",
        [email],
      ))!;

    /* a clicks twice (one reader), then starts a Buy Now chat as a signed-in buyer. */
    const ta = await token(a.email);
    await call("/newsletter/click", { method: "POST", body: { token: ta.token, target: `l/${pieces[2]}` } });
    await call("/newsletter/click", { method: "POST", body: { token: ta.token, target: `l/${pieces[3]}` } });
    const buyer = await signUp("from-newsletter");
    await call("/threads", { method: "POST", token: buyer.token, body: { about: pieces[2], ref: ta.token } });
    /* A chat that already existed before the click is not counted either. */
    const earlier = await signUp("earlier-chat");
    await query("update newsletter_clicks set created_at = now() + interval '1 second' where delivery_id = $1", [ta.id]);
    await call("/threads", { method: "POST", token: earlier.token, body: { about: pieces[4] } });
    await query("update threads set created_at = now() - interval '1 day' where buyer_id = $1", [earlier.id]);
    await call("/threads", { method: "POST", token: earlier.token, body: { about: pieces[4], ref: ta.token } });
    /* A chat with an unclicked token is not counted. */
    await call("/threads", { method: "POST", token: (await signUp("no-click")).token, body: { about: pieces[3], ref: (await token(c.email)).token } });

    /* b unsubscribes from this edition. c complains, via the provider webhook. */
    await call(`/newsletter/unsubscribe/${b.token}?e=${edition.id}`, { method: "POST" });
    await query("update newsletter_deliveries set provider_id = 'prov-c' where id = $1", [(await token(c.email)).id]);
    expect((await call("/webhooks/mail/wrong-secret", { method: "POST", body: { type: "email.complained", data: { email_id: "prov-c" } } })).status).toBe(404);
    expect((await call(`/webhooks/mail/${process.env.MAIL_WEBHOOK_SECRET}`, { method: "POST", body: { type: "email.complained", data: { email_id: "prov-c" } } })).status).toBe(200);

    const report = await call(`/staff/editions/${edition.id}/report`, { token: editor.token });
    expect(report.status).toBe(200);
    expect(report.json.report).toEqual({ deliveries: 3, clicks: 1, unsubscribes: 1, complaints: 1, chats: 1 });
    /* A complaint also stops further mail to that reader. */
    expect((await queryOne<{ status: string }>("select status from newsletter_subscribers where email = $1", [c.email]))!.status).toBe("unsubscribed");
    expect(report.text).not.toContain("@example.test");
  });
});

/* ------------------------------------------------------------------ F-15 --- */

describe("F-15 web archive", () => {
  it("gives each sent edition a public page, with no reader's links on it", async () => {
    await reader(NEAR);
    const { editor, edition } = await draft();
    expect((await call(`/newsletter/archive/${edition.id}`)).status).toBe(404); // not sent yet
    await approveAndSend(editor, edition.id);

    const list = await call("/newsletter/archive?city=nashik");
    expect(list.json.editions.map((e: any) => e.id)).toContain(edition.id);
    const page = await call(`/newsletter/archive/${edition.id}`);
    expect(page.status).toBe(200);
    expect(page.json.edition).toMatchObject({ cityName: "Nashik", subject: expect.stringContaining("New near you in Nashik") });
    expect(page.json.edition.listings.length).toBeGreaterThanOrEqual(6);
    expect(page.json.edition.listings[0]).toHaveProperty("neighbourhood");
    expect(page.text).not.toMatch(/\/n\/[\w-]{20,}/);
    expect(page.text).not.toContain("unsubscribe");
    expect(page.text).not.toContain("approvedAt");
    expect(page.text).not.toContain("@example.test");
    /* Cacheable for everyone. */
    const pub = await call(`/public/newsletter/archive/${edition.id}`);
    expect(pub.status).toBe(200);
  });
});
