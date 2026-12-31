import { artistConsentText } from "@craftgali/shared/newsletter";
import { looksLikeContact } from "@craftgali/shared/contact";
import type { IssueListing, IssueReport, IssueView } from "@craftgali/shared/contracts";
import { query, queryOne } from "../db";
import { siteOrigin } from "../env";
import { bad, conflict, notFound, UUID } from "../errors";
import { deliver } from "../mail";
import { EMAIL, esc, rupees, secret } from "./newsletter";

/**
 * Artist newsletters (PRD F-24 to F-28, F-22).
 *
 * Each artist has their own list; Craftgali delivers the issues with the same
 * mail system as the weekly edition, from Craftgali's address under the
 * artist's name. The artist never sees a subscriber's email.
 */

const WEEK_DAYS = 7;
const COMPLAINT_PAUSE = 0.003; // 0.3%
const CHAT_WINDOW_DAYS = 7;

/* ----------------------------------------------------------- subscribe --- */

export async function subscribeToArtist(handle: string, input: { email: string; consent: unknown; adult: unknown; source: string }) {
  const shop = await queryOne<{ id: string; name: string }>(
    "select id, name from storefronts where handle = $1 and status = 'active'",
    [handle],
  );
  if (!shop) throw notFound("That shop doesn't exist.");
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 200) throw bad("Enter a real email address.", "email");
  if (input.consent !== true) throw bad(`Tick the box to say yes to ${shop.name}'s newsletter.`, "consent");
  if (input.adult !== true) throw bad("Newsletters are for readers 18 or older.", "adult");

  /* The same neutral answer whatever happens next: no probing who's subscribed. */
  if (await queryOne("select 1 from email_suppressions where email = $1", [email])) return;
  const existing = await queryOne<{ status: string }>(
    "select status from artist_subscribers where storefront_id = $1 and email = $2",
    [shop.id, email],
  );
  if (existing?.status === "active") return;

  const confirmToken = secret();
  await query(
    `insert into artist_subscribers (storefront_id, email, token, confirm_token, consent_source, consent_text, adult_confirmed)
     values ($1, $2, $3, $4, $5, $6, true)
     on conflict (storefront_id, email) do update
        set confirm_token = excluded.confirm_token, status = 'pending', consent_source = excluded.consent_source,
            consent_text = excluded.consent_text, created_at = now(), confirmed_at = null,
            unsubscribed_at = null, unsubscribed_from = null`,
    [shop.id, email, secret(), confirmToken, input.source.slice(0, 60) || "web", artistConsentText(shop.name)],
  );
  await deliver({
    to: email,
    subject: `Confirm ${shop.name}'s newsletter`,
    text: [
      `Someone, hopefully you, asked for ${shop.name}'s newsletter on Craftgali.`,
      "",
      `Confirm here: ${siteOrigin()}/artist-newsletter/confirm/${confirmToken}`,
      "",
      "This adds you to this artist's newsletter only. If it wasn't you, ignore this.",
    ].join("\n"),
  });
}

export async function confirmArtist(token: string) {
  const row = await queryOne<{ name: string }>(
    `update artist_subscribers a set status = 'active', confirmed_at = now(), confirm_token = null
       from storefronts s
      where a.confirm_token = $1 and s.id = a.storefront_id
     returning s.name`,
    [token],
  );
  if (!row) throw notFound("That link has expired or was already used.");
  return row.name;
}

export async function unsubscribeArtist(token: string, issueId?: string) {
  const row = await queryOne(
    `update artist_subscribers
        set status = 'unsubscribed', unsubscribed_at = coalesce(unsubscribed_at, now()),
            unsubscribed_from = coalesce(unsubscribed_from, $2::uuid)
      where token = $1 returning id`,
    [token, issueId && UUID.test(issueId) ? issueId : null],
  );
  if (!row) throw notFound("That link isn't valid.");
}

/* --------------------------------------------------------------- issues --- */

interface IssueRow {
  id: string;
  storefrontId: string;
  subject: string;
  body: string;
  listingIds: string[];
  status: IssueView["status"];
  sendAt: Date | null;
  sentAt: Date | null;
  reviewNote: string | null;
  hidden: boolean;
  handle: string;
  shopName: string;
}

const ISSUE = `
  select i.id, i.storefront_id as "storefrontId", i.subject, i.body, i.listing_ids as "listingIds", i.status,
         i.send_at as "sendAt", i.sent_at as "sentAt", i.review_note as "reviewNote", i.hidden,
         s.handle, s.name as "shopName"
    from artist_issues i join storefronts s on s.id = i.storefront_id`;

export function issueRow(id: string) {
  return UUID.test(id) ? queryOne<IssueRow>(`${ISSUE} where i.id = $1`, [id]) : Promise.resolve(null);
}

export async function ownIssue(id: string, storefrontId: string) {
  const row = await issueRow(id);
  if (!row || row.storefrontId !== storefrontId) throw notFound("No such issue.");
  return row;
}

async function listingsOf(ids: string[]) {
  if (!ids.length) return [];
  const rows = await query<IssueListing>(
    `select l.id, l.title, l.price_inr as "priceInr", l.status,
            (select p.id from listing_photos p where p.listing_id = l.id order by p.position limit 1) as "photoId"
       from listings l where l.id = any($1::uuid[]) and l.status <> 'archived'`,
    [ids],
  );
  return ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is IssueListing => Boolean(r));
}

async function photosOf(issueId: string) {
  return (await query<{ id: string }>("select id from issue_photos where issue_id = $1 order by position", [issueId])).map((r) => r.id);
}

async function communityOf(storefrontId: string) {
  return queryOne<{ name: string }>(
    `select name from communities where storefront_id = $1 and (status <> 'closing' or closes_at > now())`,
    [storefrontId],
  );
}

/** Own live pieces only. */
export async function checkListings(ids: string[], storefrontId: string) {
  const unique = [...new Set(ids)].slice(0, 10);
  if (unique.some((id) => !UUID.test(id))) throw bad("Link only your own pieces.", "listingIds");
  if (unique.length) {
    const n = await queryOne<{ n: number }>(
      "select count(*)::int as n from listings where id = any($1::uuid[]) and storefront_id = $2 and status = 'live'",
      [unique, storefrontId],
    );
    if (n!.n !== unique.length) throw bad("Link only your own live pieces.", "listingIds");
  }
  return unique;
}

export function checkText(subject: string, body: string) {
  if (!subject) throw bad("Add a subject.", "subject");
  if (subject.length > 150) throw bad("Keep the subject under 150 characters.", "subject");
  if (!body) throw bad("Write something.", "body");
  if (body.length > 10000) throw bad("Keep it under 10,000 characters.", "body");
}

interface RenderInput {
  issue: IssueRow;
  listings: IssueListing[];
  photoIds: string[];
  community: { name: string } | null;
  /** Null for a preview or the public archive: links then go straight to the site. */
  deliveryToken: string | null;
  readerToken: string | null;
}

/** The one Craftgali template every issue uses (F-25). */
export function renderIssue({ issue, listings, photoIds, community, deliveryToken, readerToken }: RenderInput) {
  const site = siteOrigin();
  const link = (target: string, direct: string) => (deliveryToken ? `${site}/n/${deliveryToken}/${target}` : `${site}${direct}`);
  const message = link("m", `/messages?to=${issue.handle}`);
  const join = community ? link("c", `/community/${issue.handle}`) : null;
  const unsubscribeUrl = readerToken ? `${site}/artist-newsletter/unsubscribe/${readerToken}?i=${issue.id}` : null;
  const stop = readerToken ? `${site}/email/stop/${readerToken}` : null;
  const from = `${issue.shopName} via Craftgali`;

  const text = [
    from,
    "",
    issue.subject,
    "",
    issue.body,
    "",
    ...listings.flatMap((l) => [`${l.title} — ${rupees(l.priceInr)}`, link(`l/${l.id}`, `/listing/${l.id}`), ""]),
    `Message the artist: ${message}`,
    ...(join ? [`Join ${community!.name}: ${join}`] : []),
    "",
    "Pay on handover, never in advance.",
    ...(readerToken
      ? [
          "",
          `You subscribed to ${issue.shopName}'s newsletter on Craftgali.`,
          `Unsubscribe from ${issue.shopName}: ${unsubscribeUrl}`,
          `Stop all Craftgali email: ${stop}`,
        ]
      : []),
  ].join("\n");

  const paragraphs = issue.body.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("\n");
  const photos = photoIds.map((id) => `<img src="${esc(`${site}/api/issue-photos/${id}`)}" width="560" alt="Photo from ${esc(issue.shopName)}" style="display:block;max-width:100%;border-radius:8px;margin:8px 0">`).join("\n");
  const pieces = listings
    .map((l) => `<tr><td style="padding:8px 0">${l.photoId ? `<img src="${esc(`${site}/api/photos/${l.photoId}`)}" width="96" height="96" alt="${esc(`${l.title}, ${rupees(l.priceInr)}`)}" style="display:block;border-radius:8px">` : ""}</td>
<td style="padding:8px 12px;vertical-align:top"><a href="${esc(link(`l/${l.id}`, `/listing/${l.id}`))}" style="font-weight:600">${esc(l.title)}</a><br>${esc(rupees(l.priceInr))}</td></tr>`)
    .join("\n");
  const html = `<!doctype html><html lang="en"><body style="font-family:Georgia,serif;max-width:600px;margin:0 auto;padding:16px">
<p style="font-size:13px;color:#555">${esc(from)}</p>
<h1 style="font-size:22px">${esc(issue.subject)}</h1>
${paragraphs}
${photos}
${pieces ? `<table role="presentation" cellpadding="0" cellspacing="0">${pieces}</table>` : ""}
<p><a href="${esc(message)}">Message the artist</a>${join ? ` · <a href="${esc(join)}">Join ${esc(community!.name)}</a>` : ""}</p>
<p>Pay on handover, never in advance.</p>
${readerToken ? `<p style="font-size:12px;color:#555">You subscribed to ${esc(issue.shopName)}'s newsletter on Craftgali. <a href="${esc(unsubscribeUrl!)}">Unsubscribe from ${esc(issue.shopName)}</a> · <a href="${esc(stop!)}">Stop all Craftgali email</a></p>` : ""}
</body></html>`;

  return {
    subject: issue.subject,
    text,
    html,
    headers: readerToken
      ? {
          "List-Unsubscribe": `<${site}/api/artist-newsletter/unsubscribe/${readerToken}?i=${issue.id}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }
      : undefined,
  };
}

async function parts(issue: IssueRow) {
  const [listings, photoIds, community] = await Promise.all([
    listingsOf(issue.listingIds),
    photosOf(issue.id),
    communityOf(issue.storefrontId),
  ]);
  return { listings, photoIds, community };
}

export async function issueView(issue: IssueRow): Promise<IssueView> {
  const p = await parts(issue);
  const preview = renderIssue({ issue, ...p, deliveryToken: null, readerToken: null });
  return {
    id: issue.id,
    subject: issue.subject,
    body: issue.body,
    status: issue.status,
    sendAt: issue.sendAt?.toISOString() ?? null,
    sentAt: issue.sentAt?.toISOString() ?? null,
    hidden: issue.hidden,
    reviewNote: issue.reviewNote,
    held: looksLikeContact(`${issue.subject}\n${issue.body}`),
    photoIds: p.photoIds,
    listings: p.listings,
    preview: { subject: preview.subject, text: preview.text, html: preview.html },
  };
}

export async function sendTestIssue(issue: IssueRow, to: string) {
  const p = await parts(issue);
  const r = renderIssue({ issue, ...p, deliveryToken: null, readerToken: null });
  await deliver({ to, subject: `[Test] ${r.subject}`, text: r.text, html: r.html, fromName: issue.shopName });
}

/**
 * Send now or at `sendAt`. The checks of F-25 and F-26, in order: no contact
 * details, not paused, not suspended, one a week; then a first issue goes to
 * staff review and later ones are scheduled.
 */
export async function requestSend(issue: IssueRow, sendAt: Date) {
  if (issue.status !== "draft") throw conflict("Only a draft can be sent.");
  if (looksLikeContact(`${issue.subject}\n${issue.body}`)) {
    throw conflict("This seems to include a phone number or address. Edit it out first: readers reach you through Craftgali chat.", "body");
  }
  const shop = await queryOne<{ paused: boolean; suspended: boolean }>(
    `select s.newsletter_paused_at is not null as paused, u.suspended_at is not null as suspended
       from storefronts s join users u on u.id = s.owner_id where s.id = $1`,
    [issue.storefrontId],
  );
  if (shop!.suspended) throw conflict("Your account is suspended, so sending is stopped.");
  if (shop!.paused) throw conflict("Sending is paused while Craftgali reviews spam complaints. We'll be in touch.");
  const clash = await queryOne<{ id: string }>(
    `select id from artist_issues
      where storefront_id = $1 and id <> $2 and status in ('review', 'scheduled', 'sending', 'sent')
        and abs(extract(epoch from (coalesce(sent_at, send_at, now()) - $3::timestamptz))) < $4 * 86400`,
    [issue.storefrontId, issue.id, sendAt, WEEK_DAYS],
  );
  if (clash) throw conflict("You can send one issue a week. Pick a time at least 7 days from your other issue.", "sendAt");
  const reviewed = await queryOne("select 1 from artist_issues where storefront_id = $1 and approved_by is not null", [issue.storefrontId]);
  const status = reviewed ? "scheduled" : "review";
  await query(
    "update artist_issues set status = $2, send_at = $3, review_note = null, updated_at = now() where id = $1",
    [issue.id, status, sendAt],
  );
  return status;
}

/** Sends scheduled issues that are due. Safe on several replicas (SKIP LOCKED). */
export async function sendDueIssues() {
  const due = await query<{ id: string }>(
    `update artist_issues set status = 'sending', updated_at = now()
      where id in (
        select i.id from artist_issues i
          join storefronts s on s.id = i.storefront_id
          join users u on u.id = s.owner_id
         where i.status = 'scheduled' and i.send_at <= now()
           and s.status = 'active' and s.newsletter_paused_at is null and u.suspended_at is null
         for update of i skip locked)
     returning id`,
  );
  for (const { id } of due) {
    const issue = (await issueRow(id))!;
    const p = await parts(issue);
    const readers = await query<{ id: string; email: string; token: string }>(
      `select a.id, a.email, a.token from artist_subscribers a
        where a.storefront_id = $1 and a.status = 'active'
          and not exists (select 1 from email_suppressions x where x.email = a.email)
          and not exists (select 1 from artist_deliveries d where d.issue_id = $2 and d.subscriber_id = a.id)`,
      [issue.storefrontId, issue.id],
    );
    for (const reader of readers) {
      const deliveryToken = secret();
      const r = renderIssue({ issue, ...p, deliveryToken, readerToken: reader.token });
      const providerId = await deliver({ to: reader.email, subject: r.subject, text: r.text, html: r.html, headers: r.headers, fromName: issue.shopName });
      await query(
        `insert into artist_deliveries (issue_id, subscriber_id, token, provider_id) values ($1, $2, $3, $4)
         on conflict do nothing`,
        [issue.id, reader.id, deliveryToken, providerId],
      );
    }
    await query("update artist_issues set status = 'sent', sent_at = now(), updated_at = now() where id = $1", [id]);
  }
  return due.length;
}

/* --------------------------------------------------- clicks and results --- */

/** An artist-issue link: null if the token isn't one of ours. */
export async function artistClick(token: string, target: string): Promise<string | null> {
  if (token.length < 10) return null;
  const d = await queryOne<{ id: string; handle: string; storefrontId: string }>(
    `select d.id, s.handle, s.id as "storefrontId"
       from artist_deliveries d join artist_issues i on i.id = d.issue_id join storefronts s on s.id = i.storefront_id
      where d.token = $1`,
    [token],
  );
  if (!d) return null;
  await query("insert into artist_clicks (delivery_id, target) values ($1, $2)", [d.id, target.slice(0, 80)]);
  const [kind, value = ""] = target.split("/");
  if (kind === "l" && UUID.test(value)) {
    const piece = await queryOne<{ status: string }>("select status from listings where id = $1 and storefront_id = $2", [value, d.storefrontId]);
    return piece?.status === "live" ? `/listing/${value}` : `/artist/${d.handle}`;
  }
  if (kind === "m") return `/messages?to=${d.handle}`;
  if (kind === "c") return (await communityOf(d.storefrontId)) ? `/community/${d.handle}` : `/artist/${d.handle}`;
  return `/artist/${d.handle}`;
}

export async function artistDeliveryForChat(token: string) {
  if (!token || token.length < 10) return null;
  const row = await queryOne<{ id: string }>(
    `select d.id from artist_deliveries d
      where d.token = $1
        and exists (select 1 from artist_clicks c where c.delivery_id = d.id
                     and c.created_at > now() - interval '${CHAT_WINDOW_DAYS} days')`,
    [token],
  );
  return row?.id ?? null;
}

export async function issueReport(issueId: string): Promise<IssueReport> {
  return (await queryOne<IssueReport>(
    `select
       (select count(*) from artist_deliveries d where d.issue_id = $1 and d.status <> 'bounced')::int as deliveries,
       (select count(distinct c.delivery_id) from artist_clicks c join artist_deliveries d on d.id = c.delivery_id where d.issue_id = $1)::int as clicks,
       (select count(*) from artist_subscribers a where a.unsubscribed_from = $1)::int as unsubscribes,
       (select count(*) from artist_deliveries d where d.issue_id = $1 and d.status = 'complained')::int as complaints,
       (select count(*) from threads t join artist_deliveries d on d.id = t.source_artist_delivery_id where d.issue_id = $1)::int as chats`,
    [issueId],
  ))!;
}

/** Called by the mail webhook after a complaint on an artist issue. */
export async function checkComplaints(deliveryId: string) {
  await query(
    `update storefronts s set newsletter_paused_at = coalesce(s.newsletter_paused_at, now())
       from artist_issues i, artist_deliveries d
      where d.id = $1 and i.id = d.issue_id and s.id = i.storefront_id
        and (select count(*) filter (where status = 'complained')::float / greatest(count(*), 1)
               from artist_deliveries where issue_id = i.id) >= $2`,
    [deliveryId, COMPLAINT_PAUSE],
  );
}

/** Subscriber count and 8 weeks of growth (F-27). Counts only. */
export async function subscriberStats(storefrontId: string) {
  const count = (await queryOne<{ n: number }>(
    "select count(*)::int as n from artist_subscribers where storefront_id = $1 and status = 'active'",
    [storefrontId],
  ))!.n;
  const growth = await query<{ week: string; joined: number; left: number }>(
    `with weeks as (
       select generate_series(date_trunc('week', now() at time zone 'Asia/Kolkata') - interval '7 weeks',
                              date_trunc('week', now() at time zone 'Asia/Kolkata'), interval '1 week') as w)
     select to_char(w, 'YYYY-MM-DD') as week,
            (select count(*) from artist_subscribers a where a.storefront_id = $1 and a.confirmed_at is not null
               and a.confirmed_at at time zone 'Asia/Kolkata' >= w and a.confirmed_at at time zone 'Asia/Kolkata' < w + interval '1 week')::int as joined,
            (select count(*) from artist_subscribers a where a.storefront_id = $1 and a.unsubscribed_at is not null
               and a.unsubscribed_at at time zone 'Asia/Kolkata' >= w and a.unsubscribed_at at time zone 'Asia/Kolkata' < w + interval '1 week')::int as "left"
       from weeks order by w`,
    [storefrontId],
  );
  return { count, growth };
}
