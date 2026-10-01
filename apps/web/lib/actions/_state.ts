import { ApiError } from "@/lib/api";
import type { FormState } from "@craftgali/shared/contracts";

/**
 * Turns the API's answer into what a form expects.
 *
 * A 4xx with a sentence and a field becomes exactly that — the message beside
 * that input. Anything else is a real fault and is rethrown so it surfaces as
 * an error page rather than being swallowed into a form message.
 */
export function formProblem(error: unknown): FormState {
  if (error instanceof ApiError && error.status < 500) {
    return { error: error.message, ...(error.field ? { field: error.field } : {}) };
  }
  throw error;
}

/** Only same-site paths — an open redirect is a phishing gift. */
export function safeNext(form: FormData, fallback: string) {
  const next = String(form.get("next") ?? "").trim();
  return next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

export function text(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}
