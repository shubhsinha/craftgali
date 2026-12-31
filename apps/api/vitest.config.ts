import { defineConfig } from "vitest/config";

/* Tests run the real Hono app against a throwaway Postgres 17 that
   test/global-setup.ts starts on this port and migrates. Nothing here can
   reach a real database: DATABASE_URL is fixed to localhost. */
const DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:54399/craftgali_test";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    env: {
      DATABASE_URL,
      DATABASE_URL_DIRECT: DATABASE_URL,
      AUTH_SECRET: "test-secret-test-secret-test-secret",
      WEB_ORIGIN: "http://localhost:3000",
      NODE_ENV: "test",
      MAIL_WEBHOOK_SECRET: "test-webhook-secret",
    },
    /* One shared database; files run one at a time so they never race on it. */
    fileParallelism: false,
  },
});
