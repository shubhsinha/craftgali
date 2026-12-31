import { randomBytes } from "node:crypto";
import { cityBySlug, distanceKm } from "@craftgali/shared/cities";
import { NEWSLETTER_CONSENT_TEXT, type NewsletterInterest } from "@craftgali/shared/newsletter";
import type { ArchivedEditionView, EditionReport, EditionView } from "@craftgali/shared/contracts";
import { query, queryOne, transaction } from "../db";
import { siteOrigin } from "../env";
import { bad, conflict, notFound, UUID } from "../errors";
import { deliver } from "../mail";
import { lookupPincode } from "./places";
import { spotlightFor } from "./spotlight";
import { checkComplaints } from "./issues";

/**
 * Craftgali's weekly local newsletter (PRD F-10 to F-14, migration 0013).
 *
 * One edition per area (a city) per week. The system drafts it; a staff
 * editor reviews, swaps items, writes the intro and approves it with a send
 * time; a sweep sends it. Each reader gets the edition's pieces nearest them:
 * within 10 miles, widened to 25 if that gives fewer than 6, skipped if 25
 * still does. Nothing is ever sent to an unconfirmed or suppressed address.
 */

const NEAR_KM = 16.1; // 10 miles
const WIDE_KM = 40.2; // 25 miles
const MIN_ITEMS = 6;
const MAX_ITEMS = 10;
const PER_ARTIST = 2;
const NEW_DAYS = 7;
const FAIR_WEEKS = 12;
const CHAT_WINDOW_DAYS = 7;

const WEEK = `(date_trunc('week', now() at time zone 'Asia/Kolkata'))::date`;

export const secret = () => randomBytes(24).toString("base64url");
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ---------------------------------------------------------- subscribers --- */

export interface SubscribeInput {
  email: string;
  pincode: string;
  interests: string[];
  consent: unknown;
  adult: unknown;
  source: string;
}

function cleanInterests(values: string[]): NewsletterInterest[] {
  return [...new Set(values.filter((v): v is NewsletterInterest => v === "art" || v === "decor"))];
}

/**
 * F-10. The answer never says whether the address was already known, and an
 * address that asked to stop all Craftgali email gets nothing at all.
 */
export async function subscribe(input: SubscribeInput) {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 200) throw bad("Enter a real email address.", "email");
  const place = lookupPincode(input.pincode);
  if (!place) throw bad("We don't know that pincode. Check the six digits.", "pincode");
  const interests = cleanInterests(input.interests);
  if (!interests.length) throw bad("Pick at least one: art or decor.", "interests");
  if (input.consent !== true) throw bad("Tick the box to say yes to the weekly email.", "consent");
  if (input.adult !== true) throw bad("The newsletter is for readers 18 or older.", "adult");

  if (await queryOne("select 1 from email_suppressions where email = $1", [email])) return;

  const existing = await queryOne<{ status: string }>("select status from newsletter_subscribers where email = $1", [email]);
  if (existing?.status === "active") return;

  const confirmToken = secret();
  const source = input.source.slice(0, 60) || "web";
  await query(
    `insert into newsletter_subscribers
       (email, pincode, city_slug, lat, lng, interests, token, confirm_token, consent_source, consent_text, adult_confirmed)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)
     on conflict (email) do update
        set pincode = excluded.pincode, city_slug = excluded.city_slug, lat = excluded.lat, lng = excluded.lng,
            interests = excluded.interests, confirm_token = excluded.confirm_token, status = 'pending',
            consent_source = excluded.consent_source, consent_text = excluded.consent_text,
            created_at = now(), confirmed_at = null, unsubscribed_at = null, unsubscribed_from = null`,
    [email, place.pincode, place.citySlug, place.lat, place.lng, interests, secret(), confirmToken, source, NEWSLETTER_CONSENT_TEXT],
  );

  const link = `${siteOrigin()}/newsletter/confirm/${confirmToken}`;
  await deliver({
    to: email,
    subject: "Confirm your Craftgali weekly email",
    text: [
      "Someone, hopefully you, asked for Craftgali's weekly email of new handmade pieces near you.",
      "",
      `Confirm here: ${link}`,
      "",
      "If it wasn't you, ignore this. Nothing more will be sent.",
    ].join("\n"),
  });
}

export async function confirm(token: string) {
  const row = await queryOne(
    `update newsletter_subscribers set status = 'active', confirmed_at = now(), confirm_token = null
      where confirm_token = $1 and status = 'pending' returning id`,
    [token],
  );
  if (!row) throw notFound("That link has expired or was already used.");
}

function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 1)}•••@${domain}`;
}

export async function preferences(token: string) {
  const row = await queryOne<{ email: string; pincode: string; interests: string[]; status: string }>(
    "select email, pincode, interests, status from newsletter_subscribers where token = $1",
    [token],
  );
  if (!row) throw notFound("That link isn't valid.");
  return { emailHint: maskEmail(row.email), pincode: row.pincode, interests: row.interests, status: row.status };
}

export async function updatePreferences(token: string, pincode: string, interests: string[]) {
  const place = lookupPincode(pincode);
  if (!place) throw bad("We don't know that pincode. Check the six digits.", "pincode");
  const clean = cleanInterests(interests);
  if (!clean.length) throw bad("Pick at least one: art or decor.", "interests");
  const row = await queryOne(
    `update newsletter_subscribers set pincode = $2, city_slug = $3, lat = $4, lng = $5, interests = $6
      where token = $1 returning id`,
    [token, place.pincode, place.citySlug, place.lat, place.lng, clean],
  );
  if (!row) throw notFound("That link isn't valid.");
}

/** F-13: one click, effective at once — so always before the next send. */
export async function unsubscribe(token: string, editionId?: string) {
  const row = await queryOne(
    `update newsletter_subscribers
        set status = 'unsubscribed', unsubscribed_at = coalesce(unsubscribed_at, now()),
            unsubscribed_from = coalesce(unsubscribed_from, $2::uuid)
      where token = $1 returning id`,
    [token, editionId && UUID.test(editionId) ? editionId : null],
  );
  if (!row) throw notFound("That link isn't valid.");
}

/**
 * F-13 "stop all Craftgali email": suppresses the address for every list,
 * the weekly email and every artist's newsletter. The token may come from
 * either kind of email.
 */
export async function stopAll(token: string) {
  const row = await queryOne<{ email: string }>(
    `select email from newsletter_subscribers where token = $1
     union all select email from artist_subscribers where token = $1 limit 1`,
    [token],
  );
  if (!row) throw notFound("That link isn't valid.");
  await query("insert into email_suppressions (email, reason) values ($1, 'stop-all') on conflict do nothing", [row.email]);
  for (const table of ["newsletter_subscribers", "artist_subscribers"]) {
    await query(
      `update ${table} set status = 'unsubscribed', unsubscribed_at = coalesce(unsubscribed_at, now()) where email = $1 and status <> 'unsubscribed'`,
      [row.email],
    );
  }
}

/* ------------------------------------------------------------- editions --- */

interface PoolRow {
  id: string;
  title: string;
  priceInr: number;
  stream: NewsletterInterest;
  status: string;
  photoIds: string[];
  handle: string;
  shopName: string;
  storefrontId: string;
  neighbourhood: string;
  lat: number;
  lng: number;
}

const POOL_SELECT = `
  select l.id, l.title, l.price_inr as "priceInr", l.stream, l.status,
         coalesce((select array_agg(p.id::text order by p.position, p.created_at)
                     from listing_photos p where p.listing_id = l.id), '{}') as "photoIds",
         s.handle, s.name as "shopName", s.id as "storefrontId", s.pickup_neighborhood as neighbourhood, s.lat, s.lng
    from listings l join storefronts s on s.id = l.storefront_id`;

const nearCity = (lat: string, lng: string) => `(6371 * 2 * asin(sqrt(
    power(sin(radians(s.lat - ${lat}) / 2), 2)
  + cos(radians(${lat})) * cos(radians(s.lat)) * power(sin(radians(s.lng - ${lng}) / 2), 2)))) <= ${WIDE_KM}`;

function cityOrThrow(slug: string) {
  const city = cityBySlug(slug);
  if (!city) throw bad("Pick a city.", "city");
  return city;
}

/** The week's candidates: new live pieces within 25 miles, at most 2 per artist. */
async function buildPool(citySlug: string) {
  const city = cityOrThrow(citySlug);
  const rows = await query<PoolRow>(
    `${POOL_SELECT}
      where l.status = 'live' and s.status = 'active'
        and l.created_at > now() - interval '${NEW_DAYS} days'
        and ${nearCity("$1", "$2")}
      order by l.created_at desc limit 200`,
    [city.lat, city.lng],
  );
  const perShop = new Map<string, number>();
  return rows.filter((row) => {
    const n = perShop.get(row.storefrontId) ?? 0;
    if (n >= PER_ARTIST) return false;
    perShop.set(row.storefrontId, n + 1);
    return true;
  });
}

/** Drafts this week's edition for a city, if there isn't one. Returns its id. */
export async function draftEdition(citySlug: string): Promise<{ id: string; created: boolean }> {
  const existing = await queryOne<{ id: string }>(
    `select id from newsletter_editions where city_slug = $1 and week_of = ${WEEK}`,
    [citySlug],
  );
  if (existing) return { id: existing.id, created: false };

  const pool = await buildPool(citySlug);
  const spotlight = await spotlightFor(citySlug);
  const skipped = pool.length < MIN_ITEMS;
  const row = await queryOne<{ id: string }>(
    `insert into newsletter_editions (city_slug, week_of, status, spotlight_storefront_id, listing_ids, skip_reason)
     values ($1, ${WEEK}, $2, $3, $4, $5)
     on conflict (city_slug, week_of) do nothing returning id`,
    [
      citySlug,
      skipped ? "skipped" : "draft",
      spotlight?.studio.id ?? null,
      pool.map((p) => p.id),
      skipped ? `Fewer than ${MIN_ITEMS} new pieces within 25 miles this week (${pool.length}).` : null,
    ],
  );
  if (row) return { id: row.id, created: true };
  return draftEdition(citySlug);
}

/** The scheduled job: every pilot city gets its draft once a week. */
export async function draftWeeklyEditions(cities: string[]) {
  let created = 0;
  for (const slug of cities) if (cityBySlug(slug) && (await draftEdition(slug)).created) created++;
  return created;
}

interface EditionRow {
  id: string;
  citySlug: string;
  weekOf: string;
  status: EditionView["status"];
  intro: string;
  skipReason: string | null;
  sendAt: string | null;
  approvedAt: string | null;
  spotlightId: string | null;
  listingIds: string[];
}

async function editionRow(id: string) {
  if (!UUID.test(id)) return null;
  return queryOne<EditionRow>(
    `select id, city_slug as "citySlug", to_char(week_of, 'YYYY-MM-DD') as "weekOf", status, intro,
            skip_reason as "skipReason", send_at as "sendAt", approved_at as "approvedAt",
            spotlight_storefront_id as "spotlightId", listing_ids as "listingIds"
       from newsletter_editions where id = $1`,
    [id],
  );
}

async function poolRows(ids: string[], liveOnly: boolean) {
  if (!ids.length) return [];
  const rows = await query<PoolRow>(
    `${POOL_SELECT} where l.id = any($1::uuid[]) ${liveOnly ? "and l.status = 'live' and s.status = 'active'" : ""}`,
    [ids],
  );
  const order = new Map(ids.map((id, i) => [id, i]));
  return rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

export async function editionView(id: string): Promise<EditionView> {
  const row = await editionRow(id);
  if (!row) throw notFound("No such edition.");
  const listings = await poolRows(row.listingIds, false);
  const spotlight = row.spotlightId
    ? await queryOne<{ handle: string; name: string }>("select handle, name from storefronts where id = $1", [row.spotlightId])
    : null;
  return {
    id: row.id,
    city: row.citySlug,
    cityName: cityBySlug(row.citySlug)?.name ?? row.citySlug,
    weekOf: row.weekOf,
    status: row.status,
    intro: row.intro,
    skipReason: row.skipReason,
    sendAt: row.sendAt,
    approvedAt: row.approvedAt,
    spotlight,
    listings: listings.map((l) => ({
      id: l.id,
      title: l.title,
      priceInr: l.priceInr,
      stream: l.stream,
      status: l.status,
      photoId: l.photoIds[0] ?? null,
      shopName: l.shopName,
      handle: l.handle,
      neighbourhood: l.neighbourhood,
    })),
  };
}

export async function listEditions() {
  return query<{ id: string; city: string; weekOf: string; status: string; pieces: number; sendAt: string | null }>(
    `select id, city_slug as city, to_char(week_of, 'YYYY-MM-DD') as "weekOf", status,
            cardinality(listing_ids) as pieces, send_at as "sendAt"
       from newsletter_editions order by week_of desc, city_slug limit 100`,
  );
}

/** Fair exposure: no spotlight in this city's other editions or F-09 picks within 12 weeks. */
/* F-15: past editions as public pages. Only what any reader saw; no tokens. */
export async function archiveList(city: string | null) {
  return query<{ id: string; city: string; weekOf: string; sentAt: string }>(
    `select id, city_slug as city, to_char(week_of, 'YYYY-MM-DD') as "weekOf", sent_at as "sentAt"
       from newsletter_editions
      where status = 'sent' and ($1::text is null or city_slug = $1)
      order by week_of desc, city_slug limit 60`,
    [city],
  );
}

export async function archivedEdition(id: string): Promise<ArchivedEditionView> {
  const row = await editionRow(id);
  if (!row || row.status !== "sent") throw notFound("No such edition.");
  const view = await editionView(id);
  return {
    id: view.id,
    city: view.city,
    cityName: view.cityName,
    weekOf: view.weekOf,
    subject: `New near you in ${view.cityName} · week of ${view.weekOf}`,
    intro: view.intro,
    spotlight: view.spotlight,
    listings: view.listings.map(({ id, title, priceInr, status, photoId, shopName, handle, neighbourhood }) => ({
      id, title, priceInr, status, photoId, shopName, handle, neighbourhood,
    })),
  };
}

async function spotlitRecently(storefrontId: string, editionId: string) {
  return Boolean(
    await queryOne(
      `select 1 from spotlights where storefront_id = $1
          and week_of > ${WEEK} - ${FAIR_WEEKS * 7} and week_of <> ${WEEK}
       union all
       select 1 from newsletter_editions where spotlight_storefront_id = $1 and id <> $2
          and week_of > ${WEEK} - ${FAIR_WEEKS * 7}
       limit 1`,
      [storefrontId, editionId],
    ),
  );
}

export interface EditionPatch {
  intro?: string;
  spotlight?: string;
  remove?: string[];
  add?: string[];
}

/**
 * F-12 edits. Any edit to a scheduled edition sends it back to draft: an
 * approval covers what was reviewed, not what came after.
 */
export async function patchEdition(id: string, patch: EditionPatch) {
  const row = await editionRow(id);
  if (!row) throw notFound("No such edition.");
  if (row.status !== "draft" && row.status !== "scheduled") throw conflict("This edition can no longer be changed.");
  const city = cityOrThrow(row.citySlug);

  let ids = row.listingIds.filter((x) => !(patch.remove ?? []).includes(x));
  for (const addId of patch.add ?? []) {
    if (!UUID.test(addId) || ids.includes(addId)) continue;
    const candidate = await queryOne<{ storefrontId: string }>(
      `select s.id as "storefrontId" from listings l join storefronts s on s.id = l.storefront_id
        where l.id = $1 and l.status = 'live' and s.status = 'active' and ${nearCity("$2", "$3")}`,
      [addId, city.lat, city.lng],
    );
    if (!candidate) throw bad("Only live pieces within 25 miles of the city can be added.", "add");
    const shopCount = (await poolRows(ids, false)).filter((p) => p.storefrontId === candidate.storefrontId).length;
    if (shopCount >= PER_ARTIST) throw bad(`An artist can have at most ${PER_ARTIST} pieces in an edition.`, "add");
    ids = [...ids, addId];
  }

  let spotlightId = row.spotlightId;
  if (patch.spotlight !== undefined) {
    const shop = await queryOne<{ id: string }>(
      `select s.id from storefronts s where s.handle = $1 and s.city_slug = $2 and s.status = 'active'
          and exists (select 1 from listings l where l.storefront_id = s.id and l.status = 'live')`,
      [patch.spotlight, row.citySlug],
    );
    if (!shop) throw bad("Pick an active shop in this city with something live.", "spotlight");
    if (await spotlitRecently(shop.id, id)) {
      throw bad(`That shop was a spotlight in the last ${FAIR_WEEKS} weeks.`, "spotlight");
    }
    spotlightId = shop.id;
  }

  const intro = patch.intro !== undefined ? patch.intro.slice(0, 2000) : row.intro;
  await query(
    `update newsletter_editions
        set intro = $2, listing_ids = $3, spotlight_storefront_id = $4,
            status = 'draft', approved_by = null, approved_at = null, send_at = null, updated_at = now()
      where id = $1`,
    [id, intro, ids, spotlightId],
  );
}

/** F-12 approval: the only way an edition ever becomes sendable. */
export async function scheduleEdition(id: string, staffId: string, sendAt: Date) {
  const row = await editionRow(id);
  if (!row) throw notFound("No such edition.");
  if (row.status !== "draft") throw conflict("Only a draft can be approved.");
  if (Number.isNaN(sendAt.getTime())) throw bad("Pick a send time.", "sendAt");
  if (!row.spotlightId) throw bad("Pick a spotlight first.", "spotlight");
  if ((await poolRows(row.listingIds, true)).length < MIN_ITEMS) {
    throw bad(`An edition needs at least ${MIN_ITEMS} live pieces.`, "listings");
  }
  await query(
    `update newsletter_editions set status = 'scheduled', approved_by = $2, approved_at = now(), send_at = $3, updated_at = now()
      where id = $1 and status = 'draft'`,
    [id, staffId, sendAt],
  );
}

export async function cancelEdition(id: string) {
  const row = await queryOne(
    `update newsletter_editions set status = 'draft', approved_by = null, approved_at = null, send_at = null, updated_at = now()
      where id = $1 and status = 'scheduled' returning id`,
    [id],
  );
  if (!row) throw conflict("Only a scheduled edition can be cancelled.");
}

/* -------------------------------------------------------------- sending --- */

/** The reader's pieces: nearest within 10 miles, else 25, else none. */
function pickFor(reader: { lat: number; lng: number; interests: string[] }, pool: PoolRow[]) {
  const wanted = pool
    .filter((p) => reader.interests.includes(p.stream))
    .map((p) => ({ p, km: distanceKm(reader, { lat: p.lat, lng: p.lng }) }))
    .sort((a, b) => a.km - b.km);
  for (const radius of [NEAR_KM, WIDE_KM]) {
    const within = wanted.filter((w) => w.km <= radius);
    if (within.length >= MIN_ITEMS) return within.slice(0, MAX_ITEMS).map((w) => w.p);
  }
  return null;
}

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

interface Rendered {
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
}

/** The single template. Readable with images off: every fact is in text too. */
function render(input: {
  cityName: string;
  weekOf: string;
  intro: string;
  spotlight: { handle: string; name: string } | null;
  items: PoolRow[];
  deliveryToken: string;
  readerToken: string;
  editionId: string;
}): Rendered {
  const site = siteOrigin();
  const link = (target: string) => `${site}/n/${input.deliveryToken}/${target}`;
  const manage = `${site}/newsletter/manage/${input.readerToken}`;
  const unsubscribeUrl = `${site}/newsletter/unsubscribe/${input.readerToken}?e=${input.editionId}`;
  const stop = `${site}/email/stop/${input.readerToken}`;
  const subject = `New near you in ${input.cityName} · week of ${input.weekOf}`;

  const text = [
    subject,
    "",
    input.intro,
    "",
    ...(input.spotlight ? [`Artist of the week: ${input.spotlight.name}`, link(`s/${input.spotlight.handle}`), ""] : []),
    ...input.items.flatMap((p) => [
      `${p.title} — ${rupees(p.priceInr)} · ${p.neighbourhood} · by ${p.shopName}`,
      link(`l/${p.id}`),
      "",
    ]),
    "Pay on handover, never in advance.",
    "",
    `Change your area or interests: ${manage}`,
    `Unsubscribe: ${unsubscribeUrl}`,
    `Stop all Craftgali email: ${stop}`,
  ].join("\n");

  const pieces = input.items
    .map(
      (p) => `<tr><td style="padding:8px 0">
  <a href="${esc(link(`l/${p.id}`))}"><img src="${esc(p.photoIds[0] ? `${site}/api/photos/${p.photoIds[0]}` : "")}" width="120" height="120" alt="${esc(`${p.title}, ${rupees(p.priceInr)}`)}" style="display:block;border-radius:8px"></a>
</td><td style="padding:8px 12px;vertical-align:top">
  <a href="${esc(link(`l/${p.id}`))}" style="font-weight:600">${esc(p.title)}</a><br>
  ${esc(rupees(p.priceInr))} · ${esc(p.neighbourhood)}<br>
  <span style="color:#555">by ${esc(p.shopName)}</span>
</td></tr>`,
    )
    .join("\n");

  const html = `<!doctype html><html lang="en"><body style="font-family:Georgia,serif;max-width:600px;margin:0 auto;padding:16px">
<h1 style="font-size:20px">${esc(subject)}</h1>
${input.intro ? `<p>${esc(input.intro)}</p>` : ""}
${input.spotlight ? `<h2 style="font-size:16px">Artist of the week</h2><p><a href="${esc(link(`s/${input.spotlight.handle}`))}">${esc(input.spotlight.name)}</a></p>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0">${pieces}</table>
<p>Pay on handover, never in advance.</p>
<p style="font-size:12px;color:#555"><a href="${esc(manage)}">Change your area or interests</a> · <a href="${esc(unsubscribeUrl)}">Unsubscribe</a> · <a href="${esc(stop)}">Stop all Craftgali email</a></p>
</body></html>`;

  return {
    subject,
    text,
    html,
    headers: {
      "List-Unsubscribe": `<${site}/api/newsletter/unsubscribe/${input.readerToken}?e=${input.editionId}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

async function spotlightOf(row: EditionRow) {
  return row.spotlightId
    ? queryOne<{ handle: string; name: string }>("select handle, name from storefronts where id = $1", [row.spotlightId])
    : null;
}

/** F-12 test send: to the editor alone, as a reader at the city centre would get it. */
export async function sendTest(id: string, to: string) {
  const row = await editionRow(id);
  if (!row) throw notFound("No such edition.");
  const city = cityOrThrow(row.citySlug);
  const pool = await poolRows(row.listingIds, true);
  const rendered = render({
    cityName: city.name,
    weekOf: row.weekOf,
    intro: row.intro,
    spotlight: await spotlightOf(row),
    items: pool.slice(0, MAX_ITEMS),
    deliveryToken: "test",
    readerToken: "test",
    editionId: row.id,
  });
  await deliver({ to, ...rendered, subject: `[Test] ${rendered.subject}` });
}

/** The sweep: sends every approved edition whose time has come. Returns emails sent. */
export async function sendDueEditions() {
  const due = await transaction(async (run) =>
    run<{ id: string }>(
      `update newsletter_editions set status = 'sending', updated_at = now()
        where id in (select id from newsletter_editions
                      where status = 'scheduled' and approved_at is not null and send_at <= now()
                      for update skip locked)
        returning id`,
    ),
  );

  let sent = 0;
  for (const { id } of due) {
    const row = (await editionRow(id))!;
    const city = cityOrThrow(row.citySlug);
    const pool = await poolRows(row.listingIds, true);
    const spotlight = await spotlightOf(row);
    const readers = await query<{ id: string; email: string; token: string; lat: number; lng: number; interests: string[] }>(
      `select s.id, s.email, s.token, s.lat, s.lng, s.interests
         from newsletter_subscribers s
        where s.city_slug = $1 and s.status = 'active' and s.confirmed_at is not null
          and not exists (select 1 from email_suppressions x where x.email = s.email)
          and not exists (select 1 from newsletter_deliveries d where d.edition_id = $2 and d.subscriber_id = s.id)`,
      [row.citySlug, id],
    );
    for (const reader of readers) {
      const items = pickFor(reader, pool);
      if (!items) continue;
      const token = secret();
      const inserted = await queryOne<{ id: string }>(
        `insert into newsletter_deliveries (edition_id, subscriber_id, token, listing_ids)
         values ($1, $2, $3, $4) on conflict (edition_id, subscriber_id) do nothing returning id`,
        [id, reader.id, token, items.map((i) => i.id)],
      );
      if (!inserted) continue;
      const providerId = await deliver({
        to: reader.email,
        ...render({ cityName: city.name, weekOf: row.weekOf, intro: row.intro, spotlight, items, deliveryToken: token, readerToken: reader.token, editionId: id }),
      });
      if (providerId) await query("update newsletter_deliveries set provider_id = $2 where id = $1", [inserted.id, providerId]);
      sent++;
    }
    await query("update newsletter_editions set status = 'sent', sent_at = now(), updated_at = now() where id = $1", [id]);
  }
  return sent;
}

/* ------------------------------------------------------ clicks, reports --- */

/**
 * A click from an email. Records it and says where to go: a live piece's
 * page, or — sold, archived or gone — its artist's storefront, never an error.
 */
export async function click(token: string, target: string): Promise<string> {
  const delivery = token.length > 10
    ? await queryOne<{ id: string }>("select id from newsletter_deliveries where token = $1", [token])
    : null;
  if (!delivery) return "/";
  await query("insert into newsletter_clicks (delivery_id, target) values ($1, $2)", [delivery.id, target.slice(0, 80)]);

  const [kind, value = ""] = target.split("/");
  if (kind === "l" && UUID.test(value)) {
    const piece = await queryOne<{ status: string; handle: string; shopActive: boolean }>(
      `select l.status, s.handle, s.status = 'active' as "shopActive"
         from listings l join storefronts s on s.id = l.storefront_id where l.id = $1`,
      [value],
    );
    if (piece?.status === "live" && piece.shopActive) return `/listing/${value}`;
    if (piece?.shopActive) return `/artist/${piece.handle}`;
    return "/";
  }
  if (kind === "s" && /^[a-z0-9-]{3,30}$/.test(value)) return `/artist/${value}`;
  return "/";
}

/** The delivery a Buy Now chat came from: one clicked within the last 7 days. */
export async function deliveryForChat(token: string) {
  if (!token || token.length < 10) return null;
  const row = await queryOne<{ id: string }>(
    `select d.id from newsletter_deliveries d
      where d.token = $1
        and exists (select 1 from newsletter_clicks c where c.delivery_id = d.id
                     and c.created_at > now() - interval '${CHAT_WINDOW_DAYS} days')`,
    [token],
  );
  return row?.id ?? null;
}

export async function editionReport(id: string): Promise<EditionReport> {
  if (!(await editionRow(id))) throw notFound("No such edition.");
  const row = await queryOne<EditionReport>(
    `select
       (select count(*) from newsletter_deliveries d where d.edition_id = $1 and d.status <> 'bounced')::int as deliveries,
       (select count(distinct c.delivery_id) from newsletter_clicks c
          join newsletter_deliveries d on d.id = c.delivery_id where d.edition_id = $1)::int as clicks,
       (select count(*) from newsletter_subscribers s where s.unsubscribed_from = $1)::int as unsubscribes,
       (select count(*) from newsletter_deliveries d where d.edition_id = $1 and d.status = 'complained')::int as complaints,
       (select count(*) from threads t join newsletter_deliveries d on d.id = t.source_delivery_id
          where d.edition_id = $1)::int as chats`,
    [id],
  );
  return row!;
}

/**
 * The mail provider's events (Resend's shape: { type, data: { email_id } }).
 * A complaint also stops all further newsletter mail to that reader.
 */
export async function mailEvent(type: string, providerId: string) {
  const status =
    type === "email.delivered" ? "delivered" : type === "email.bounced" ? "bounced" : type === "email.complained" ? "complained" : null;
  if (!status || !providerId) return;
  const row = await queryOne<{ subscriberId: string }>(
    `update newsletter_deliveries set status = $2
      where provider_id = $1 and (status <> 'complained')
      returning subscriber_id as "subscriberId"`,
    [providerId, status],
  );
  if (row && status === "complained") {
    await query(
      `update newsletter_subscribers set status = 'unsubscribed', unsubscribed_at = coalesce(unsubscribed_at, now())
        where id = $1`,
      [row.subscriberId],
    );
  }
  if (row) return;

  /* An artist's issue: a complaint unsubscribes the reader from that artist,
     and 0.3% complaints on the issue pause the artist's sending (F-26). */
  const artist = await queryOne<{ id: string; subscriberId: string }>(
    `update artist_deliveries set status = $2
      where provider_id = $1 and status <> 'complained'
      returning id, subscriber_id as "subscriberId"`,
    [providerId, status],
  );
  if (artist && status === "complained") {
    await query(
      "update artist_subscribers set status = 'unsubscribed', unsubscribed_at = coalesce(unsubscribed_at, now()) where id = $1",
      [artist.subscriberId],
    );
    await checkComplaints(artist.id);
  }
}
