import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/* Component tests render to static markup — no browser, no Next server. */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      /* Throws outside a React Server environment; the tests render plain markup. */
      "server-only": fileURLToPath(new URL("./test/server-only-stub.ts", import.meta.url)),
    },
  },
  oxc: { jsx: { runtime: "automatic" } },
  test: { include: ["test/**/*.test.{ts,tsx}"], setupFiles: ["./test/setup.ts"] },
});
