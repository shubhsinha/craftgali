import { serve } from "@hono/node-server";
import { app, injectWebSocket } from "./app";
import { env } from "./env";
import { closePool } from "./db";
import { settleDueAuctions } from "./domain/auctions";
import { draftWeeklyEditions, sendDueEditions } from "./domain/newsletter";
import { checkQuietCommunities } from "./domain/community";
import { sendDueIssues } from "./domain/issues";

/**
 * The CraftGali API.
 *
 * Stateless apart from the chat broker's one LISTEN session, so any number of
 * replicas can sit behind the same hostname. Migrations are applied by the
 * container entrypoint before this starts, never from here.
 */
const server = serve({ fetch: app.fetch, port: env.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`api: listening on :${info.port} (${env.production ? "production" : "development"})`);
  if (!env.webOrigins.length) console.warn("api: WEB_ORIGIN is not set — CORS will refuse every browser call.");
});
injectWebSocket(server);

/* Close auctions that have run out. Every replica sweeps; settling locks the
   row and is idempotent, so two replicas never settle one auction twice. */
const sweep = setInterval(() => {
  settleDueAuctions().catch((error) => console.error("auctions: sweep failed:", (error as Error).message));
  /* The newsletter: draft each pilot city's edition once a week, and send what
     an editor approved. Sending claims an edition with SKIP LOCKED, so two
     replicas never send one twice. */
  draftWeeklyEditions(env.newsletterCities).catch((error) => console.error("newsletter: drafting failed:", (error as Error).message));
  sendDueEditions().catch((error) => console.error("newsletter: sending failed:", (error as Error).message));
  /* Communities quiet for 30 days: one reminder each (claimed by the update). */
  /* Artist newsletters: approved or scheduled issues whose time has come. */
  sendDueIssues().catch((error) => console.error("artist newsletters: sending failed:", (error as Error).message));
  checkQuietCommunities().catch((error) => console.error("communities: quiet check failed:", (error as Error).message));
}, 60_000);
sweep.unref();

/* Let in-flight requests finish, then let go of the database. */
function shutdown(signal: string) {
  console.log(`api: ${signal}, shutting down`);
  clearInterval(sweep);
  server.close(() => {
    closePool().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
