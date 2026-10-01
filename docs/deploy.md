# Deploying CraftGali

Two Coolify applications, both built from the repository root, on two
hostnames under one domain.

| | web | api |
|---|---|---|
| Dockerfile | `/Dockerfile` | `/Dockerfile.api` |
| Base directory | `/` (repo root) | `/` (repo root) |
| Port | `3000` | `3001` |
| Hostname (example) | `craftgali.com` | `api.craftgali.com` |

The build context has to be the repo root because both apps depend on
`packages/shared`, which sits beside them in the npm workspace.

Deploy the **API first** on any change that touches the contract: the web
app calls it, not the other way round.

## Environment — API

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Neon pooler endpoint. Keep `sslmode=require`. |
| `DATABASE_URL_DIRECT` | only if not Neon | Chat uses `LISTEN/NOTIFY`, which PgBouncer drops. Derived by removing `-pooler` from `DATABASE_URL` by default. |
| `AUTH_SECRET` | yes | **Same value on both apps.** `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `WEB_ORIGIN` | yes | `https://craftgali.com`. Comma-separate several. Allowed through CORS with credentials; the first builds reset links. |
| `INTERNAL_API_KEY` | yes in production | **Same value on both apps.** Lets the web server state the end user's IP for rate limiting. |
| `RESEND_API_KEY`, `MAIL_FROM` | for reset | Without them, reset links go to the container log. |
| `R2_BUCKET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | yes in production | Cloudflare R2 for photographs. All four or none; none stores pictures in Postgres. Token needs Object Read & Write on the one bucket. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | recommended | Rate limiting in Redis. Unset, every attempt is a row in `auth_attempts`. If Redis is unreachable the limiter falls back to Postgres rather than letting attempts through. |
| `MEDIA_PUBLIC_URL` | recommended | The bucket's custom domain, `https://media.craftgali.com`. Picture URLs then 301 there and the API never carries image bytes. |

## Environment — web

| Variable | Required | Notes |
|---|---|---|
| `API_URL` | yes | Where **this server** reaches the API. Coolify's internal hostname is fine and faster than going round through Cloudflare. |
| `NEXT_PUBLIC_API_URL` | recommended | Where the **browser** reaches the API: `https://api.craftgali.com`. **Build argument**, not a secret. Unset, pictures and the chat stream go through the web server's proxy routes. |
| `COOKIE_DOMAIN` | recommended | `.craftgali.com`. Lets the session cookie reach the API so the chat stream opens directly. Unset, the stream is proxied. |
| `AUTH_SECRET` | yes | Same as the API's. |
| `SITE_ORIGIN` | yes | `https://craftgali.com`. Drives the cookie's `Secure` flag. |
| `INTERNAL_API_KEY` | yes in production | Same as the API's. |
| `SERVER_ACTION_ORIGINS` | only if needed | See below. |

No secret is needed at build time on either image. `NEXT_PUBLIC_API_URL` is
the one build argument, and it is public by nature.

## Cloudflare cache rule — API host

Cloudflare does not cache JSON on its own. One Cache Rule on the API's zone
makes the anonymous catalogue reads edge-cacheable:

- **When:** hostname equals `api.craftgali.com` **and** URI path starts with `/v1/public/`
- **Then:** Eligible for cache; Edge TTL: *use cache-control header if present*; Browser TTL: *respect origin*

The API sends `s-maxage=60, stale-while-revalidate=300` on those answers and
`private, no-store` on everything else. Nothing under `/v1/public/` reads a
session, so no bypass condition is needed: the same URL is the same answer
for everyone. Pictures (`/v1/photos/*`, `/v1/media/*`) carry a year-long
`immutable` header and are cached by Cloudflare's defaults when they are
served as images; when they are redirects to `MEDIA_PUBLIC_URL`, the bucket
domain is what gets cached.

## Migrations

The API container's entrypoint applies `apps/api/migrations/*.sql` before
starting the server, so it is impossible to ship an API that expects a
column the database does not have. They are idempotent and take an advisory
lock, so several replicas starting together is safe. The web container runs
none.

To watch it, read the API container log on first boot: `skip`/`apply` per
file, then `migrate: up to date`.

## Local development

```
npm install                       # once, at the repo root
cp apps/api/.env.example apps/api/.env.local     # fill in DATABASE_URL, AUTH_SECRET
cp apps/web/.env.example apps/web/.env.local     # same AUTH_SECRET
npm run migrate                   # applies the schema
npm run seed                      # accounts you can sign in as
npm run dev:api                   # :3001
npm run dev:web                   # :3000
```

`infra/docker-compose.yml` runs Postgres and both images together for
checking the containers, not for day-to-day work.

## If sign-in fails with "Invalid Server Actions request"

Next refuses a server action whose `origin` header does not match the host
it was forwarded under. Traefik normally forwards `x-forwarded-host`
correctly; if it does not, every form on the site fails. Set

    SERVER_ACTION_ORIGINS=craftgali.com,www.craftgali.com

on the web app. Host names only, no scheme.

## If the chat shows "Reconnecting…" forever

The browser could not open the stream. Check, in order: `NEXT_PUBLIC_API_URL`
was set **at build time**; `COOKIE_DOMAIN` is the shared parent domain;
`WEB_ORIGIN` on the API lists the web app's exact origin (scheme included).
Unset the first two and the stream falls back to the web server's proxy,
which needs none of that.

## Known limits

**Photographs go to R2 when it is configured**, and to Postgres when it is
not. To move pictures uploaded before R2 was set up, run once, from
`apps/api`, with the R2 variables and the live `DATABASE_URL` in
`.env.local`:

    npm run media:move

It is resumable and leaves every picture servable throughout. Run
`vacuum full listing_photos; vacuum full storefront_media;` afterwards to
give the space back.

**Mail has no provider until `RESEND_API_KEY` is set.** Password reset
degrades to a log line rather than an error.

**Google sign-in, offers and billing do not exist yet.**
