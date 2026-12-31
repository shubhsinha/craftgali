# Deploying CraftGali

The web app is a Cloudflare Worker; the API is a Coolify application. Two
hostnames under one domain, both proxied by Cloudflare.

| | web | api |
|---|---|---|
| Runs on | Cloudflare Workers (OpenNext adapter) | Coolify, `/Dockerfile.api` |
| Deployed by | `.github/workflows/web-deploy.yml` on push to `main` | Coolify, from the repo root |
| Hostname (example) | `craftgali.com` | `api.craftgali.com` |
| Pictures | — | R2 bucket on `media.craftgali.com` |

The API's build context has to be the repo root because it depends on
`packages/shared`, which sits beside it in the npm workspace.
`/Dockerfile` still builds the web app as a Node container, for running it
anywhere other than Cloudflare.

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
| `RESEND_API_KEY`, `MAIL_FROM` | for any mail | Without them, every email (resets, newsletters, confirmations) goes to the container log and nothing is sent. Set SPF, DKIM and DMARC for the `MAIL_FROM` domain before the first newsletter. |
| `MAIL_WEBHOOK_SECRET` | for newsletter stats | Point the provider's webhook at `/v1/webhooks/mail/<secret>` so deliveries, bounces and spam complaints are counted (complaints can pause an artist's sending). |
| `NEWSLETTER_CITIES` | no | Comma-separated city slugs (e.g. `pune,nashik`). The API drafts each one's weekly edition by itself; editors still approve every send at `/staff/newsletter`. |
| `R2_BUCKET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | yes in production | Cloudflare R2 for photographs. All four or none; none stores pictures in Postgres. Token needs Object Read & Write on the one bucket. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | recommended | Rate limiting in Redis. Unset, every attempt is a row in `auth_attempts`. If Redis is unreachable the limiter falls back to Postgres rather than letting attempts through. |
| `MEDIA_PUBLIC_URL` | recommended | The bucket's custom domain, `https://media.craftgali.com`. Picture URLs then 301 there and the API never carries image bytes. |

## Environment — web

On Workers, the plain values are `vars` in `apps/web/wrangler.jsonc`; the
two secrets are set once on the Worker:

    cd apps/web
    npx wrangler secret put AUTH_SECRET
    npx wrangler secret put INTERNAL_API_KEY

`NEXT_PUBLIC_API_URL` is inlined at build time, so it is a GitHub Actions
variable read by the deploy workflow, not a Worker setting.

| Variable | Required | Notes |
|---|---|---|
| `API_URL` | yes | Where **this server** reaches the API. On Workers this must be the public `https://api.craftgali.com` — a Worker cannot reach a Coolify-internal hostname. In a container, the internal hostname is fine. |
| `NEXT_PUBLIC_API_URL` | recommended | Where the **browser** reaches the API: `https://api.craftgali.com`. **Build argument**, not a secret. Unset, pictures go through the web server's proxy routes and **live chat is off** (the browser must reach the API's WebSocket). |
| `COOKIE_DOMAIN` | optional | `.craftgali.com`. Lets the session cookie reach the API so pictures load directly. Unset, they are proxied. Chat does not use it. |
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

## Cloudflare Workers — first deploy of the web app

Once, by hand:

1. Put the domain on Cloudflare (if it is not already) and proxy
   `api.craftgali.com` through it (orange cloud).
2. Create an API token with **Workers Scripts: Edit** (and **Workers
   Routes: Edit** if you add a route). Save it, with the account id, as the
   repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and
   add the repository variable `NEXT_PUBLIC_API_URL`.
3. Check `vars` in `apps/web/wrangler.jsonc` match your hostnames, and
   uncomment the `routes` entry to serve the apex.
4. Run the workflow (Actions → Web deploy → Run workflow), then set the two
   secrets above with `wrangler secret put`. The Worker answers 500 on
   private pages until `AUTH_SECRET` is there.
5. Point the apex at the Worker (the custom-domain route does this) and
   retire the Coolify web application.

`npm run cf:preview` in `apps/web` runs the real Worker bundle locally in
`workerd`, reading `apps/web/.dev.vars` (gitignored) for its variables.

`npm run cf:deploy` refuses to run while `.env`/`.env.local` files exist in
the app or the repo root: the adapter bakes their values into the bundle.
Deploy from CI.

**Limits worth knowing.** A request body on Workers is capped at 100 MB on
Free and Pro plans; the largest the app sends is a listing with six 4 MB
photographs. Chat never passes through a Worker: the browser opens its
WebSocket against the API directly. If the API sits behind Cloudflare, leave
WebSockets enabled for that zone (they are on by default).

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

The browser could not open the chat socket. Check, in order:
`NEXT_PUBLIC_API_URL` was set **at build time**; `WEB_ORIGIN` on the API lists
the web app's exact origin, scheme included (a wrong one is refused with 403);
any proxy in front of the API passes WebSocket upgrades on `/v1/ws`.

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
