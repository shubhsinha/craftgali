# Craftgali: progress against the PRD

Audit date: 30 Dec 2026, last updated 30 Dec 2026 after building M1 to M7 (uncommitted work on branch `refactor/scale-and-cloudflare` @ `75b56a6`)
Sources: `docs/mvp1.pdf` (F-01 to F-09) and `docs/PRD.md` (F-10 to F-28, 29 Dec 2026). Both are present.
Guidelines: the repo's `CLAUDE.md` (Karpathy-style: think first, simplicity, surgical changes, goal-driven).

## How this was tested

- **Stack:** npm workspaces. `apps/api` is Node + Hono + `pg` and owns the schema (`migrations/0001`–`0017`). `apps/web` is Next 15.5 / React 19, rendered on the server, and calls the API. `packages/shared` holds types, contracts, cities and interface configuration (no sample data any more). `apps/mobile` is an empty Flutter scaffold.
- **Database:** tests run against a real, throwaway Postgres 17 (`embedded-postgres`, started by `apps/api/test/global-setup.ts`) migrated by the real `scripts/migrate.mjs`. The Neon `DATABASE_URL` in `apps/api/.env.local` was **never** touched, because I could not tell whether it is production. No emails were sent and no payments made.
- **Flows:** `npm test` (API integration tests through the real Hono app, web component tests). After each milestone I also ran the whole stack (throwaway Postgres, API on :3101, `next dev` on :3100), seeded it through the API, and fetched every page with real session cookies. Live chat was checked with a real WebSocket client against the running API. The browser extension needed me to choose between two connected browsers, so page checks were made over HTTP rather than by clicking.
- **Status rule:** *Done* means I saw it work or a check proved it. A UI with mock data, or one with no backend, is *Partial* at most.

### Tooling results

| Check | Result |
| --- | --- |
| Unit / integration tests | ✅ `npm test` runs Vitest. **API: 137 tests in 12 files** against the real Hono app and real Postgres 17 (`apps/api/test/`). **Web: 50 tests in 9 files** rendering components to static markup (`apps/web/test/`). All pass. |
| Type check (`npm run typecheck`) | ✅ Pass (api + web) |
| Lint (`next lint`) | ❌ **Not configured.** No ESLint config; `next lint` only offers an interactive setup (cancelled, nothing written). `next lint` is deprecated in Next 15.5. |
| API build (`npm run build:api`) | ✅ Pass |
| Web build (`next build`) | ✅ Pass (all routes compile) |
| Migrations on a fresh DB | ✅ 17/17 applied |
| Live stack run (after M1) | ✅ All 10 main pages 200 with real data; Buy Now redirects into a thread; WebSocket message delivered in 5 ms; foreign Origin refused (403); no email or pincode in any anonymous page. Found and fixed one bug (B8). |
| Live stack run (M3–M7) | ✅ Weekly edition drafted, tested, approved and sent by the sweep (mail to the log only); click → listing, sold → storefront, chat counted; staff pages 200 for staff, 404 for others. Community: verify → create → post → join → held comment → alert. Artist issue: subscribe → confirm → review → sent "via Craftgali" → links → report → one-click unsubscribe. Found and fixed two bugs: a reopened old chat counted as a newsletter chat (B10), and artist issues never sent because the sweep didn't call them (B11). |

---

## 1. Milestone tables

Legend: ✅ Done · 🟡 Partial · ❌ Missing · ❔ Can't verify

### M1 Marketplace core (F-01 to F-07)

| Feature | Criterion | Status | Evidence | Test result | What is left |
| --- | --- | --- | --- | --- | --- |
| F-01 Location browsing | Filter by radius | ✅ | `apps/api/src/domain/listings.ts` (`distanceSql`, haversine in Postgres from the shop's point) | `postal.test.ts`: 5 / 10 / 25 km around Baner return exactly the expected shops | Radii are km (Q5) |
| | Filter by postal code | ✅ | `apps/api/src/domain/places.ts`, `GET /v1/places/pincode/:code`, `apps/web/components/shell/CityPicker.tsx` (type a pincode) | `postal.test.ts` (11 tests), `apps/web/test/place.test.tsx`; live: pincode shown in the header and every feed narrowed | Data is GeoNames, some centroids are off (Q13) |
| | Exact seller address never shown; neighbourhood only | ✅ | Shop pincode stored privately (`migrations/0009`), never selected into public JSON | `postal.test.ts` "never shows the pincode"; live: 0 emails, 0 pincodes in 5 anonymous pages | none |
| | Suggest "Safe Exchange Zones" | 🟡 | Invented "142 zones" removed; copy now says "meet somewhere busy and public" | `real-data.test.tsx` "no 142" | Real zones per city, or drop the feature (Q14) |
| F-02 Free storefront | Open a storefront free, no payment step | ✅ | `apps/api/src/routes/auth.ts` | `marketplace.test.ts` | none |
| | ~~Unlimited free listings~~ | ➖ | **Changed by owner decision (30 Dec):** keep 5 free slots; paying raises the limit | n/a, not counted | Per-shop limit column for paid plans (T8.1) |
| F-03 Fixed pricing | Seller sets a fixed price | ✅ | `apps/api/src/routes/studio.ts` | `marketplace.test.ts` | none |
| F-04 Discover tabs | "Art & Paintings" and "Handmade Decor" tabs | ✅ | `packages/shared/src/ui-config.ts` | `discover.test.tsx`; live | Owner asked to keep extra tabs and make them work: Featured, Pre-Loved, Auctions (built, see below) |
| | Each item is in exactly one stream | ✅ | `stream check (stream in ('art','decor'))` | `marketplace.test.ts` | none |
| | Buyer sees nearby listings on the tab | ✅ | Verified filter off by default; sample pieces removed; real counts from the API | `discover.test.tsx`, `real-data.test.ts`; live | none |
| F-05 Buy Now | Opens a buyer–seller chat automatically | ✅ | `ListingPage.tsx`, `/messages?about=`, `routes/threads.ts` | `marketplace.test.ts`; live: 307 into the thread | none |
| | Labelled "Buy Now" | ✅ | `ListingPage.tsx`, `PieceCard.tsx` | `discover.test.tsx` | "Make an offer" kept for negotiable pieces (Q6) |
| F-06 In-app messaging | Exchange messages in-app | ✅ | `routes/threads.ts`, `domain/messages.ts` | `marketplace.test.ts` | none |
| | Private to the two parties | ✅ | Every read and write checks `buyer_id` / `seller_id`; socket checks each frame | `socket.test.ts` "privacy", `preloved.test.ts` (artist can't read a resale chat) | none |
| | Messages arrive live | ✅ | **WebSocket** `GET /v1/ws` with a 60-second ticket and an Origin check (`apps/api/src/routes/socket.ts`); Postgres `NOTIFY` fan-out; SSE removed | `socket.test.ts` (9 tests on real Postgres); live: 5 ms | none |
| F-07 Public portfolio | Public shareable URL per creator | ✅ | `app/(storefront)/artist/[handle]` | `marketplace.test.ts`; live | none |
| | Showcase collections | ✅ | live / sold shelves from the database only | `real-data.test.ts` | none |
| | Collect reviews | ✅ | buyer-only gate | `marketplace.test.ts` | none |

**M1: 16 / 17 = 94%** (Safe Exchange Zones is Partial; the unlimited-listings criterion is excluded by owner decision).

**Beyond the PRD, at the owner's request (30 Dec).** None of these is counted in the percentages.

| Item | Status | Evidence | Tests |
| --- | --- | --- | --- |
| No hard-coded content | ✅ | `packages/shared/src/sample-data.ts` deleted; landing, studios, dashboard, fees and founding counter read the database | `real-data.test.ts` (API), `real-data.test.tsx` (web) |
| Seller categories renamed | ✅ | `migrations/0008_category_names.sql` | `categories.test.ts` |
| Featured tab (automatic) | ✅ | Live pieces near the buyer saved in the last 30 days, most-saved first (`domain/listings.ts`) | `featured.test.ts`, `real-data.test.tsx` |
| Pre-Loved tab | ✅ | The recorded buyer of a sold piece relists it, no storefront needed; chat goes to the reseller (`migrations/0010`, `routes/resales.ts`, `/purchases`, `/pre-loved/[id]`) | `preloved.test.ts` (10), `preloved.test.tsx` (4) |
| Auctions tab | ✅ | Start price, 1–7 days, step = 5% rounded to ₹50; bids locked per auction; winner and shop put into a chat; sweep every 60 s plus settle-on-read (`migrations/0011`, `domain/auctions.ts`) | `auctions.test.ts` (11, including 10 simultaneous bids), `auctions.test.tsx` (5) |

### M2 Discovery extras (F-08, F-09)

| Feature | Criterion | Status | Evidence | Test result | What is left |
| --- | --- | --- | --- | --- | --- |
| F-08 Affordable / Under-X | "Under ₹500" / "Under ₹2000" filter tags | ✅ | `PRICE_TAGS` (`packages/shared/src/ui-config.ts`), chips on the Discover rail, cap applied in Postgres (`/feed?maxPrice=`, `domain/listings.ts`, `domain/resales.ts`) | `discovery.test.ts` (API), `discovery.test.tsx` (web); live: ₹500 hides the ₹4,200 piece | none |
| | "Affordable Art" tag | ✅ | Art at or under `AFFORDABLE_ART_INR = 3000` | same tests | Confirm the ₹3,000 figure (Q7) |
| F-09 Artist Spotlight | Homepage "Local Artist of the Week" section | ✅ | `GET /v1/spotlight?city=` (`domain/spotlight.ts`, `migrations/0012`), `ArtistOfTheWeek` on the landing page; falls back to the old invitation when no shop qualifies | `discovery.test.ts`, `discovery.test.tsx`; live: Pune shows Nila Studio, Mumbai shows the invitation | none |
| | Rotates weekly, fairly | ✅ | One pick per city per Monday-week (India time); a shop with nothing live is never picked; not again within 12 weeks (the PRD's newsletter rule, reused) | `discovery.test.ts` "does not repeat a shop within 12 weeks" checks both sides of the 12-week boundary | An editor override needs the staff role (M3 P2) |

**M2: 4 / 4 = 100%**

### M3 Craftgali newsletter pilot (F-10 to F-14)

Code: `apps/api/migrations/0013_newsletter.sql`, `apps/api/src/domain/newsletter.ts`, `apps/api/src/routes/newsletter.ts`; web pages under `/newsletter`, `/email/stop`, `/n/…` (click redirect), `/staff/newsletter` (editor console). Tests: `apps/api/test/newsletter.test.ts` (22), `apps/web/test/newsletter.test.tsx` (5). Mail never leaves the machine without `RESEND_API_KEY`: it goes to the log (and to an in-memory outbox in tests).

| Feature | Criterion | Status | Evidence / test |
| --- | --- | --- | --- |
| F-10 Signup and consent | Subscribe with email + pincode, no account | ✅ | `POST /v1/newsletter/subscribe`; test "works without an account"; live 202 |
| | Box never pre-ticked | ✅ | `NewsletterSignup.tsx`; web test checks no `checked` on consent or 18+ |
| | Confirmed by link before the first edition | ✅ | test "never sends an edition to an unconfirmed address"; live |
| | Records when and where consent was given | ✅ | `consent_source`, `consent_text` (the exact words shown), `created_at`, `confirmed_at` |
| | 18+ confirmation | ✅ | refused without it (`field: adult`); `adult_confirmed check` in the schema |
| F-11 Local edition | 1 spotlight + 6–10 new pieces by area and interests | ✅ | tests "drafts one spotlight…", "follows the reader's interests"; live: 7 pieces |
| | Photo, price, neighbourhood, link per piece | ✅ | test "shows photo, price, neighbourhood…" |
| | 10 mi, then 25 mi, then skip | ✅ | test "starts at 10 miles, widens to 25, and skips readers still short" (readers at 0, 23, 53 km); fewer than 6 in the area → edition `skipped` |
| | Fair exposure (spotlight once per 12 weeks, ≤2 pieces per artist) | ✅ | tests "keeps the spotlight fair", "drafts … at most 2 per artist", editor can't add a 3rd |
| | Sold or removed piece links open the storefront | ✅ | test "sends a click on a sold piece to the artist's storefront"; live |
| | No exact addresses | ✅ | test checks no pincode or email in the mail |
| | Readable with images off | ✅ | every fact is in text; images carry alt text; a plain-text part is sent too |
| F-12 Editor console | Review the draft | ✅ | `/staff/newsletter/[id]`; `GET /v1/staff/editions/:id` |
| | Swap items | ✅ | test "writes the intro and swaps items" |
| | Write the intro | ✅ | same test |
| | Send a test | ✅ | test "sends a test to the editor only" |
| | Schedule or cancel | ✅ | test "sends nothing without approval, … cancelled or edited after approval" |
| | Nothing sends without approval | ✅ | same test: a draft with a time sends nothing; an edit after approval returns it to draft |
| F-13 Preferences and unsubscribe | Change area or interests without sign-in | ✅ | test "changes area and interests by link" |
| | One-click unsubscribe | ✅ | page button + RFC 8058 `List-Unsubscribe-Post`; live POST 200 |
| | Applied before the next send | ✅ | test "unsubscribes in one click, before the next send" (it is immediate) |
| | "Stop all Craftgali email" link | ✅ | test "stops all Craftgali email" (even a new signup gets nothing) |
| | MVP 1 users invited, not auto-added | ✅ | test "does not subscribe people just for having an account"; signed-in users see the form with their email filled in (`/newsletter`, landing, footer). No invitation email is sent: that would be marketing mail without consent (Q20) |
| F-14 Reporting | Deliveries | ✅ | test "counts deliveries, clicks…"; live report |
| | Clicks | ✅ | same (unique readers who clicked) |
| | Unsubscribes | ✅ | same (unsubscribed from that edition) |
| | Spam complaints | ✅ | provider webhook `POST /v1/webhooks/mail/:secret`; a complaint also unsubscribes the reader |
| | Buy Now chats | ✅ | chats started within 7 days after a click (cookie `cg_ref`); older chats reopened don't count (found in the live run, now tested) |
| Email compliance | SPF / DKIM / DMARC before the first send | ❌ | DNS records only the owner can set (Q8) |

**M3: 28 / 29 = 97%**

Automatic jobs (in `server.ts`, every minute, safe on several replicas): draft each `NEWSLETTER_CITIES` city's edition once a week; send approved editions whose time has come (claimed with `SKIP LOCKED`).

### M4 Community pilot (F-16 to F-21)

Code: `apps/api/migrations/0014_community.sql`, `apps/api/src/domain/community.ts`, `apps/api/src/routes/community.ts`, `packages/shared/src/contact.ts`; web `/community/[handle]`, `/communities`, `/sell/community`, `/notifications`, `/staff/reports`, `/verify-email/[token]`. Tests: `apps/api/test/community.test.ts` (20), `apps/web/test/community.test.tsx` (8). Checked live on the local stack: verify → create → post → join → held comment → alert → storefront link.

| Feature | Criterion | Status | Evidence / test |
| --- | --- | --- | --- |
| F-16 Create | Verified email + ≥1 live piece | ✅ | test "needs a verified email and a live piece"; email confirmation built (`/me/verify-email`, link, Settings button) |
| | Name, cover, description, rules | ✅ | test "has a name, cover, description and rules, and one per artist" |
| | One per artist | ✅ | same (409) |
| | Pause | ✅ | test "can be paused, which stops new posts and comments" |
| | Close with 14 days' notice, then hidden | ✅ | test "closes with 14 days' notice…" (members notified; storefront untouched) |
| F-17 Join and leave | One tap from portfolio or listing | ✅ | test "is offered from the artist's storefront and listings"; join form on the community page |
| | Leave the same way | ✅ | test "joins in one tap… leaves the same way" |
| | Newsletter links open the join page | ✅ | artist issues carry "Join {community}" (`/n/…/c`); test "opens the community join page and the artist chat from issue links"; live |
| | 18+ confirmation | ✅ | refused without it (`field: adult`); never pre-ticked (web test) |
| F-18 Posts and comments | Text, ≤10 photos, linked listings | ✅ | test "lets the artist post text, up to 10 photos and linked listings…" (11 refused; other shops' pieces refused) |
| | Pin one | ✅ | test "pins one post at a time" |
| | Members comment | ✅ | test "only the artist starts posts; members comment and react" |
| | React | ✅ | same (toggle with count) |
| | Linked listing keeps Buy Now | ✅ | `buyNow` = `/messages?about=…` while live; web test checks the button |
| | Phone number or address held | ✅ | tests "holds posts and comments…", "detects Indian phone numbers and addresses, but not prices or sizes"; live: held comment visible only to its author |
| F-19 Artist moderation | Delete comments | ✅ | test "deletes comments, locks posts, mutes and bans members…" |
| | Lock post | ✅ | same |
| | Mute member | ✅ | same |
| | Ban member | ✅ | same |
| | Banned can't rejoin | ✅ | same (403; leaving doesn't clear a ban) |
| F-20 Reports and review | Report post, comment, member, community | ✅ | test "takes reports on a post, comment, member or community…" |
| | Staff remove content | ✅ | test "lets staff remove content and suspend accounts…" |
| | Suspend accounts | ✅ | same |
| | Reason recorded | ✅ | `moderation_actions` row checked; a reason is required |
| | 24 h / 7 d tracking | ✅ | deadlines stored and checked to the millisecond; queue sorted by deadline, late ones flagged |
| | Suspended artist → community read-only | ✅ | same test (still readable, nothing new) |
| F-21 Notifications | New posts | ✅ | test "alerts opted-in members to new posts and replies…"; live |
| | Replies | ✅ | same (post author + earlier commenters with alerts on) |
| | Mute a community | ✅ | same (alerts off stops new ones) |
| | Separate opt-in | ✅ | alerts box at join, off by default |
| Permission matrix | Visitors: name, description, count, pinned post only | ✅ | test "shows visitors only…"; live check as anonymous |
| | Non-members can't read posts | ✅ | 401 / 403 |
| | Names only on comments; list only for the artist | ✅ | test "shows members' names only on comments, the member list only to the artist, and no emails" |
| | No emails | ✅ | same; staff see no emails either |
| Quiet rule | 30-day reminder, 90-day stop promoting | ✅ | test "reminds the artist after 30 days… stops promoting after 90" (one reminder; back in the directory after a post) |

**M4: 35 / 35 = 100%**

### M5 Artist newsletter pilot (F-24 to F-27)

Code: `apps/api/migrations/0015_artist_newsletter.sql`, `apps/api/src/domain/issues.ts`, `apps/api/src/routes/issues.ts` (mail system shared with M3: `mail.ts` gained the "via Craftgali" sender); web `/sell/newsletter`, `/sell/newsletter/[id]`, `/staff/issues`, `/artist-newsletter/confirm|unsubscribe/[token]`, subscribe forms on the storefront, listings and community. Tests: `apps/api/test/artist-newsletter.test.ts` (18), `apps/web/test/artist-newsletter.test.tsx` (8). Checked live: subscribe → confirm → draft → test → first-issue review → approve → sent by the sweep → click → report → one-click unsubscribe.

| Feature | Criterion | Status | Evidence / test |
| --- | --- | --- | --- |
| F-24 Subscribe | From portfolio, listing or community, no account | ✅ | `POST /v1/artists/:handle/subscribe`; forms on all three pages (live); source recorded |
| | Confirmed by link | ✅ | test "works without an account, by confirmed link, and adds to no other list" |
| | Adds to no other list | ✅ | same (no weekly-email row, no community membership) |
| | 18+ | ✅ | refused without it; never pre-ticked (web test) |
| F-25 Editor | Subject and text | ✅ | test "saves a draft with subject, text, photos and linked pieces…" |
| | Photos and linked listings | ✅ | same (≤10 photos; own live pieces only) |
| | Save draft | ✅ | same |
| | Preview | ✅ | same (preview is the real template, shown in a sandboxed frame) |
| | Send a test | ✅ | test "sends a test to the artist only" |
| | Send or schedule | ✅ | test "schedules for later, and can cancel back to draft" |
| | One Craftgali template | ✅ | `renderIssue` is the only renderer |
| | "Artist via Craftgali" sender, "Message the artist" link | ✅ | test "sends from 'Artist via Craftgali'…"; live log shows the From line |
| | Held if phone or address | ✅ | test "holds an issue that seems to contain a phone number or address" |
| F-26 Limits | Verified email + live piece | ✅ | test "needs a verified email and a live piece" |
| | One issue a week | ✅ | test "allows one issue a week" (any 7-day window, scheduled or sent) |
| | Staff review the first issue | ✅ | tests "sends the first issue to staff review…", "lets staff send a first issue back with a reason" |
| | Pause at 0.3% complaints | ✅ | test "pauses sending when complaints on an issue reach 0.3%" (staff resume with a recorded reason) |
| | Suspended storefront stops scheduled issues | ✅ | test "holds scheduled issues while the artist is suspended" |
| F-27 Results | Subscriber count and growth | ✅ | test "shows counts, growth and per-issue results, never an email address" |
| | Deliveries, clicks, unsubscribes, Buy Now chats per issue | ✅ | same (exact numbers checked) |
| | No email addresses for the artist | ✅ | same (four responses scanned) |
| | Per-artist unsubscribe + stop-all | ✅ | test "unsubscribes from one artist only; stop-all stops everything"; RFC 8058 one-click (live 200) |

**M5: 22 / 22 = 100%** (sending to real inboxes still waits on the DNS records in M3).

### M6 Open to all (F-15, F-22, F-28)

| Feature | Criterion | Status | Evidence / test |
| --- | --- | --- | --- |
| F-15 Web archive | Public page per past edition | ✅ | `/newsletter/archive`, `/newsletter/archive/[id]`; API test "gives each sent edition a public page, with no reader's links on it"; edge-cacheable under `/v1/public` |
| | Signup form on it | ✅ | web test "renders a past Craftgali edition…"; live |
| F-22 Post to newsletter | Turn a post into a draft issue | ✅ | `POST /v1/posts/:id/to-issue`; test "drafts an issue from a community post…"; "Send as newsletter" button (web test) |
| | Goes to subscribers only | ✅ | it is an ordinary issue: sent to the artist's confirmed subscribers, not to community members |
| | Counts toward the weekly limit | ✅ | same test (a second issue that week is refused) |
| F-28 Artist archive | Past issues on the portfolio | ✅ | `/artist/[handle]/issues`, linked from the storefront; test "lists sent issues on the portfolio, without personal links…" |
| | Subscribe button | ✅ | web test "renders an artist's past issue… and a subscribe form" |
| | Artist can hide an issue | ✅ | same API test |

**M6: 8 / 8 = 100%**

### M7 Member-started posts (F-23)

| Feature | Criterion | Status | Evidence / test |
| --- | --- | --- | --- |
| F-23 | Artist can allow member posts | ✅ | settings checkbox; test "is off by default; when on, members post, the artist moderates" |
| | Off by default | ✅ | `communities.member_posts default false`; same test; web test checks the box starts unticked |

**M7: 2 / 2 = 100%**

Also built for the PRD privacy table: report categories with their own deadlines (urgent 36 h, intimate image 2 h, court or government order 3 h, otherwise 7 days); the queue lists the soonest first. Test "sets shorter deadlines for urgent, intimate-image and court-order reports…". Staying on call around the clock is an operations matter, not code.

## 2. Percent complete

| Milestone | Done | Partial | Missing | Can't verify | Total | % Done |
| --- | --- | --- | --- | --- | --- | --- |
| M1 Marketplace core | 16 | 1 | 0 | 0 | 17 | **94%** |
| M2 Discovery extras | 4 | 0 | 0 | 0 | 4 | **100%** |
| M3 Craftgali newsletter | 28 | 0 | 1 | 0 | 29 | **97%** |
| M4 Community pilot | 35 | 0 | 0 | 0 | 35 | **100%** |
| M5 Artist newsletter | 22 | 0 | 0 | 0 | 22 | **100%** |
| M6 Open to all | 8 | 0 | 0 | 0 | 8 | **100%** |
| M7 Member posts | 2 | 0 | 0 | 0 | 2 | **100%** |
| **Overall** | **115** | **1** | **1** | **0** | **117** | **98%** (2% left) |

**Can't verify:** nothing inside the criteria. Outside them: real Cloudflare / R2 / Upstash deploys (see `.claude/BRIEF.md`), and WebSockets through the production proxy (`docs/deploy.md`).

## 3. Bugs (most serious first)

**B1 (High): Discover shows no real listings by default.** ✅ *Fixed (T1.1), covered by `apps/web/test/discover.test.tsx`.*
"Verified Makers" defaults to on (`apps/web/components/marketplace/DiscoverPage.tsx:42`). Real listings always get `verifiedMaker: false` (`apps/api/src/domain/listings.ts:103`), and there is no verification flow, so only hard-coded sample studios can pass. Those are in Pune and Kochi, so the default Mumbai view is empty too.
*Repro:* register, open a storefront in Mumbai, add an art listing, then open `/discover/art` with no place cookie. The page renders "0 pieces · within 25 km of Mumbai · Verified Makers", while the API's `/v1/feed` returns the listing.

**B2: only 5 free live listings.** ➖ *Not a bug: the owner keeps the limit for monetisation (30 Dec).*
F-02 promises unlimited free listings. `FREE_SLOTS = 5` (`packages/shared/src/plans.ts:10`, `apps/api/src/routes/studio.ts:174`), and the error points to a "Pro" plan that doesn't exist.
*Repro:* create 6 live listings in one shop. The 6th gets 400 "All 5 of your free slots are full…".

**B3 (Medium): sample data mixed into live pages.** ✅ *Fixed: sample data deleted; covered by `real-data.test.ts` and `real-data.test.tsx`.*
23 hard-coded sample pieces are appended to page 1 of every feed (`apps/api/src/routes/catalogue.ts:296-299`). Storefronts merge sample shelves (`catalogue.ts:392`). Tabs show fake counts (4,206 / 2,981). The "142 Safe Exchange Zones" figure and the landing spotlight are invented. Buyers can "Message" sample pieces.
*Repro:* `GET /v1/feed?lat=19.076&lng=72.8777&radiusKm=25` returns 23 pieces with no `photoIds` on an empty DB.

**B4 (Medium, privacy): sellers can check whether any email has an account.** ✅ *Fixed (T1.7): one neutral answer; covered by `marketplace.test.ts` "B4".*
Marking a piece sold with `buyerEmail` returns "No CraftGali account uses X" or "…open for the buyer to review" (`apps/api/src/routes/studio.ts:236-266`).
*Repro:* as any seller, `PATCH /v1/me/pieces/<id>/status {"status":"sold","buyerEmail":"<anyone>"}` and read `done`.

**B5 (Low): chat can be opened about an archived or draft listing.** ✅ *Fixed (T1.6): live or sold only; covered by `marketplace.test.ts` "B5".*
`POST /v1/threads {about:<id>}` doesn't check listing status (`apps/api/src/routes/threads.ts:49-53`), and the thread subject shows the hidden title.
*Repro:* archive a listing, then as a buyer POST `/v1/threads` with its id. You get 201.

**B6 (Low, code review, not reproduced): listing lookup by slug ignores the shop.**
`l.slug = $1 … limit 1` (`apps/api/src/domain/listings.ts:192`), but slugs are only unique per shop. Two shops with the same title make `/listings/<slug>/page` ambiguous. Web links use ids, so the risk is low.

**B7 (Tooling): no lint.** Tests are now added (T0). `next lint` is still not configured.

**B8 (Medium, found in the live run): anonymous visitors got a 500 on any listing up for auction.** ✅ *Fixed.*
The listing page read the auction through the cached `/v1/public` prefix, which doesn't serve auctions (and a live bid must not be cached). Now it's read from `/v1`.
*Repro (before the fix):* put a piece up for auction, sign out, open `/listing/<id>`.

**B9 (Low, found while building): the dashboard showed invented figures to real sellers** (views, offers, a photo-quality score). ✅ *Fixed: it now shows only real saves, conversations, awaiting replies and sales (`studioStats`).*

**B10 (Low, found in the M3 live run): reopening an old chat after a newsletter click counted it as a new newsletter chat.** ✅ *Fixed: only chats created after the first click count. Test added first.*

**B11 (Medium, found in the M5 live run): artist issues never sent on a real server.** The sending function worked in tests, but the server's minute sweep didn't call it. ✅ *Fixed in `server.ts`, then checked live: the approved issue went out within a minute.*

## 4. Remaining work in build order

The order follows the PRD release plan: finish M1, then newsletter first (M3), then communities (M4), then artist newsletters (M5). M2 is small and can be slotted in anywhere; F-09 also feeds the M3 spotlight.

**T0. Test setup** ✅ Vitest; real Postgres 17 via `embedded-postgres` (PGlite was replaced because it cannot deliver `NOTIFY` between connections, which live chat needs).

**M1** ✅ T1.1 to T1.10 done: B1, B4, B5 fixed; tabs renamed; "Buy Now"; postal search; sample data removed; zone count removed; live chat on WebSocket, verified on real Postgres. Left:
- T1.9b Safe Exchange Zones: a real list per city, or drop the feature (Q14). Done when: the decision is in and the copy matches it.
- T8.1 Paid listing limits: a `listing_limit` per storefront (default 5) that a payment raises. Done when: a test raises one shop's limit and its 6th listing is accepted while another shop's is refused. (Waits on the payments decision, Q15.)

**M2** ✅ T2.1 price tags and T2.2 weekly spotlight done.

**Prerequisites for M3–M5 (shared)**
- P1 Email verification for accounts. Done when: `users.email_verified_at` is set via a link, with tests.
- P2 Staff role and guard. Done when: `requireStaff` refuses non-staff (test).
- P3 Bulk email sending (provider batch API, a separate subdomain for artist mail, List-Unsubscribe one-click headers) and a webhook for deliveries, clicks and complaints. Done when: a test send goes to a sandbox and webhook events are stored.
- P4 Scheduled jobs (edition drafting, scheduled sends). Done when: a cron entry point runs a job in tests.
- P5 Contact-info detector (phone or address) that holds content. Done when: unit tests cover Indian phone formats and pass.
- P6 Click attribution: link token, then a Buy Now chat within 7 days. Done when: a chat started after a tracked click is attributed (test).

**M3** ✅ T3.1–T3.7 done (P2 staff role, P3 mail with headers and a webhook, P4 jobs, P6 click attribution built along the way). Left:
- T3.8 DNS: SPF, DKIM, DMARC for the sending domain. Done when: the provider's domain check is green (owner, Q8).
- T3.9 Verify the provider's webhook signature (Resend signs with Svix) instead of relying on a secret URL. Done when: a test rejects an unsigned event.

**M4** ✅ T4.1–T4.7 done (P1 email verification and P5 contact detector built along the way). Left: F-17 newsletter-to-join links, which come with M5.

**M5, M6, M7** ✅ all tasks done. Left for the whole product:
- T3.8 DNS (SPF, DKIM, DMARC) and T3.9 webhook signature check: before any real send.
- T1.9b Safe Exchange Zones (Q14) and paid listing plans (Q15): waiting on owner decisions.

## 5. Assumptions and questions

Assumptions:
- Criteria were taken from each feature's "Done when" text, plus the PRD rules and privacy rows that apply to it. My breakdown gives 118 criteria; a different split would shift the percentages slightly but not the picture.
- "Message {artist}" is treated as the Buy Now trigger, which works; only the label is off.
- The Neon database in `apps/api/.env.local` might be production, so it was not used.
- `docs/prd.md` is deleted and `docs/PRD.md` is untracked. This looks like a case rename and should be committed as a rename.

Questions (answered 30 Dec: 1 keep the limit, 2 Vitest yes, 3 keep the tabs and make them work, 4 remove sample data, 10 rename categories, 11 add pincode data, 12 use WebSocket. The open ones carry their old numbers.)
5. **Units:** the PRD says miles (5/10/25, newsletter 10 → 25 mi); the code uses km. Switch to miles for India?
6. **"Make an offer" / negotiable:** keep it, or is it outside the fixed-price model?
7. **"Affordable Art":** I set it to art at or under ₹3,000 (`AFFORDABLE_ART_INR`). Right figure?
8. **Email provider for newsletters:** keep Resend (it has broadcasts and webhooks)? Who controls DNS for SPF/DKIM/DMARC?
9. **Staff:** I added a `users.staff` flag, set by hand in the database (`update users set staff = true where email = …`). Fine, or do you want an admin screen?
13. **Pincode data quality:** GeoNames (CC BY 4.0, credited in the footer) puts some pincodes far from their true position (560001 is about 28 km off). Swap to the India Post directory with geocoding later?
14. **Safe Exchange Zones:** build real per-city zones (who curates them?), or drop the term?
15. **Paid listing limits:** what does a paid plan cost, how many slots, and which payment provider? Nothing is built until this is decided.
16. **Auction rules I chose:** step = 5% of the start price rounded to ₹50 (minimum ₹50); no reserve price; no extension for last-minute bids; a won piece is held out of the feeds for 7 days while the shop and winner settle the handover; the shop can cancel only before the first bid. Change any?
17. **Pre-Loved rules I chose:** only the buyer recorded by the seller can relist; one live resale per piece; the artist stays credited; the reseller is shown by first name and neighbourhood only; resales have no save button. Should the original artist be told when their piece is resold?
19. **Newsletter defaults I chose:** "new" means listed in the last 7 days; 10 mi = 16.1 km and 25 mi = 40.2 km; the edition's area is a city (pilot cities in `NEWSLETTER_CITIES`); readers get the nearest 6–10 pieces from the city's pool; editors work in India time. Change any?
22. **Artist newsletter defaults I chose:** "one a week" means no two issues within any 7 days (scheduled or sent); only the first issue is reviewed by staff; a complaint unsubscribes that reader from that artist; a 0.3% pause holds sending until staff resume it with a reason; issue photos are shared with the community post they came from. Change any?
23. **Report deadlines:** I added categories (urgent 36 h, intimate image 2 h, court or government order 3 h, else 7 days). Who is on call, and how are they alerted? Nothing pages anyone yet.
21. **Community defaults I chose:** members' full names show on their comments; staff can read any community but not post; a suspended account can still sign in and read; the phone/address check is a pattern match (it will miss some, and hold the odd false alarm until edited); post photos are served by unguessable id, like listing photos. Change any?
20. **Inviting existing users:** I didn't email them (no consent yet). They see the signup form, with their email filled in, on the landing page, `/newsletter` and the footer. Do you want an invitation email anyway (needs a legal check)?
18. **Featured rule I chose:** live pieces saved at least once in the last 30 days, most-saved first. Fine as a starting rule?
