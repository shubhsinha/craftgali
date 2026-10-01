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
}

export function mailIsConfigured() {
  return Boolean(env.resendApiKey && env.mailFrom);
}

export async function deliver(message: Mail): Promise<boolean> {
  if (!mailIsConfigured()) {
    console.info(
      [
        "",
        "──────────── mail (no provider configured) ────────────",
        `To:      ${message.to}`,
        `Subject: ${message.subject}`,
        "",
        message.text,
        "───────────────────────────────────────────────────────",
        "",
      ].join("\n"),
    );
    return false;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.resendApiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: env.mailFrom,
      to: [message.to],
      subject: message.subject,
      text: message.text,
    }),
  });

  if (!response.ok) {
    console.error(`mail: provider rejected the message (${response.status})`);
    return false;
  }
  return true;
}
