/**
 * Configuration, read once and validated at boot.
 *
 * Every variable is documented in docs/deploy.md. Reading them through here
 * rather than `process.env` at the call site means a missing secret fails the
 * process at start, not on the first request that happens to need it.
 */

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. See docs/deploy.md.`);
  return value;
}

function list(value: string | undefined) {
  return (value ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
}

export const env = {
  port: Number(process.env.PORT ?? 3001),
  production: process.env.NODE_ENV === "production",

  databaseUrl: required("DATABASE_URL"),
  /** LISTEN/NOTIFY needs a session, which the pooler does not give. */
  databaseUrlDirect:
    process.env.DATABASE_URL_DIRECT || required("DATABASE_URL").replace("-pooler.", "."),

  authSecret: required("AUTH_SECRET"),

  /**
   * The web app's origins. The first is canonical — reset links are built
   * against it — and every one of them is allowed through CORS with
   * credentials, which is what the browser needs to open a chat stream.
   */
  webOrigins: list(process.env.WEB_ORIGIN),

  /**
   * Shared with the web server. A request carrying it may state the end
   * user's IP in `x-client-ip`, because the web server is the one that saw
   * it. Without the key that header is ignored, so a stranger cannot spoof
   * their way past a per-IP limit by setting it.
   */
  internalKey: process.env.INTERNAL_API_KEY ?? "",

  resendApiKey: process.env.RESEND_API_KEY ?? "",
  mailFrom: process.env.MAIL_FROM ?? "",
  /** The secret path segment of the mail provider's webhook. Unset, the webhook is off. */
  mailWebhookSecret: process.env.MAIL_WEBHOOK_SECRET ?? "",
  /** Cities whose weekly newsletter edition is drafted automatically, e.g. "pune". */
  newsletterCities: list(process.env.NEWSLETTER_CITIES),

  /**
   * Cloudflare R2, for picture bytes. All four or none: a bucket name with no
   * credentials is a misconfiguration worth failing on, not a silent fallback
   * to Postgres that fills the database in production.
   */
  r2: process.env.R2_BUCKET
    ? {
        accountId: required("R2_ACCOUNT_ID"),
        accessKeyId: required("R2_ACCESS_KEY_ID"),
        secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
        bucket: process.env.R2_BUCKET,
        /* Any S3-compatible endpoint — MinIO on a laptop, say. Defaults to the account's R2. */
        endpoint: (process.env.R2_ENDPOINT || `https://${required("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`).replace(/\/$/, ""),
      }
    : null,

  /**
   * The bucket's public custom domain, e.g. https://media.craftgali.com. Set,
   * picture URLs redirect there and the API never carries image bytes. Unset,
   * the API streams them out of the bucket itself.
   */
  mediaPublicUrl: (process.env.MEDIA_PUBLIC_URL ?? "").replace(/\/$/, ""),

  /**
   * Upstash Redis over REST, for the rate limiter. Unset, the limiter counts
   * in Postgres, which is correct but writes a row per attempt.
   */
  redis: process.env.UPSTASH_REDIS_REST_URL
    ? {
        url: process.env.UPSTASH_REDIS_REST_URL.replace(/\/$/, ""),
        token: required("UPSTASH_REDIS_REST_TOKEN"),
      }
    : null,
};

export function siteOrigin() {
  return env.webOrigins[0] ?? "http://localhost:3000";
}
