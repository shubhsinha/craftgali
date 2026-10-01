# CraftGali — Architecture

What is running, what will break first as it grows, and what to change in
which order. Written against the code as of 2026-09-24, after the split into
a separately hosted frontend and backend.

## What is running

Two services and a database. Each service is its own image, its own Coolify
application, its own hostname, and scales on its own.

```
browser ── Cloudflare ── craftgali.com      Next.js 14, server-rendered   (apps/web)
                │                               │  server-side calls, bearer token
                └────── api.craftgali.com   Node + Hono, N replicas       (apps/api)
                                                │
                                            Neon Postgres (pooler + one direct session per replica)
```

- **apps/web** renders pages and owns the session cookie. It holds no
  database credentials and has no `pg` dependency. Every page makes one call
  to the API for what it needs, with the viewer's cookie turned into a bearer
  header. Server actions are thin: they forward the form to the API and turn
  the answer into the sentence beside the field.
- **apps/api** owns the schema, the migrations, every rule, every query, the
  rate limiter, mail, pictures and the chat stream. It is stateless apart
  from one Postgres LISTEN session per replica for chat.
- **packages/shared** is what both import: the types, the wire contract
  (`contracts.ts`), the city table, skins, handle rules, plan limits and the
  seeded design content. No I/O, no dependencies.

Every page is still server-rendered on demand. The browser touches the API
directly for exactly two things: pictures (`/v1/photos`, `/v1/media`) and
the chat stream (`/v1/threads/:id/stream`). Everything else goes through the
web server.

## Auth across two hosts

The API mints a signed token (HS256, 30 days, carrying the user's
`session_version` so a password change revokes it). The web server stores it
in the `cg_session` cookie and sends it back as `Authorization: Bearer` on
every call. The API re-reads the user row on every call, so a revoked
session or a role change takes effect at once.

The cookie is set on the shared parent domain (`COOKIE_DOMAIN=.craftgali.com`)
so the browser also sends it to the API — which honours it **on GET only**.
A write with only a cookie is refused. That is the whole CSRF story: the
cookie can open a stream and fetch a picture, and nothing else. Writes only
ever arrive with a header, which a hostile page cannot set.

The web app's edge middleware verifies the token's signature with the same
`AUTH_SECRET` before a private page renders, so it fails closed without a
round-trip; the API remains the authority on whether the session is live.

If the two hosts cannot share a domain, leave `COOKIE_DOMAIN` unset: the
web server then proxies the stream and the pictures through its own
`/api/*` routes with the bearer header. Slower, but it works anywhere.

## Bottlenecks, in the order they bite

### 1. Photos in Postgres — bites at ~hundreds of users

Every picture is a `SELECT bytes FROM listing_photos` served from the API.
The split moved that load off the web container, and Cloudflare in front of
`api.craftgali.com` will cache them (they are immutable per id, `max-age` a
year), so the API only serves each picture once per edge. That buys time; it
does not fix it. **Move to Cloudflare R2.** The URL shape stays; the handler
in `apps/api/src/routes/media.ts` becomes a redirect. Half a day.

### 2. Nothing is cached — bites at the same time

Every public page is rendered fresh per request. Two layers, in order:

- **Cloudflare cache rules** for `/artist/*` and `/listing/*` on the web
  host with a short TTL, bypassing when `cg_session` is present. Signed-out
  traffic — most of it — then never reaches either container.
- **API response caching.** `/v1/storefronts/:handle/page` and
  `/v1/listings/:id/page` for an anonymous caller are pure functions of the
  database. A `Cache-Control: s-maxage=60` on those when there is no bearer
  header, plus the same Cloudflare rules on the API host, lets the web server
  render a hot page without touching Postgres.

### 3. Rate limiting writes a row per attempt — bites at thousands

`auth_attempts` is a table. It is written on every sign-in, save, follow and
upload. At real scale this is a Redis `INCR` with a TTL. The interface in
`apps/api/src/ratelimit.ts` does not change when it is.

### 4. Chat fan-out — bites when replicas multiply

Each API replica holds one LISTEN session and fans notifications out in
memory. NOTIFY reaches every session, so this is correct across replicas
with no extra infrastructure. It is one Postgres connection per replica,
which is fine until there are dozens; Redis pub/sub is the step after that.

### 5. More instances — a slider now

Both services are stateless. The API pool is small (`max: 8`) so Neon's
pooler absorbs the fan-out. Migrations take an advisory lock, so replicas
can start together. Scale the API first: it does all the work, and the web
server is mostly waiting on it.

## What to do, in order

| # | Change | Why now | Effort |
|---|---|---|---|
| 1 | Cloudflare cache rules on both hosts | Signed-out traffic stops reaching the containers | an hour |
| 2 | Cloudflare R2 for photos, covers, avatars | Everything else is bounded by this | half a day |
| 3 | `s-maxage` on anonymous page endpoints | Turns a hot storefront into an edge hit | an hour |
| 4 | Redis (Upstash) for rate limiting | One connection, not one row per attempt | half a day |
| 5 | Second API replica | Only after 1–4 | a slider |
| 6 | Neon read replica for the feed | Only when the pooler shows contention | a day |

## Load-testing before believing any of this

Before and after each step, run k6 or autocannon against `/discover`,
`/artist/anaya` and `/listing/<real id>` on the web host, and
`/v1/feed`, `/v1/storefronts/anaya/page` on the API host, from a machine in
India. Record p50/p95 TTFB and requests-per-second at the point errors
begin. Without those numbers every claim here is a guess.
