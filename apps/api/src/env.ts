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
};

export function siteOrigin() {
  return env.webOrigins[0] ?? "http://localhost:3000";
}
