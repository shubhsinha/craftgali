/*
 * Refuses a Cloudflare deploy from a tree that has local env files.
 *
 * The OpenNext adapter reads .env, .env.local, .env.production and
 * .env.production.local (in this app and at the repo root) at build time and
 * writes their values into the Worker bundle as fallbacks for process.env.
 * Harmless in CI, where none exist; on a laptop it would ship whatever
 * AUTH_SECRET is in .env.local inside the deployed code. Production values
 * belong in `wrangler secret put` and wrangler.jsonc `vars`, never in a file
 * next to the build.
 *
 * `npm run cf:preview` is not guarded: it never leaves the machine.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const app = resolve(import.meta.dirname, "..");
const root = resolve(app, "../..");
const names = [".env", ".env.local", ".env.production", ".env.production.local"];

const offending = [app, root]
  .flatMap((dir) => names.map((name) => join(dir, name)))
  .filter((file) => existsSync(file))
  .filter((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .some((line) => /^\s*[A-Za-z_][A-Za-z0-9_]*\s*=\s*\S/.test(line) && !line.trim().startsWith("#")),
  );

if (offending.length) {
  console.error("cf:deploy refused. These files would be baked into the Worker bundle:");
  for (const file of offending) console.error(`  ${file}`);
  console.error("Deploy from CI (.github/workflows/web-deploy.yml), or move them aside first.");
  process.exit(1);
}
