import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { IssueResponse, IssuesResponse, PublicIssueResponse } from "@craftgali/shared/contracts";
import { MAX_PHOTO_MB } from "@craftgali/shared/plans";
import { query, queryOne, transaction } from "../db";
import { bad, conflict, forbidden, notFound, UUID } from "../errors";
import { requireStaff, requireUser, type Vars } from "../auth/middleware";
import { clientIp, LIMITS, throttle } from "../ratelimit";
import { discardPictures, preparePicture } from "../domain/pictures";
import {
  checkListings,
  checkText,
  confirmArtist,
  issueReport,
  issueRow,
  issueView,
  ownIssue,
  requestSend,
  sendTestIssue,
  subscribeToArtist,
  subscriberStats,
  unsubscribeArtist,
} from "../domain/issues";
import { files, field, fields, jsonBody, str, type Multipart } from "./_input";

export const issues = new Hono<{ Variables: Vars }>();
type C = Context<{ Variables: Vars }>;

const MAX_ISSUE_PHOTOS = 10;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

/* ------------------------------------------------------------ readers --- */

issues.post("/artists/:handle/subscribe", async (c) => {
  await throttle(`asub:${clientIp(c)}`, LIMITS.subscribe);
  const body = await jsonBody(c);
  await subscribeToArtist(c.req.param("handle"), {
    email: str(body, "email"),
    consent: body.consent,
    adult: body.adult,
    source: str(body, "source"),
  });
  return c.json({ done: "Check your inbox for a link to confirm." }, 202);
});

issues.post("/artist-newsletter/confirm/:token", async (c) => {
  const name = await confirmArtist(c.req.param("token"));
  return c.json({ done: `You're subscribed to ${name}'s newsletter.` });
});

issues.post("/artist-newsletter/unsubscribe/:token", async (c) => {
  await unsubscribeArtist(c.req.param("token"), c.req.query("i"));
  return c.json({ done: "Unsubscribed. You won't get this artist's newsletter again." });
});

/* F-28: the public archive. No personal links: the template renders without tokens. */
issues.get("/artists/:handle/issues", async (c) => {
  const rows = await query<{ id: string; subject: string; sentAt: string }>(
    `select i.id, i.subject, i.sent_at as "sentAt" from artist_issues i join storefronts s on s.id = i.storefront_id
      where s.handle = $1 and s.status = 'active' and i.status = 'sent' and not i.hidden
      order by i.sent_at desc limit 50`,
    [c.req.param("handle")],
  );
  return c.json({ issues: rows });
});

issues.get("/artists/:handle/issues/:id", async (c) => {
  const row = await issueRow(c.req.param("id"));
  if (!row || row.handle !== c.req.param("handle") || row.status !== "sent" || row.hidden) throw notFound();
  const view = await issueView(row);
  return c.json<PublicIssueResponse>({
    issue: {
      id: view.id,
      subject: view.subject,
      body: view.body,
      sentAt: view.sentAt!,
      photoIds: view.photoIds,
      listings: view.listings,
      shopName: row.shopName,
      handle: row.handle,
    },
  });
});

/* ------------------------------------------------------------- artist --- */

/** F-26 eligibility: verified email, a live piece, not suspended. */
async function eligible(c: C) {
  const user = requireUser(c);
  if (!user.handle) throw forbidden("Open a storefront first.");
  if (!user.emailVerified) throw forbidden("Verify your email first: Settings → Confirm email.");
  if (user.suspended) throw forbidden("Your account is suspended.");
  const shop = await queryOne<{ id: string; live: number }>(
    `select s.id, (select count(*)::int from listings l where l.storefront_id = s.id and l.status = 'live') as live
       from storefronts s where s.owner_id = $1`,
    [user.id],
  );
  if (!shop?.live) throw forbidden("List at least one live piece before sending a newsletter.");
  return { user, shopId: shop.id };
}

async function shopOf(c: C) {
  const user = requireUser(c);
  const shop = await queryOne<{ id: string }>("select id from storefronts where owner_id = $1", [user.id]);
  if (!shop) throw forbidden("Open a storefront first.");
  return { user, shopId: shop.id };
}

issues.post("/me/issues", bodyLimit({ maxSize: (MAX_ISSUE_PHOTOS * MAX_PHOTO_MB + 1) * 1024 * 1024 }), async (c) => {
  const { user, shopId } = await eligible(c);
  await throttle(`issue:${user.id}`, LIMITS.createListing);
  const form = (await c.req.parseBody({ all: true })) as Multipart;
  const subject = field(form, "subject");
  const body = field(form, "body");
  checkText(subject, body);
  const listingIds = await checkListings(fields(form, "listingIds"), shopId);
  const photos = files(form, "photos");
  if (photos.length > MAX_ISSUE_PHOTOS) throw bad(`Up to ${MAX_ISSUE_PHOTOS} photographs.`, "photos");
  for (const f of photos) {
    if (!ALLOWED_TYPES.includes(f.type)) throw bad("Photographs must be JPEG, PNG, WebP or AVIF.", "photos");
    if (f.size > MAX_PHOTO_MB * 1024 * 1024) throw bad(`Each photograph must be under ${MAX_PHOTO_MB} MB.`, "photos");
  }
  const pictures = await Promise.all(photos.map((f) => preparePicture("media", f)));
  try {
    const id = await transaction(async (run) => {
      const [row] = await run<{ id: string }>(
        "insert into artist_issues (storefront_id, subject, body, listing_ids) values ($1, $2, $3, $4) returning id",
        [shopId, subject, body, listingIds],
      );
      for (const [position, p] of pictures.entries()) {
        await run(
          "insert into issue_photos (id, issue_id, bytes, storage_key, content_type, position) values ($1,$2,$3,$4,$5,$6)",
          [p.id, row.id, p.bytes, p.storageKey, p.contentType, position],
        );
      }
      return row.id;
    });
    const view = await issueView((await issueRow(id))!);
    return c.json({ id, held: view.held }, 201);
  } catch (error) {
    await discardPictures(pictures);
    throw error;
  }
});

issues.get("/me/issues", async (c) => {
  const { shopId } = await shopOf(c);
  const rows = await query<IssuesResponse["issues"][number]>(
    `select id, subject, status, send_at as "sendAt", sent_at as "sentAt", hidden, created_at as "createdAt"
       from artist_issues where storefront_id = $1 order by created_at desc limit 100`,
    [shopId],
  );
  const paused = await queryOne<{ paused: boolean }>("select newsletter_paused_at is not null as paused from storefronts where id = $1", [shopId]);
  return c.json<IssuesResponse>({ issues: rows, paused: paused!.paused });
});

issues.get("/me/issues/:id", async (c) => {
  const { shopId } = await shopOf(c);
  return c.json<IssueResponse>({ issue: await issueView(await ownIssue(c.req.param("id"), shopId)) });
});

issues.patch("/me/issues/:id", async (c) => {
  const { shopId } = await shopOf(c);
  const issue = await ownIssue(c.req.param("id"), shopId);
  const body = await jsonBody(c);
  if (typeof body.hidden === "boolean") {
    if (issue.status !== "sent") throw conflict("Only a sent issue can be hidden from your archive.");
    await query("update artist_issues set hidden = $2 where id = $1", [issue.id, body.hidden]);
    return c.json({ done: body.hidden ? "Hidden from your archive." : "Shown in your archive." });
  }
  if (issue.status !== "draft") throw conflict("Cancel the send to edit this issue.");
  const subject = body.subject === undefined ? issue.subject : str(body, "subject");
  const text = body.body === undefined ? issue.body : str(body, "body");
  checkText(subject, text);
  const listingIds = Array.isArray(body.listingIds)
    ? await checkListings(body.listingIds.map(String), shopId)
    : issue.listingIds;
  await query(
    "update artist_issues set subject = $2, body = $3, listing_ids = $4, updated_at = now() where id = $1",
    [issue.id, subject, text, listingIds],
  );
  const view = await issueView((await issueRow(issue.id))!);
  return c.json({ done: "Saved.", held: view.held });
});

issues.delete("/me/issues/:id", async (c) => {
  const { shopId } = await shopOf(c);
  const issue = await ownIssue(c.req.param("id"), shopId);
  if (issue.status !== "draft") throw conflict("Only a draft can be deleted.");
  await query("delete from artist_issues where id = $1", [issue.id]);
  return c.json({ done: "Deleted." });
});

issues.post("/me/issues/:id/test", async (c) => {
  const { user, shopId } = await eligible(c);
  await throttle(`issuetest:${user.id}`, LIMITS.resetEmail);
  await sendTestIssue(await ownIssue(c.req.param("id"), shopId), user.email);
  return c.json({ done: `Test sent to ${user.email}.` });
});

issues.post("/me/issues/:id/send", async (c) => {
  const { shopId } = await eligible(c);
  const issue = await ownIssue(c.req.param("id"), shopId);
  const raw = str(await jsonBody(c), "sendAt");
  const sendAt = raw ? new Date(raw) : new Date();
  if (Number.isNaN(sendAt.getTime())) throw bad("Pick a date and time.", "sendAt");
  if (sendAt.getTime() > Date.now() + 60 * 86_400_000) throw bad("Schedule within the next 60 days.", "sendAt");
  const status = await requestSend(issue, sendAt);
  return c.json({
    status,
    done: status === "review"
      ? "Sent to Craftgali for a quick check. Your first issue goes out once it's approved."
      : sendAt.getTime() > Date.now() + 60_000 ? "Scheduled." : "Sending now.",
  });
});

issues.post("/me/issues/:id/cancel", async (c) => {
  const { shopId } = await shopOf(c);
  const issue = await ownIssue(c.req.param("id"), shopId);
  const row = await queryOne(
    "update artist_issues set status = 'draft', send_at = null, updated_at = now() where id = $1 and status in ('review', 'scheduled') returning id",
    [issue.id],
  );
  if (!row) throw conflict("It's already on its way.");
  return c.json({ done: "Back to draft." });
});

issues.get("/me/issues/:id/report", async (c) => {
  const { shopId } = await shopOf(c);
  const issue = await ownIssue(c.req.param("id"), shopId);
  return c.json({ report: await issueReport(issue.id) });
});

issues.get("/me/subscribers", async (c) => {
  const { shopId } = await shopOf(c);
  return c.json(await subscriberStats(shopId));
});

/* F-22: a community post becomes a draft issue. */
issues.post("/posts/:id/to-issue", async (c) => {
  const { shopId } = await eligible(c);
  const id = c.req.param("id");
  if (!UUID.test(id)) throw notFound();
  const post = await queryOne<{ id: string; body: string }>(
    `select p.id, p.body from posts p join communities co on co.id = p.community_id
      where p.id = $1 and co.storefront_id = $2 and p.status = 'live'`,
    [id, shopId],
  );
  if (!post) throw notFound();
  const [first, ...rest] = post.body.split("\n");
  const subject = first.trim().slice(0, 150) || "From my community";
  const body = rest.join("\n").trim() || post.body;
  const issueId = await transaction(async (run) => {
    const [row] = await run<{ id: string }>(
      `insert into artist_issues (storefront_id, subject, body, listing_ids, source_post_id)
       values ($1, $2, $3,
               coalesce((select array_agg(pl.listing_id order by pl.position) from post_listings pl
                          join listings l on l.id = pl.listing_id where pl.post_id = $4 and l.status = 'live'), '{}'),
               $4)
       returning id`,
      [shopId, subject, body, post.id],
    );
    /* The photos are shared, not copied: same bytes or bucket key. */
    await run(
      `insert into issue_photos (id, issue_id, bytes, storage_key, content_type, position)
       select gen_random_uuid(), $1, bytes, storage_key, content_type, position from community_photos where post_id = $2`,
      [row.id, post.id],
    );
    return row.id;
  });
  return c.json({ id: issueId, done: "Draft issue created. Review it, then send." }, 201);
});

/* -------------------------------------------------------------- staff --- */

issues.get("/staff/issues", async (c) => {
  requireStaff(c);
  const rows = await query<{ id: string; subject: string; shopName: string; handle: string; sendAt: string }>(
    `select i.id, i.subject, s.name as "shopName", s.handle, i.send_at as "sendAt"
       from artist_issues i join storefronts s on s.id = i.storefront_id
      where i.status = 'review' order by i.updated_at`,
  );
  return c.json({ issues: rows });
});

issues.get("/staff/issues/:id", async (c) => {
  requireStaff(c);
  const row = await issueRow(c.req.param("id"));
  if (!row) throw notFound();
  return c.json<IssueResponse>({ issue: await issueView(row) });
});

issues.post("/staff/issues/:id/approve", async (c) => {
  const staff = requireStaff(c);
  const row = await queryOne(
    "update artist_issues set status = 'scheduled', approved_by = $2, updated_at = now() where id = $1 and status = 'review' returning id",
    [UUID.test(c.req.param("id")) ? c.req.param("id") : null, staff.id],
  );
  if (!row) throw notFound();
  return c.json({ done: "Approved. It goes out at its send time." });
});

issues.post("/staff/issues/:id/reject", async (c) => {
  const staff = requireStaff(c);
  const reason = str(await jsonBody(c), "reason");
  if (!reason) throw bad("Tell the artist what to change.", "reason");
  const id = UUID.test(c.req.param("id")) ? c.req.param("id") : null;
  const row = await queryOne(
    "update artist_issues set status = 'draft', send_at = null, review_note = $2, updated_at = now() where id = $1 and status = 'review' returning id",
    [id, reason.slice(0, 1000)],
  );
  if (!row) throw notFound();
  await query("insert into moderation_actions (staff_id, action, target_id, reason) values ($1, 'return_issue', $2, $3)", [staff.id, id, reason]);
  return c.json({ done: "Sent back to the artist." });
});

issues.post("/staff/artists/:handle/newsletter/resume", async (c) => {
  const staff = requireStaff(c);
  const reason = str(await jsonBody(c), "reason");
  if (!reason) throw bad("Record why sending can resume.", "reason");
  const row = await queryOne<{ id: string }>(
    "update storefronts set newsletter_paused_at = null where handle = $1 returning id",
    [c.req.param("handle")],
  );
  if (!row) throw notFound();
  await query("insert into moderation_actions (staff_id, action, target_id, reason) values ($1, 'resume_newsletter', $2, $3)", [staff.id, row.id, reason]);
  return c.json({ done: "Sending resumed." });
});
