import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

/**
 * How the Next build is packaged for Cloudflare Workers.
 *
 * Every data page is rendered per request and every API read is `no-store`,
 * so the only thing Next ever caches is the handful of pages prerendered at
 * build time (/about, /fees, /trust …). Those are read straight out of the
 * Worker's static assets — no R2 bucket, no KV namespace, nothing to
 * revalidate. If a page ever gains `revalidate`, this becomes the R2 cache
 * and wrangler.jsonc gains the bucket.
 */
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
