import { env } from "./env";

/**
 * Outbound mail. Without RESEND_API_KEY and MAIL_FROM the message is written
 * to the log instead — enough to develop the reset flow end to end, and loud
 * rather than silent in production.
 */
export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
  /** Shown as "{fromName} via Craftgali", from Craftgali's own address. */
  fromName?: string;
}

/** "Nila Studio via Craftgali <hello@…>": the artist's name, Craftgali's address. */
export function fromLine(from: string, fromName?: string) {
  if (!fromName) return from;
  const address = from.match(/<([^>]+)>/)?.[1] ?? from;
  const name = fromName.replace(/["<>\r\n]/g, "").slice(0, 60);
  return `"${name} via Craftgali" <${address}>`;
}

/**
 * Outside production, with no provider configured, every message also lands
 * here, so tests can read exactly what would have been sent. Nothing leaves.
 */
export const outbox: Mail[] = [];

export function mailIsConfigured() {
  return Boolean(env.resendApiKey && env.mailFrom);
}

/** Sends one message. Returns the provider's id for it, or null if not sent. */
export async function deliver(message: Mail): Promise<string | null> {
  if (!mailIsConfigured()) {
    if (!env.production) outbox.push(message);
    if (process.env.NODE_ENV === "test") return null;
    console.info(
      [
        "",
        "──────────── mail (no provider configured) ────────────",
        ...(message.fromName ? [`From:    ${message.fromName} via Craftgali`] : []),
        `To:      ${message.to}`,
        `Subject: ${message.subject}`,
        "",
        message.text,
        "───────────────────────────────────────────────────────",
        "",
      ].join("\n"),
    );
    return null;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.resendApiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: fromLine(env.mailFrom, message.fromName),
      to: [message.to],
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
      ...(message.headers ? { headers: message.headers } : {}),
    }),
  });

  if (!response.ok) {
    console.error(`mail: provider rejected the message (${response.status})`);
    return null;
  }
  const body = (await response.json().catch(() => ({}))) as { id?: string };
  return body.id ?? "";
}
