import { serve } from "@hono/node-server";
import { app } from "./app";
import { env } from "./env";
import { closePool } from "./db";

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

/* Let in-flight requests finish, then let go of the database. */
function shutdown(signal: string) {
  console.log(`api: ${signal}, shutting down`);
  server.close(() => {
    closePool().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
