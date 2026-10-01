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

app.use("/v1/*", authenticate);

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
