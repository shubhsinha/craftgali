# CraftGali — Architecture

What is running, what will break first as it grows, and what to change in
which order. Written 2026-09-24 after the split into a separately hosted
frontend and backend; updated 2026-10-01 for the web app on Cloudflare
Workers, pictures in R2, Redis rate limiting and edge-cached public reads.

## What is running

Two services, a database, a bucket and a counter. The web app runs on
Cloudflare's edge; the API is a container. Each has its own hostname and
scales on its own.

```
browser ── craftgali.com        Cloudflare Worker: Next.js 15 SSR via OpenNext  (apps/web)
   │                                │  server-side fetch, bearer token
   │                                ▼
   ├────── api.craftgali.com    Cloudflare edge cache (/v1/public/* only)
   │                                │
   │                            Node + Hono on Coolify, N replicas              (apps/api)
   │                                ├── Neon Postgres (pooler + one LISTEN session per replica)
   │                                ├── Upstash Redis (rate limits, REST)
   │                                └── R2 (photographs)
   └────── media.craftgali.com  R2 public bucket — <img> lands here via a 301
```

- **apps/web** renders pages and owns the session cookie. It holds no
  database credentials and has no `pg` dependency. Every page makes one call
  to the API for what it needs, with the viewer's cookie turned into a bearer
  header. Server actions are thin: they forward the form to the API and turn
  the answer into the sentence beside the field.
- **apps/api** owns the schema, the migrations, every rule, every query, the
  rate limiter, mail, pictures and the chat socket. It is stateless apart
  from one Postgres LISTEN session per replica for chat.
- **packages/shared** is what both import: the types, the wire contract
  (`contracts.ts`), the city table, skins, handle rules, plan limits and the
  interface configuration (`ui-config.ts`). No I/O, no dependencies. Every
  piece, shop and figure a page shows comes from the database.

Every page is still server-rendered on demand, now in whichever Cloudflare
location is nearest the visitor. The browser touches the API directly for
exactly two things: pictures (`/v1/photos`, `/v1/media`, which 301 to the
bucket) and the chat WebSocket (`/v1/ws`). Everything else goes through the
web server.

## Live chat

One WebSocket per signed-in browser, straight to the API (`apps/api/src/
routes/socket.ts` documents the frames). A browser cannot put a header on a
WebSocket, so the page first asks the web server for a ticket — a 60-second
token typed `ws`, minted with the user's session (`POST /v1/ws/ticket`) — and
connects with `?ticket=`. The upgrade also checks `Origin` against
`WEB_ORIGIN`. A typed token is refused as a session, so a leaked ticket is
worth one minute of chat and nothing else. Sending works over the socket or
over `POST /v1/threads/:id/messages`; both go through the same checks, and a
Postgres trigger NOTIFYs every replica, which pushes the row to each socket
subscribed to that thread.

For a visitor with no session, the web server reads the catalogue from
`/v1/public/*` — the same answers, from a prefix where the API never reads a
session, so Cloudflare caches them for a minute and most signed-out page
views never reach the API or Postgres. A signed-in viewer always reads
`/v1/*`, which is `private, no-store`.

## Auth across two hosts

The API mints a signed token (HS256, 30 days, carrying the user's
`session_version` so a password change revokes it). The web server stores it
in the `cg_session` cookie and sends it back as `Authorization: Bearer` on
every call. The API re-reads the user row on every call, so a revoked
session or a role change takes effect at once.

The cookie is set on the shared parent domain (`COOKIE_DOMAIN=.craftgali.com`)
so the browser also sends it to the API — which honours it **on GET only**.
A write with only a cookie is refused. That is the whole CSRF story: the
cookie can fetch a picture, and nothing else. Writes only
ever arrive with a header, which a hostile page cannot set.

The web app's edge middleware verifies the token's signature with the same
`AUTH_SECRET` before a private page renders, so it fails closed without a
round-trip; the API remains the authority on whether the session is live.

If the two hosts cannot share a domain, leave `COOKIE_DOMAIN` unset: the
web server then proxies the pictures through its own `/api/*` routes with the
bearer header. Chat does not need the cookie: it uses the ticket.

## Bottlenecks, in the order they bite

Done on 2026-10-01: pictures moved to R2 (`apps/api/src/storage.ts`; run
`npm run media:move` once to empty the bytea columns), rate limiting moved
to Upstash Redis with Postgres as the fallback (`apps/api/src/ratelimit.ts`),
anonymous catalogue reads made edge-cacheable (`/v1/public/*`), and the web
app moved to Cloudflare Workers. What remains:

### 1. Chat fan-out — bites when replicas multiply

Each API replica holds one LISTEN session and fans notifications out in
memory. NOTIFY reaches every session, so this is correct across replicas
with no extra infrastructure. It is one Postgres connection per replica,
which is fine until there are dozens; Redis pub/sub, or a Durable Object per
thread, is the step after that.

### 2. The feed is a query per page view for signed-in buyers

Signed-in reads are not cached, and the feed filters by city and radius in
Postgres. When the pooler shows contention, a Neon read replica for the
`catalogue` routes is the next step; the signed-in feed can also be split
into a cacheable public page plus a small per-viewer `saved` lookup.

### 3. More instances — a slider now

The web tier scales on its own. The API is stateless; its pool is small
(`max: 8`) so Neon's pooler absorbs the fan-out, and migrations take an
advisory lock so replicas can start together.

## What to do, in order

| # | Change | Why now | Effort |
|---|---|---|---|
| 1 | Load-test (below) and record the numbers | Every later step needs a baseline | an hour |
| 2 | Second API replica | Once p95 on `/v1/feed` climbs | a slider |
| 3 | Neon read replica for the catalogue routes | Only when the pooler shows contention | a day |
| 4 | Chat fan-out on Redis pub/sub or Durable Objects | Only at dozens of replicas | a few days |

## Load-testing before believing any of this

Before and after each step, run k6 or autocannon against `/discover`,
`/artist/anaya` and `/listing/<real id>` on the web host, and
`/v1/feed`, `/v1/storefronts/anaya/page` on the API host, from a machine in
India. Record p50/p95 TTFB and requests-per-second at the point errors
begin. Without those numbers every claim here is a guess.


## Background sweep

Every API replica runs one timer a minute (`apps/api/src/server.ts`). Each job claims its rows in the same statement that changes them (`FOR UPDATE SKIP LOCKED` or a conditional `UPDATE … RETURNING`), so running several replicas never sends twice:

- settle auctions that have ended;
- draft each `NEWSLETTER_CITIES` city's weekly edition, and send approved editions that are due;
- send artist newsletter issues that are due (skipping paused shops and suspended artists);
- remind artists whose community has been quiet for 30 days (once).

Staff are users with `users.staff = true`, set by hand. They see `/staff/newsletter`, `/staff/issues` and `/staff/reports`.
