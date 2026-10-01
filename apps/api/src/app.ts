import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { env } from "./env";
import { ApiError } from "./errors";
import { authenticate, type Vars } from "./auth/middleware";
import { auth } from "./routes/auth";
import { catalogue } from "./routes/catalogue";
import { studio } from "./routes/studio";
import { threads } from "./routes/threads";
import { media } from "./routes/media";

export const app = new Hono<{ Variables: Vars }>();

app.get("/health", (c) => c.json({ ok: true }));

/**
 * CORS, only for the browser's own calls. Server-to-server traffic from the
 * web app carries no Origin and needs none of this; what needs it is the chat
 * stream and any picture a page loads straight from the API. Credentials are
 * allowed so the session cookie rides along with the stream — and only GET
 * honours that cookie (see auth/middleware.ts), so a hostile page gains
 * nothing from the browser attaching it.
 */
app.use(
  "/v1/*",
  cors({
    origin: (origin) => (env.webOrigins.includes(origin) ? origin : ""),
    credentials: true,
    allowMethods: ["GET", "OPTIONS"],
    maxAge: 86_400,
  }),
);

/*
 * The anonymous, cacheable twin of the catalogue's read routes.
 *
 * Same handlers, same answers a signed-out visitor gets at /v1, but the API
 * never looks at a session here — `authenticate` leaves the viewer null on
 * this prefix — so the response is identical for everyone and a shared cache
 * can hold it. That is the whole safety argument: caching is keyed on a URL
 * whose answer cannot depend on who asked, rather than on a CDN rule
 * remembering to bypass whenever an Authorization header is present.
 *
 * Only these reads exist under it; anything else is a 404.
 */
const PUBLIC_READS = [
  /^\/v1\/public\/feed$/,
  /^\/v1\/public\/listings\/[^/]+\/page$/,
  /^\/v1\/public\/storefronts\/ratings$/,
  /^\/v1\/public\/storefronts\/[^/]+\/page$/,
];
export const PUBLIC_PREFIX = "/v1/public";

app.use(`${PUBLIC_PREFIX}/*`, async (c, next) => {
  if (c.req.method !== "GET" || !PUBLIC_READS.some((re) => re.test(c.req.path))) {
    return c.json({ error: "Not found." }, 404, { "cache-control": "private, no-store" });
  }
  await next();
  /* A minute at the edge, then served stale for five more while one request
     refreshes it. A new listing or a storefront edit reaches signed-out
     visitors within that minute; signed-in ones never go through here. */
  if (c.res.status === 200) {
    c.header("cache-control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
  }
});

app.use("/v1/*", authenticate);

/* Anything not deliberately cacheable says so: an API answer that varies by
   viewer must never be stored by a CDN or a browser for someone else. */
app.use("/v1/*", async (c, next) => {
  await next();
  if (!c.res.headers.has("cache-control")) c.header("cache-control", "private, no-store");
});

app.route(PUBLIC_PREFIX, catalogue);
app.route("/v1", auth);
app.route("/v1", catalogue);
app.route("/v1", studio);
app.route("/v1", threads);
app.route("/v1", media);

app.notFound((c) => c.json({ error: "Not found." }, 404));

app.onError((error, c) => {
  if (error instanceof ApiError) return c.json(error.body(), error.status as 400);
  if (error instanceof HTTPException) {
    /* bodyLimit and friends. 413 in particular deserves a human sentence. */
    const message = error.status === 413 ? "That upload is too large." : error.message || "Request refused.";
    return c.json({ error: message }, error.status);
  }
  console.error(`${c.req.method} ${c.req.path}:`, error);
  return c.json({ error: "Something went wrong on our side. Try again." }, 500);
});
